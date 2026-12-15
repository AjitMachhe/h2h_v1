import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

export type CallParticipantRole = 'customer' | 'restaurant' | 'delivery_rider';

export type WebRTCCallStatus =
  | 'idle'
  | 'calling'
  | 'ringing_incoming'
  | 'connecting'
  | 'connected'
  | 'ended'
  | 'error';

interface UseWebRTCCallOptions {
  orderId: string;
  orderNumber: string;
  organizationId?: string | null;
  outletId?: string | null;
  localRole: CallParticipantRole;
  remoteRole?: CallParticipantRole;
}

function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ];

  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  const turnUsername = import.meta.env.VITE_TURN_USERNAME as string | undefined;
  const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;

  if (turnUrl && turnUrl.trim()) {
    servers.push({
      urls: turnUrl.split(',').map((u) => u.trim()),
      username: turnUsername || undefined,
      credential: turnCredential || undefined,
    });
  }

  return servers;
}

export function useWebRTCCall({
  orderId,
  orderNumber,
  organizationId,
  outletId,
  localRole,
  remoteRole,
}: UseWebRTCCallOptions) {
  const [callStatus, setCallStatus] = useState<WebRTCCallStatus>('idle');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const pendingIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const callSessionIdRef = useRef<string | null>(null);
  const connectedAtMsRef = useRef<number | null>(null);

  const cleanupMediaAndPc = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pendingIceCandidatesRef.current = [];
  }, []);

  // Elapsed timer while connected
  useEffect(() => {
    if (callStatus !== 'connected') return;
    const interval = setInterval(() => {
      if (connectedAtMsRef.current) {
        setElapsedSeconds(Math.floor((Date.now() - connectedAtMsRef.current) / 1000));
      } else {
        setElapsedSeconds((prev) => prev + 1);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [callStatus]);

  const createPeerConnection = useCallback(async () => {
    cleanupMediaAndPc();

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    localStreamRef.current = stream;

    const pc = new RTCPeerConnection({
      iceServers: buildIceServers(),
      iceCandidatePoolSize: 4,
    });
    pcRef.current = pc;

    stream.getTracks().forEach((track) => {
      pc.addTrack(track, stream);
    });

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (remoteAudioRef.current && remoteStream) {
        remoteAudioRef.current.srcObject = remoteStream;
        remoteAudioRef.current.play().catch(() => {});
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && channelRef.current) {
        channelRef.current.send({
          type: 'broadcast',
          event: 'webrtc-signal',
          payload: {
            kind: 'ice-candidate',
            from: localRole,
            candidate: event.candidate.toJSON(),
          },
        });
      }
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === 'connected') {
        connectedAtMsRef.current = Date.now();
        setElapsedSeconds(0);
        setCallStatus('connected');

        if (callSessionIdRef.current) {
          supabase
            .from('call_sessions')
            .update({
              status: 'connected',
              connected_at: new Date().toISOString(),
            })
            .eq('id', callSessionIdRef.current)
            .then(() => {});
        }
      } else if (state === 'failed' || state === 'disconnected') {
        setErrorMessage('Voice connection interrupted. Check network or TURN relay settings.');
        setCallStatus('ended');
        cleanupMediaAndPc();
      }
    };

    return pc;
  }, [cleanupMediaAndPc, localRole]);

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    while (pendingIceCandidatesRef.current.length > 0) {
      const cand = pendingIceCandidatesRef.current.shift();
      if (cand) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
    }
  }, []);

  // Subscribe to order-scoped Supabase Realtime signaling channel
  useEffect(() => {
    if (!orderId) return;

    const channel = supabase.channel(`order-voice-call-${orderId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'webrtc-signal' }, async ({ payload }) => {
        if (!payload || payload.from === localRole) return;

        if (payload.kind === 'offer' && payload.sdp) {
          pendingOfferRef.current = payload.sdp;
          if (payload.sessionId) {
            callSessionIdRef.current = payload.sessionId;
          }
          setErrorMessage(null);
          setCallStatus('ringing_incoming');
        } else if (payload.kind === 'answer' && payload.sdp && pcRef.current) {
          setCallStatus('connecting');
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await flushPendingIce(pcRef.current);
        } else if (payload.kind === 'ice-candidate' && payload.candidate) {
          if (pcRef.current && pcRef.current.remoteDescription) {
            await pcRef.current
              .addIceCandidate(new RTCIceCandidate(payload.candidate))
              .catch(() => {});
          } else {
            pendingIceCandidatesRef.current.push(payload.candidate);
          }
        } else if (payload.kind === 'hangup') {
          cleanupMediaAndPc();
          setCallStatus('ended');
        }
      })
      .subscribe();

    return () => {
      cleanupMediaAndPc();
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [orderId, localRole, cleanupMediaAndPc, flushPendingIce]);

  const startOutgoingCall = useCallback(async () => {
    if (!orderId) return;
    setErrorMessage(null);
    setElapsedSeconds(0);
    setCallStatus('calling');

    try {
      const targetRole: CallParticipantRole =
        remoteRole ?? (localRole === 'customer' ? 'restaurant' : 'customer');

      const { data: sessionRow } = await supabase
        .from('call_sessions')
        .insert({
          organization_id: organizationId ?? null,
          outlet_id: outletId ?? null,
          order_id: orderId,
          order_number: orderNumber,
          caller_role: localRole,
          callee_role: targetRole,
          status: 'ringing',
        })
        .select('id')
        .maybeSingle();

      if (sessionRow?.id) {
        callSessionIdRef.current = sessionRow.id;
      }

      const pc = await createPeerConnection();
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);

      channelRef.current?.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: {
          kind: 'offer',
          from: localRole,
          sessionId: callSessionIdRef.current,
          sdp: offer,
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone access is required for in-app voice calls.';
      setErrorMessage(msg);
      setCallStatus('error');
      cleanupMediaAndPc();
    }
  }, [
    orderId,
    orderNumber,
    organizationId,
    outletId,
    localRole,
    remoteRole,
    createPeerConnection,
    cleanupMediaAndPc,
  ]);

  const acceptIncomingCall = useCallback(
    async (explicitOffer?: RTCSessionDescriptionInit | null) => {
      const offerToUse = explicitOffer ?? pendingOfferRef.current;
      if (!offerToUse) return;

      setErrorMessage(null);
      setCallStatus('connecting');

      try {
        const pc = await createPeerConnection();
        await pc.setRemoteDescription(new RTCSessionDescription(offerToUse));
        await flushPendingIce(pc);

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
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to connect microphone for incoming call.';
        setErrorMessage(msg);
        setCallStatus('error');
        cleanupMediaAndPc();
      }
    },
    [createPeerConnection, flushPendingIce, localRole, cleanupMediaAndPc]
  );

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextMuted = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
  }, [isMuted]);

  const endCall = useCallback(async () => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'webrtc-signal',
      payload: {
        kind: 'hangup',
        from: localRole,
      },
    });

    const finalDuration = connectedAtMsRef.current
      ? Math.max(1, Math.floor((Date.now() - connectedAtMsRef.current) / 1000))
      : 0;

    if (callSessionIdRef.current) {
      await supabase
        .from('call_sessions')
        .update({
          status: finalDuration > 0 ? 'ended' : 'missed',
          duration_seconds: finalDuration,
          ended_at: new Date().toISOString(),
        })
        .eq('id', callSessionIdRef.current);
      callSessionIdRef.current = null;
    }

    connectedAtMsRef.current = null;
    cleanupMediaAndPc();
    setIsMuted(false);
    setCallStatus('ended');
  }, [localRole, cleanupMediaAndPc]);

  return {
    callStatus,
    isMuted,
    elapsedSeconds,
    errorMessage,
    remoteAudioRef,
    startOutgoingCall,
    acceptIncomingCall,
    toggleMute,
    endCall,
  };
}