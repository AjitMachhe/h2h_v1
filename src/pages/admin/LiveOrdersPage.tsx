import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Volume2,
  VolumeX,
  PhoneCall,
  MapPin,
  Printer,
  Bike,
  CheckCircle2,
  Clock,
  Utensils,
  Truck,
  ShoppingBag,
  RefreshCw,
  Radio,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';
import {
  ThermalReceiptPrintModal,
  type PrintableOrderData,
  type ReceiptLineItem,
} from '@/components/ThermalReceiptPrintModal';
import { InAppVoiceCallModal } from '@/components/InAppVoiceCallModal';

interface OrderItemRow {
  id: string;
  order_id: string;
  item_name: string;
  variant_name: string | null;
  addons: { name: string; price: number }[];
  unit_price: number;
  quantity: number;
  total_price: number;
}

interface LiveOrderRow {
  id: string;
  organization_id: string;
  outlet_id: string;
  order_number: string;
  order_type: 'dine_in' | 'takeaway' | 'delivery' | string;
  status: string;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string | null;
  delivery_distance_km: number | null;
  table_number: string | null;
  source_channel?: string | null;
  coupon_code: string | null;
  coupon_discount: number;
  wallet_discount: number;
  delivery_fee: number;
  tax_amount: number;
  subtotal: number;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  assigned_rider_name: string | null;
  assigned_rider_phone: string | null;
  estimated_minutes: number | null;
  rejection_reason?: string | null;
  kot_printed_count: number;
  created_at: string;
  order_items?: OrderItemRow[];
}

function playNewOrderChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // Browser autoplay policy ignored
  }
}

