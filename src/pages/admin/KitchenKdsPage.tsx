import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  CheckSquare,
  Square,
  CheckCircle2,
  Clock,
  Flame,
  Utensils,
  Truck,
  ShoppingBag,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';
import { FeatureGate } from '@/components/FeatureGate';

interface KdsOrderItem {
  id: string;
  item_name: string;
  variant_name: string | null;
  addons: { name: string; price: number }[];
  quantity: number;
}

interface KdsOrder {
  id: string;
  order_number: string;
  order_type: string;
  status: string;
  table_number: string | null;
  customer_name: string | null;
  created_at: string;
  order_items?: KdsOrderItem[];
}

function playKdsBell() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.setValueAtTime(1046, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.22, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.56);
  } catch {
    // Ignore autoplay restrictions
  }
}

export const KitchenKdsPage: React.FC = () => {
  const { activeOutlet } = useTenant();

  const [orders, setOrders] = useState<KdsOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [completingOrderId, setCompletingOrderId] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const knownIdsRef = useRef<Set<string>>(new Set());
  const firstLoadRef = useRef<boolean>(false);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const fetchKitchenOrders = useCallback(
    async (silent = false) => {
      if (!activeOutlet?.id) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      setFetchError(null);

      const { data, error } = await supabase
        .from('orders')
        .select(
          'id, order_number, order_type, status, table_number, customer_name, created_at, order_items(id, item_name, variant_name, addons, quantity)'
        )
        .eq('outlet_id', activeOutlet.id)
        .in('status', ['pending', 'accepted', 'preparing'])
        .order('created_at', { ascending: true });

      if (error) {
        setFetchError(error.message);
      } else if (data) {
        const typed = data as KdsOrder[];

        if (firstLoadRef.current) {
          const hasNew = typed.some((o) => !knownIdsRef.current.has(o.id));
          if (hasNew && soundEnabledRef.current) {
            playKdsBell();
          }
        }
        typed.forEach((o) => knownIdsRef.current.add(o.id));
        firstLoadRef.current = true;

        setOrders(typed);
      }
      if (!silent) setLoading(false);
    },
    [activeOutlet?.id]
  );

  useEffect(() => {
    firstLoadRef.current = false;
    knownIdsRef.current.clear();
    fetchKitchenOrders(false);
  }, [fetchKitchenOrders]);

  useEffect(() => {
    if (!activeOutlet?.id) return;

    const channel = supabase
      .channel(`kds-board-${activeOutlet.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `outlet_id=eq.${activeOutlet.id}`,
        },
        () => {
          fetchKitchenOrders(true);
        }
      )
      .subscribe();

    const poll = setInterval(() => fetchKitchenOrders(true), 6000);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [activeOutlet?.id, fetchKitchenOrders]);

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement && containerRef.current) {
      await containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const toggleItemCheck = (itemId: string) => {
    setCheckedItems((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const handleStartCooking = async (orderId: string) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'preparing' } : o))
    );
    await supabase
      .from('orders')
      .update({ status: 'preparing', updated_at: new Date().toISOString() })
      .eq('id', orderId);
  };

  const handleMarkOrderReady = async (orderId: string) => {
    setCompletingOrderId(orderId);
    setOrders((prev) => prev.filter((o) => o.id !== orderId));

    await supabase
      .from('orders')
      .update({ status: 'ready', updated_at: new Date().toISOString() })
      .eq('id', orderId);

    setCompletingOrderId(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Kitchen Display System (KDS)</h1>
        <p className="text-sm text-slate-500">
          Paperless kitchen tablet screen with live SLA timers, per-dish prep checkboxes, and instant ready bump.
        </p>
      </div>

      <FeatureGate
        feature="kitchen_display"
        title="Kitchen Display System (KDS) Requires Growth Plan (₹599/mo) or Above"
        description="Upgrade to Growth or Business to run a live paperless Kitchen Display screen with SLA timers and dish-level tracking."
      >
        <div
          ref={containerRef}
          className={`rounded-3xl border border-slate-800 bg-slate-950 p-5 text-white shadow-xl ${
            isFullscreen ? 'min-h-screen overflow-y-auto rounded-none p-6' : ''
          }`}
        >
          {/* High-Contrast Kitchen Header Bar */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-600 text-white">
                <Flame className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-extrabold tracking-wide">
                    ACTIVE KITCHEN QUEUE ({orders.length})
                  </h2>
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text- font-bold text-emerald-300">
                    LIVE
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-3 text- text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" /> less than 10m On Time
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-amber-500" /> 10–20m Warning
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-red-500" /> over 20m Delayed
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) playKdsBell();
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold ${
                  soundEnabled
                    ? 'border-emerald-500/40 bg-emerald-950 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                {soundEnabled ? 'Bell On' : 'Muted'}
              </button>

              <button
                type="button"
                onClick={() => fetchKitchenOrders(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-slate-700"
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    Exit Fullscreen
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    Tablet Fullscreen
                  </>
                )}
              </button>
            </div>
          </div>

          {fetchError && (
            <div className="mb-4 flex items-center gap-2 rounded-2xl border border-red-500/50 bg-red-950/70 px-4 py-3 text-xs font-semibold text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>KDS Query Error: {fetchError}</span>
            </div>
          )}

          {/* Kitchen Tickets Grid */}
          {loading ? (
            <div className="py-16 text-center text-sm text-slate-400">
              Loading active kitchen tickets...
            </div>
          ) : orders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 py-20 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500/60" />
              <h3 className="mt-3 text-lg font-extrabold text-slate-200">
                All Kitchen Tickets Cleared!
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                New dine-in KOTs, takeaway, and online delivery tickets appear here automatically.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {orders.map((ord) => {
                const elapsedMins = Math.max(
                  0,
                  Math.floor((nowMs - new Date(ord.created_at).getTime()) / 60000)
                );

                const timerStyle =
                  elapsedMins > 20
                    ? 'bg-red-600 text-white animate-pulse'
                    : elapsedMins >= 10
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-emerald-600 text-white';

                const isDineIn = ord.order_type === 'dine_in';
                const isDelivery = ord.order_type === 'delivery';

                const cardTheme =
                  elapsedMins > 20
                    ? isDineIn
                      ? 'border-red-500 bg-indigo-950/70'
                      : isDelivery
                        ? 'border-red-500 bg-orange-950/60'
                        : 'border-red-500 bg-teal-950/60'
                    : isDineIn
                      ? 'border-sky-500/70 bg-indigo-950/65'
                      : isDelivery
                        ? 'border-orange-500/70 bg-orange-950/55'
                        : 'border-teal-500/70 bg-teal-950/55';

                const typeBadgeStyle = isDineIn
                  ? 'border border-sky-400/40 bg-sky-500/20 text-sky-300'
                  : isDelivery
                    ? 'border border-orange-400/40 bg-orange-500/20 text-orange-300'
                    : 'border border-teal-400/40 bg-teal-500/20 text-teal-300';

                const itemsList = ord.order_items ?? [];
                const completedDishCount = itemsList.filter((it) => checkedItems[it.id]).length;

                return (
                  <div
                    key={ord.id}
                    className={`flex flex-col justify-between rounded-2xl border-2 p-4 shadow-lg transition ${cardTheme}`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-base font-black text-white">
                              {ord.order_number || ord.id.slice(0, 8).toUpperCase()}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-xs font-extrabold uppercase ${typeBadgeStyle}`}
                            >
                              {isDineIn ? (
                                <>
                                  <Utensils className="h-3.5 w-3.5" />
                                  Table #{ord.table_number || '—'}
                                </>
                              ) : isDelivery ? (
                                <>
                                  <Truck className="h-3.5 w-3.5" />
                                  Delivery
                                </>
                              ) : (
                                <>
                                  <ShoppingBag className="h-3.5 w-3.5" />
                                  Takeaway
                                </>
                              )}
                            </span>
                          </div>

                          <div className="mt-1 text-xs text-slate-400">
                            {ord.customer_name || 'Guest'} •{' '}
                            {new Date(ord.created_at).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black ${timerStyle}`}
                        >
                          <Clock className="h-3.5 w-3.5" />
                          {elapsedMins}m
                        </span>
                      </div>

                      <div className="mt-3 space-y-2">
                        {itemsList.map((item) => {
                          const isDone = Boolean(checkedItems[item.id]);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => toggleItemCheck(item.id)}
                              className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                                isDone
                                  ? 'border-emerald-700/50 bg-emerald-950/40 text-slate-400 line-through'
                                  : 'border-slate-800 bg-slate-950/70 text-white hover:border-slate-700'
                              }`}
                            >
                              {isDone ? (
                                <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                              ) : (
                                <Square className="mt-0.5 h-5 w-5 shrink-0 text-orange-500" />
                              )}

                              <div className="flex-1">
                                <div className="text-sm font-extrabold">
                                  <span className="mr-1.5 rounded bg-orange-600 px-1.5 py-0.5 text-xs font-black text-white">
                                    {item.quantity}×
                                  </span>
                                  {item.item_name}
                                  {item.variant_name && (
                                    <span className="ml-1 text-xs font-semibold text-amber-300">
                                      ({item.variant_name})
                                    </span>
                                  )}
                                </div>
                                {Array.isArray(item.addons) && item.addons.length > 0 && (
                                  <div className="mt-0.5 text-xs text-slate-400">
                                    + {item.addons.map((a) => a.name).join(', ')}
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-4 space-y-2 border-t border-slate-800 pt-3">
                      <div className="flex items-center justify-between text- font-semibold text-slate-400">
                        <span>
                          Dishes Prepared: {completedDishCount} / {itemsList.length}
                        </span>
                        <span className="uppercase text-slate-300">{ord.status}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {ord.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleStartCooking(ord.id)}
                            className="rounded-xl border border-amber-500/50 bg-amber-500/20 py-3 text-xs font-extrabold text-amber-200 hover:bg-amber-500/30"
                          >
                            Start Fire
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={completingOrderId === ord.id}
                          onClick={() => handleMarkOrderReady(ord.id)}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-3 text-sm font-black text-white shadow-md hover:bg-emerald-500 disabled:opacity-50 ${
                            ord.status === 'pending' ? '' : 'col-span-2'
                          }`}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Mark Order Ready
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </FeatureGate>
    </div>
  );
};

//////////////////////////////
///////////////////////////////
// import React, { useCallback, useEffect, useRef, useState } from 'react';
// import {
//   Volume2,
//   VolumeX,
//   Maximize2,
//   Minimize2,
//   CheckSquare,
//   Square,
//   CheckCircle2,
//   Clock,
//   Flame,
//   Utensils,
//   Truck,
//   ShoppingBag,
//   RefreshCw,
//   AlertCircle,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import { FeatureGate } from '@/components/FeatureGate';

// interface KdsOrderItem {
//   id: string;
//   item_name: string;
//   variant_name: string | null;
//   addons: { name: string; price: number }[];
//   quantity: number;
// }

// interface KdsOrder {
//   id: string;
//   order_number: string;
//   order_type: string;
//   status: string;
//   table_number: string | null;
//   customer_name: string | null;
//   created_at: string;
//   order_items?: KdsOrderItem[];
// }

// function playKdsBell() {
//   try {
//     const AudioCtx =
//       window.AudioContext ||
//       (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
//     const ctx = new AudioCtx();
//     const osc = ctx.createOscillator();
//     const gain = ctx.createGain();
//     osc.type = 'triangle';
//     osc.frequency.setValueAtTime(784, ctx.currentTime);
//     osc.frequency.setValueAtTime(1046, ctx.currentTime + 0.16);
//     gain.gain.setValueAtTime(0.22, ctx.currentTime);
//     gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
//     osc.connect(gain);
//     gain.connect(ctx.destination);
//     osc.start();
//     osc.stop(ctx.currentTime + 0.56);
//   } catch {
//     // Ignore autoplay restrictions
//   }
// }

// export const KitchenKdsPage: React.FC = () => {
//   const { activeOutlet } = useTenant();

//   const [orders, setOrders] = useState<KdsOrder[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [fetchError, setFetchError] = useState<string | null>(null);
//   const [soundEnabled, setSoundEnabled] = useState(true);
//   const [isFullscreen, setIsFullscreen] = useState(false);
//   const [nowMs, setNowMs] = useState<number>(() => Date.now());

//   const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
//   const [completingOrderId, setCompletingOrderId] = useState<string | null>(null);

//   const containerRef = useRef<HTMLDivElement | null>(null);
//   const soundEnabledRef = useRef(soundEnabled);
//   soundEnabledRef.current = soundEnabled;
//   const knownIdsRef = useRef<Set<string>>(new Set());
//   const firstLoadRef = useRef<boolean>(false);

//   useEffect(() => {
//     const timer = setInterval(() => setNowMs(Date.now()), 15000);
//     return () => clearInterval(timer);
//   }, []);

//   const fetchKitchenOrders = useCallback(
//     async (silent = false) => {
//       if (!activeOutlet?.id) {
//         setLoading(false);
//         return;
//       }
//       if (!silent) setLoading(true);
//       setFetchError(null);

//       const { data, error } = await supabase
//         .from('orders')
//         .select(
//           'id, order_number, order_type, status, table_number, customer_name, created_at, order_items(id, item_name, variant_name, addons, quantity)'
//         )
//         .eq('outlet_id', activeOutlet.id)
//         .in('status', ['pending', 'accepted', 'preparing'])
//         .order('created_at', { ascending: true });

//       if (error) {
//         setFetchError(error.message);
//       } else if (data) {
//         const typed = data as KdsOrder[];

//         if (firstLoadRef.current) {
//           const hasNew = typed.some((o) => !knownIdsRef.current.has(o.id));
//           if (hasNew && soundEnabledRef.current) {
//             playKdsBell();
//           }
//         }
//         typed.forEach((o) => knownIdsRef.current.add(o.id));
//         firstLoadRef.current = true;

//         setOrders(typed);
//       }
//       if (!silent) setLoading(false);
//     },
//     [activeOutlet?.id]
//   );

//   useEffect(() => {
//     firstLoadRef.current = false;
//     knownIdsRef.current.clear();
//     fetchKitchenOrders(false);
//   }, [fetchKitchenOrders]);

//   useEffect(() => {
//     if (!activeOutlet?.id) return;

//     const channel = supabase
//       .channel(`kds-board-${activeOutlet.id}`)
//       .on(
//         'postgres_changes',
//         {
//           event: '*',
//           schema: 'public',
//           table: 'orders',
//           filter: `outlet_id=eq.${activeOutlet.id}`,
//         },
//         () => {
//           fetchKitchenOrders(true);
//         }
//       )
//       .subscribe();

//     const poll = setInterval(() => fetchKitchenOrders(true), 6000);

//     return () => {
//       clearInterval(poll);
//       supabase.removeChannel(channel);
//     };
//   }, [activeOutlet?.id, fetchKitchenOrders]);

//   const toggleFullscreen = async () => {
//     if (!document.fullscreenElement && containerRef.current) {
//       await containerRef.current.requestFullscreen().catch(() => {});
//       setIsFullscreen(true);
//     } else if (document.fullscreenElement) {
//       await document.exitFullscreen().catch(() => {});
//       setIsFullscreen(false);
//     }
//   };

//   const toggleItemCheck = (itemId: string) => {
//     setCheckedItems((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
//   };

//   const handleStartCooking = async (orderId: string) => {
//     setOrders((prev) =>
//       prev.map((o) => (o.id === orderId ? { ...o, status: 'preparing' } : o))
//     );
//     await supabase
//       .from('orders')
//       .update({ status: 'preparing', updated_at: new Date().toISOString() })
//       .eq('id', orderId);
//   };

//   const handleMarkOrderReady = async (orderId: string) => {
//     setCompletingOrderId(orderId);
//     setOrders((prev) => prev.filter((o) => o.id !== orderId));

//     await supabase
//       .from('orders')
//       .update({ status: 'ready', updated_at: new Date().toISOString() })
//       .eq('id', orderId);

//     setCompletingOrderId(null);
//   };

//   return (
//     <div className="space-y-6">
//       <div>
//         <h1 className="text-2xl font-bold text-slate-900">Kitchen Display System (KDS)</h1>
//         <p className="text-sm text-slate-500">
//           Paperless kitchen tablet screen with live SLA timers, per-dish prep checkboxes, and instant ready bump.
//         </p>
//       </div>

//       <FeatureGate
//         feature="kitchen_display"
//         title="Kitchen Display System (KDS) Requires Growth Plan (₹599/mo) or Above"
//         description="Upgrade to Growth or Business to run a live paperless Kitchen Display screen with SLA timers and dish-level tracking."
//       >
//         <div
//           ref={containerRef}
//           className={`rounded-3xl border border-slate-800 bg-slate-950 p-5 text-white shadow-xl ${
//             isFullscreen ? 'min-h-screen overflow-y-auto rounded-none p-6' : ''
//           }`}
//         >
//           {/* High-Contrast Kitchen Header Bar */}
//           <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
//             <div className="flex items-center gap-3">
//               <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-600 text-white">
//                 <Flame className="h-5 w-5" />
//               </div>
//               <div>
//                 <div className="flex items-center gap-2">
//                   <h2 className="text-lg font-extrabold tracking-wide">
//                     ACTIVE KITCHEN QUEUE ({orders.length})
//                   </h2>
//                   <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
//                     LIVE
//                   </span>
//                 </div>
//                 <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
//                   <span className="inline-flex items-center gap-1">
//                     <span className="h-2 w-2 rounded-full bg-emerald-500" /> less than 10m On Time
//                   </span>
//                   <span className="inline-flex items-center gap-1">
//                     <span className="h-2 w-2 rounded-full bg-amber-500" /> 10–20m Warning
//                   </span>
//                   <span className="inline-flex items-center gap-1">
//                     <span className="h-2 w-2 rounded-full bg-red-500" /> over 20m Delayed
//                   </span>
//                 </div>
//               </div>
//             </div>

//             <div className="flex items-center gap-2">
//               <button
//                 type="button"
//                 onClick={() => {
//                   const next = !soundEnabled;
//                   setSoundEnabled(next);
//                   if (next) playKdsBell();
//                 }}
//                 className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold ${
//                   soundEnabled
//                     ? 'border-emerald-500/40 bg-emerald-950 text-emerald-300'
//                     : 'border-slate-700 bg-slate-900 text-slate-400'
//                 }`}
//               >
//                 {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
//                 {soundEnabled ? 'Bell On' : 'Muted'}
//               </button>

//               <button
//                 type="button"
//                 onClick={() => fetchKitchenOrders(false)}
//                 className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
//               >
//                 <RefreshCw className="h-3.5 w-3.5" />
//                 Sync
//               </button>

//               <button
//                 type="button"
//                 onClick={toggleFullscreen}
//                 className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-slate-700"
//               >
//                 {isFullscreen ? (
//                   <>
//                     <Minimize2 className="h-3.5 w-3.5" />
//                     Exit Fullscreen
//                   </>
//                 ) : (
//                   <>
//                     <Maximize2 className="h-3.5 w-3.5" />
//                     Tablet Fullscreen
//                   </>
//                 )}
//               </button>
//             </div>
//           </div>

//           {fetchError && (
//             <div className="mb-4 flex items-center gap-2 rounded-2xl border border-red-500/50 bg-red-950/70 px-4 py-3 text-xs font-semibold text-red-200">
//               <AlertCircle className="h-4 w-4 shrink-0" />
//               <span>KDS Query Error: {fetchError}</span>
//             </div>
//           )}

//           {/* Kitchen Tickets Grid */}
//           {loading ? (
//             <div className="py-16 text-center text-sm text-slate-400">
//               Loading active kitchen tickets...
//             </div>
//           ) : orders.length === 0 ? (
//             <div className="rounded-2xl border border-dashed border-slate-800 py-20 text-center">
//               <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500/60" />
//               <h3 className="mt-3 text-lg font-extrabold text-slate-200">
//                 All Kitchen Tickets Cleared!
//               </h3>
//               <p className="mt-1 text-xs text-slate-400">
//                 New dine-in KOTs, takeaway, and online delivery tickets appear here automatically.
//               </p>
//             </div>
//           ) : (
//             <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
//               {orders.map((ord) => {
//                 const elapsedMins = Math.max(
//                   0,
//                   Math.floor((nowMs - new Date(ord.created_at).getTime()) / 60000)
//                 );

//                 const timerStyle =
//                   elapsedMins > 20
//                     ? 'bg-red-600 text-white animate-pulse'
//                     : elapsedMins >= 10
//                       ? 'bg-amber-500 text-slate-950'
//                       : 'bg-emerald-600 text-white';

//                 const cardBorder =
//                   elapsedMins > 20
//                     ? 'border-red-500'
//                     : elapsedMins >= 10
//                       ? 'border-amber-500/70'
//                       : 'border-slate-700';

//                 const itemsList = ord.order_items ?? [];
//                 const completedDishCount = itemsList.filter((it) => checkedItems[it.id]).length;

//                 return (
//                   <div
//                     key={ord.id}
//                     className={`flex flex-col justify-between rounded-2xl border-2 bg-slate-900 p-4 shadow-lg ${cardBorder}`}
//                   >
//                     <div>
//                       <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
//                         <div>
//                           <div className="flex items-center gap-2">
//                             <span className="font-mono text-base font-black text-white">
//                               {ord.order_number || ord.id.slice(0, 8).toUpperCase()}
//                             </span>
//                             <span className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-0.5 text-xs font-extrabold uppercase text-orange-400">
//                               {ord.order_type === 'dine_in' ? (
//                                 <>
//                                   <Utensils className="h-3.5 w-3.5" />
//                                   Table #{ord.table_number || '—'}
//                                 </>
//                               ) : ord.order_type === 'delivery' ? (
//                                 <>
//                                   <Truck className="h-3.5 w-3.5" />
//                                   Delivery
//                                 </>
//                               ) : (
//                                 <>
//                                   <ShoppingBag className="h-3.5 w-3.5" />
//                                   Takeaway
//                                 </>
//                               )}
//                             </span>
//                           </div>

//                           <div className="mt-1 text-xs text-slate-400">
//                             {ord.customer_name || 'Guest'} •{' '}
//                             {new Date(ord.created_at).toLocaleTimeString('en-IN', {
//                               hour: '2-digit',
//                               minute: '2-digit',
//                             })}
//                           </div>
//                         </div>

//                         <span
//                           className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-black ${timerStyle}`}
//                         >
//                           <Clock className="h-3.5 w-3.5" />
//                           {elapsedMins}m
//                         </span>
//                       </div>

//                       <div className="mt-3 space-y-2">
//                         {itemsList.map((item) => {
//                           const isDone = Boolean(checkedItems[item.id]);
//                           return (
//                             <button
//                               key={item.id}
//                               type="button"
//                               onClick={() => toggleItemCheck(item.id)}
//                               className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
//                                 isDone
//                                   ? 'border-emerald-700/50 bg-emerald-950/40 text-slate-400 line-through'
//                                   : 'border-slate-800 bg-slate-950/70 text-white hover:border-slate-700'
//                               }`}
//                             >
//                               {isDone ? (
//                                 <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
//                               ) : (
//                                 <Square className="mt-0.5 h-5 w-5 shrink-0 text-orange-500" />
//                               )}

//                               <div className="flex-1">
//                                 <div className="text-sm font-extrabold">
//                                   <span className="mr-1.5 rounded bg-orange-600 px-1.5 py-0.5 text-xs font-black text-white">
//                                     {item.quantity}×
//                                   </span>
//                                   {item.item_name}
//                                   {item.variant_name && (
//                                     <span className="ml-1 text-xs font-semibold text-amber-300">
//                                       ({item.variant_name})
//                                     </span>
//                                   )}
//                                 </div>
//                                 {Array.isArray(item.addons) && item.addons.length > 0 && (
//                                   <div className="mt-0.5 text-xs text-slate-400">
//                                     + {item.addons.map((a) => a.name).join(', ')}
//                                   </div>
//                                 )}
//                               </div>
//                             </button>
//                           );
//                         })}
//                       </div>
//                     </div>

//                     <div className="mt-4 space-y-2 border-t border-slate-800 pt-3">
//                       <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
//                         <span>
//                           Dishes Prepared: {completedDishCount} / {itemsList.length}
//                         </span>
//                         <span className="uppercase text-slate-300">{ord.status}</span>
//                       </div>

//                       <div className="grid grid-cols-2 gap-2">
//                         {ord.status === 'pending' && (
//                           <button
//                             type="button"
//                             onClick={() => handleStartCooking(ord.id)}
//                             className="rounded-xl border border-amber-500/50 bg-amber-500/20 py-3 text-xs font-extrabold text-amber-200 hover:bg-amber-500/30"
//                           >
//                             Start Fire
//                           </button>
//                         )}
//                         <button
//                           type="button"
//                           disabled={completingOrderId === ord.id}
//                           onClick={() => handleMarkOrderReady(ord.id)}
//                           className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-3 text-sm font-black text-white shadow-md hover:bg-emerald-500 disabled:opacity-50 ${
//                             ord.status === 'pending' ? '' : 'col-span-2'
//                           }`}
//                         >
//                           <CheckCircle2 className="h-4 w-4" />
//                           Mark Order Ready
//                         </button>
//                       </div>
//                     </div>
//                   </div>
//                 );
//               })}
//             </div>
//           )}
//         </div>
//       </FeatureGate>
//     </div>
//   );
// };