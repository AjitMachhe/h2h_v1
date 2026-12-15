import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PhoneCall,
  PhoneOff,
  Mic,
  MicOff,
  X,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

export type CallParticipantRole = 'restaurant' | 'rider' | 'customer';

interface InAppVoiceCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  localRole: CallParticipantRole;
  localDisplayName: string;
  remoteDisplayName: string;
  autoStartOutgoing?: boolean;
  initialIncomingOffer?: RTCSessionDescriptionInit | null;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function playRingPulse() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.setValueAtTime(660, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // Ignore autoplay restrictions
  }
}

export const InAppVoiceCallModal: React.FC<InAppVoiceCallModalProps> = ({
  isOpen,
  onClose,
  orderId,
  orderNumber,
  orderStatus,
  localRole,
  localDisplayName,
  remoteDisplayName,
  autoStartOutgoing = true,
  initialIncomingOffer = null,
}) => {
  const [callState, setCallState] = useState<
    'idle' | 'calling' | 'ringing_incoming' | 'connected' | 'ended'
  >(initialIncomingOffer ? 'ringing_incoming' : 'idle');
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(initialIncomingOffer);
  const outgoingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  const isOrderClosed = ['completed', 'cancelled'].includes(orderStatus);

  // Sync incoming offer if passed in when modal opens
  useEffect(() => {
    if (isOpen && initialIncomingOffer) {
      pendingOfferRef.current = initialIncomingOffer;
      setCallState('ringing_incoming');
    }
  }, [isOpen, initialIncomingOffer]);

  const cleanupMedia = useCallback(() => {
    outgoingOfferRef.current = null;
    pendingIceCandidatesRef.current = [];
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
  }, []);

  const endCall = useCallback(
    (broadcastHangup = true) => {
      if (broadcastHangup && channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: { kind: 'hangup', from: localRole },
        });
      }
      cleanupMedia();
      setCallState('ended');
      setTimeout(() => {
        onClose();
      }, 700);
    },
    [cleanupMedia, localRole, onClose]
  );

  useEffect(() => {
    if (isOpen && isOrderClosed) {
      endCall(true);
    }
  }, [isOpen, isOrderClosed, endCall]);

  // Audible ringtone while calling or receiving an incoming call
  useEffect(() => {
    if (!isOpen || (callState !== 'calling' && callState !== 'ringing_incoming')) return;
    playRingPulse();
    const ringTimer = setInterval(() => {
      playRingPulse();
    }, 2400);
    return () => clearInterval(ringTimer);
  }, [isOpen, callState]);

  // Re-broadcast outgoing offer every 2.5s while calling so late listeners catch it
  useEffect(() => {
    if (!isOpen || callState !== 'calling') return;
    const retryTimer = setInterval(() => {
      if (outgoingOfferRef.current && channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: {
            kind: 'offer',
            from: localRole,
            callerName: localDisplayName,
            sdp: outgoingOfferRef.current,
          },
        });
      }
    }, 2500);
    return () => clearInterval(retryTimer);
  }, [isOpen, callState, localRole, localDisplayName]);

  // Connected duration counter
  useEffect(() => {
    if (callState !== 'connected') {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [callState]);

  const flushQueuedIce = useCallback(async (pc: RTCPeerConnection) => {
    while (pendingIceCandidatesRef.current.length > 0) {
      const candidate = pendingIceCandidatesRef.current.shift();
      if (candidate) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale ICE
        }
      }
    }
  }, []);

  const createPeerConnection = useCallback(() => {
    const pc = new RTCPeerConnection(ICE_SERVERS);

    pc.onicecandidate = (ev) => {
      if (ev.candidate && channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: {
            kind: 'ice',
            from: localRole,
            candidate: ev.candidate.toJSON(),
          },
        });
      }
    };

    pc.ontrack = (ev) => {
      if (remoteAudioRef.current && ev.streams[0]) {
        remoteAudioRef.current.srcObject = ev.streams[0];
        remoteAudioRef.current.play().catch(() => {});
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setCallState('connected');
      } else if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) {
        cleanupMedia();
        setCallState('ended');
      }
    };

    pcRef.current = pc;
    return pc;
  }, [cleanupMedia, localRole]);

  const startOutgoingCall = useCallback(async () => {
    if (isOrderClosed) return;
    setErrorText(null);
    setCallState('calling');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      const pc = createPeerConnection();
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      outgoingOfferRef.current = offer;

      channelRef.current?.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: {
          kind: 'offer',
          from: localRole,
          callerName: localDisplayName,
          sdp: offer,
        },
      });
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? `Microphone permission required for in-app voice call: ${err.message}`
          : 'Unable to access microphone.'
      );
      setCallState('idle');
    }
  }, [createPeerConnection, isOrderClosed, localDisplayName, localRole]);

  const acceptIncomingCall = async () => {
    if (!pendingOfferRef.current) return;
    setErrorText(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      const pc = createPeerConnection();
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(pendingOfferRef.current));
      await flushQueuedIce(pc);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      channelRef.current?.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: {
          kind: 'answer',
          from: localRole,
          sdp: answer,
        },
      });
      setCallState('connected');
    } catch (err) {
      setErrorText(
        err instanceof Error ? `Microphone error: ${err.message}` : 'Unable to answer call.'
      );
    }
  };

  useEffect(() => {
    if (!isOpen || !orderId) return;

    const room = supabase.channel(`order-voice-call-${orderId}`, {
      config: { broadcast: { self: false } },
    });

    room
      .on('broadcast', { event: 'webrtc-signal' }, async ({ payload }) => {
        if (!payload || payload.from === localRole) return;

        if (payload.kind === 'offer') {
          pendingOfferRef.current = payload.sdp;
          if (!pcRef.current) {
            setCallState('ringing_incoming');
          }
        } else if (payload.kind === 'answer' && pcRef.current) {
          outgoingOfferRef.current = null;
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await flushQueuedIce(pcRef.current);
          setCallState('connected');
        } else if (payload.kind === 'ice' && payload.candidate) {
          if (pcRef.current && pcRef.current.remoteDescription) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(payload.candidate));
            } catch {
              // Ignore late ICE
            }
          } else {
            pendingIceCandidatesRef.current.push(payload.candidate);
          }
        } else if (payload.kind === 'hangup') {
          cleanupMedia();
          setCallState('ended');
          setTimeout(() => onClose(), 700);
        }
      })
      .subscribe((status) => {
        if (
          status === 'SUBSCRIBED' &&
          autoStartOutgoing &&
          !initialIncomingOffer &&
          !isOrderClosed
        ) {
          startOutgoingCall();
        }
      });

    channelRef.current = room;

    return () => {
      cleanupMedia();
      supabase.removeChannel(room);
      channelRef.current = null;
    };
  }, [
    isOpen,
    orderId,
    localRole,
    autoStartOutgoing,
    initialIncomingOffer,
    isOrderClosed,
    startOutgoingCall,
    flushQueuedIce,
    cleanupMedia,
    onClose,
  ]);

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  };

  if (!isOpen) return null;

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-slate-800 bg-slate-900 text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            Private In-App Voice • {orderNumber}
          </div>
          <button
            type="button"
            onClick={() => endCall(true)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center px-6 py-8 text-center">
          <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-orange-500 to-amber-600 text-2xl font-extrabold text-white shadow-lg">
            {remoteDisplayName.slice(0, 2).toUpperCase()}
            {(callState === 'calling' || callState === 'ringing_incoming') && (
              <span className="absolute inset-0 animate-ping rounded-full border-2 border-orange-400 opacity-60" />
            )}
          </div>

          <h3 className="mt-4 text-lg font-extrabold">{remoteDisplayName}</h3>
          <p className="mt-1 text-xs text-slate-400">
            {isOrderClosed
              ? 'Order delivered — in-app calling closed'
              : callState === 'calling'
                ? 'Ringing via MenuOrbit In-App Audio...'
                : callState === 'ringing_incoming'
                  ? 'Incoming In-App Call — Tap Green Button to Answer'
                  : callState === 'connected'
                    ? `Connected • ${mins}:${secs}`
                    : callState === 'ended'
                      ? 'Call Ended'
                      : 'Ready to connect'}
          </p>

          <div className="mt-3 rounded-full bg-slate-800/80 px-3 py-1 text-[11px] text-slate-300">
            Zero phone numbers shared • Active until order delivery
          </div>

          {errorText && (
            <div className="mt-4 rounded-xl border border-red-500/40 bg-red-950/60 p-3 text-xs text-red-200">
              {errorText}
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-5 border-t border-slate-800 bg-slate-950/60 px-6 py-5">
          {callState === 'ringing_incoming' ? (
            <>
              <button
                type="button"
                onClick={() => endCall(true)}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-lg hover:bg-red-700"
                title="Decline Call"
              >
                <PhoneOff className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={acceptIncomingCall}
                className="flex h-14 w-14 animate-bounce items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg hover:bg-emerald-600"
                title="Answer Call"
              >
                <PhoneCall className="h-6 w-6" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                disabled={callState !== 'connected'}
                className={`flex h-12 w-12 items-center justify-center rounded-full border transition ${
                  isMuted
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-white hover:bg-slate-700'
                } disabled:opacity-40`}
                title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
              >
                {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>

              <button
                type="button"
                onClick={() => endCall(true)}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-lg hover:bg-red-700"
                title="End Call"
              >
                <PhoneOff className="h-6 w-6" />
              </button>

              <div
                className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-800 bg-slate-900 text-emerald-400"
                title="Speaker Active"
              >
                <Volume2 className="h-5 w-5" />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};