const STATUS_FLOW: Record<string, { next: string; label: string; badge: string }> = {
  pending: {
    next: 'accepted',
    label: 'Accept Order',
    badge: 'bg-amber-100 text-amber-800 border-amber-300',
  },
  accepted: {
    next: 'preparing',
    label: 'Start Preparing',
    badge: 'bg-blue-100 text-blue-800 border-blue-300',
  },
  preparing: {
    next: 'ready',
    label: 'Mark Food Ready',
    badge: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  },
  ready: {
    next: 'out_for_delivery',
    label: 'Dispatch / Handover',
    badge: 'bg-purple-100 text-purple-800 border-purple-300',
  },
  out_for_delivery: {
    next: 'completed',
    label: 'Mark Delivered / Complete',
    badge: 'bg-cyan-100 text-cyan-800 border-cyan-300',
  },
  completed: {
    next: 'completed',
    label: 'Completed',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  cancelled: {
    next: 'cancelled',
    label: 'Cancelled',
    badge: 'bg-red-100 text-red-800 border-red-300',
  },
};

export const LiveOrdersPage: React.FC = () => {
  const { activeOrg, activeOutlet } = useTenant();

  const [orders, setOrders] = useState<LiveOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  // Track known order IDs so polling also rings chime if a brand-new pending order arrives
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const initialLoadDoneRef = useRef<boolean>(false);

  const [riderDrafts, setRiderDrafts] = useState<
    Record<string, { name: string; phone: string }>
  >({});
  const [etaDrafts, setEtaDrafts] = useState<Record<string, number>>({});
  const [savingRiderId, setSavingRiderId] = useState<string | null>(null);
  const [riderSavedNoticeId, setRiderSavedNoticeId] = useState<string | null>(null);

  // Reject Order Modal State
  const [rejectingOrder, setRejectingOrder] = useState<LiveOrderRow | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [rejectingSubmitting, setRejectingSubmitting] = useState<boolean>(false);

  // Outgoing & Incoming Messenger-Style WebRTC In-App Call State
  const [callingOrder, setCallingOrder] = useState<LiveOrderRow | null>(null);
  const [incomingOffer, setIncomingOffer] = useState<RTCSessionDescriptionInit | null>(null);
  const [isOutgoingCall, setIsOutgoingCall] = useState<boolean>(true);

  const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
  const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

  const fetchOrders = useCallback(
    async (silent = false) => {
      if (!activeOutlet?.id) return;
      if (!silent) setLoading(true);

      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('outlet_id', activeOutlet.id)
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && data) {
        const typed = data as LiveOrderRow[];

        // Ring chime if new order appeared since last poll
        if (initialLoadDoneRef.current) {
          const hasBrandNew = typed.some(
            (o) => !knownOrderIdsRef.current.has(o.id) && o.status === 'pending'
          );
          if (hasBrandNew && soundEnabledRef.current) {
            playNewOrderChime();
          }
        }
        typed.forEach((o) => knownOrderIdsRef.current.add(o.id));
        initialLoadDoneRef.current = true;

        setOrders(typed);

        setRiderDrafts((prev) => {
          const next = { ...prev };
          typed.forEach((o) => {
            if (!next[o.id]) {
              next[o.id] = {
                name: o.assigned_rider_name ?? '',
                phone: o.assigned_rider_phone ?? '',
              };
            }
          });
          return next;
        });

        setEtaDrafts((prev) => {
          const next = { ...prev };
          typed.forEach((o) => {
            if (next[o.id] === undefined) {
              next[o.id] = Number(o.estimated_minutes) || 35;
            }
          });
          return next;
        });
      }
      if (!silent) setLoading(false);
    },
    [activeOutlet?.id]
  );

  useEffect(() => {
    initialLoadDoneRef.current = false;
    knownOrderIdsRef.current.clear();
    fetchOrders(false);
  }, [fetchOrders]);

  // Realtime + 6-second auto-sync fallback so incoming orders appear reliably
  useEffect(() => {
    if (!activeOutlet?.id) return;

    const channel = supabase
      .channel(`live-orders-${activeOutlet.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `outlet_id=eq.${activeOutlet.id}`,
        },
        () => {
          fetchOrders(true);
        }
      )
      .subscribe();

    const pollInterval = setInterval(() => {
      fetchOrders(true);
    }, 6000);

    return () => {
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
    };
  }, [activeOutlet?.id, fetchOrders]);

  // Listen for incoming calls from customers on all active orders
  const activeOrderIdsKey = orders
    .filter((o) => !['completed', 'cancelled'].includes(o.status))
    .map((o) => o.id)
    .join(',');

  useEffect(() => {
    if (!activeOrderIdsKey || callingOrder) return;
    const activeOrdersList = orders.filter(
      (o) => !['completed', 'cancelled'].includes(o.status)
    );

    const channels = activeOrdersList.map((ord) => {
      const ch = supabase.channel(`order-voice-call-${ord.id}`, {
        config: { broadcast: { self: false } },
      });
      ch.on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
        if (payload?.kind === 'offer' && payload?.from === 'customer' && payload?.sdp) {
          setIncomingOffer(payload.sdp);
          setIsOutgoingCall(false);
          setCallingOrder(ord);
        }
      }).subscribe();
      return ch;
    });

    return () => {
      channels.forEach((ch) => supabase.removeChannel(ch));
    };
  }, [activeOrderIdsKey, callingOrder, orders]);

  const handleUpdateEta = async (orderId: string, minutes: number) => {
    setEtaDrafts((prev) => ({ ...prev, [orderId]: minutes }));
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, estimated_minutes: minutes } : o))
    );
    await supabase
      .from('orders')
      .update({ estimated_minutes: minutes })
      .eq('id', orderId);
  };

  const handleAdvanceStatus = async (order: LiveOrderRow, explicitNext?: string) => {
    const nextStatus =
      explicitNext ??
      (order.status === 'ready' && order.order_type !== 'delivery'
        ? 'completed'
        : STATUS_FLOW[order.status]?.next ?? 'completed');

    const chosenEta = etaDrafts[order.id] ?? Number(order.estimated_minutes) ?? 35;

    const updates: Record<string, unknown> = {
      status: nextStatus,
      estimated_minutes: chosenEta,
      updated_at: new Date().toISOString(),
    };
    if (nextStatus === 'accepted') {
      updates.accepted_at = new Date().toISOString();
    }
    if (nextStatus === 'completed') {
      updates.payment_status = 'paid';
    }

    setOrders((prev) =>
      prev.map((o) =>
        o.id === order.id
          ? {
              ...o,
              status: nextStatus,
              estimated_minutes: chosenEta,
              payment_status: nextStatus === 'completed' ? 'paid' : o.payment_status,
            }
          : o
      )
    );

    await supabase.from('orders').update(updates).eq('id', order.id);
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingOrder) return;
    setRejectingSubmitting(true);

    const reasonText = rejectReason.trim() || 'Item currently unavailable';

    const { error } = await supabase
      .from('orders')
      .update({
        status: 'cancelled',
        rejection_reason: reasonText,
        updated_at: new Date().toISOString(),
      })
      .eq('id', rejectingOrder.id);

    setRejectingSubmitting(false);

    if (!error) {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === rejectingOrder.id
            ? { ...o, status: 'cancelled', rejection_reason: reasonText }
            : o
        )
      );
      setRejectingOrder(null);
      setRejectReason('');
    }
  };

  const handleSaveRider = async (orderId: string) => {
    const draft = riderDrafts[orderId];
    if (!draft) return;
    setSavingRiderId(orderId);
    setRiderSavedNoticeId(null);

    await supabase
      .from('orders')
      .update({
        order_type: 'delivery',
        assigned_rider_name: draft.name.trim() || null,
        assigned_rider_phone: draft.phone.trim() || null,
      })
      .eq('id', orderId);

    setSavingRiderId(null);
    setRiderSavedNoticeId(orderId);
    setTimeout(() => setRiderSavedNoticeId(null), 2500);
    await fetchOrders(true);
  };

  const openPrintPreview = async (order: LiveOrderRow, mode: 'kot' | 'bill') => {
    const mappedItems: ReceiptLineItem[] = (order.order_items ?? []).map((it) => ({
      item_name: it.item_name,
      variant_name: it.variant_name,
      addons: Array.isArray(it.addons) ? it.addons : [],
      unit_price: Number(it.unit_price),
      quantity: Number(it.quantity),
      total_price: Number(it.total_price),
    }));

    setPrintOrder({
      id: order.id,
      order_number: order.order_number || order.id.slice(0, 8).toUpperCase(),
      order_type: order.order_type,
      table_number: order.table_number,
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      delivery_address: order.delivery_address,
      subtotal: Number(order.subtotal),
      coupon_code: order.coupon_code,
      coupon_discount: Number(order.coupon_discount || 0),
      wallet_discount: Number(order.wallet_discount || 0),
      delivery_fee: Number(order.delivery_fee || 0),
      tax_amount: Number(order.tax_amount || 0),
      total_amount: Number(order.total_amount),
      payment_method: order.payment_method,
      payment_status: order.payment_status,
      created_at: order.created_at,
      items: mappedItems,
    });
    setPrintMode(mode);

    if (mode === 'kot') {
      await supabase
        .from('orders')
        .update({ kot_printed_count: (order.kot_printed_count || 0) + 1 })
        .eq('id', order.id);
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (statusFilter === 'active') {
      return !['completed', 'cancelled'].includes(o.status);
    }
    if (statusFilter === 'dine_in') {
      return o.order_type === 'dine_in' && !['completed', 'cancelled'].includes(o.status);
    }
    if (statusFilter === 'delivery') {
      return o.order_type === 'delivery' && !['completed', 'cancelled'].includes(o.status);
    }
    if (statusFilter === 'all') return true;
    return o.status === statusFilter;
  });

  const pendingCount = orders.filter((o) => o.status === 'pending').length;
  const activeTableCount = orders.filter(
    (o) => o.order_type === 'dine_in' && !['completed', 'cancelled'].includes(o.status)
  ).length;
  const activeDeliveryCount = orders.filter(
    (o) => o.order_type === 'delivery' && !['completed', 'cancelled'].includes(o.status)
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">Live Orders Board</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
              <Radio className="h-3 w-3 animate-pulse text-emerald-600" />
              Auto-Sync Live
            </span>
            {pendingCount > 0 && (
              <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-red-600 px-3 py-1 text-xs font-extrabold text-white">
                <Bell className="h-3.5 w-3.5" />
                {pendingCount} Incoming Order(s)
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Real-time storefront, QR Table, POS Dine-In, and Home Delivery orders with ETA timer &amp; rider dispatch.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playNewOrderChime();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
              soundEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            {soundEnabled ? 'Chime On' : 'Muted'}
          </button>

          <button
            type="button"
            onClick={() => fetchOrders(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'active', label: 'All Active Orders' },
          { id: 'pending', label: `Incoming (${pendingCount})` },
          { id: 'dine_in', label: `Table / Dine-In (${activeTableCount})` },
          { id: 'delivery', label: `Delivery (${activeDeliveryCount})` },
          { id: 'preparing', label: 'Preparing' },
          { id: 'ready', label: 'Ready / Dispatch' },
          { id: 'completed', label: 'Completed' },
          { id: 'all', label: 'Full History' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              statusFilter === tab.id
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Orders Grid */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading live orders...
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Clock className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-base font-bold text-slate-900">No orders in this queue</h3>
          <p className="mt-1 text-xs text-slate-500">
            New orders from your storefront (`/r/{activeOutlet?.slug}`), QR Tables, or Counter POS appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredOrders.map((order) => {
            const flow = STATUS_FLOW[order.status] ?? STATUS_FLOW.pending;
            const draft = riderDrafts[order.id] ?? { name: '', phone: '' };
            const currentEta = etaDrafts[order.id] ?? Number(order.estimated_minutes) ?? 35;
            const isTerminal = ['completed', 'cancelled'].includes(order.status);
            const isIncoming = order.status === 'pending';

            return (
              <div
                key={order.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-2xs transition ${
                  isIncoming
                    ? 'border-2 border-amber-500 ring-2 ring-amber-200/70'
                    : 'border-slate-200'
                }`}
              >
                <div className="space-y-4">
                  {/* Top Strip with Order #, Table / Delivery Badge & Source */}
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-extrabold text-slate-900">
                          {order.order_number || order.id.slice(0, 8).toUpperCase()}
                        </span>

                        {order.order_type === 'dine_in' ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-blue-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-blue-900">
                            <Utensils className="h-3 w-3 text-blue-700" />
                            Table #{order.table_number || 'Walk-in'}
                          </span>
                        ) : order.order_type === 'delivery' ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-orange-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-orange-900">
                            <Truck className="h-3 w-3 text-orange-700" />
                            Delivery
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-emerald-900">
                            <ShoppingBag className="h-3 w-3 text-emerald-700" />
                            Takeaway
                          </span>
                        )}

                        {order.source_channel && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                            {order.source_channel.replace(/_/g, ' ')}
                          </span>
                        )}

                        {order.delivery_distance_km !== null && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-800">
                            <MapPin className="h-3 w-3" />
                            {order.delivery_distance_km} km
                          </span>
                        )}
                      </div>

                      <div className="mt-1 text-[11px] text-slate-400">
                        {new Date(order.created_at).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>

                    <span
                      className={`rounded-full border px-3 py-1 text-[11px] font-extrabold uppercase ${flow.badge}`}
                    >
                      {isIncoming ? 'NEW • PENDING' : order.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {/* Rejection Reason Badge if Cancelled */}
                  {order.status === 'cancelled' && order.rejection_reason && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                      <strong>Rejected Reason:</strong> {order.rejection_reason}
                    </div>
                  )}

                  {/* Customer Info & In-App Call */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-bold text-slate-900">
                        {order.customer_name ||
                          (order.table_number ? `Table #${order.table_number} Guest` : 'Guest Customer')}
                      </div>
                      <div className="text-[11px] font-medium text-emerald-700">
                        In-App Voice Protected (No Number Shared)
                      </div>
                      {order.delivery_address && (
                        <div className="mt-0.5 text-[11px] text-slate-600">
                          {order.delivery_address}
                        </div>
                      )}
                    </div>

                    {!isTerminal ? (
                      <button
                        type="button"
                        onClick={() => {
                          setIncomingOffer(null);
                          setIsOutgoingCall(true);
                          setCallingOrder(order);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        In-App Voice Call
                      </button>
                    ) : (
                      <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                        Order Closed
                      </span>
                    )}
                  </div>

                  {/* Items List */}
                  <div className="space-y-1.5">
                    {(order.order_items ?? []).map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between text-xs text-slate-800"
                      >
                        <div>
                          <span className="font-extrabold text-orange-600">{it.quantity}×</span>{' '}
                          <span className="font-semibold">{it.item_name}</span>
                          {it.variant_name && (
                            <span className="text-slate-500"> ({it.variant_name})</span>
                          )}
                        </div>
                        <span className="font-bold">₹{Number(it.total_price).toFixed(0)}</span>
                      </div>
                    ))}
                  </div>

                  {/* Discounts & Total */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {Number(order.coupon_discount) > 0 && (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                          Coupon {order.coupon_code}: -₹{order.coupon_discount}
                        </span>
                      )}
                      {Number(order.wallet_discount) > 0 && (
                        <span className="rounded bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700">
                          Wallet: -₹{order.wallet_discount}
                        </span>
                      )}
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-600">
                        {order.payment_method} ({order.payment_status})
                      </span>
                    </div>

                    <div className="text-base font-extrabold text-slate-900">
                      ₹{Number(order.total_amount).toFixed(2)}
                    </div>
                  </div>

                  {/* Estimated Delivery / Ready Time Selector */}
                  {!isTerminal && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-100 bg-orange-50/60 px-3 py-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-bold text-orange-950">
                        <Clock className="h-3.5 w-3.5 text-orange-600" />
                        Approx. {order.order_type === 'delivery' ? 'Delivery' : 'Ready'} Time:
                      </span>
                      <div className="flex gap-1.5">
                        {[20, 30, 45, 60].map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => handleUpdateEta(order.id, mins)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                              currentEta === mins
                                ? 'bg-orange-600 text-white'
                                : 'border border-orange-200 bg-white text-orange-900 hover:bg-orange-100'
                            }`}
                          >
                            {mins} min
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Assign Delivery Rider (Shown on Delivery & Takeaway orders) */}
                  {(order.order_type === 'delivery' || order.order_type === 'takeaway') && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3">
                      <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-800">
                        <span className="inline-flex items-center gap-1.5">
                          <Bike className="h-3.5 w-3.5 text-orange-600" />
                          {order.assigned_rider_name
                            ? `Assigned Rider: ${order.assigned_rider_name}`
                            : 'Assign Delivery Rider'}
                        </span>
                        {riderSavedNoticeId === order.id && (
                          <span className="text-emerald-700">✓ Rider Saved</span>
                        )}
                      </div>

                      {!isTerminal ? (
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={draft.name}
                            onChange={(e) =>
                              setRiderDrafts((prev) => ({
                                ...prev,
                                [order.id]: { ...draft, name: e.target.value },
                              }))
                            }
                            placeholder="Rider Name"
                            className="min-w-[120px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="tel"
                            value={draft.phone}
                            onChange={(e) =>
                              setRiderDrafts((prev) => ({
                                ...prev,
                                [order.id]: { ...draft, phone: e.target.value },
                              }))
                            }
                            placeholder="Rider Mobile / ID"
                            className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={savingRiderId === order.id}
                            onClick={() => handleSaveRider(order.id)}
                            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                          >
                            {savingRiderId === order.id ? '...' : 'Assign'}
                          </button>
                        </div>
                      ) : (
                        <div className="text-xs text-slate-600">
                          {order.assigned_rider_name
                            ? `${order.assigned_rider_name}${order.assigned_rider_phone ? ` (${order.assigned_rider_phone})` : ''}`
                            : 'No rider assigned'}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openPrintPreview(order, 'kot')}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5 text-orange-600" />
                      KOT {order.kot_printed_count > 0 ? `(${order.kot_printed_count})` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => openPrintPreview(order, 'bill')}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5 text-slate-600" />
                      GST Bill
                    </button>
                  </div>

                  {!isTerminal && (
                    <div className="flex items-center gap-2">
                      {order.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRejectReason('');
                            setRejectingOrder(order);
                          }}
                          className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
                        >
                          Reject
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAdvanceStatus(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-orange-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {order.status === 'ready' && order.order_type !== 'delivery'
                          ? 'Complete Order'
                          : flow.label}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Reject Order with Custom Reason Modal */}
      {rejectingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleConfirmReject}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-extrabold text-slate-900">
              Reject Order{' '}
              {rejectingOrder.order_number || rejectingOrder.id.slice(0, 8).toUpperCase()}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              This message will be shown directly to the customer on their order tracking screen.
            </p>

            {/* Quick Preset Reasons */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[
                'Item out of stock',
                'Kitchen closed right now',
                'Outside delivery area',
                'Too busy — high wait time',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRejectReason(preset)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-orange-50 hover:text-orange-700"
                >
                  {preset}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Type custom reason for customer..."
              className="mt-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-red-500 focus:outline-none"
            />

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rejectingSubmitting}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {rejectingSubmitting ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Messenger-Style In-App Voice Call Modal */}
      {callingOrder && (
        <InAppVoiceCallModal
          isOpen={Boolean(callingOrder)}
          onClose={() => {
            setCallingOrder(null);
            setIncomingOffer(null);
          }}
          orderId={callingOrder.id}
          orderNumber={callingOrder.order_number || callingOrder.id.slice(0, 8).toUpperCase()}
          orderStatus={callingOrder.status}
          localRole="restaurant"
          localDisplayName={activeOrg?.brand_name ?? 'Restaurant'}
          remoteDisplayName={callingOrder.customer_name || 'Customer'}
          autoStartOutgoing={isOutgoingCall}
          initialIncomingOffer={incomingOffer}
        />
      )}

      <ThermalReceiptPrintModal
        isOpen={Boolean(printOrder)}
        onClose={() => setPrintOrder(null)}
        mode={printMode}
        order={printOrder}
        brandName={activeOrg?.brand_name ?? 'Restaurant'}
        outletName={activeOutlet?.name ?? ''}
        address={activeOutlet?.address}
        city={activeOutlet?.city}
        phone={activeOutlet?.phone}
        gstin={activeOutlet?.gstin}
        fssaiNumber={activeOutlet?.fssai_number}
      />
    </div>
  );
};


////////////////////////////////////
///////////////////////////////////

// import React, { useCallback, useEffect, useRef, useState } from 'react';
// import {
//   Bell,
//   Volume2,
//   VolumeX,
//   PhoneCall,
//   MapPin,
//   Printer,
//   Bike,
//   CheckCircle2,
//   Clock,
//   Utensils,
//   Truck,
//   ShoppingBag,
//   RefreshCw,
//   Radio,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import {
//   ThermalReceiptPrintModal,
//   type PrintableOrderData,
//   type ReceiptLineItem,
// } from '@/components/ThermalReceiptPrintModal';
// import { InAppVoiceCallModal } from '@/components/InAppVoiceCallModal';

// interface OrderItemRow {
//   id: string;
//   order_id: string;
//   item_name: string;
//   variant_name: string | null;
//   addons: { name: string; price: number }[];
//   unit_price: number;
//   quantity: number;
//   total_price: number;
// }

// interface LiveOrderRow {
//   id: string;
//   organization_id: string;
//   outlet_id: string;
//   order_number: string;
//   order_type: 'dine_in' | 'takeaway' | 'delivery' | string;
//   status: string;
//   customer_name: string | null;
//   customer_phone: string | null;
//   delivery_address: string | null;
//   delivery_distance_km: number | null;
//   table_number: string | null;
//   source_channel?: string | null;
//   coupon_code: string | null;
//   coupon_discount: number;
//   wallet_discount: number;
//   delivery_fee: number;
//   tax_amount: number;
//   subtotal: number;
//   total_amount: number;
//   payment_method: string;
//   payment_status: string;
//   assigned_rider_name: string | null;
//   assigned_rider_phone: string | null;
//   estimated_minutes: number | null;
//   kot_printed_count: number;
//   created_at: string;
//   order_items?: OrderItemRow[];
// }

// function playNewOrderChime() {
//   try {
//     const AudioCtx =
//       window.AudioContext ||
//       (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
//     const ctx = new AudioCtx();
//     const osc = ctx.createOscillator();
//     const gain = ctx.createGain();
//     osc.type = 'sine';
//     osc.frequency.setValueAtTime(660, ctx.currentTime);
//     osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
//     gain.gain.setValueAtTime(0.18, ctx.currentTime);
//     gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
//     osc.connect(gain);
//     gain.connect(ctx.destination);
//     osc.start();
//     osc.stop(ctx.currentTime + 0.46);
//   } catch {
//     // Browser autoplay policy ignored
//   }
// }

// const STATUS_FLOW: Record<string, { next: string; label: string; badge: string }> = {
//   pending: {
//     next: 'accepted',
//     label: 'Accept Order',
//     badge: 'bg-amber-100 text-amber-800 border-amber-300',
//   },
//   accepted: {
//     next: 'preparing',
//     label: 'Start Preparing',
//     badge: 'bg-blue-100 text-blue-800 border-blue-300',
//   },
//   preparing: {
//     next: 'ready',
//     label: 'Mark Food Ready',
//     badge: 'bg-indigo-100 text-indigo-800 border-indigo-300',
//   },
//   ready: {
//     next: 'out_for_delivery',
//     label: 'Dispatch / Handover',
//     badge: 'bg-purple-100 text-purple-800 border-purple-300',
//   },
//   out_for_delivery: {
//     next: 'completed',
//     label: 'Mark Delivered / Complete',
//     badge: 'bg-cyan-100 text-cyan-800 border-cyan-300',
//   },
//   completed: {
//     next: 'completed',
//     label: 'Completed',
//     badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
//   },
//   cancelled: {
//     next: 'cancelled',
//     label: 'Cancelled',
//     badge: 'bg-red-100 text-red-800 border-red-300',
//   },
// };



// export const LiveOrdersPage: React.FC = () => {
//   const { activeOrg, activeOutlet } = useTenant();

//   const [orders, setOrders] = useState<LiveOrderRow[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [statusFilter, setStatusFilter] = useState<string>('active');
//   const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
//   const soundEnabledRef = useRef(soundEnabled);
//   soundEnabledRef.current = soundEnabled;

//   // Track known order IDs so polling also rings chime if a brand-new pending order arrives
//   const knownOrderIdsRef = useRef<Set<string>>(new Set());
//   const initialLoadDoneRef = useRef<boolean>(false);

//   const [riderDrafts, setRiderDrafts] = useState<
//     Record<string, { name: string; phone: string }>
//   >({});
//   const [etaDrafts, setEtaDrafts] = useState<Record<string, number>>({});
//   const [savingRiderId, setSavingRiderId] = useState<string | null>(null);
//   const [riderSavedNoticeId, setRiderSavedNoticeId] = useState<string | null>(null);

//   // Outgoing & Incoming Messenger-Style WebRTC In-App Call State
//   const [callingOrder, setCallingOrder] = useState<LiveOrderRow | null>(null);
//   const [incomingOffer, setIncomingOffer] = useState<RTCSessionDescriptionInit | null>(null);
//   const [isOutgoingCall, setIsOutgoingCall] = useState<boolean>(true);

//   const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
//   const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

//   const fetchOrders = useCallback(
//     async (silent = false) => {
//       if (!activeOutlet?.id) return;
//       if (!silent) setLoading(true);

//       const { data, error } = await supabase
//         .from('orders')
//         .select('*, order_items(*)')
//         .eq('outlet_id', activeOutlet.id)
//         .order('created_at', { ascending: false })
//         .limit(100);

//       if (!error && data) {
//         const typed = data as LiveOrderRow[];

//         // Ring chime if new order appeared since last poll
//         if (initialLoadDoneRef.current) {
//           const hasBrandNew = typed.some(
//             (o) => !knownOrderIdsRef.current.has(o.id) && o.status === 'pending'
//           );
//           if (hasBrandNew && soundEnabledRef.current) {
//             playNewOrderChime();
//           }
//         }
//         typed.forEach((o) => knownOrderIdsRef.current.add(o.id));
//         initialLoadDoneRef.current = true;

//         setOrders(typed);

//         setRiderDrafts((prev) => {
//           const next = { ...prev };
//           typed.forEach((o) => {
//             if (!next[o.id]) {
//               next[o.id] = {
//                 name: o.assigned_rider_name ?? '',
//                 phone: o.assigned_rider_phone ?? '',
//               };
//             }
//           });
//           return next;
//         });

//         setEtaDrafts((prev) => {
//           const next = { ...prev };
//           typed.forEach((o) => {
//             if (next[o.id] === undefined) {
//               next[o.id] = Number(o.estimated_minutes) || 35;
//             }
//           });
//           return next;
//         });
//       }
//       if (!silent) setLoading(false);
//     },
//     [activeOutlet?.id]
//   );

//   useEffect(() => {
//     initialLoadDoneRef.current = false;
//     knownOrderIdsRef.current.clear();
//     fetchOrders(false);
//   }, [fetchOrders]);

//   // Realtime + 6-second auto-sync fallback so incoming orders always appear reliably
//   useEffect(() => {
//     if (!activeOutlet?.id) return;

//     const channel = supabase
//       .channel(`live-orders-${activeOutlet.id}`)
//       .on(
//         'postgres_changes',
//         {
//           event: '*',
//           schema: 'public',
//           table: 'orders',
//           filter: `outlet_id=eq.${activeOutlet.id}`,
//         },
//         () => {
//           fetchOrders(true);
//         }
//       )
//       .subscribe();

//     const pollInterval = setInterval(() => {
//       fetchOrders(true);
//     }, 6000);

//     return () => {
//       clearInterval(pollInterval);
//       supabase.removeChannel(channel);
//     };
//   }, [activeOutlet?.id, fetchOrders]);

//   // Listen for incoming calls from customers on all active orders
//   const activeOrderIdsKey = orders
//     .filter((o) => !['completed', 'cancelled'].includes(o.status))
//     .map((o) => o.id)
//     .join(',');

//   useEffect(() => {
//     if (!activeOrderIdsKey || callingOrder) return;
//     const activeOrdersList = orders.filter(
//       (o) => !['completed', 'cancelled'].includes(o.status)
//     );

//     const channels = activeOrdersList.map((ord) => {
//       const ch = supabase.channel(`order-voice-call-${ord.id}`, {
//         config: { broadcast: { self: false } },
//       });
//       ch.on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
//         if (payload?.kind === 'offer' && payload?.from === 'customer' && payload?.sdp) {
//           setIncomingOffer(payload.sdp);
//           setIsOutgoingCall(false);
//           setCallingOrder(ord);
//         }
//       }).subscribe();
//       return ch;
//     });

//     return () => {
//       channels.forEach((ch) => supabase.removeChannel(ch));
//     };
//   }, [activeOrderIdsKey, callingOrder, orders]);

//   const handleUpdateEta = async (orderId: string, minutes: number) => {
//     setEtaDrafts((prev) => ({ ...prev, [orderId]: minutes }));
//     setOrders((prev) =>
//       prev.map((o) => (o.id === orderId ? { ...o, estimated_minutes: minutes } : o))
//     );
//     await supabase
//       .from('orders')
//       .update({ estimated_minutes: minutes })
//       .eq('id', orderId);
//   };

//   const handleAdvanceStatus = async (order: LiveOrderRow, explicitNext?: string) => {
//     const nextStatus =
//       explicitNext ??
//       (order.status === 'ready' && order.order_type !== 'delivery'
//         ? 'completed'
//         : STATUS_FLOW[order.status]?.next ?? 'completed');

//     const chosenEta = etaDrafts[order.id] ?? Number(order.estimated_minutes) ?? 35;

//     const updates: Record<string, unknown> = {
//       status: nextStatus,
//       estimated_minutes: chosenEta,
//       updated_at: new Date().toISOString(),
//     };
//     if (nextStatus === 'accepted') {
//       updates.accepted_at = new Date().toISOString();
//     }
//     if (nextStatus === 'completed') {
//       updates.payment_status = 'paid';
//     }

//     setOrders((prev) =>
//       prev.map((o) =>
//         o.id === order.id
//           ? {
//               ...o,
//               status: nextStatus,
//               estimated_minutes: chosenEta,
//               payment_status: nextStatus === 'completed' ? 'paid' : o.payment_status,
//             }
//           : o
//       )
//     );

//     await supabase.from('orders').update(updates).eq('id', order.id);
//   };

//   const handleSaveRider = async (orderId: string) => {
//     const draft = riderDrafts[orderId];
//     if (!draft) return;
//     setSavingRiderId(orderId);
//     setRiderSavedNoticeId(null);

//     await supabase
//       .from('orders')
//       .update({
//         order_type: 'delivery',
//         assigned_rider_name: draft.name.trim() || null,
//         assigned_rider_phone: draft.phone.trim() || null,
//       })
//       .eq('id', orderId);

//     setSavingRiderId(null);
//     setRiderSavedNoticeId(orderId);
//     setTimeout(() => setRiderSavedNoticeId(null), 2500);
//     await fetchOrders(true);
//   };

//   const openPrintPreview = async (order: LiveOrderRow, mode: 'kot' | 'bill') => {
//     const mappedItems: ReceiptLineItem[] = (order.order_items ?? []).map((it) => ({
//       item_name: it.item_name,
//       variant_name: it.variant_name,
//       addons: Array.isArray(it.addons) ? it.addons : [],
//       unit_price: Number(it.unit_price),
//       quantity: Number(it.quantity),
//       total_price: Number(it.total_price),
//     }));

//     setPrintOrder({
//       id: order.id,
//       order_number: order.order_number || order.id.slice(0, 8).toUpperCase(),
//       order_type: order.order_type,
//       table_number: order.table_number,
//       customer_name: order.customer_name,
//       customer_phone: order.customer_phone,
//       delivery_address: order.delivery_address,
//       subtotal: Number(order.subtotal),
//       coupon_code: order.coupon_code,
//       coupon_discount: Number(order.coupon_discount || 0),
//       wallet_discount: Number(order.wallet_discount || 0),
//       delivery_fee: Number(order.delivery_fee || 0),
//       tax_amount: Number(order.tax_amount || 0),
//       total_amount: Number(order.total_amount),
//       payment_method: order.payment_method,
//       payment_status: order.payment_status,
//       created_at: order.created_at,
//       items: mappedItems,
//     });
//     setPrintMode(mode);

//     if (mode === 'kot') {
//       await supabase
//         .from('orders')
//         .update({ kot_printed_count: (order.kot_printed_count || 0) + 1 })
//         .eq('id', order.id);
//     }
//   };

//   const filteredOrders = orders.filter((o) => {
//     if (statusFilter === 'active') {
//       return !['completed', 'cancelled'].includes(o.status);
//     }
//     if (statusFilter === 'dine_in') {
//       return o.order_type === 'dine_in' && !['completed', 'cancelled'].includes(o.status);
//     }
//     if (statusFilter === 'delivery') {
//       return o.order_type === 'delivery' && !['completed', 'cancelled'].includes(o.status);
//     }
//     if (statusFilter === 'all') return true;
//     return o.status === statusFilter;
//   });

//   const pendingCount = orders.filter((o) => o.status === 'pending').length;
//   const activeTableCount = orders.filter(
//     (o) => o.order_type === 'dine_in' && !['completed', 'cancelled'].includes(o.status)
//   ).length;
//   const activeDeliveryCount = orders.filter(
//     (o) => o.order_type === 'delivery' && !['completed', 'cancelled'].includes(o.status)
//   ).length;

//   return (
//     <div className="space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-4">
//         <div>
//           <div className="flex flex-wrap items-center gap-2.5">
//             <h1 className="text-2xl font-bold text-slate-900">Live Orders Board</h1>
//             <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
//               <Radio className="h-3 w-3 animate-pulse text-emerald-600" />
//               Auto-Sync Live
//             </span>
//             {pendingCount > 0 && (
//               <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-red-600 px-3 py-1 text-xs font-extrabold text-white">
//                 <Bell className="h-3.5 w-3.5" />
//                 {pendingCount} Incoming Order(s)
//               </span>
//             )}
//           </div>
//           <p className="text-sm text-slate-500">
//             Real-time storefront, QR Table, POS Dine-In, and Home Delivery orders with ETA timer &amp; rider dispatch.
//           </p>
//         </div>

//         <div className="flex items-center gap-2">
//           <button
//             type="button"
//             onClick={() => {
//               const next = !soundEnabled;
//               setSoundEnabled(next);
//               if (next) playNewOrderChime();
//             }}
//             className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
//               soundEnabled
//                 ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                 : 'border-slate-300 bg-white text-slate-600'
//             }`}
//           >
//             {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
//             {soundEnabled ? 'Chime On' : 'Muted'}
//           </button>

//           <button
//             type="button"
//             onClick={() => fetchOrders(false)}
//             className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
//           >
//             <RefreshCw className="h-3.5 w-3.5" />
//             Refresh
//           </button>
//         </div>
//       </div>

//       {/* Filter Tabs */}
//       <div className="flex flex-wrap gap-2">
//         {[
//           { id: 'active', label: 'All Active Orders' },
//           { id: 'pending', label: `Incoming (${pendingCount})` },
//           { id: 'dine_in', label: `Table / Dine-In (${activeTableCount})` },
//           { id: 'delivery', label: `Delivery (${activeDeliveryCount})` },
//           { id: 'preparing', label: 'Preparing' },
//           { id: 'ready', label: 'Ready / Dispatch' },
//           { id: 'completed', label: 'Completed' },
//           { id: 'all', label: 'Full History' },
//         ].map((tab) => (
//           <button
//             key={tab.id}
//             type="button"
//             onClick={() => setStatusFilter(tab.id)}
//             className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
//               statusFilter === tab.id
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             {tab.label}
//           </button>
//         ))}
//       </div>

//       {/* Orders Grid */}
//       {loading ? (
//         <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
//           Loading live orders...
//         </div>
//       ) : filteredOrders.length === 0 ? (
//         <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
//           <Clock className="mx-auto h-10 w-10 text-slate-300" />
//           <h3 className="mt-3 text-base font-bold text-slate-900">No orders in this queue</h3>
//           <p className="mt-1 text-xs text-slate-500">
//             New orders from your storefront (`/r/{activeOutlet?.slug}`), QR Tables, or Counter POS appear here automatically.
//           </p>
//         </div>
//       ) : (
//         <div className="grid gap-4 lg:grid-cols-2">
//           {filteredOrders.map((order) => {
//             const flow = STATUS_FLOW[order.status] ?? STATUS_FLOW.pending;
//             const draft = riderDrafts[order.id] ?? { name: '', phone: '' };
//             const currentEta = etaDrafts[order.id] ?? Number(order.estimated_minutes) ?? 35;
//             const isTerminal = ['completed', 'cancelled'].includes(order.status);
//             const isIncoming = order.status === 'pending';

//             return (
//               <div
//                 key={order.id}
//                 className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-2xs transition ${
//                   isIncoming
//                     ? 'border-2 border-amber-500 ring-2 ring-amber-200/70'
//                     : 'border-slate-200'
//                 }`}
//               >
//                 <div className="space-y-4">
//                   {/* Top Strip with Order #, Table / Delivery Badge & Source */}
//                   <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
//                     <div>
//                       <div className="flex flex-wrap items-center gap-2">
//                         <span className="font-mono text-sm font-extrabold text-slate-900">
//                           {order.order_number || order.id.slice(0, 8).toUpperCase()}
//                         </span>

//                         {order.order_type === 'dine_in' ? (
//                           <span className="inline-flex items-center gap-1 rounded-lg bg-blue-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-blue-900">
//                             <Utensils className="h-3 w-3 text-blue-700" />
//                             Table #{order.table_number || 'Walk-in'}
//                           </span>
//                         ) : order.order_type === 'delivery' ? (
//                           <span className="inline-flex items-center gap-1 rounded-lg bg-orange-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-orange-900">
//                             <Truck className="h-3 w-3 text-orange-700" />
//                             Delivery
//                           </span>
//                         ) : (
//                           <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-emerald-900">
//                             <ShoppingBag className="h-3 w-3 text-emerald-700" />
//                             Takeaway
//                           </span>
//                         )}

//                         {order.source_channel && (
//                           <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
//                             {order.source_channel.replace(/_/g, ' ')}
//                           </span>
//                         )}

//                         {order.delivery_distance_km !== null && (
//                           <span className="inline-flex items-center gap-1 rounded-lg bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-800">
//                             <MapPin className="h-3 w-3" />
//                             {order.delivery_distance_km} km
//                           </span>
//                         )}
//                       </div>

//                       <div className="mt-1 text-[11px] text-slate-400">
//                         {new Date(order.created_at).toLocaleTimeString('en-IN', {
//                           hour: '2-digit',
//                           minute: '2-digit',
//                         })}
//                       </div>
//                     </div>

//                     <span
//                       className={`rounded-full border px-3 py-1 text-[11px] font-extrabold uppercase ${flow.badge}`}
//                     >
//                       {isIncoming ? 'NEW • PENDING' : order.status.replace(/_/g, ' ')}
//                     </span>
//                   </div>

//                   {/* Customer Info & In-App Call */}
//                   <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {order.customer_name ||
//                           (order.table_number ? `Table #${order.table_number} Guest` : 'Guest Customer')}
//                       </div>
//                       <div className="text-[11px] font-medium text-emerald-700">
//                         In-App Voice Protected (No Number Shared)
//                       </div>
//                       {order.delivery_address && (
//                         <div className="mt-0.5 text-[11px] text-slate-600">
//                           {order.delivery_address}
//                         </div>
//                       )}
//                     </div>

//                     {!isTerminal ? (
//                       <button
//                         type="button"
//                         onClick={() => {
//                           setIncomingOffer(null);
//                           setIsOutgoingCall(true);
//                           setCallingOrder(order);
//                         }}
//                         className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700"
//                       >
//                         <PhoneCall className="h-3.5 w-3.5" />
//                         In-App Voice Call
//                       </button>
//                     ) : (
//                       <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
//                         Order Closed
//                       </span>
//                     )}
//                   </div>

//                   {/* Items List */}
//                   <div className="space-y-1.5">
//                     {(order.order_items ?? []).map((it) => (
//                       <div
//                         key={it.id}
//                         className="flex items-center justify-between text-xs text-slate-800"
//                       >
//                         <div>
//                           <span className="font-extrabold text-orange-600">{it.quantity}×</span>{' '}
//                           <span className="font-semibold">{it.item_name}</span>
//                           {it.variant_name && (
//                             <span className="text-slate-500"> ({it.variant_name})</span>
//                           )}
//                         </div>
//                         <span className="font-bold">₹{Number(it.total_price).toFixed(0)}</span>
//                       </div>
//                     ))}
//                   </div>

//                   {/* Discounts & Total */}
//                   <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
//                     <div className="flex flex-wrap gap-1.5">
//                       {Number(order.coupon_discount) > 0 && (
//                         <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
//                           Coupon {order.coupon_code}: -₹{order.coupon_discount}
//                         </span>
//                       )}
//                       {Number(order.wallet_discount) > 0 && (
//                         <span className="rounded bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700">
//                           Wallet: -₹{order.wallet_discount}
//                         </span>
//                       )}
//                       <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-600">
//                         {order.payment_method} ({order.payment_status})
//                       </span>
//                     </div>

//                     <div className="text-base font-extrabold text-slate-900">
//                       ₹{Number(order.total_amount).toFixed(2)}
//                     </div>
//                   </div>

//                   {/* Estimated Delivery / Ready Time Selector */}
//                   {!isTerminal && (
//                     <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-100 bg-orange-50/60 px-3 py-2 text-xs">
//                       <span className="inline-flex items-center gap-1.5 font-bold text-orange-950">
//                         <Clock className="h-3.5 w-3.5 text-orange-600" />
//                         Approx. {order.order_type === 'delivery' ? 'Delivery' : 'Ready'} Time:
//                       </span>
//                       <div className="flex gap-1.5">
//                         {[20, 30, 45, 60].map((mins) => (
//                           <button
//                             key={mins}
//                             type="button"
//                             onClick={() => handleUpdateEta(order.id, mins)}
//                             className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
//                               currentEta === mins
//                                 ? 'bg-orange-600 text-white'
//                                 : 'border border-orange-200 bg-white text-orange-900 hover:bg-orange-100'
//                             }`}
//                           >
//                             {mins} min
//                           </button>
//                         ))}
//                       </div>
//                     </div>
//                   )}

//                   {/* Assign Delivery Rider (Shown on Delivery & Takeaway orders) */}
//                   {(order.order_type === 'delivery' || order.order_type === 'takeaway') && (
//                     <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3">
//                       <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-800">
//                         <span className="inline-flex items-center gap-1.5">
//                           <Bike className="h-3.5 w-3.5 text-orange-600" />
//                           {order.assigned_rider_name
//                             ? `Assigned Rider: ${order.assigned_rider_name}`
//                             : 'Assign Delivery Rider'}
//                         </span>
//                         {riderSavedNoticeId === order.id && (
//                           <span className="text-emerald-700">✓ Rider Saved</span>
//                         )}
//                       </div>

//                       {!isTerminal ? (
//                         <div className="flex flex-wrap gap-2">
//                           <input
//                             type="text"
//                             value={draft.name}
//                             onChange={(e) =>
//                               setRiderDrafts((prev) => ({
//                                 ...prev,
//                                 [order.id]: { ...draft, name: e.target.value },
//                               }))
//                             }
//                             placeholder="Rider Name"
//                             className="min-w-[120px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                           />
//                           <input
//                             type="tel"
//                             value={draft.phone}
//                             onChange={(e) =>
//                               setRiderDrafts((prev) => ({
//                                 ...prev,
//                                 [order.id]: { ...draft, phone: e.target.value },
//                               }))
//                             }
//                             placeholder="Rider Mobile / ID"
//                             className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                           />
//                           <button
//                             type="button"
//                             disabled={savingRiderId === order.id}
//                             onClick={() => handleSaveRider(order.id)}
//                             className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
//                           >
//                             {savingRiderId === order.id ? '...' : 'Assign'}
//                           </button>
//                         </div>
//                       ) : (
//                         <div className="text-xs text-slate-600">
//                           {order.assigned_rider_name
//                             ? `${order.assigned_rider_name}${order.assigned_rider_phone ? ` (${order.assigned_rider_phone})` : ''}`
//                             : 'No rider assigned'}
//                         </div>
//                       )}
//                     </div>
//                   )}
//                 </div>

//                 {/* Action Footer */}
//                 <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
//                   <div className="flex items-center gap-1.5">
//                     <button
//                       type="button"
//                       onClick={() => openPrintPreview(order, 'kot')}
//                       className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                     >
//                       <Printer className="h-3.5 w-3.5 text-orange-600" />
//                       KOT {order.kot_printed_count > 0 ? `(${order.kot_printed_count})` : ''}
//                     </button>
//                     <button
//                       type="button"
//                       onClick={() => openPrintPreview(order, 'bill')}
//                       className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                     >
//                       <Printer className="h-3.5 w-3.5 text-slate-600" />
//                       GST Bill
//                     </button>
//                   </div>

//                   {!isTerminal && (
//                     <div className="flex items-center gap-2">
//                       {order.status === 'pending' && (
//                         <button
//                           type="button"
//                           onClick={() => handleAdvanceStatus(order, 'cancelled')}
//                           className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
//                         >
//                           Reject
//                         </button>
//                       )}
//                       <button
//                         type="button"
//                         onClick={() => handleAdvanceStatus(order)}
//                         className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-orange-700"
//                       >
//                         <CheckCircle2 className="h-3.5 w-3.5" />
//                         {order.status === 'ready' && order.order_type !== 'delivery'
//                           ? 'Complete Order'
//                           : flow.label}
//                       </button>
//                     </div>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>
//       )}

//       {/* Messenger-Style In-App Voice Call Modal */}
//       {callingOrder && (
//         <InAppVoiceCallModal
//           isOpen={Boolean(callingOrder)}
//           onClose={() => {
//             setCallingOrder(null);
//             setIncomingOffer(null);
//           }}
//           orderId={callingOrder.id}
//           orderNumber={callingOrder.order_number || callingOrder.id.slice(0, 8).toUpperCase()}
//           orderStatus={callingOrder.status}
//           localRole="restaurant"
//           localDisplayName={activeOrg?.brand_name ?? 'Restaurant'}
//           remoteDisplayName={callingOrder.customer_name || 'Customer'}
//           autoStartOutgoing={isOutgoingCall}
//           initialIncomingOffer={incomingOffer}
//         />
//       )}

//       <ThermalReceiptPrintModal
//         isOpen={Boolean(printOrder)}
//         onClose={() => setPrintOrder(null)}
//         mode={printMode}
//         order={printOrder}
//         brandName={activeOrg?.brand_name ?? 'Restaurant'}
//         outletName={activeOutlet?.name ?? ''}
//         address={activeOutlet?.address}
//         city={activeOutlet?.city}
//         phone={activeOutlet?.phone}
//         gstin={activeOutlet?.gstin}
//         fssaiNumber={activeOutlet?.fssai_number}
//       />
//     </div>
//   );
// };


/////////////////////////////////////////////
/////////////////////////////////////////
// import React, { useCallback, useEffect, useRef, useState } from 'react';
// import {
//   Bell,
//   Volume2,
//   VolumeX,
//   PhoneCall,
//   MapPin,
//   Printer,
//   Bike,
//   CheckCircle2,
//   Clock,
//   Utensils,
//   Truck,
//   ShoppingBag,
//   RefreshCw,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import {
//   ThermalReceiptPrintModal,
//   type PrintableOrderData,
//   type ReceiptLineItem,
// } from '@/components/ThermalReceiptPrintModal';
// import { InAppVoiceCallModal } from '@/components/InAppVoiceCallModal';

// interface OrderItemRow {
//   id: string;
//   order_id: string;
//   item_name: string;
//   variant_name: string | null;
//   addons: { name: string; price: number }[];
//   unit_price: number;
//   quantity: number;
//   total_price: number;
// }

// interface LiveOrderRow {
//   id: string;
//   organization_id: string;
//   outlet_id: string;
//   order_number: string;
//   order_type: 'dine_in' | 'takeaway' | 'delivery' | string;
//   status: string;
//   customer_name: string | null;
//   customer_phone: string | null;
//   delivery_address: string | null;
//   delivery_distance_km: number | null;
//   table_number: string | null;
//   coupon_code: string | null;
//   coupon_discount: number;
//   wallet_discount: number;
//   delivery_fee: number;
//   tax_amount: number;
//   subtotal: number;
//   total_amount: number;
//   payment_method: string;
//   payment_status: string;
//   assigned_rider_name: string | null;
//   assigned_rider_phone: string | null;
//   estimated_minutes: number | null;
//   kot_printed_count: number;
//   created_at: string;
//   order_items?: OrderItemRow[];
// }

// function playNewOrderChime() {
//   try {
//     const AudioCtx =
//       window.AudioContext ||
//       (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
//     const ctx = new AudioCtx();
//     const osc = ctx.createOscillator();
//     const gain = ctx.createGain();
//     osc.type = 'sine';
//     osc.frequency.setValueAtTime(660, ctx.currentTime);
//     osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
//     gain.gain.setValueAtTime(0.18, ctx.currentTime);
//     gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
//     osc.connect(gain);
//     gain.connect(ctx.destination);
//     osc.start();
//     osc.stop(ctx.currentTime + 0.46);
//   } catch {
//     // Browser autoplay policy ignored
//   }
// }

// const STATUS_FLOW: Record<string, { next: string; label: string; badge: string }> = {
//   pending: {
//     next: 'accepted',
//     label: 'Accept Order',
//     badge: 'bg-amber-100 text-amber-800 border-amber-300',
//   },
//   accepted: {
//     next: 'preparing',
//     label: 'Start Preparing',
//     badge: 'bg-blue-100 text-blue-800 border-blue-300',
//   },
//   preparing: {
//     next: 'ready',
//     label: 'Mark Food Ready',
//     badge: 'bg-indigo-100 text-indigo-800 border-indigo-300',
//   },
//   ready: {
//     next: 'out_for_delivery',
//     label: 'Dispatch / Handover',
//     badge: 'bg-purple-100 text-purple-800 border-purple-300',
//   },
//   out_for_delivery: {
//     next: 'completed',
//     label: 'Mark Delivered / Complete',
//     badge: 'bg-cyan-100 text-cyan-800 border-cyan-300',
//   },
//   completed: {
//     next: 'completed',
//     label: 'Completed',
//     badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
//   },
//   cancelled: {
//     next: 'cancelled',
//     label: 'Cancelled',
//     badge: 'bg-red-100 text-red-800 border-red-300',
//   },
// };

// export const LiveOrdersPage: React.FC = () => {
//   const { activeOrg, activeOutlet } = useTenant();

//   const [orders, setOrders] = useState<LiveOrderRow[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [statusFilter, setStatusFilter] = useState<string>('active');
//   const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
//   const soundEnabledRef = useRef(soundEnabled);
//   soundEnabledRef.current = soundEnabled;

//   const [riderDrafts, setRiderDrafts] = useState<
//     Record<string, { name: string; phone: string }>
//   >({});
//   const [etaDrafts, setEtaDrafts] = useState<Record<string, number>>({});
//   const [savingRiderId, setSavingRiderId] = useState<string | null>(null);

//   // Outgoing & Incoming Messenger-Style WebRTC In-App Call State
//   const [callingOrder, setCallingOrder] = useState<LiveOrderRow | null>(null);
//   const [incomingOffer, setIncomingOffer] = useState<RTCSessionDescriptionInit | null>(null);
//   const [isOutgoingCall, setIsOutgoingCall] = useState<boolean>(true);

//   const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
//   const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

//   const fetchOrders = useCallback(async () => {
//     if (!activeOutlet?.id) return;
//     setLoading(true);

//     const { data, error } = await supabase
//       .from('orders')
//       .select('*, order_items(*)')
//       .eq('outlet_id', activeOutlet.id)
//       .order('created_at', { ascending: false })
//       .limit(100);

//     if (!error && data) {
//       const typed = data as LiveOrderRow[];
//       setOrders(typed);

//       const drafts: Record<string, { name: string; phone: string }> = {};
//       const etas: Record<string, number> = {};
//       typed.forEach((o) => {
//         drafts[o.id] = {
//           name: o.assigned_rider_name ?? '',
//           phone: o.assigned_rider_phone ?? '',
//         };
//         etas[o.id] = Number(o.estimated_minutes) || 35;
//       });
//       setRiderDrafts(drafts);
//       setEtaDrafts(etas);
//     }
//     setLoading(false);
//   }, [activeOutlet?.id]);

//   useEffect(() => {
//     fetchOrders();
//   }, [fetchOrders]);

//   useEffect(() => {
//     if (!activeOutlet?.id) return;

//     const channel = supabase
//       .channel(`live-orders-${activeOutlet.id}`)
//       .on(
//         'postgres_changes',
//         {
//           event: '*',
//           schema: 'public',
//           table: 'orders',
//           filter: `outlet_id=eq.${activeOutlet.id}`,
//         },
//         (payload) => {
//           if (payload.eventType === 'INSERT' && soundEnabledRef.current) {
//             playNewOrderChime();
//           }
//           fetchOrders();
//         }
//       )
//       .subscribe();

//     return () => {
//       supabase.removeChannel(channel);
//     };
//   }, [activeOutlet?.id, fetchOrders]);

//   // Listen for incoming calls from customers on all active (non-completed) orders
//   const activeOrderIdsKey = orders
//     .filter((o) => !['completed', 'cancelled'].includes(o.status))
//     .map((o) => o.id)
//     .join(',');

//   useEffect(() => {
//     if (!activeOrderIdsKey || callingOrder) return;
//     const activeOrdersList = orders.filter(
//       (o) => !['completed', 'cancelled'].includes(o.status)
//     );

//     const channels = activeOrdersList.map((ord) => {
//       const ch = supabase.channel(`order-voice-call-${ord.id}`, {
//         config: { broadcast: { self: false } },
//       });
//       ch.on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
//         if (payload?.kind === 'offer' && payload?.from === 'customer' && payload?.sdp) {
//           setIncomingOffer(payload.sdp);
//           setIsOutgoingCall(false);
//           setCallingOrder(ord);
//         }
//       }).subscribe();
//       return ch;
//     });

//     return () => {
//       channels.forEach((ch) => supabase.removeChannel(ch));
//     };
//   }, [activeOrderIdsKey, callingOrder, orders]);

//   const handleUpdateEta = async (orderId: string, minutes: number) => {
//     setEtaDrafts((prev) => ({ ...prev, [orderId]: minutes }));
//     setOrders((prev) =>
//       prev.map((o) => (o.id === orderId ? { ...o, estimated_minutes: minutes } : o))
//     );
//     await supabase
//       .from('orders')
//       .update({ estimated_minutes: minutes })
//       .eq('id', orderId);
//   };

//   const handleAdvanceStatus = async (order: LiveOrderRow, explicitNext?: string) => {
//     const nextStatus =
//       explicitNext ??
//       (order.status === 'ready' && order.order_type !== 'delivery'
//         ? 'completed'
//         : STATUS_FLOW[order.status]?.next ?? 'completed');

//     const chosenEta = etaDrafts[order.id] ?? Number(order.estimated_minutes) ?? 35;

//     const updates: Record<string, unknown> = {
//       status: nextStatus,
//       estimated_minutes: chosenEta,
//       updated_at: new Date().toISOString(),
//     };
//     if (nextStatus === 'accepted') {
//       updates.accepted_at = new Date().toISOString();
//     }
//     if (nextStatus === 'completed') {
//       updates.payment_status = 'paid';
//     }

//     setOrders((prev) =>
//       prev.map((o) =>
//         o.id === order.id
//           ? {
//               ...o,
//               status: nextStatus,
//               estimated_minutes: chosenEta,
//               payment_status: nextStatus === 'completed' ? 'paid' : o.payment_status,
//             }
//           : o
//       )
//     );

//     await supabase.from('orders').update(updates).eq('id', order.id);
//   };

//   const handleSaveRider = async (orderId: string) => {
//     const draft = riderDrafts[orderId];
//     if (!draft) return;
//     setSavingRiderId(orderId);

//     await supabase
//       .from('orders')
//       .update({
//         assigned_rider_name: draft.name.trim() || null,
//         assigned_rider_phone: draft.phone.trim() || null,
//       })
//       .eq('id', orderId);

//     setSavingRiderId(null);
//     await fetchOrders();
//   };

//   const openPrintPreview = async (order: LiveOrderRow, mode: 'kot' | 'bill') => {
//     const mappedItems: ReceiptLineItem[] = (order.order_items ?? []).map((it) => ({
//       item_name: it.item_name,
//       variant_name: it.variant_name,
//       addons: Array.isArray(it.addons) ? it.addons : [],
//       unit_price: Number(it.unit_price),
//       quantity: Number(it.quantity),
//       total_price: Number(it.total_price),
//     }));

//     setPrintOrder({
//       id: order.id,
//       order_number: order.order_number || order.id.slice(0, 8).toUpperCase(),
//       order_type: order.order_type,
//       table_number: order.table_number,
//       customer_name: order.customer_name,
//       customer_phone: order.customer_phone,
//       delivery_address: order.delivery_address,
//       subtotal: Number(order.subtotal),
//       coupon_code: order.coupon_code,
//       coupon_discount: Number(order.coupon_discount || 0),
//       wallet_discount: Number(order.wallet_discount || 0),
//       delivery_fee: Number(order.delivery_fee || 0),
//       tax_amount: Number(order.tax_amount || 0),
//       total_amount: Number(order.total_amount),
//       payment_method: order.payment_method,
//       payment_status: order.payment_status,
//       created_at: order.created_at,
//       items: mappedItems,
//     });
//     setPrintMode(mode);

//     if (mode === 'kot') {
//       await supabase
//         .from('orders')
//         .update({ kot_printed_count: (order.kot_printed_count || 0) + 1 })
//         .eq('id', order.id);
//     }
//   };

//   const filteredOrders = orders.filter((o) => {
//     if (statusFilter === 'active') {
//       return !['completed', 'cancelled'].includes(o.status);
//     }
//     if (statusFilter === 'all') return true;
//     return o.status === statusFilter;
//   });

//   const pendingCount = orders.filter((o) => o.status === 'pending').length;

//   return (
//     <div className="space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-4">
//         <div>
//           <div className="flex items-center gap-2.5">
//             <h1 className="text-2xl font-bold text-slate-900">Live Orders Board</h1>
//             {pendingCount > 0 && (
//               <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-red-600 px-3 py-1 text-xs font-extrabold text-white">
//                 <Bell className="h-3.5 w-3.5" />
//                 {pendingCount} New Order(s)
//               </span>
//             )}
//           </div>
//           <p className="text-sm text-slate-500">
//             Real-time orders with delivery ETA timer, Rider assignment, and Messenger-style private in-app voice calling.
//           </p>
//         </div>

//         <div className="flex items-center gap-2">
//           <button
//             type="button"
//             onClick={() => {
//               const next = !soundEnabled;
//               setSoundEnabled(next);
//               if (next) playNewOrderChime();
//             }}
//             className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
//               soundEnabled
//                 ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                 : 'border-slate-300 bg-white text-slate-600'
//             }`}
//           >
//             {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
//             {soundEnabled ? 'Chime On' : 'Muted'}
//           </button>

//           <button
//             type="button"
//             onClick={fetchOrders}
//             className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
//           >
//             <RefreshCw className="h-3.5 w-3.5" />
//             Refresh
//           </button>
//         </div>
//       </div>

//       {/* Filter Tabs */}
//       <div className="flex flex-wrap gap-2">
//         {[
//           { id: 'active', label: 'Active Pipeline' },
//           { id: 'pending', label: 'Pending' },
//           { id: 'preparing', label: 'Preparing' },
//           { id: 'ready', label: 'Ready / Dispatch' },
//           { id: 'completed', label: 'Completed' },
//           { id: 'all', label: 'All Orders' },
//         ].map((tab) => (
//           <button
//             key={tab.id}
//             type="button"
//             onClick={() => setStatusFilter(tab.id)}
//             className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
//               statusFilter === tab.id
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             {tab.label}
//           </button>
//         ))}
//       </div>

//       {/* Orders Grid */}
//       {loading ? (
//         <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
//           Loading live orders...
//         </div>
//       ) : filteredOrders.length === 0 ? (
//         <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
//           <Clock className="mx-auto h-10 w-10 text-slate-300" />
//           <h3 className="mt-3 text-base font-bold text-slate-900">No orders in this queue</h3>
//           <p className="mt-1 text-xs text-slate-500">
//             New orders from your storefront (`/r/{activeOutlet?.slug}`) or POS appear here instantaneously.
//           </p>
//         </div>
//       ) : (
//         <div className="grid gap-4 lg:grid-cols-2">
//           {filteredOrders.map((order) => {
//             const flow = STATUS_FLOW[order.status] ?? STATUS_FLOW.pending;
//             const draft = riderDrafts[order.id] ?? { name: '', phone: '' };
//             const currentEta = etaDrafts[order.id] ?? Number(order.estimated_minutes) ?? 35;
//             const isTerminal = ['completed', 'cancelled'].includes(order.status);

//             return (
//               <div
//                 key={order.id}
//                 className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
//               >
//                 <div className="space-y-4">
//                   <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
//                     <div>
//                       <div className="flex flex-wrap items-center gap-2">
//                         <span className="font-mono text-sm font-extrabold text-slate-900">
//                           {order.order_number || order.id.slice(0, 8).toUpperCase()}
//                         </span>

//                         <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-700">
//                           {order.order_type === 'delivery' ? (
//                             <Truck className="h-3 w-3 text-orange-600" />
//                           ) : order.order_type === 'dine_in' ? (
//                             <Utensils className="h-3 w-3 text-blue-600" />
//                           ) : (
//                             <ShoppingBag className="h-3 w-3 text-emerald-600" />
//                           )}
//                           {order.order_type.replace('_', ' ')}
//                           {order.table_number ? ` #${order.table_number}` : ''}
//                         </span>

//                         {order.delivery_distance_km !== null && (
//                           <span className="inline-flex items-center gap-1 rounded-lg bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-800">
//                             <MapPin className="h-3 w-3" />
//                             {order.delivery_distance_km} km
//                           </span>
//                         )}
//                       </div>

//                       <div className="mt-1 text-[11px] text-slate-400">
//                         {new Date(order.created_at).toLocaleTimeString('en-IN', {
//                           hour: '2-digit',
//                           minute: '2-digit',
//                         })}
//                       </div>
//                     </div>

//                     <span
//                       className={`rounded-full border px-3 py-1 text-[11px] font-extrabold uppercase ${flow.badge}`}
//                     >
//                       {order.status.replace(/_/g, ' ')}
//                     </span>
//                   </div>

//                   {/* Customer Info & Messenger-style In-App Call */}
//                   <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {order.customer_name || 'Guest Customer'}
//                       </div>
//                       <div className="text-[11px] font-medium text-emerald-700">
//                         In-App Voice Protected (No Number Shared)
//                       </div>
//                       {order.delivery_address && (
//                         <div className="mt-0.5 text-[11px] text-slate-600">
//                           {order.delivery_address}
//                         </div>
//                       )}
//                     </div>

//                     {!isTerminal ? (
//                       <button
//                         type="button"
//                         onClick={() => {
//                           setIncomingOffer(null);
//                           setIsOutgoingCall(true);
//                           setCallingOrder(order);
//                         }}
//                         className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700"
//                       >
//                         <PhoneCall className="h-3.5 w-3.5" />
//                         In-App Voice Call
//                       </button>
//                     ) : (
//                       <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
//                         Call Closed (Delivered)
//                       </span>
//                     )}
//                   </div>

//                   {/* Items List */}
//                   <div className="space-y-1.5">
//                     {(order.order_items ?? []).map((it) => (
//                       <div
//                         key={it.id}
//                         className="flex items-center justify-between text-xs text-slate-800"
//                       >
//                         <div>
//                           <span className="font-extrabold text-orange-600">{it.quantity}×</span>{' '}
//                           <span className="font-semibold">{it.item_name}</span>
//                           {it.variant_name && (
//                             <span className="text-slate-500"> ({it.variant_name})</span>
//                           )}
//                         </div>
//                         <span className="font-bold">₹{Number(it.total_price).toFixed(0)}</span>
//                       </div>
//                     ))}
//                   </div>

//                   {/* Discounts & Total */}
//                   <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
//                     <div className="flex flex-wrap gap-1.5">
//                       {Number(order.coupon_discount) > 0 && (
//                         <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
//                           Coupon {order.coupon_code}: -₹{order.coupon_discount}
//                         </span>
//                       )}
//                       {Number(order.wallet_discount) > 0 && (
//                         <span className="rounded bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700">
//                           Wallet: -₹{order.wallet_discount}
//                         </span>
//                       )}
//                       <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-600">
//                         {order.payment_method} ({order.payment_status})
//                       </span>
//                     </div>

//                     <div className="text-base font-extrabold text-slate-900">
//                       ₹{Number(order.total_amount).toFixed(2)}
//                     </div>
//                   </div>

//                   {/* Estimated Delivery / Ready Time Selector */}
//                   {!isTerminal && (
//                     <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-100 bg-orange-50/60 px-3 py-2 text-xs">
//                       <span className="inline-flex items-center gap-1.5 font-bold text-orange-950">
//                         <Clock className="h-3.5 w-3.5 text-orange-600" />
//                         Approx. {order.order_type === 'delivery' ? 'Delivery' : 'Ready'} Time:
//                       </span>
//                       <div className="flex gap-1.5">
//                         {[20, 30, 45, 60].map((mins) => (
//                           <button
//                             key={mins}
//                             type="button"
//                             onClick={() => handleUpdateEta(order.id, mins)}
//                             className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
//                               currentEta === mins
//                                 ? 'bg-orange-600 text-white'
//                                 : 'border border-orange-200 bg-white text-orange-900 hover:bg-orange-100'
//                             }`}
//                           >
//                             {mins} min
//                           </button>
//                         ))}
//                       </div>
//                     </div>
//                   )}

//                   {/* Rider Assignment */}
//                   {order.order_type === 'delivery' && !isTerminal && (
//                     <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
//                       <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
//                         <Bike className="h-3.5 w-3.5 text-orange-600" />
//                         Assign Delivery Rider
//                       </div>
//                       <div className="flex flex-wrap gap-2">
//                         <input
//                           type="text"
//                           value={draft.name}
//                           onChange={(e) =>
//                             setRiderDrafts((prev) => ({
//                               ...prev,
//                               [order.id]: { ...draft, name: e.target.value },
//                             }))
//                           }
//                           placeholder="Rider Name"
//                           className="min-w-[120px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                         />
//                         <input
//                           type="tel"
//                           value={draft.phone}
//                           onChange={(e) =>
//                             setRiderDrafts((prev) => ({
//                               ...prev,
//                               [order.id]: { ...draft, phone: e.target.value },
//                             }))
//                           }
//                           placeholder="Rider ID / Mobile"
//                           className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                         />
//                         <button
//                           type="button"
//                           disabled={savingRiderId === order.id}
//                           onClick={() => handleSaveRider(order.id)}
//                           className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
//                         >
//                           {savingRiderId === order.id ? '...' : 'Assign'}
//                         </button>
//                       </div>
//                     </div>
//                   )}
//                 </div>

//                 <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
//                   <div className="flex items-center gap-1.5">
//                     <button
//                       type="button"
//                       onClick={() => openPrintPreview(order, 'kot')}
//                       className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                     >
//                       <Printer className="h-3.5 w-3.5 text-orange-600" />
//                       KOT {order.kot_printed_count > 0 ? `(${order.kot_printed_count})` : ''}
//                     </button>
//                     <button
//                       type="button"
//                       onClick={() => openPrintPreview(order, 'bill')}
//                       className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                     >
//                       <Printer className="h-3.5 w-3.5 text-slate-600" />
//                       GST Bill
//                     </button>
//                   </div>

//                   {!isTerminal && (
//                     <div className="flex items-center gap-2">
//                       {order.status === 'pending' && (
//                         <button
//                           type="button"
//                           onClick={() => handleAdvanceStatus(order, 'cancelled')}
//                           className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
//                         >
//                           Reject
//                         </button>
//                       )}
//                       <button
//                         type="button"
//                         onClick={() => handleAdvanceStatus(order)}
//                         className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-orange-700"
//                       >
//                         <CheckCircle2 className="h-3.5 w-3.5" />
//                         {order.status === 'ready' && order.order_type !== 'delivery'
//                           ? 'Complete Order'
//                           : flow.label}
//                       </button>
//                     </div>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>
//       )}

//       {/* Messenger-Style In-App Voice Call Modal */}
//       {callingOrder && (
//         <InAppVoiceCallModal
//           isOpen={Boolean(callingOrder)}
//           onClose={() => {
//             setCallingOrder(null);
//             setIncomingOffer(null);
//           }}
//           orderId={callingOrder.id}
//           orderNumber={callingOrder.order_number || callingOrder.id.slice(0, 8).toUpperCase()}
//           orderStatus={callingOrder.status}
//           localRole="restaurant"
//           localDisplayName={activeOrg?.brand_name ?? 'Restaurant'}
//           remoteDisplayName={callingOrder.customer_name || 'Customer'}
//           autoStartOutgoing={isOutgoingCall}
//           initialIncomingOffer={incomingOffer}
//         />
//       )}

//       <ThermalReceiptPrintModal
//         isOpen={Boolean(printOrder)}
//         onClose={() => setPrintOrder(null)}
//         mode={printMode}
//         order={printOrder}
//         brandName={activeOrg?.brand_name ?? 'Restaurant'}
//         outletName={activeOutlet?.name ?? ''}
//         address={activeOutlet?.address}
//         city={activeOutlet?.city}
//         phone={activeOutlet?.phone}
//         gstin={activeOutlet?.gstin}
//         fssaiNumber={activeOutlet?.fssai_number}
//       />
//     </div>
//   );
// };


/////////////////////////
// import React, { useCallback, useEffect, useRef, useState } from 'react';
// import {
//   Bell,
//   Volume2,
//   VolumeX,
//   PhoneCall,
//   MapPin,
//   Printer,
//   Bike,
//   CheckCircle2,
//   Clock,
//   Utensils,
//   Truck,
//   ShoppingBag,
//   RefreshCw,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import {
//   ThermalReceiptPrintModal,
//   type PrintableOrderData,
//   type ReceiptLineItem,
// } from '@/components/ThermalReceiptPrintModal';
// import { InAppVoiceCallModal } from '@/components/InAppVoiceCallModal';

// interface OrderItemRow {
//   id: string;
//   order_id: string;
//   item_name: string;
//   variant_name: string | null;
//   addons: { name: string; price: number }[];
//   unit_price: number;
//   quantity: number;
//   total_price: number;
// }

// interface LiveOrderRow {
//   id: string;
//   organization_id: string;
//   outlet_id: string;
//   order_number: string;
//   order_type: 'dine_in' | 'takeaway' | 'delivery' | string;
//   status: string;
//   customer_name: string | null;
//   customer_phone: string | null;
//   delivery_address: string | null;
//   delivery_distance_km: number | null;
//   table_number: string | null;
//   coupon_code: string | null;
//   coupon_discount: number;
//   wallet_discount: number;
//   delivery_fee: number;
//   tax_amount: number;
//   subtotal: number;
//   total_amount: number;
//   payment_method: string;
//   payment_status: string;
//   assigned_rider_name: string | null;
//   assigned_rider_phone: string | null;
//   estimated_minutes: number | null;
//   kot_printed_count: number;
//   created_at: string;
//   order_items?: OrderItemRow[];
// }

// function playNewOrderChime() {
//   try {
//     const AudioCtx =
//       window.AudioContext ||
//       (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
//     const ctx = new AudioCtx();
//     const osc = ctx.createOscillator();
//     const gain = ctx.createGain();
//     osc.type = 'sine';
//     osc.frequency.setValueAtTime(660, ctx.currentTime);
//     osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
//     gain.gain.setValueAtTime(0.18, ctx.currentTime);
//     gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
//     osc.connect(gain);
//     gain.connect(ctx.destination);
//     osc.start();
//     osc.stop(ctx.currentTime + 0.46);
//   } catch {
//     // Browser autoplay policy ignored
//   }
// }

// const STATUS_FLOW: Record<string, { next: string; label: string; badge: string }> = {
//   pending: {
//     next: 'accepted',
//     label: 'Accept Order',
//     badge: 'bg-amber-100 text-amber-800 border-amber-300',
//   },
//   accepted: {
//     next: 'preparing',
//     label: 'Start Preparing',
//     badge: 'bg-blue-100 text-blue-800 border-blue-300',
//   },
//   preparing: {
//     next: 'ready',
//     label: 'Mark Food Ready',
//     badge: 'bg-indigo-100 text-indigo-800 border-indigo-300',
//   },
//   ready: {
//     next: 'out_for_delivery',
//     label: 'Dispatch / Handover',
//     badge: 'bg-purple-100 text-purple-800 border-purple-300',
//   },
//   out_for_delivery: {
//     next: 'completed',
//     label: 'Mark Delivered / Complete',
//     badge: 'bg-cyan-100 text-cyan-800 border-cyan-300',
//   },
//   completed: {
//     next: 'completed',
//     label: 'Completed',
//     badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
//   },
//   cancelled: {
//     next: 'cancelled',
//     label: 'Cancelled',
//     badge: 'bg-red-100 text-red-800 border-red-300',
//   },
// };

// export const LiveOrdersPage: React.FC = () => {
//   const { activeOrg, activeOutlet } = useTenant();

//   const [orders, setOrders] = useState<LiveOrderRow[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [statusFilter, setStatusFilter] = useState<string>('active');
//   const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
//   const soundEnabledRef = useRef(soundEnabled);
//   soundEnabledRef.current = soundEnabled;

//   // Rider assignment & ETA minutes per order
//   const [riderDrafts, setRiderDrafts] = useState<
//     Record<string, { name: string; phone: string }>
//   >({});
//   const [etaDrafts, setEtaDrafts] = useState<Record<string, number>>({});
//   const [savingRiderId, setSavingRiderId] = useState<string | null>(null);

//   // Messenger-Style WebRTC In-App Call Modal
//   const [callingOrder, setCallingOrder] = useState<LiveOrderRow | null>(null);

//   // Thermal Print Modal
//   const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
//   const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

//   const fetchOrders = useCallback(async () => {
//     if (!activeOutlet?.id) return;
//     setLoading(true);

//     const { data, error } = await supabase
//       .from('orders')
//       .select('*, order_items(*)')
//       .eq('outlet_id', activeOutlet.id)
//       .order('created_at', { ascending: false })
//       .limit(100);

//     if (!error && data) {
//       const typed = data as LiveOrderRow[];
//       setOrders(typed);

//       const drafts: Record<string, { name: string; phone: string }> = {};
//       const etas: Record<string, number> = {};
//       typed.forEach((o) => {
//         drafts[o.id] = {
//           name: o.assigned_rider_name ?? '',
//           phone: o.assigned_rider_phone ?? '',
//         };
//         etas[o.id] = Number(o.estimated_minutes) || 35;
//       });
//       setRiderDrafts(drafts);
//       setEtaDrafts(etas);
//     }
//     setLoading(false);
//   }, [activeOutlet?.id]);

//   useEffect(() => {
//     fetchOrders();
//   }, [fetchOrders]);

//   useEffect(() => {
//     if (!activeOutlet?.id) return;

//     const channel = supabase
//       .channel(`live-orders-${activeOutlet.id}`)
//       .on(
//         'postgres_changes',
//         {
//           event: '*',
//           schema: 'public',
//           table: 'orders',
//           filter: `outlet_id=eq.${activeOutlet.id}`,
//         },
//         (payload) => {
//           if (payload.eventType === 'INSERT' && soundEnabledRef.current) {
//             playNewOrderChime();
//           }
//           fetchOrders();
//         }
//       )
//       .subscribe();

//     return () => {
//       supabase.removeChannel(channel);
//     };
//   }, [activeOutlet?.id, fetchOrders]);

//   const handleUpdateEta = async (orderId: string, minutes: number) => {
//     setEtaDrafts((prev) => ({ ...prev, [orderId]: minutes }));
//     setOrders((prev) =>
//       prev.map((o) => (o.id === orderId ? { ...o, estimated_minutes: minutes } : o))
//     );
//     await supabase
//       .from('orders')
//       .update({ estimated_minutes: minutes })
//       .eq('id', orderId);
//   };

//   const handleAdvanceStatus = async (order: LiveOrderRow, explicitNext?: string) => {
//     const nextStatus =
//       explicitNext ??
//       (order.status === 'ready' && order.order_type !== 'delivery'
//         ? 'completed'
//         : STATUS_FLOW[order.status]?.next ?? 'completed');

//     const chosenEta = etaDrafts[order.id] ?? Number(order.estimated_minutes) ?? 35;

//     const updates: Record<string, unknown> = {
//       status: nextStatus,
//       estimated_minutes: chosenEta,
//       updated_at: new Date().toISOString(),
//     };
//     if (nextStatus === 'accepted') {
//       updates.accepted_at = new Date().toISOString();
//     }
//     if (nextStatus === 'completed') {
//       updates.payment_status = 'paid';
//     }

//     setOrders((prev) =>
//       prev.map((o) =>
//         o.id === order.id
//           ? {
//               ...o,
//               status: nextStatus,
//               estimated_minutes: chosenEta,
//               payment_status: nextStatus === 'completed' ? 'paid' : o.payment_status,
//             }
//           : o
//       )
//     );

//     await supabase.from('orders').update(updates).eq('id', order.id);
//   };

//   const handleSaveRider = async (orderId: string) => {
//     const draft = riderDrafts[orderId];
//     if (!draft) return;
//     setSavingRiderId(orderId);

//     await supabase
//       .from('orders')
//       .update({
//         assigned_rider_name: draft.name.trim() || null,
//         assigned_rider_phone: draft.phone.trim() || null,
//       })
//       .eq('id', orderId);

//     setSavingRiderId(null);
//     await fetchOrders();
//   };

//   const openPrintPreview = async (order: LiveOrderRow, mode: 'kot' | 'bill') => {
//     const mappedItems: ReceiptLineItem[] = (order.order_items ?? []).map((it) => ({
//       item_name: it.item_name,
//       variant_name: it.variant_name,
//       addons: Array.isArray(it.addons) ? it.addons : [],
//       unit_price: Number(it.unit_price),
//       quantity: Number(it.quantity),
//       total_price: Number(it.total_price),
//     }));

//     setPrintOrder({
//       id: order.id,
//       order_number: order.order_number || order.id.slice(0, 8).toUpperCase(),
//       order_type: order.order_type,
//       table_number: order.table_number,
//       customer_name: order.customer_name,
//       customer_phone: order.customer_phone,
//       delivery_address: order.delivery_address,
//       subtotal: Number(order.subtotal),
//       coupon_code: order.coupon_code,
//       coupon_discount: Number(order.coupon_discount || 0),
//       wallet_discount: Number(order.wallet_discount || 0),
//       delivery_fee: Number(order.delivery_fee || 0),
//       tax_amount: Number(order.tax_amount || 0),
//       total_amount: Number(order.total_amount),
//       payment_method: order.payment_method,
//       payment_status: order.payment_status,
//       created_at: order.created_at,
//       items: mappedItems,
//     });
//     setPrintMode(mode);

//     if (mode === 'kot') {
//       await supabase
//         .from('orders')
//         .update({ kot_printed_count: (order.kot_printed_count || 0) + 1 })
//         .eq('id', order.id);
//     }
//   };

//   const filteredOrders = orders.filter((o) => {
//     if (statusFilter === 'active') {
//       return !['completed', 'cancelled'].includes(o.status);
//     }
//     if (statusFilter === 'all') return true;
//     return o.status === statusFilter;
//   });

//   const pendingCount = orders.filter((o) => o.status === 'pending').length;

//   return (
//     <div className="space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-4">
//         <div>
//           <div className="flex items-center gap-2.5">
//             <h1 className="text-2xl font-bold text-slate-900">Live Orders Board</h1>
//             {pendingCount > 0 && (
//               <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-red-600 px-3 py-1 text-xs font-extrabold text-white">
//                 <Bell className="h-3.5 w-3.5" />
//                 {pendingCount} New Order(s)
//               </span>
//             )}
//           </div>
//           <p className="text-sm text-slate-500">
//             Real-time orders with delivery ETA timer, Rider assignment, and Messenger-style private in-app voice calling.
//           </p>
//         </div>

//         <div className="flex items-center gap-2">
//           <button
//             type="button"
//             onClick={() => {
//               const next = !soundEnabled;
//               setSoundEnabled(next);
//               if (next) playNewOrderChime();
//             }}
//             className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
//               soundEnabled
//                 ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                 : 'border-slate-300 bg-white text-slate-600'
//             }`}
//           >
//             {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
//             {soundEnabled ? 'Chime On' : 'Muted'}
//           </button>

//           <button
//             type="button"
//             onClick={fetchOrders}
//             className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
//           >
//             <RefreshCw className="h-3.5 w-3.5" />
//             Refresh
//           </button>
//         </div>
//       </div>

//       {/* Filter Tabs */}
//       <div className="flex flex-wrap gap-2">
//         {[
//           { id: 'active', label: 'Active Pipeline' },
//           { id: 'pending', label: 'Pending' },
//           { id: 'preparing', label: 'Preparing' },
//           { id: 'ready', label: 'Ready / Dispatch' },
//           { id: 'completed', label: 'Completed' },
//           { id: 'all', label: 'All Orders' },
//         ].map((tab) => (
//           <button
//             key={tab.id}
//             type="button"
//             onClick={() => setStatusFilter(tab.id)}
//             className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
//               statusFilter === tab.id
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             {tab.label}
//           </button>
//         ))}
//       </div>

//       {/* Orders Grid */}
//       {loading ? (
//         <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
//           Loading live orders...
//         </div>
//       ) : filteredOrders.length === 0 ? (
//         <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
//           <Clock className="mx-auto h-10 w-10 text-slate-300" />
//           <h3 className="mt-3 text-base font-bold text-slate-900">No orders in this queue</h3>
//           <p className="mt-1 text-xs text-slate-500">
//             New orders from your storefront (`/r/{activeOutlet?.slug}`) or POS appear here instantaneously.
//           </p>
//         </div>
//       ) : (
//         <div className="grid gap-4 lg:grid-cols-2">
//           {filteredOrders.map((order) => {
//             const flow = STATUS_FLOW[order.status] ?? STATUS_FLOW.pending;
//             const draft = riderDrafts[order.id] ?? { name: '', phone: '' };
//             const currentEta = etaDrafts[order.id] ?? Number(order.estimated_minutes) ?? 35;
//             const isTerminal = ['completed', 'cancelled'].includes(order.status);

//             return (
//               <div
//                 key={order.id}
//                 className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
//               >
//                 <div className="space-y-4">
//                   {/* Top Strip */}
//                   <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
//                     <div>
//                       <div className="flex flex-wrap items-center gap-2">
//                         <span className="font-mono text-sm font-extrabold text-slate-900">
//                           {order.order_number || order.id.slice(0, 8).toUpperCase()}
//                         </span>

//                         <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-700">
//                           {order.order_type === 'delivery' ? (
//                             <Truck className="h-3 w-3 text-orange-600" />
//                           ) : order.order_type === 'dine_in' ? (
//                             <Utensils className="h-3 w-3 text-blue-600" />
//                           ) : (
//                             <ShoppingBag className="h-3 w-3 text-emerald-600" />
//                           )}
//                           {order.order_type.replace('_', ' ')}
//                           {order.table_number ? ` #${order.table_number}` : ''}
//                         </span>

//                         {order.delivery_distance_km !== null && (
//                           <span className="inline-flex items-center gap-1 rounded-lg bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-800">
//                             <MapPin className="h-3 w-3" />
//                             {order.delivery_distance_km} km
//                           </span>
//                         )}
//                       </div>

//                       <div className="mt-1 text-[11px] text-slate-400">
//                         {new Date(order.created_at).toLocaleTimeString('en-IN', {
//                           hour: '2-digit',
//                           minute: '2-digit',
//                         })}
//                       </div>
//                     </div>

//                     <span
//                       className={`rounded-full border px-3 py-1 text-[11px] font-extrabold uppercase ${flow.badge}`}
//                     >
//                       {order.status.replace(/_/g, ' ')}
//                     </span>
//                   </div>

//                   {/* Customer Info & Messenger-style In-App Call (Zero Phone Number Shown) */}
//                   <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {order.customer_name || 'Guest Customer'}
//                       </div>
//                       <div className="text-[11px] font-medium text-emerald-700">
//                         In-App Voice Protected (No Number Shared)
//                       </div>
//                       {order.delivery_address && (
//                         <div className="mt-0.5 text-[11px] text-slate-600">
//                           {order.delivery_address}
//                         </div>
//                       )}
//                     </div>

//                     {!isTerminal ? (
//                       <button
//                         type="button"
//                         onClick={() => setCallingOrder(order)}
//                         className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700"
//                       >
//                         <PhoneCall className="h-3.5 w-3.5" />
//                         In-App Voice Call
//                       </button>
//                     ) : (
//                       <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
//                         Call Closed (Delivered)
//                       </span>
//                     )}
//                   </div>

//                   {/* Items List */}
//                   <div className="space-y-1.5">
//                     {(order.order_items ?? []).map((it) => (
//                       <div
//                         key={it.id}
//                         className="flex items-center justify-between text-xs text-slate-800"
//                       >
//                         <div>
//                           <span className="font-extrabold text-orange-600">{it.quantity}×</span>{' '}
//                           <span className="font-semibold">{it.item_name}</span>
//                           {it.variant_name && (
//                             <span className="text-slate-500"> ({it.variant_name})</span>
//                           )}
//                         </div>
//                         <span className="font-bold">₹{Number(it.total_price).toFixed(0)}</span>
//                       </div>
//                     ))}
//                   </div>

//                   {/* Discounts & Total Breakdown */}
//                   <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
//                     <div className="flex flex-wrap gap-1.5">
//                       {Number(order.coupon_discount) > 0 && (
//                         <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
//                           Coupon {order.coupon_code}: -₹{order.coupon_discount}
//                         </span>
//                       )}
//                       {Number(order.wallet_discount) > 0 && (
//                         <span className="rounded bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700">
//                           Wallet: -₹{order.wallet_discount}
//                         </span>
//                       )}
//                       <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-600">
//                         {order.payment_method} ({order.payment_status})
//                       </span>
//                     </div>

//                     <div className="text-base font-extrabold text-slate-900">
//                       ₹{Number(order.total_amount).toFixed(2)}
//                     </div>
//                   </div>

//                   {/* Estimated Delivery / Ready Time Selector (20 / 30 / 45 / 60 mins) */}
//                   {!isTerminal && (
//                     <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-100 bg-orange-50/60 px-3 py-2 text-xs">
//                       <span className="inline-flex items-center gap-1.5 font-bold text-orange-950">
//                         <Clock className="h-3.5 w-3.5 text-orange-600" />
//                         Approx. {order.order_type === 'delivery' ? 'Delivery' : 'Ready'} Time:
//                       </span>
//                       <div className="flex gap-1.5">
//                         {[20, 30, 45, 60].map((mins) => (
//                           <button
//                             key={mins}
//                             type="button"
//                             onClick={() => handleUpdateEta(order.id, mins)}
//                             className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
//                               currentEta === mins
//                                 ? 'bg-orange-600 text-white'
//                                 : 'border border-orange-200 bg-white text-orange-900 hover:bg-orange-100'
//                             }`}
//                           >
//                             {mins} min
//                           </button>
//                         ))}
//                       </div>
//                     </div>
//                   )}

//                   {/* Rider Assignment (Delivery Orders) */}
//                   {order.order_type === 'delivery' && !isTerminal && (
//                     <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
//                       <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
//                         <Bike className="h-3.5 w-3.5 text-orange-600" />
//                         Assign Delivery Rider
//                       </div>
//                       <div className="flex flex-wrap gap-2">
//                         <input
//                           type="text"
//                           value={draft.name}
//                           onChange={(e) =>
//                             setRiderDrafts((prev) => ({
//                               ...prev,
//                               [order.id]: { ...draft, name: e.target.value },
//                             }))
//                           }
//                           placeholder="Rider Name"
//                           className="min-w-[120px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                         />
//                         <input
//                           type="tel"
//                           value={draft.phone}
//                           onChange={(e) =>
//                             setRiderDrafts((prev) => ({
//                               ...prev,
//                               [order.id]: { ...draft, phone: e.target.value },
//                             }))
//                           }
//                           placeholder="Rider ID / Mobile"
//                           className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                         />
//                         <button
//                           type="button"
//                           disabled={savingRiderId === order.id}
//                           onClick={() => handleSaveRider(order.id)}
//                           className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
//                         >
//                           {savingRiderId === order.id ? '...' : 'Assign'}
//                         </button>
//                       </div>
//                     </div>
//                   )}
//                 </div>

//                 {/* Action Footer */}
//                 <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
//                   <div className="flex items-center gap-1.5">
//                     <button
//                       type="button"
//                       onClick={() => openPrintPreview(order, 'kot')}
//                       className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                     >
//                       <Printer className="h-3.5 w-3.5 text-orange-600" />
//                       KOT {order.kot_printed_count > 0 ? `(${order.kot_printed_count})` : ''}
//                     </button>
//                     <button
//                       type="button"
//                       onClick={() => openPrintPreview(order, 'bill')}
//                       className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                     >
//                       <Printer className="h-3.5 w-3.5 text-slate-600" />
//                       GST Bill
//                     </button>
//                   </div>

//                   {!isTerminal && (
//                     <div className="flex items-center gap-2">
//                       {order.status === 'pending' && (
//                         <button
//                           type="button"
//                           onClick={() => handleAdvanceStatus(order, 'cancelled')}
//                           className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
//                         >
//                           Reject
//                         </button>
//                       )}
//                       <button
//                         type="button"
//                         onClick={() => handleAdvanceStatus(order)}
//                         className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-orange-700"
//                       >
//                         <CheckCircle2 className="h-3.5 w-3.5" />
//                         {order.status === 'ready' && order.order_type !== 'delivery'
//                           ? 'Complete Order'
//                           : flow.label}
//                       </button>
//                     </div>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>
//       )}

//       {/* Messenger-Style In-App Voice Call Modal */}
//       {callingOrder && (
//         <InAppVoiceCallModal
//           isOpen={Boolean(callingOrder)}
//           onClose={() => setCallingOrder(null)}
//           orderId={callingOrder.id}
//           orderNumber={callingOrder.order_number || callingOrder.id.slice(0, 8).toUpperCase()}
//           orderStatus={callingOrder.status}
//           localRole="restaurant"
//           localDisplayName={activeOrg?.brand_name ?? 'Restaurant'}
//           remoteDisplayName={callingOrder.customer_name || 'Customer'}
//           autoStartOutgoing
//         />
//       )}

//       {/* 80mm / 58mm Thermal KOT & GST Bill Print Modal */}
//       <ThermalReceiptPrintModal
//         isOpen={Boolean(printOrder)}
//         onClose={() => setPrintOrder(null)}
//         mode={printMode}
//         order={printOrder}
//         brandName={activeOrg?.brand_name ?? 'Restaurant'}
//         outletName={activeOutlet?.name ?? ''}
//         address={activeOutlet?.address}
//         city={activeOutlet?.city}
//         phone={activeOutlet?.phone}
//         gstin={activeOutlet?.gstin}
//         fssaiNumber={activeOutlet?.fssai_number}
//       />
//     </div>
//   );
// };

//////////////////////////////
// import React, { useCallback, useEffect, useRef, useState } from 'react';
// import {
//   Bell,
//   Volume2,
//   VolumeX,
//   PhoneCall,
//   MapPin,
//   Printer,
//   Bike,
//   CheckCircle2,
//   Clock,
//   Utensils,
//   Truck,
//   ShoppingBag,
//   X,
//   RefreshCw,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import {
//   ThermalReceiptPrintModal,
//   type PrintableOrderData,
//   type ReceiptLineItem,
// } from '@/components/ThermalReceiptPrintModal';

// interface OrderItemRow {
//   id: string;
//   order_id: string;
//   item_name: string;
//   variant_name: string | null;
//   addons: { name: string; price: number }[];
//   unit_price: number;
//   quantity: number;
//   total_price: number;
// }

// interface LiveOrderRow {
//   id: string;
//   organization_id: string;
//   outlet_id: string;
//   order_number: string;
//   order_type: 'dine_in' | 'takeaway' | 'delivery' | string;
//   status: string;
//   customer_name: string | null;
//   customer_phone: string | null;
//   delivery_address: string | null;
//   delivery_distance_km: number | null;
//   table_number: string | null;
//   coupon_code: string | null;
//   coupon_discount: number;
//   wallet_discount: number;
//   delivery_fee: number;
//   tax_amount: number;
//   subtotal: number;
//   total_amount: number;
//   payment_method: string;
//   payment_status: string;
//   assigned_rider_name: string | null;
//   assigned_rider_phone: string | null;
//   kot_printed_count: number;
//   created_at: string;
//   order_items?: OrderItemRow[];
// }

// function maskPhone(raw?: string | null): string {
//   if (!raw) return 'Walk-in Guest';
//   const digits = raw.replace(/\D/g, '');
//   if (digits.length < 6) return raw;
//   return `+91 ${digits.slice(0, 2)}****${digits.slice(-4)}`;
// }

// function playNewOrderChime() {
//   try {
//     const AudioCtx =
//       window.AudioContext ||
//       (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
//     const ctx = new AudioCtx();
//     const osc = ctx.createOscillator();
//     const gain = ctx.createGain();
//     osc.type = 'sine';
//     osc.frequency.setValueAtTime(660, ctx.currentTime);
//     osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
//     gain.gain.setValueAtTime(0.18, ctx.currentTime);
//     gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
//     osc.connect(gain);
//     gain.connect(ctx.destination);
//     osc.start();
//     osc.stop(ctx.currentTime + 0.46);
//   } catch {
//     // Browser autoplay policy ignored
//   }
// }

// const STATUS_FLOW: Record<string, { next: string; label: string; badge: string }> = {
//   pending: {
//     next: 'accepted',
//     label: 'Accept Order',
//     badge: 'bg-amber-100 text-amber-800 border-amber-300',
//   },
//   accepted: {
//     next: 'preparing',
//     label: 'Start Preparing',
//     badge: 'bg-blue-100 text-blue-800 border-blue-300',
//   },
//   preparing: {
//     next: 'ready',
//     label: 'Mark Food Ready',
//     badge: 'bg-indigo-100 text-indigo-800 border-indigo-300',
//   },
//   ready: {
//     next: 'out_for_delivery',
//     label: 'Dispatch / Handover',
//     badge: 'bg-purple-100 text-purple-800 border-purple-300',
//   },
//   out_for_delivery: {
//     next: 'completed',
//     label: 'Mark Delivered / Complete',
//     badge: 'bg-cyan-100 text-cyan-800 border-cyan-300',
//   },
//   completed: {
//     next: 'completed',
//     label: 'Completed',
//     badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
//   },
//   cancelled: {
//     next: 'cancelled',
//     label: 'Cancelled',
//     badge: 'bg-red-100 text-red-800 border-red-300',
//   },
// };

// export const LiveOrdersPage: React.FC = () => {
//   const { activeOrg, activeOutlet } = useTenant();

//   const [orders, setOrders] = useState<LiveOrderRow[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [statusFilter, setStatusFilter] = useState<string>('active');
//   const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
//   const soundEnabledRef = useRef(soundEnabled);
//   soundEnabledRef.current = soundEnabled;

//   // Rider assignment inputs keyed by orderId
//   const [riderDrafts, setRiderDrafts] = useState<
//     Record<string, { name: string; phone: string }>
//   >({});
//   const [savingRiderId, setSavingRiderId] = useState<string | null>(null);

//   // Masked In-App Call Modal
//   const [callingOrder, setCallingOrder] = useState<LiveOrderRow | null>(null);

//   // Thermal Print Modal
//   const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
//   const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

//   const fetchOrders = useCallback(async () => {
//     if (!activeOutlet?.id) return;
//     setLoading(true);

//     const { data, error } = await supabase
//       .from('orders')
//       .select('*, order_items(*)')
//       .eq('outlet_id', activeOutlet.id)
//       .order('created_at', { ascending: false })
//       .limit(100);

//     if (!error && data) {
//       const typed = data as LiveOrderRow[];
//       setOrders(typed);

//       const drafts: Record<string, { name: string; phone: string }> = {};
//       typed.forEach((o) => {
//         drafts[o.id] = {
//           name: o.assigned_rider_name ?? '',
//           phone: o.assigned_rider_phone ?? '',
//         };
//       });
//       setRiderDrafts(drafts);
//     }
//     setLoading(false);
//   }, [activeOutlet?.id]);

//   useEffect(() => {
//     fetchOrders();
//   }, [fetchOrders]);

//   // Supabase Realtime Subscription for instant Live Orders
//   useEffect(() => {
//     if (!activeOutlet?.id) return;

//     const channel = supabase
//       .channel(`live-orders-${activeOutlet.id}`)
//       .on(
//         'postgres_changes',
//         {
//           event: '*',
//           schema: 'public',
//           table: 'orders',
//           filter: `outlet_id=eq.${activeOutlet.id}`,
//         },
//         (payload) => {
//           if (payload.eventType === 'INSERT' && soundEnabledRef.current) {
//             playNewOrderChime();
//           }
//           fetchOrders();
//         }
//       )
//       .subscribe();

//     return () => {
//       supabase.removeChannel(channel);
//     };
//   }, [activeOutlet?.id, fetchOrders]);

//   const handleAdvanceStatus = async (order: LiveOrderRow, explicitNext?: string) => {
//     const nextStatus =
//       explicitNext ??
//       (order.status === 'ready' && order.order_type !== 'delivery'
//         ? 'completed'
//         : STATUS_FLOW[order.status]?.next ?? 'completed');

//     const updates: Record<string, unknown> = {
//       status: nextStatus,
//       updated_at: new Date().toISOString(),
//     };
//     if (nextStatus === 'completed') {
//       updates.payment_status = 'paid';
//     }

//     setOrders((prev) =>
//       prev.map((o) =>
//         o.id === order.id
//           ? {
//               ...o,
//               status: nextStatus,
//               payment_status: nextStatus === 'completed' ? 'paid' : o.payment_status,
//             }
//           : o
//       )
//     );

//     await supabase.from('orders').update(updates).eq('id', order.id);
//   };

//   const handleSaveRider = async (orderId: string) => {
//     const draft = riderDrafts[orderId];
//     if (!draft) return;
//     setSavingRiderId(orderId);

//     await supabase
//       .from('orders')
//       .update({
//         assigned_rider_name: draft.name.trim() || null,
//         assigned_rider_phone: draft.phone.trim() || null,
//       })
//       .eq('id', orderId);

//     setSavingRiderId(null);
//     await fetchOrders();
//   };

//   const openPrintPreview = async (order: LiveOrderRow, mode: 'kot' | 'bill') => {
//     const mappedItems: ReceiptLineItem[] = (order.order_items ?? []).map((it) => ({
//       item_name: it.item_name,
//       variant_name: it.variant_name,
//       addons: Array.isArray(it.addons) ? it.addons : [],
//       unit_price: Number(it.unit_price),
//       quantity: Number(it.quantity),
//       total_price: Number(it.total_price),
//     }));

//     setPrintOrder({
//       id: order.id,
//       order_number: order.order_number || order.id.slice(0, 8).toUpperCase(),
//       order_type: order.order_type,
//       table_number: order.table_number,
//       customer_name: order.customer_name,
//       customer_phone: order.customer_phone,
//       delivery_address: order.delivery_address,
//       subtotal: Number(order.subtotal),
//       coupon_code: order.coupon_code,
//       coupon_discount: Number(order.coupon_discount || 0),
//       wallet_discount: Number(order.wallet_discount || 0),
//       delivery_fee: Number(order.delivery_fee || 0),
//       tax_amount: Number(order.tax_amount || 0),
//       total_amount: Number(order.total_amount),
//       payment_method: order.payment_method,
//       payment_status: order.payment_status,
//       created_at: order.created_at,
//       items: mappedItems,
//     });
//     setPrintMode(mode);

//     if (mode === 'kot') {
//       await supabase
//         .from('orders')
//         .update({ kot_printed_count: (order.kot_printed_count || 0) + 1 })
//         .eq('id', order.id);
//     }
//   };

//   const filteredOrders = orders.filter((o) => {
//     if (statusFilter === 'active') {
//       return !['completed', 'cancelled'].includes(o.status);
//     }
//     if (statusFilter === 'all') return true;
//     return o.status === statusFilter;
//   });

//   const pendingCount = orders.filter((o) => o.status === 'pending').length;

//   return (
//     <div className="space-y-6">
//       {/* Top Header */}
//       <div className="flex flex-wrap items-center justify-between gap-4">
//         <div>
//           <div className="flex items-center gap-2.5">
//             <h1 className="text-2xl font-bold text-slate-900">Live Orders Board</h1>
//             {pendingCount > 0 && (
//               <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-red-600 px-3 py-1 text-xs font-extrabold text-white">
//                 <Bell className="h-3.5 w-3.5" />
//                 {pendingCount} New Order(s)
//               </span>
//             )}
//           </div>
//           <p className="text-sm text-slate-500">
//             Real-time storefront, QR table, and delivery orders with masked customer privacy &amp; rider dispatch.
//           </p>
//         </div>

//         <div className="flex items-center gap-2">
//           <button
//             type="button"
//             onClick={() => {
//               const next = !soundEnabled;
//               setSoundEnabled(next);
//               if (next) playNewOrderChime();
//             }}
//             className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
//               soundEnabled
//                 ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                 : 'border-slate-300 bg-white text-slate-600'
//             }`}
//           >
//             {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
//             {soundEnabled ? 'Chime On' : 'Muted'}
//           </button>

//           <button
//             type="button"
//             onClick={fetchOrders}
//             className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
//           >
//             <RefreshCw className="h-3.5 w-3.5" />
//             Refresh
//           </button>
//         </div>
//       </div>

//       {/* Filter Tabs */}
//       <div className="flex flex-wrap gap-2">
//         {[
//           { id: 'active', label: 'Active Pipeline' },
//           { id: 'pending', label: 'Pending' },
//           { id: 'preparing', label: 'Preparing' },
//           { id: 'ready', label: 'Ready / Dispatch' },
//           { id: 'completed', label: 'Completed' },
//           { id: 'all', label: 'All Orders' },
//         ].map((tab) => (
//           <button
//             key={tab.id}
//             type="button"
//             onClick={() => setStatusFilter(tab.id)}
//             className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
//               statusFilter === tab.id
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             {tab.label}
//           </button>
//         ))}
//       </div>

//       {/* Orders Grid */}
//       {loading ? (
//         <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
//           Loading live orders...
//         </div>
//       ) : filteredOrders.length === 0 ? (
//         <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
//           <Clock className="mx-auto h-10 w-10 text-slate-300" />
//           <h3 className="mt-3 text-base font-bold text-slate-900">No orders in this queue</h3>
//           <p className="mt-1 text-xs text-slate-500">
//             New orders from your storefront (`/r/{activeOutlet?.slug}`) or POS appear here instantaneously.
//           </p>
//         </div>
//       ) : (
//         <div className="grid gap-4 lg:grid-cols-2">
//           {filteredOrders.map((order) => {
//             const flow = STATUS_FLOW[order.status] ?? STATUS_FLOW.pending;
//             const draft = riderDrafts[order.id] ?? { name: '', phone: '' };
//             const isTerminal = ['completed', 'cancelled'].includes(order.status);

//             return (
//               <div
//                 key={order.id}
//                 className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
//               >
//                 <div className="space-y-4">
//                   {/* Top Strip */}
//                   <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
//                     <div>
//                       <div className="flex items-center gap-2">
//                         <span className="font-mono text-sm font-extrabold text-slate-900">
//                           {order.order_number || order.id.slice(0, 8).toUpperCase()}
//                         </span>

//                         <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-700">
//                           {order.order_type === 'delivery' ? (
//                             <Truck className="h-3 w-3 text-orange-600" />
//                           ) : order.order_type === 'dine_in' ? (
//                             <Utensils className="h-3 w-3 text-blue-600" />
//                           ) : (
//                             <ShoppingBag className="h-3 w-3 text-emerald-600" />
//                           )}
//                           {order.order_type.replace('_', ' ')}
//                           {order.table_number ? ` #${order.table_number}` : ''}
//                         </span>

//                         {order.delivery_distance_km !== null && (
//                           <span className="inline-flex items-center gap-1 rounded-lg bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-800">
//                             <MapPin className="h-3 w-3" />
//                             {order.delivery_distance_km} km
//                           </span>
//                         )}
//                       </div>

//                       <div className="mt-1 text-[11px] text-slate-400">
//                         {new Date(order.created_at).toLocaleTimeString('en-IN', {
//                           hour: '2-digit',
//                           minute: '2-digit',
//                         })}
//                       </div>
//                     </div>

//                     <span
//                       className={`rounded-full border px-3 py-1 text-[11px] font-extrabold uppercase ${flow.badge}`}
//                     >
//                       {order.status.replace(/_/g, ' ')}
//                     </span>
//                   </div>

//                   {/* Masked Customer & In-App Call Bridge */}
//                   <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {order.customer_name || 'Guest Customer'}
//                       </div>
//                       <div className="font-mono text-[11px] text-slate-500">
//                         {maskPhone(order.customer_phone)}
//                       </div>
//                       {order.delivery_address && (
//                         <div className="mt-0.5 text-[11px] text-slate-600">
//                           {order.delivery_address}
//                         </div>
//                       )}
//                     </div>

//                     {order.customer_phone && (
//                       <button
//                         type="button"
//                         onClick={() => setCallingOrder(order)}
//                         className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
//                       >
//                         <PhoneCall className="h-3.5 w-3.5" />
//                         In-App Call Customer
//                       </button>
//                     )}
//                   </div>

//                   {/* Items List */}
//                   <div className="space-y-1.5">
//                     {(order.order_items ?? []).map((it) => (
//                       <div
//                         key={it.id}
//                         className="flex items-center justify-between text-xs text-slate-800"
//                       >
//                         <div>
//                           <span className="font-extrabold text-orange-600">{it.quantity}×</span>{' '}
//                           <span className="font-semibold">{it.item_name}</span>
//                           {it.variant_name && (
//                             <span className="text-slate-500"> ({it.variant_name})</span>
//                           )}
//                         </div>
//                         <span className="font-bold">₹{Number(it.total_price).toFixed(0)}</span>
//                       </div>
//                     ))}
//                   </div>

//                   {/* Discounts & Total Breakdown */}
//                   <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
//                     <div className="flex flex-wrap gap-1.5">
//                       {Number(order.coupon_discount) > 0 && (
//                         <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
//                           Coupon {order.coupon_code}: -₹{order.coupon_discount}
//                         </span>
//                       )}
//                       {Number(order.wallet_discount) > 0 && (
//                         <span className="rounded bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700">
//                           Wallet: -₹{order.wallet_discount}
//                         </span>
//                       )}
//                       <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-600">
//                         {order.payment_method} ({order.payment_status})
//                       </span>
//                     </div>

//                     <div className="text-base font-extrabold text-slate-900">
//                       ₹{Number(order.total_amount).toFixed(2)}
//                     </div>
//                   </div>

//                   {/* Rider Assignment (Delivery Orders) */}
//                   {order.order_type === 'delivery' && !isTerminal && (
//                     <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
//                       <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
//                         <Bike className="h-3.5 w-3.5 text-orange-600" />
//                         Assign Delivery Rider
//                       </div>
//                       <div className="flex flex-wrap gap-2">
//                         <input
//                           type="text"
//                           value={draft.name}
//                           onChange={(e) =>
//                             setRiderDrafts((prev) => ({
//                               ...prev,
//                               [order.id]: { ...draft, name: e.target.value },
//                             }))
//                           }
//                           placeholder="Rider Name"
//                           className="min-w-[120px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                         />
//                         <input
//                           type="tel"
//                           value={draft.phone}
//                           onChange={(e) =>
//                             setRiderDrafts((prev) => ({
//                               ...prev,
//                               [order.id]: { ...draft, phone: e.target.value },
//                             }))
//                           }
//                           placeholder="Rider Mobile"
//                           className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                         />
//                         <button
//                           type="button"
//                           disabled={savingRiderId === order.id}
//                           onClick={() => handleSaveRider(order.id)}
//                           className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
//                         >
//                           {savingRiderId === order.id ? '...' : 'Assign'}
//                         </button>
//                       </div>
//                     </div>
//                   )}
//                 </div>

//                 {/* Action Footer */}
//                 <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
//                   <div className="flex items-center gap-1.5">
//                     <button
//                       type="button"
//                       onClick={() => openPrintPreview(order, 'kot')}
//                       className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                     >
//                       <Printer className="h-3.5 w-3.5 text-orange-600" />
//                       KOT {order.kot_printed_count > 0 ? `(${order.kot_printed_count})` : ''}
//                     </button>
//                     <button
//                       type="button"
//                       onClick={() => openPrintPreview(order, 'bill')}
//                       className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                     >
//                       <Printer className="h-3.5 w-3.5 text-slate-600" />
//                       GST Bill
//                     </button>
//                   </div>

//                   {!isTerminal && (
//                     <div className="flex items-center gap-2">
//                       {order.status === 'pending' && (
//                         <button
//                           type="button"
//                           onClick={() => handleAdvanceStatus(order, 'cancelled')}
//                           className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
//                         >
//                           Reject
//                         </button>
//                       )}
//                       <button
//                         type="button"
//                         onClick={() => handleAdvanceStatus(order)}
//                         className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-orange-700"
//                       >
//                         <CheckCircle2 className="h-3.5 w-3.5" />
//                         {order.status === 'ready' && order.order_type !== 'delivery'
//                           ? 'Complete Order'
//                           : flow.label}
//                       </button>
//                     </div>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>
//       )}

//       {/* Masked In-App Call Bridge Modal */}
//       {callingOrder && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
//           <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl">
//             <div className="flex justify-end">
//               <button
//                 type="button"
//                 onClick={() => setCallingOrder(null)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>
//             <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
//               <PhoneCall className="h-7 w-7" />
//             </div>
//             <h3 className="mt-3 text-lg font-extrabold text-slate-900">
//               Masked Customer Bridge
//             </h3>
//             <p className="mt-1 text-xs text-slate-500">
//               Customer privacy active • Direct number hidden from staff screen
//             </p>
//             <div className="mt-4 rounded-xl bg-slate-100 py-3 font-mono text-base font-extrabold text-slate-900">
//               {maskPhone(callingOrder.customer_phone)}
//             </div>
//             <div className="mt-4 flex gap-2">
//               <button
//                 type="button"
//                 onClick={() => setCallingOrder(null)}
//                 className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-700"
//               >
//                 Close
//               </button>
//               <a
//                 href={`tel:${callingOrder.customer_phone}`}
//                 className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700"
//               >
//                 <PhoneCall className="h-3.5 w-3.5" />
//                 Connect Call
//               </a>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* 80mm / 58mm Thermal KOT & GST Bill Print Modal */}
//       <ThermalReceiptPrintModal
//         isOpen={Boolean(printOrder)}
//         onClose={() => setPrintOrder(null)}
//         mode={printMode}
//         order={printOrder}
//         brandName={activeOrg?.brand_name ?? 'Restaurant'}
//         outletName={activeOutlet?.name ?? ''}
//         address={activeOutlet?.address}
//         city={activeOutlet?.city}
//         phone={activeOutlet?.phone}
//         gstin={activeOutlet?.gstin}
//         fssaiNumber={activeOutlet?.fssai_number}
//       />
//     </div>
//   );
// };