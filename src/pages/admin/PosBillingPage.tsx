import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutGrid,
  Plus,
  Minus,
  Printer,
  CheckCircle2,
  Search,
  Utensils,
  ShoppingBag,
  Trash2,
  Receipt,
  History,
  Banknote,
  Smartphone,
  CreditCard,
  IndianRupee,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';
import { FeatureGate } from '@/components/FeatureGate';
import {
  ThermalReceiptPrintModal,
  type PrintableOrderData,
} from '@/components/ThermalReceiptPrintModal';

interface PosMenuItem {
  id: string;
  category_id: string | null;
  name: string;
  price: number;
  is_veg: boolean;
  is_available: boolean;
}

interface PosCategory {
  id: string;
  name: string;
}

interface PosOrderItemRow {
  id: string;
  menu_item_id: string | null;
  item_name: string;
  variant_name?: string | null;
  addons?: { name: string; price: number }[];
  unit_price: number;
  quantity: number;
  total_price: number;
}

interface PosOrderRecord {
  id: string;
  order_number: string;
  order_type: string;
  status: string;
  table_number: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address?: string | null;
  subtotal: number;
  coupon_code?: string | null;
  coupon_discount: number;
  wallet_discount?: number;
  delivery_fee?: number;
  tax_amount: number;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  created_at: string;
  order_items?: PosOrderItemRow[];
}

interface PosCartLine {
  menu_item_id: string;
  name: string;
  unit_price: number;
  quantity: number;
}

interface TableDraftState {
  cart: PosCartLine[];
  customerName: string;
  customerPhone: string;
  discountAmount: number;
  hasUnsentEdits: boolean;
}

const EMPTY_DRAFT: TableDraftState = {
  cart: [],
  customerName: '',
  customerPhone: '',
  discountAmount: 0,
  hasUnsentEdits: false,
};

/**
 * Normalizes table labels like "T-1", "Table 1", "#1", " 1 " -> "1"
 * so QR orders, POS orders, and floor buttons always match identically.
 */
function normalizeTableKey(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const cleaned = String(raw)
    .trim()
    .replace(/^(table|tbl|t)[\s\-_#:]*/i, '')
    .replace(/^#/, '')
    .trim();
  if (/^\d+$/.test(cleaned)) {
    return String(Number(cleaned));
  }
  return cleaned;
}

export const PosBillingPage: React.FC = () => {
  const { activeOrg, activeOutlet, activeOutletSettings, refreshTenantData } = useTenant();

  const [activeTab, setActiveTab] = useState<'terminal' | 'history'>('terminal');

  const [categories, setCategories] = useState<PosCategory[]>([]);
  const [menuItems, setMenuItems] = useState<PosMenuItem[]>([]);
  const [runningOrders, setRunningOrders] = useState<PosOrderRecord[]>([]);
  const [settledBills, setSettledBills] = useState<PosOrderRecord[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Dynamic Table Count
  const [localTableCount, setLocalTableCount] = useState<number>(10);
  const [updatingTables, setUpdatingTables] = useState(false);

  // Selected Table ('counter' or '1'..'N') & Per-Table Draft Store
  const [selectedTable, setSelectedTable] = useState<string>('counter');
  const [draftsByTarget, setDraftsByTarget] = useState<Record<string, TableDraftState>>({});

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card'>('cash');
  const [processing, setProcessing] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Bill History Filters
  const [historyDateFilter, setHistoryDateFilter] = useState<'today' | '7d' | '30d' | 'all'>('today');
  const [historyPaymentFilter, setHistoryPaymentFilter] = useState<string>('all');
  const [historySearch, setHistorySearch] = useState('');

  // Print Modal
  const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
  const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

  const taxPct = Number(activeOutletSettings?.tax_percent ?? 5);

  useEffect(() => {
    setLocalTableCount(Number(activeOutletSettings?.table_count ?? 10));
  }, [activeOutletSettings?.table_count]);

  // Restore any unsent local table drafts on outlet load
  useEffect(() => {
    if (!activeOutlet?.id) return;
    try {
      const saved = localStorage.getItem(`menuorbit_pos_drafts_${activeOutlet.id}`);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, TableDraftState>;
        if (parsed && typeof parsed === 'object') {
          setDraftsByTarget(parsed);
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }, [activeOutlet?.id]);

  // Persist unsent local drafts to localStorage so switching tabs/refreshing keeps them
  useEffect(() => {
    if (!activeOutlet?.id) return;
    try {
      localStorage.setItem(
        `menuorbit_pos_drafts_${activeOutlet.id}`,
        JSON.stringify(draftsByTarget)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [activeOutlet?.id, draftsByTarget]);

  const loadPosData = useCallback(async () => {
    if (!activeOutlet?.id) return;

    const [catRes, itemRes, runningRes, settledRes] = await Promise.all([
      supabase
        .from('menu_categories')
        .select('id, name')
        .eq('outlet_id', activeOutlet.id)
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('menu_items')
        .select('id, category_id, name, price, is_veg, is_available')
        .eq('outlet_id', activeOutlet.id)
        .eq('is_available', true)
        .order('name', { ascending: true }),
      supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('outlet_id', activeOutlet.id)
        .eq('order_type', 'dine_in')
        .not('status', 'in', '("completed","cancelled")')
        .order('created_at', { ascending: false }),
      supabase
        .from('orders')
        .select('*, order_items(*)')
        .eq('outlet_id', activeOutlet.id)
        .eq('status', 'completed')
        .order('created_at', { ascending: false })
        .limit(300),
    ]);

    if (catRes.data) setCategories(catRes.data as PosCategory[]);
    if (itemRes.data) setMenuItems(itemRes.data as PosMenuItem[]);
    if (settledRes.data) setSettledBills(settledRes.data as PosOrderRecord[]);

    if (runningRes.data) {
      const dbRunning = runningRes.data as PosOrderRecord[];
      setRunningOrders(dbRunning);

      setDraftsByTarget((prev) => {
        const next: Record<string, TableDraftState> = { ...prev };

        dbRunning.forEach((ord) => {
          const tblKey = normalizeTableKey(ord.table_number);
          if (!tblKey) return;

          if (!next[tblKey]?.hasUnsentEdits) {
            next[tblKey] = {
              cart: (ord.order_items ?? []).map((it) => ({
                menu_item_id: it.menu_item_id ?? '',
                name: it.item_name,
                unit_price: Number(it.unit_price),
                quantity: Number(it.quantity),
              })),
              customerName: ord.customer_name ?? '',
              customerPhone: ord.customer_phone ?? '',
              discountAmount: Number(ord.coupon_discount || 0),
              hasUnsentEdits: false,
            };
          }
        });

        return next;
      });
    }
  }, [activeOutlet?.id]);

  useEffect(() => {
    loadPosData();
  }, [loadPosData]);

  // Active running DB order for the currently selected table (normalized key match)
  const activeRunningOrder = useMemo(() => {
    if (selectedTable === 'counter') return null;
    const targetKey = normalizeTableKey(selectedTable);
    return (
      runningOrders.find((o) => normalizeTableKey(o.table_number) === targetKey) ?? null
    );
  }, [selectedTable, runningOrders]);

  // Effective state for the selected table:
  // Uses local draft if present, or falls back directly to the active DB running order's items
  const currentDraft: TableDraftState = useMemo(() => {
    const local = draftsByTarget[selectedTable];
    if (local && (local.hasUnsentEdits || local.cart.length > 0)) {
      return local;
    }
    if (activeRunningOrder) {
      return {
        cart: (activeRunningOrder.order_items ?? []).map((it) => ({
          menu_item_id: it.menu_item_id ?? '',
          name: it.item_name,
          unit_price: Number(it.unit_price),
          quantity: Number(it.quantity),
        })),
        customerName: activeRunningOrder.customer_name ?? '',
        customerPhone: activeRunningOrder.customer_phone ?? '',
        discountAmount: Number(activeRunningOrder.coupon_discount || 0),
        hasUnsentEdits: false,
      };
    }
    return local ?? EMPTY_DRAFT;
  }, [draftsByTarget, selectedTable, activeRunningOrder]);

  const cart = currentDraft.cart;
  const customerName = currentDraft.customerName;
  const customerPhone = currentDraft.customerPhone;
  const discountAmount = currentDraft.discountAmount;

  const updateCurrentDraft = (updater: (prev: TableDraftState) => TableDraftState) => {
    setDraftsByTarget((prev) => {
      const existing = prev[selectedTable] ?? currentDraft;
      return {
        ...prev,
        [selectedTable]: updater(existing),
      };
    });
  };

  const occupiedTableSet = useMemo(() => {
    const set = new Set<string>();
    runningOrders.forEach((o) => {
      const key = normalizeTableKey(o.table_number);
      if (key) set.add(key);
    });
    Object.entries(draftsByTarget).forEach(([key, draft]) => {
      if (key !== 'counter' && draft.cart.length > 0) {
        set.add(normalizeTableKey(key));
      }
    });
    return set;
  }, [runningOrders, draftsByTarget]);

  const handleChangeTableCount = async (delta: number) => {
    if (!activeOutlet?.id || updatingTables) return;
    const nextCount = localTableCount + delta;
    if (nextCount < 0) return;

    if (delta < 0 && occupiedTableSet.has(String(localTableCount))) {
      setStatusBanner(
        `Cannot remove Table T-${localTableCount} while it has an active order or items.`
      );
      return;
    }

    setUpdatingTables(true);
    setLocalTableCount(nextCount);

    if (selectedTable === String(localTableCount) && delta < 0) {
      setSelectedTable('counter');
    }

    await supabase
      .from('outlet_settings')
      .upsert(
        {
          outlet_id: activeOutlet.id,
          table_count: nextCount,
        },
        { onConflict: 'outlet_id' }
      );

    await refreshTenantData();
    setUpdatingTables(false);
  };

  const handleSelectTarget = (target: string) => {
    setSelectedTable(target);
    setStatusBanner(null);
  };

  const addDishToPos = (item: PosMenuItem) => {
    updateCurrentDraft((draft) => {
      const idx = draft.cart.findIndex(
        (l) => l.menu_item_id === item.id && l.name === item.name
      );
      const nextCart =
        idx >= 0
          ? draft.cart.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l))
          : [
              ...draft.cart,
              {
                menu_item_id: item.id,
                name: item.name,
                unit_price: Number(item.price),
                quantity: 1,
              },
            ];
      return {
        ...draft,
        cart: nextCart,
        hasUnsentEdits: true,
      };
    });
  };

  const updateCartQty = (idx: number, delta: number) => {
    updateCurrentDraft((draft) => ({
      ...draft,
      cart: draft.cart
        .map((l, i) => (i === idx ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0),
      hasUnsentEdits: true,
    }));
  };

  const handleClearCurrentCart = () => {
    updateCurrentDraft((draft) => ({
      ...draft,
      cart: [],
      hasUnsentEdits: true,
    }));
  };

  const subtotal = useMemo(
    () => cart.reduce((s, l) => s + l.unit_price * l.quantity, 0),
    [cart]
  );
  const safeDiscount = Math.min(subtotal, Math.max(0, Number(discountAmount) || 0));
  const taxAmount = Math.round(((subtotal - safeDiscount) * taxPct) / 100 * 100) / 100;
  const grandTotal = Math.max(0, subtotal - safeDiscount + taxAmount);

  const handleSaveOrSettle = async (settleNow: boolean, openReceiptMode: 'kot' | 'bill') => {
    if (!activeOrg || !activeOutlet || cart.length === 0) return;
    setProcessing(true);
    setStatusBanner(null);

    const isCounter = selectedTable === 'counter';
    const orderType = isCounter ? 'takeaway' : 'dine_in';

    // Quick Counter orders must go to 'preparing' so Kitchen KDS receives the ticket to cook,
    // while table bills settled after dining move to 'completed'.
    const finalStatus = isCounter ? 'preparing' : settleNow ? 'completed' : 'preparing';
    const finalPaymentStatus = settleNow || isCounter ? 'paid' : 'pending';

    let targetOrderId = activeRunningOrder?.id ?? null;
    let targetOrderNumber =
      activeRunningOrder?.order_number ??
      `POS-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    const orderPayload = {
      organization_id: activeOrg.id,
      outlet_id: activeOutlet.id,
      order_number: targetOrderNumber,
      order_type: orderType,
      status: finalStatus,
      table_number: isCounter ? null : normalizeTableKey(selectedTable),
      customer_name:
        customerName.trim() || (isCounter ? 'Counter Guest' : `Table ${selectedTable}`),
      customer_phone: customerPhone.trim() || null,
      subtotal,
      coupon_discount: safeDiscount,
      tax_amount: taxAmount,
      total_amount: grandTotal,
      payment_method: paymentMethod,
      payment_status: finalPaymentStatus,
      kot_printed_count: openReceiptMode === 'kot' ? 1 : 0,
      updated_at: new Date().toISOString(),
    };

    if (targetOrderId) {
      const { error: updErr } = await supabase
        .from('orders')
        .update(orderPayload)
        .eq('id', targetOrderId);
      if (updErr) {
        setStatusBanner(`POS Error: ${updErr.message}`);
        setProcessing(false);
        return;
      }
      await supabase.from('order_items').delete().eq('order_id', targetOrderId);
    } else {
      const { data: inserted, error: insErr } = await supabase
        .from('orders')
        .insert(orderPayload)
        .select('id, order_number')
        .single();
      if (insErr || !inserted) {
        setStatusBanner(`POS Error: ${insErr?.message ?? 'Could not save order'}`);
        setProcessing(false);
        return;
      }
      targetOrderId = inserted.id;
      targetOrderNumber = inserted.order_number;
    }

    if (targetOrderId) {
      const { error: itemsErr } = await supabase.from('order_items').insert(
        cart.map((line) => ({
          order_id: targetOrderId,
          menu_item_id: line.menu_item_id || null,
          item_name: line.name,
          unit_price: line.unit_price,
          quantity: line.quantity,
          total_price: line.unit_price * line.quantity,
        }))
      );

      if (itemsErr) {
        setStatusBanner(`Order Items Error: ${itemsErr.message}`);
        setProcessing(false);
        return;
      }

      setPrintOrder({
        id: targetOrderId,
        order_number: targetOrderNumber,
        order_type: orderType,
        table_number: isCounter ? null : normalizeTableKey(selectedTable),
        customer_name: orderPayload.customer_name,
        customer_phone: orderPayload.customer_phone,
        subtotal,
        coupon_discount: safeDiscount,
        wallet_discount: 0,
        delivery_fee: 0,
        tax_amount: taxAmount,
        total_amount: grandTotal,
        payment_method: paymentMethod,
        payment_status: finalPaymentStatus,
        created_at: new Date().toISOString(),
        items: cart.map((c) => ({
          item_name: c.name,
          unit_price: c.unit_price,
          quantity: c.quantity,
          total_price: c.unit_price * c.quantity,
        })),
      });
      setPrintMode(openReceiptMode);
    }

    if (settleNow || isCounter) {
      setDraftsByTarget((prev) => ({
        ...prev,
        [selectedTable]: EMPTY_DRAFT,
      }));
      setStatusBanner(
        isCounter
          ? `Counter Bill ${targetOrderNumber} paid (${paymentMethod.toUpperCase()}) & sent to Kitchen KDS!`
          : `Bill ${targetOrderNumber} settled via ${paymentMethod.toUpperCase()}!`
      );
    } else {
      setDraftsByTarget((prev) => ({
        ...prev,
        [selectedTable]: {
          ...(prev[selectedTable] ?? currentDraft),
          hasUnsentEdits: false,
        },
      }));
      setStatusBanner(`KOT saved & sent to Kitchen KDS for Table #${selectedTable}!`);
    }

    await loadPosData();
    setProcessing(false);
  };

  const handleReprintHistoricalBill = (bill: PosOrderRecord) => {
    setPrintOrder({
      id: bill.id,
      order_number: bill.order_number || bill.id.slice(0, 8).toUpperCase(),
      order_type: bill.order_type,
      table_number: bill.table_number,
      customer_name: bill.customer_name,
      customer_phone: bill.customer_phone,
      delivery_address: bill.delivery_address,
      subtotal: Number(bill.subtotal),
      coupon_code: bill.coupon_code,
      coupon_discount: Number(bill.coupon_discount || 0),
      wallet_discount: Number(bill.wallet_discount || 0),
      delivery_fee: Number(bill.delivery_fee || 0),
      tax_amount: Number(bill.tax_amount || 0),
      total_amount: Number(bill.total_amount),
      payment_method: bill.payment_method,
      payment_status: bill.payment_status,
      created_at: bill.created_at,
      items: (bill.order_items ?? []).map((it) => ({
        item_name: it.item_name,
        variant_name: it.variant_name,
        addons: Array.isArray(it.addons) ? it.addons : [],
        unit_price: Number(it.unit_price),
        quantity: Number(it.quantity),
        total_price: Number(it.total_price),
      })),
    });
    setPrintMode('bill');
  };

  const filteredBills = useMemo(() => {
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return settledBills.filter((bill) => {
      const createdMs = new Date(bill.created_at).getTime();
      if (historyDateFilter === 'today' && createdMs < startOfToday.getTime()) return false;
      if (historyDateFilter === '7d' && now - createdMs > 7 * 86400000) return false;
      if (historyDateFilter === '30d' && now - createdMs > 30 * 86400000) return false;

      const pm = (bill.payment_method || 'cash').toLowerCase();
      if (historyPaymentFilter !== 'all') {
        if (historyPaymentFilter === 'cash' && pm !== 'cash' && pm !== 'cod') return false;
        if (historyPaymentFilter === 'upi' && pm !== 'upi' && pm !== 'online') return false;
        if (historyPaymentFilter === 'card' && pm !== 'card') return false;
      }

      if (!historySearch.trim()) return true;
      const q = historySearch.toLowerCase();
      return (
        (bill.order_number ?? '').toLowerCase().includes(q) ||
        (bill.customer_name ?? '').toLowerCase().includes(q) ||
        (bill.table_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [settledBills, historyDateFilter, historyPaymentFilter, historySearch]);

  const paymentSummary = useMemo(() => {
    let totalAmount = 0;
    let cashAmount = 0;
    let cashCount = 0;
    let upiAmount = 0;
    let upiCount = 0;
    let cardAmount = 0;
    let cardCount = 0;

    filteredBills.forEach((b) => {
      const amt = Number(b.total_amount || 0);
      const pm = (b.payment_method || 'cash').toLowerCase();
      totalAmount += amt;

      if (pm === 'cash' || pm === 'cod') {
        cashAmount += amt;
        cashCount += 1;
      } else if (pm === 'upi' || pm === 'online') {
        upiAmount += amt;
        upiCount += 1;
      } else if (pm === 'card') {
        cardAmount += amt;
        cardCount += 1;
      } else {
        cashAmount += amt;
        cashCount += 1;
      }
    });

    return {
      totalAmount,
      totalCount: filteredBills.length,
      cashAmount,
      cashCount,
      upiAmount,
      upiCount,
      cardAmount,
      cardCount,
    };
  }, [filteredBills]);

  const filteredMenu = menuItems.filter((item) => {
    if (selectedCategoryId !== 'all' && item.category_id !== selectedCategoryId) return false;
    if (!searchQuery.trim()) return true;
    return item.name.toLowerCase().includes(searchQuery.toLowerCase());
  });

  const counterLiveTotal = useMemo(() => {
    const cDraft = draftsByTarget['counter'];
    if (!cDraft || cDraft.cart.length === 0) return 0;
    const sub = cDraft.cart.reduce((s, i) => s + i.unit_price * i.quantity, 0);
    const disc = Math.min(sub, Math.max(0, Number(cDraft.discountAmount) || 0));
    const gst = Math.round(((sub - disc) * taxPct) / 100 * 100) / 100;
    return Math.max(0, sub - disc + gst);
  }, [draftsByTarget, taxPct]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Counter POS, Table Floor &amp; Bill History
          </h1>
          <p className="text-sm text-slate-500">
            Manage floor tables, punch 1-tap bills, reprint past invoices, and track Cash / UPI / Card settlement reports.
          </p>
        </div>

        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('terminal')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
              activeTab === 'terminal'
                ? 'bg-orange-600 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            POS Terminal
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('history');
              loadPosData();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
              activeTab === 'history'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Bill History &amp; Payment Report ({settledBills.length})
          </button>
        </div>
      </div>

      <FeatureGate
        feature="billing_pos"
        title="Counter POS & Table Billing Requires Starter Plan (₹299/mo) or Above"
        description="Upgrade to Starter or higher to unlock unlimited POS bills, table management, bill history reprints, and thermal KOT/GST invoice printing."
      >
        {activeTab === 'terminal' && (
          <>
            {/* Visual Table Floor Strip */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <LayoutGrid className="h-4 w-4 text-orange-600" />
                  Floor Tables ({localTableCount}) &amp; Quick Counter
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-3 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Available
                    </span>
                    <span className="inline-flex items-center gap-1 text-orange-700">
                      <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Occupied / Running
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
                    <button
                      type="button"
                      disabled={updatingTables || localTableCount <= 0}
                      onClick={() => handleChangeTableCount(-1)}
                      title="Remove Last Table"
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 font-bold text-slate-700 shadow-2xs hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                    >
                      <Minus className="h-3 w-3" />
                      Table
                    </button>
                    <button
                      type="button"
                      disabled={updatingTables}
                      onClick={() => handleChangeTableCount(1)}
                      title="Add New Table"
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-bold text-white hover:bg-slate-800 disabled:opacity-40"
                    >
                      <Plus className="h-3 w-3" />
                      Add Table
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectTarget('counter')}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                    selectedTable === 'counter'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <ShoppingBag className="h-3.5 w-3.5 text-orange-400" />
                  <span>Quick Counter</span>
                  {counterLiveTotal > 0 && (
                    <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                      ₹{counterLiveTotal.toFixed(0)}
                    </span>
                  )}
                </button>

                {Array.from({ length: Math.max(0, localTableCount) }, (_, idx) =>
                  String(idx + 1)
                ).map((tbl) => {
                  const isOccupied = occupiedTableSet.has(tbl);
                  const isSelected = selectedTable === tbl;
                  const tblDraft = draftsByTarget[tbl];
                  const dbRunning = runningOrders.find(
                    (o) => normalizeTableKey(o.table_number) === tbl
                  );

                  const rawSub =
                    tblDraft && (tblDraft.hasUnsentEdits || tblDraft.cart.length > 0)
                      ? tblDraft.cart.reduce((sum, l) => sum + l.unit_price * l.quantity, 0)
                      : Number(dbRunning?.subtotal ?? 0);
                  const disc =
                    tblDraft && (tblDraft.hasUnsentEdits || tblDraft.cart.length > 0)
                      ? Math.min(rawSub, Math.max(0, Number(tblDraft.discountAmount) || 0))
                      : Number(dbRunning?.coupon_discount ?? 0);
                  const gst = Math.round(((rawSub - disc) * taxPct) / 100 * 100) / 100;
                  const liveBillTotal = Math.max(0, rawSub - disc + gst);

                  return (
                    <button
                      key={tbl}
                      type="button"
                      onClick={() => handleSelectTarget(tbl)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                        isSelected
                          ? 'border-orange-600 bg-orange-600 text-white shadow-xs'
                          : isOccupied
                            ? 'border-orange-300 bg-orange-50 text-orange-900'
                            : 'border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100'
                      }`}
                    >
                      <span>T-{tbl}</span>
                      {isOccupied && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            isSelected
                              ? 'bg-white text-orange-700'
                              : 'bg-orange-600 text-white'
                          }`}
                        >
                          ₹{liveBillTotal.toFixed(0)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Main 2-Column POS Terminal */}
            <div className="mt-5 grid gap-5 lg:grid-cols-12">
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Quick search dish..."
                      className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryId('all')}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
                      selectedCategoryId === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    All
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
                        selectedCategoryId === cat.id
                          ? 'bg-orange-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>

                <div className="grid max-h-[520px] grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-3">
                  {filteredMenu.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addDishToPos(item)}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-left transition hover:border-orange-500 hover:bg-orange-50/40"
                    >
                      <div className="flex items-start gap-1.5">
                        <span
                          className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                            item.is_veg ? 'bg-green-600' : 'bg-red-600'
                          }`}
                        />
                        <span className="line-clamp-2 text-xs font-bold text-slate-900">
                          {item.name}
                        </span>
                      </div>
                      <div className="mt-2 text-sm font-extrabold text-orange-600">
                        ₹{Number(item.price).toFixed(0)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Receipt className="h-5 w-5 text-orange-600" />
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900">
                          {selectedTable === 'counter'
                            ? 'Quick Counter Bill'
                            : `Table #${selectedTable} Order`}
                        </h2>
                        {activeRunningOrder && (
                          <div className="text-[10px] font-bold text-emerald-700">
                            Active Ticket: {activeRunningOrder.order_number}
                          </div>
                        )}
                        {currentDraft.hasUnsentEdits && selectedTable !== 'counter' && (
                          <div className="text-[10px] font-bold text-amber-600">
                            Unsent items preserved — tap Send KOT to save to kitchen
                          </div>
                        )}
                      </div>
                    </div>
                    {cart.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearCurrentCart}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) =>
                        updateCurrentDraft((d) => ({
                          ...d,
                          customerName: e.target.value,
                          hasUnsentEdits: true,
                        }))
                      }
                      placeholder="Guest Name (Optional)"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="tel"
                      maxLength={10}
                      value={customerPhone}
                      onChange={(e) =>
                        updateCurrentDraft((d) => ({
                          ...d,
                          customerPhone: e.target.value.replace(/\D/g, ''),
                          hasUnsentEdits: true,
                        }))
                      }
                      placeholder="Mobile (Optional)"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>

                  <div className="max-h-56 space-y-2 overflow-y-auto">
                    {cart.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                        Tap dishes on the left to build bill
                      </div>
                    ) : (
                      cart.map((line, idx) => (
                        <div
                          key={`${line.menu_item_id}-${idx}`}
                          className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <div className="truncate font-bold text-slate-900">{line.name}</div>
                            <div className="text-[11px] text-slate-500">
                              ₹{line.unit_price} × {line.quantity}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateCartQty(idx, -1)}
                              className="rounded-lg border border-slate-300 bg-white p-1"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-5 text-center font-extrabold">{line.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(idx, 1)}
                              className="rounded-lg border border-slate-300 bg-white p-1 text-orange-600"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>

                          <div className="w-16 text-right font-extrabold text-slate-900">
                            ₹{(line.unit_price * line.quantity).toFixed(0)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-200 pt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600">Discount (₹)</span>
                    <input
                      type="number"
                      min={0}
                      value={discountAmount}
                      onChange={(e) =>
                        updateCurrentDraft((d) => ({
                          ...d,
                          discountAmount: Number(e.target.value),
                          hasUnsentEdits: true,
                        }))
                      }
                      className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-right font-bold"
                    />
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between text-slate-500">
                      <span>Subtotal</span>
                      <span>₹{subtotal.toFixed(2)}</span>
                    </div>
                    {taxAmount > 0 && (
                      <div className="flex justify-between text-slate-500">
                        <span>GST ({taxPct}%)</span>
                        <span>₹{taxAmount.toFixed(2)}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1 text-base font-extrabold text-slate-900">
                      <span>Payable Total</span>
                      <span>₹{grandTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(['cash', 'upi', 'card'] as const).map((pm) => (
                      <button
                        key={pm}
                        type="button"
                        onClick={() => setPaymentMethod(pm)}
                        className={`rounded-xl border py-2 text-xs font-extrabold uppercase ${
                          paymentMethod === pm
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {pm}
                      </button>
                    ))}
                  </div>

                  {statusBanner && (
                    <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      {statusBanner}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    {selectedTable !== 'counter' && (
                      <button
                        type="button"
                        disabled={processing || cart.length === 0}
                        onClick={() => handleSaveOrSettle(false, 'kot')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-white py-2.5 text-xs font-extrabold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Utensils className="h-3.5 w-3.5 text-orange-600" />
                        Send KOT
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={processing || cart.length === 0}
                      onClick={() => handleSaveOrSettle(true, 'bill')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50 ${
                        selectedTable === 'counter' ? 'col-span-2' : ''
                      }`}
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Settle &amp; Print Bill
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === 'history' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Total Settled Sales</span>
                  <IndianRupee className="h-4 w-4 text-slate-700" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-slate-900">
                  ₹{paymentSummary.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </div>
                <div className="mt-1 text-[11px] font-semibold text-slate-500">
                  {paymentSummary.totalCount} settled bill(s)
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
                  <span>Cash Settled</span>
                  <Banknote className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-emerald-950">
                  ₹{paymentSummary.cashAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </div>
                <div className="mt-1 text-[11px] font-bold text-emerald-700">
                  {paymentSummary.cashCount} bill(s) via Cash / COD
                </div>
              </div>

              <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-800">
                  <span>UPI / QR Accepted</span>
                  <Smartphone className="h-4 w-4 text-blue-600" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-blue-950">
                  ₹{paymentSummary.upiAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </div>
                <div className="mt-1 text-[11px] font-bold text-blue-700">
                  {paymentSummary.upiCount} bill(s) via UPI / Online
                </div>
              </div>

              <div className="rounded-2xl border border-purple-200 bg-purple-50/60 p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold text-purple-800">
                  <span>Card Accepted</span>
                  <CreditCard className="h-4 w-4 text-purple-600" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-purple-950">
                  ₹{paymentSummary.cardAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </div>
                <div className="mt-1 text-[11px] font-bold text-purple-700">
                  {paymentSummary.cardCount} bill(s) via POS Card
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'today', label: 'Today' },
                  { id: '7d', label: 'Last 7 Days' },
                  { id: '30d', label: 'Last 30 Days' },
                  { id: 'all', label: 'All Time' },
                ].map((df) => (
                  <button
                    key={df.id}
                    type="button"
                    onClick={() => setHistoryDateFilter(df.id as typeof historyDateFilter)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                      historyDateFilter === df.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {df.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={historyPaymentFilter}
                  onChange={(e) => setHistoryPaymentFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
                >
                  <option value="all">All Payment Modes</option>
                  <option value="cash">Cash / COD Only</option>
                  <option value="upi">UPI / Online Only</option>
                  <option value="card">Card Only</option>
                </select>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Bill #, guest, table..."
                    className="rounded-xl border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Bill #</th>
                      <th className="px-4 py-3">Date &amp; Time</th>
                      <th className="px-4 py-3">Table / Type</th>
                      <th className="px-4 py-3">Guest</th>
                      <th className="px-4 py-3">Items</th>
                      <th className="px-4 py-3">Payment Mode</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBills.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                          No settled bills match this filter.
                        </td>
                      </tr>
                    ) : (
                      filteredBills.map((bill) => {
                        const pm = (bill.payment_method || 'cash').toUpperCase();
                        return (
                          <tr key={bill.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono font-extrabold text-slate-900">
                              {bill.order_number || bill.id.slice(0, 8).toUpperCase()}
                            </td>
                            <td className="px-4 py-3 text-slate-500">
                              {new Date(bill.created_at).toLocaleString('en-IN', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </td>
                            <td className="px-4 py-3 font-semibold uppercase text-slate-700">
                              {bill.table_number
                                ? `Table #${bill.table_number}`
                                : bill.order_type.replace('_', ' ')}
                            </td>
                            <td className="px-4 py-3 font-medium text-slate-800">
                              {bill.customer_name || 'Walk-in Guest'}
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {(bill.order_items ?? [])
                                .map((i) => `${i.quantity}× ${i.item_name}`)
                                .join(', ') || '—'}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                  pm === 'CASH' || pm === 'COD'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : pm === 'UPI' || pm === 'ONLINE'
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-purple-100 text-purple-800'
                                }`}
                              >
                                {pm}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-extrabold text-slate-900">
                              ₹{Number(bill.total_amount).toFixed(2)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleReprintHistoricalBill(bill)}
                                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-orange-50 hover:text-orange-700"
                              >
                                <Printer className="h-3.5 w-3.5 text-orange-600" />
                                Reprint Bill
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </FeatureGate>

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


////////////////////////////////////////////////////
//////////////////////////////////////////////////////

// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import {
//   LayoutGrid,
//   Plus,
//   Minus,
//   Printer,
//   CheckCircle2,
//   Search,
//   Utensils,
//   ShoppingBag,
//   Trash2,
//   Receipt,
//   History,
//   Banknote,
//   Smartphone,
//   CreditCard,
//   IndianRupee,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import { FeatureGate } from '@/components/FeatureGate';
// import {
//   ThermalReceiptPrintModal,
//   type PrintableOrderData,
// } from '@/components/ThermalReceiptPrintModal';

// interface PosMenuItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
// }

// interface PosCategory {
//   id: string;
//   name: string;
// }

// interface PosOrderItemRow {
//   id: string;
//   menu_item_id: string | null;
//   item_name: string;
//   variant_name?: string | null;
//   addons?: { name: string; price: number }[];
//   unit_price: number;
//   quantity: number;
//   total_price: number;
// }

// interface PosOrderRecord {
//   id: string;
//   order_number: string;
//   order_type: string;
//   status: string;
//   table_number: string | null;
//   customer_name: string | null;
//   customer_phone: string | null;
//   delivery_address?: string | null;
//   subtotal: number;
//   coupon_code?: string | null;
//   coupon_discount: number;
//   wallet_discount?: number;
//   delivery_fee?: number;
//   tax_amount: number;
//   total_amount: number;
//   payment_method: string;
//   payment_status: string;
//   created_at: string;
//   order_items?: PosOrderItemRow[];
// }

// interface PosCartLine {
//   menu_item_id: string;
//   name: string;
//   unit_price: number;
//   quantity: number;
// }

// interface TableDraftState {
//   cart: PosCartLine[];
//   customerName: string;
//   customerPhone: string;
//   discountAmount: number;
//   hasUnsentEdits: boolean;
// }

// const EMPTY_DRAFT: TableDraftState = {
//   cart: [],
//   customerName: '',
//   customerPhone: '',
//   discountAmount: 0,
//   hasUnsentEdits: false,
// };

// export const PosBillingPage: React.FC = () => {
//   const { activeOrg, activeOutlet, activeOutletSettings, refreshTenantData } = useTenant();

//   const [activeTab, setActiveTab] = useState<'terminal' | 'history'>('terminal');

//   const [categories, setCategories] = useState<PosCategory[]>([]);
//   const [menuItems, setMenuItems] = useState<PosMenuItem[]>([]);
//   const [runningOrders, setRunningOrders] = useState<PosOrderRecord[]>([]);
//   const [settledBills, setSettledBills] = useState<PosOrderRecord[]>([]);
//   const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');

//   // Dynamic Table Count
//   const [localTableCount, setLocalTableCount] = useState<number>(10);
//   const [updatingTables, setUpdatingTables] = useState(false);

//   // Selected Table ('counter' or '1'..'N') & Per-Table Draft Store
//   const [selectedTable, setSelectedTable] = useState<string>('counter');
//   const [draftsByTarget, setDraftsByTarget] = useState<Record<string, TableDraftState>>({});

//   const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card'>('cash');
//   const [processing, setProcessing] = useState(false);
//   const [statusBanner, setStatusBanner] = useState<string | null>(null);

//   // Bill History Filters
//   const [historyDateFilter, setHistoryDateFilter] = useState<'today' | '7d' | '30d' | 'all'>('today');
//   const [historyPaymentFilter, setHistoryPaymentFilter] = useState<string>('all');
//   const [historySearch, setHistorySearch] = useState('');

//   // Print Modal
//   const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
//   const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

//   const taxPct = Number(activeOutletSettings?.tax_percent ?? 5);

//   useEffect(() => {
//     setLocalTableCount(Number(activeOutletSettings?.table_count ?? 10));
//   }, [activeOutletSettings?.table_count]);

//   const loadPosData = useCallback(async () => {
//     if (!activeOutlet?.id) return;

//     const [catRes, itemRes, runningRes, settledRes] = await Promise.all([
//       supabase
//         .from('menu_categories')
//         .select('id, name')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('is_active', true)
//         .order('sort_order', { ascending: true }),
//       supabase
//         .from('menu_items')
//         .select('id, category_id, name, price, is_veg, is_available')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('is_available', true)
//         .order('name', { ascending: true }),
//       supabase
//         .from('orders')
//         .select('*, order_items(*)')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('order_type', 'dine_in')
//         .not('status', 'in', '("completed","cancelled")')
//         .order('created_at', { ascending: false }),
//       supabase
//         .from('orders')
//         .select('*, order_items(*)')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('status', 'completed')
//         .order('created_at', { ascending: false })
//         .limit(300),
//     ]);

//     if (catRes.data) setCategories(catRes.data as PosCategory[]);
//     if (itemRes.data) setMenuItems(itemRes.data as PosMenuItem[]);
//     if (settledRes.data) setSettledBills(settledRes.data as PosOrderRecord[]);

//     if (runningRes.data) {
//       const dbRunning = runningRes.data as PosOrderRecord[];
//       setRunningOrders(dbRunning);

//       // Sync DB running orders into draftsByTarget without overwriting tables that have unsent local edits
//       setDraftsByTarget((prev) => {
//         const next: Record<string, TableDraftState> = { ...prev };
//         const activeDbTables = new Set<string>();

//         dbRunning.forEach((ord) => {
//           const tblKey = String(ord.table_number ?? '');
//           if (!tblKey) return;
//           activeDbTables.add(tblKey);

//           if (!next[tblKey]?.hasUnsentEdits) {
//             next[tblKey] = {
//               cart: (ord.order_items ?? []).map((it) => ({
//                 menu_item_id: it.menu_item_id ?? '',
//                 name: it.item_name,
//                 unit_price: Number(it.unit_price),
//                 quantity: Number(it.quantity),
//               })),
//               customerName: ord.customer_name ?? '',
//               customerPhone: ord.customer_phone ?? '',
//               discountAmount: Number(ord.coupon_discount || 0),
//               hasUnsentEdits: false,
//             };
//           }
//         });

//         return next;
//       });
//     }
//   }, [activeOutlet?.id]);

//   useEffect(() => {
//     loadPosData();
//   }, [loadPosData]);

//   // Active running DB order for the currently selected table (if any)
//   const activeRunningOrder = useMemo(() => {
//     if (selectedTable === 'counter') return null;
//     return runningOrders.find((o) => String(o.table_number) === selectedTable) ?? null;
//   }, [selectedTable, runningOrders]);

//   // Current draft for the active target ('counter' or table number)
//   const currentDraft: TableDraftState = draftsByTarget[selectedTable] ?? EMPTY_DRAFT;
//   const cart = currentDraft.cart;
//   const customerName = currentDraft.customerName;
//   const customerPhone = currentDraft.customerPhone;
//   const discountAmount = currentDraft.discountAmount;

//   const updateCurrentDraft = (updater: (prev: TableDraftState) => TableDraftState) => {
//     setDraftsByTarget((prev) => {
//       const existing = prev[selectedTable] ?? EMPTY_DRAFT;
//       return {
//         ...prev,
//         [selectedTable]: updater(existing),
//       };
//     });
//   };

//   const occupiedTableSet = useMemo(() => {
//     const set = new Set<string>();
//     runningOrders.forEach((o) => {
//       if (o.table_number) set.add(String(o.table_number));
//     });
//     // Also mark tables with unsent local items as occupied so cashier sees them immediately
//     Object.entries(draftsByTarget).forEach(([key, draft]) => {
//       if (key !== 'counter' && draft.cart.length > 0) {
//         set.add(key);
//       }
//     });
//     return set;
//   }, [runningOrders, draftsByTarget]);

//   // Add or Remove Floor Tables
//   const handleChangeTableCount = async (delta: number) => {
//     if (!activeOutlet?.id || updatingTables) return;
//     const nextCount = localTableCount + delta;
//     if (nextCount < 0) return;

//     if (delta < 0 && occupiedTableSet.has(String(localTableCount))) {
//       setStatusBanner(
//         `Cannot remove Table T-${localTableCount} while it has an active order or items.`
//       );
//       return;
//     }

//     setUpdatingTables(true);
//     setLocalTableCount(nextCount);

//     if (selectedTable === String(localTableCount) && delta < 0) {
//       setSelectedTable('counter');
//     }

//     await supabase
//       .from('outlet_settings')
//       .upsert(
//         {
//           outlet_id: activeOutlet.id,
//           table_count: nextCount,
//         },
//         { onConflict: 'outlet_id' }
//       );

//     await refreshTenantData();
//     setUpdatingTables(false);
//   };

//   // Switch between Counter and any Table without losing unsent or KOT items
//   const handleSelectTarget = (target: string) => {
//     setSelectedTable(target);
//     setStatusBanner(null);
//   };

//   const addDishToPos = (item: PosMenuItem) => {
//     updateCurrentDraft((draft) => {
//       const idx = draft.cart.findIndex(
//         (l) => l.menu_item_id === item.id && l.name === item.name
//       );
//       const nextCart =
//         idx >= 0
//           ? draft.cart.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l))
//           : [
//               ...draft.cart,
//               {
//                 menu_item_id: item.id,
//                 name: item.name,
//                 unit_price: Number(item.price),
//                 quantity: 1,
//               },
//             ];
//       return {
//         ...draft,
//         cart: nextCart,
//         hasUnsentEdits: true,
//       };
//     });
//   };

//   const updateCartQty = (idx: number, delta: number) => {
//     updateCurrentDraft((draft) => ({
//       ...draft,
//       cart: draft.cart
//         .map((l, i) => (i === idx ? { ...l, quantity: l.quantity + delta } : l))
//         .filter((l) => l.quantity > 0),
//       hasUnsentEdits: true,
//     }));
//   };

//   const handleClearCurrentCart = () => {
//     updateCurrentDraft((draft) => ({
//       ...draft,
//       cart: [],
//       hasUnsentEdits: true,
//     }));
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((s, l) => s + l.unit_price * l.quantity, 0),
//     [cart]
//   );
//   const safeDiscount = Math.min(subtotal, Math.max(0, Number(discountAmount) || 0));
//   const taxAmount = Math.round(((subtotal - safeDiscount) * taxPct) / 100 * 100) / 100;
//   const grandTotal = Math.max(0, subtotal - safeDiscount + taxAmount);

//   // Save Running KOT or Settle & Print Bill
//   const handleSaveOrSettle = async (settleNow: boolean, openReceiptMode: 'kot' | 'bill') => {
//     if (!activeOrg || !activeOutlet || cart.length === 0) return;
//     setProcessing(true);
//     setStatusBanner(null);

//     const isCounter = selectedTable === 'counter';
//     const orderType = isCounter ? 'takeaway' : 'dine_in';
//     const finalStatus = settleNow || isCounter ? 'completed' : 'preparing';
//     const finalPaymentStatus = settleNow || isCounter ? 'paid' : 'pending';

//     let targetOrderId = activeRunningOrder?.id ?? null;
//     let targetOrderNumber =
//       activeRunningOrder?.order_number ??
//       `POS-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

//     const orderPayload = {
//       organization_id: activeOrg.id,
//       outlet_id: activeOutlet.id,
//       order_number: targetOrderNumber,
//       order_type: orderType,
//       status: finalStatus,
//       table_number: isCounter ? null : selectedTable,
//       customer_name:
//         customerName.trim() || (isCounter ? 'Counter Guest' : `Table ${selectedTable}`),
//       customer_phone: customerPhone.trim() || null,
//       subtotal,
//       coupon_discount: safeDiscount,
//       tax_amount: taxAmount,
//       total_amount: grandTotal,
//       payment_method: paymentMethod,
//       payment_status: finalPaymentStatus,
//       kot_printed_count: openReceiptMode === 'kot' ? 1 : 0,
//       updated_at: new Date().toISOString(),
//     };

//     if (targetOrderId) {
//       await supabase.from('orders').update(orderPayload).eq('id', targetOrderId);
//       await supabase.from('order_items').delete().eq('order_id', targetOrderId);
//     } else {
//       const { data: inserted } = await supabase
//         .from('orders')
//         .insert(orderPayload)
//         .select('id, order_number')
//         .single();
//       if (inserted) {
//         targetOrderId = inserted.id;
//         targetOrderNumber = inserted.order_number;
//       }
//     }

//     if (targetOrderId) {
//       await supabase.from('order_items').insert(
//         cart.map((line) => ({
//           order_id: targetOrderId,
//           menu_item_id: line.menu_item_id || null,
//           item_name: line.name,
//           unit_price: line.unit_price,
//           quantity: line.quantity,
//           total_price: line.unit_price * line.quantity,
//         }))
//       );

//       setPrintOrder({
//         id: targetOrderId,
//         order_number: targetOrderNumber,
//         order_type: orderType,
//         table_number: isCounter ? null : selectedTable,
//         customer_name: orderPayload.customer_name,
//         customer_phone: orderPayload.customer_phone,
//         subtotal,
//         coupon_discount: safeDiscount,
//         wallet_discount: 0,
//         delivery_fee: 0,
//         tax_amount: taxAmount,
//         total_amount: grandTotal,
//         payment_method: paymentMethod,
//         payment_status: finalPaymentStatus,
//         created_at: new Date().toISOString(),
//         items: cart.map((c) => ({
//           item_name: c.name,
//           unit_price: c.unit_price,
//           quantity: c.quantity,
//           total_price: c.unit_price * c.quantity,
//         })),
//       });
//       setPrintMode(openReceiptMode);
//     }

//     if (settleNow || isCounter) {
//       setDraftsByTarget((prev) => ({
//         ...prev,
//         [selectedTable]: EMPTY_DRAFT,
//       }));
//       setStatusBanner(`Bill ${targetOrderNumber} settled via ${paymentMethod.toUpperCase()}!`);
//     } else {
//       setDraftsByTarget((prev) => ({
//         ...prev,
//         [selectedTable]: {
//           ...(prev[selectedTable] ?? EMPTY_DRAFT),
//           hasUnsentEdits: false,
//         },
//       }));
//       setStatusBanner(`KOT saved & sent to kitchen for Table #${selectedTable}!`);
//     }

//     await loadPosData();
//     setProcessing(false);
//   };

//   const handleReprintHistoricalBill = (bill: PosOrderRecord) => {
//     setPrintOrder({
//       id: bill.id,
//       order_number: bill.order_number || bill.id.slice(0, 8).toUpperCase(),
//       order_type: bill.order_type,
//       table_number: bill.table_number,
//       customer_name: bill.customer_name,
//       customer_phone: bill.customer_phone,
//       delivery_address: bill.delivery_address,
//       subtotal: Number(bill.subtotal),
//       coupon_code: bill.coupon_code,
//       coupon_discount: Number(bill.coupon_discount || 0),
//       wallet_discount: Number(bill.wallet_discount || 0),
//       delivery_fee: Number(bill.delivery_fee || 0),
//       tax_amount: Number(bill.tax_amount || 0),
//       total_amount: Number(bill.total_amount),
//       payment_method: bill.payment_method,
//       payment_status: bill.payment_status,
//       created_at: bill.created_at,
//       items: (bill.order_items ?? []).map((it) => ({
//         item_name: it.item_name,
//         variant_name: it.variant_name,
//         addons: Array.isArray(it.addons) ? it.addons : [],
//         unit_price: Number(it.unit_price),
//         quantity: Number(it.quantity),
//         total_price: Number(it.total_price),
//       })),
//     });
//     setPrintMode('bill');
//   };

//   // Filtered Bill History & Payment Method Breakdown
//   const filteredBills = useMemo(() => {
//     const now = Date.now();
//     const startOfToday = new Date();
//     startOfToday.setHours(0, 0, 0, 0);

//     return settledBills.filter((bill) => {
//       const createdMs = new Date(bill.created_at).getTime();
//       if (historyDateFilter === 'today' && createdMs < startOfToday.getTime()) return false;
//       if (historyDateFilter === '7d' && now - createdMs > 7 * 86400000) return false;
//       if (historyDateFilter === '30d' && now - createdMs > 30 * 86400000) return false;

//       const pm = (bill.payment_method || 'cash').toLowerCase();
//       if (historyPaymentFilter !== 'all') {
//         if (historyPaymentFilter === 'cash' && pm !== 'cash' && pm !== 'cod') return false;
//         if (historyPaymentFilter === 'upi' && pm !== 'upi' && pm !== 'online') return false;
//         if (historyPaymentFilter === 'card' && pm !== 'card') return false;
//       }

//       if (!historySearch.trim()) return true;
//       const q = historySearch.toLowerCase();
//       return (
//         (bill.order_number ?? '').toLowerCase().includes(q) ||
//         (bill.customer_name ?? '').toLowerCase().includes(q) ||
//         (bill.table_number ?? '').toLowerCase().includes(q)
//       );
//     });
//   }, [settledBills, historyDateFilter, historyPaymentFilter, historySearch]);

//   const paymentSummary = useMemo(() => {
//     let totalAmount = 0;
//     let cashAmount = 0;
//     let cashCount = 0;
//     let upiAmount = 0;
//     let upiCount = 0;
//     let cardAmount = 0;
//     let cardCount = 0;

//     filteredBills.forEach((b) => {
//       const amt = Number(b.total_amount || 0);
//       const pm = (b.payment_method || 'cash').toLowerCase();
//       totalAmount += amt;

//       if (pm === 'cash' || pm === 'cod') {
//         cashAmount += amt;
//         cashCount += 1;
//       } else if (pm === 'upi' || pm === 'online') {
//         upiAmount += amt;
//         upiCount += 1;
//       } else if (pm === 'card') {
//         cardAmount += amt;
//         cardCount += 1;
//       } else {
//         cashAmount += amt;
//         cashCount += 1;
//       }
//     });

//     return {
//       totalAmount,
//       totalCount: filteredBills.length,
//       cashAmount,
//       cashCount,
//       upiAmount,
//       upiCount,
//       cardAmount,
//       cardCount,
//     };
//   }, [filteredBills]);

//   const filteredMenu = menuItems.filter((item) => {
//     if (selectedCategoryId !== 'all' && item.category_id !== selectedCategoryId) return false;
//     if (!searchQuery.trim()) return true;
//     return item.name.toLowerCase().includes(searchQuery.toLowerCase());
//   });

//   return (
//     <div className="space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-4">
//         <div>
//           <h1 className="text-2xl font-bold text-slate-900">
//             Counter POS, Table Floor &amp; Bill History
//           </h1>
//           <p className="text-sm text-slate-500">
//             Manage floor tables, punch 1-tap bills, reprint past invoices, and track Cash / UPI / Card settlement reports.
//           </p>
//         </div>

//         <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs">
//           <button
//             type="button"
//             onClick={() => setActiveTab('terminal')}
//             className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
//               activeTab === 'terminal'
//                 ? 'bg-orange-600 text-white shadow-xs'
//                 : 'text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             <Receipt className="h-3.5 w-3.5" />
//             POS Terminal
//           </button>
//           <button
//             type="button"
//             onClick={() => {
//               setActiveTab('history');
//               loadPosData();
//             }}
//             className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
//               activeTab === 'history'
//                 ? 'bg-slate-900 text-white shadow-xs'
//                 : 'text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             <History className="h-3.5 w-3.5" />
//             Bill History &amp; Payment Report ({settledBills.length})
//           </button>
//         </div>
//       </div>

//       <FeatureGate
//         feature="billing_pos"
//         title="Counter POS & Table Billing Requires Starter Plan (₹299/mo) or Above"
//         description="Upgrade to Starter or higher to unlock unlimited POS bills, table management, bill history reprints, and thermal KOT/GST invoice printing."
//       >
//         {activeTab === 'terminal' && (
//           <>
//             {/* Visual Table Floor Strip */}
//             <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//               <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
//                 <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
//                   <LayoutGrid className="h-4 w-4 text-orange-600" />
//                   Floor Tables ({localTableCount}) &amp; Quick Counter
//                 </div>

//                 <div className="flex flex-wrap items-center gap-3">
//                   <div className="flex items-center gap-3 text-[11px] font-semibold">
//                     <span className="inline-flex items-center gap-1 text-emerald-700">
//                       <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Available
//                     </span>
//                     <span className="inline-flex items-center gap-1 text-orange-700">
//                       <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Occupied / Running
//                     </span>
//                   </div>

//                   <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
//                     <button
//                       type="button"
//                       disabled={updatingTables || localTableCount <= 0}
//                       onClick={() => handleChangeTableCount(-1)}
//                       title="Remove Last Table"
//                       className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 font-bold text-slate-700 shadow-2xs hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
//                     >
//                       <Minus className="h-3 w-3" />
//                       Table
//                     </button>
//                     <button
//                       type="button"
//                       disabled={updatingTables}
//                       onClick={() => handleChangeTableCount(1)}
//                       title="Add New Table"
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-bold text-white hover:bg-slate-800 disabled:opacity-40"
//                     >
//                       <Plus className="h-3 w-3" />
//                       Add Table
//                     </button>
//                   </div>
//                 </div>
//               </div>

//               <div className="flex flex-wrap gap-2">
//                 {(() => {
//                   const counterSubtotal =
//                     draftsByTarget['counter']?.cart.reduce(
//                       (s, i) => s + i.unit_price * i.quantity,
//                       0
//                     ) ?? 0;
//                   return (
//                     <button
//                       type="button"
//                       onClick={() => handleSelectTarget('counter')}
//                       className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
//                         selectedTable === 'counter'
//                           ? 'border-slate-900 bg-slate-900 text-white'
//                           : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
//                       }`}
//                     >
//                       <ShoppingBag className="h-3.5 w-3.5 text-orange-400" />
//                       <span>Quick Counter</span>
//                       {counterSubtotal > 0 && (
//                         <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
//                           ₹{counterSubtotal.toFixed(0)}
//                         </span>
//                       )}
//                     </button>
//                   );
//                 })()}

//                 {Array.from({ length: Math.max(0, localTableCount) }, (_, idx) =>
//                   String(idx + 1)
//                 ).map((tbl) => {
//                   const isOccupied = occupiedTableSet.has(tbl);
//                   const isSelected = selectedTable === tbl;
//                   const tblDraft = draftsByTarget[tbl];
//                   const dbRunning = runningOrders.find(
//                     (o) => String(o.table_number) === tbl
//                   );

//                   // Compute live running bill amount (including discount & GST)
//                   const rawSub = tblDraft
//                     ? tblDraft.cart.reduce((sum, l) => sum + l.unit_price * l.quantity, 0)
//                     : Number(dbRunning?.subtotal ?? 0);
//                   const disc = tblDraft
//                     ? Math.min(rawSub, Math.max(0, Number(tblDraft.discountAmount) || 0))
//                     : Number(dbRunning?.coupon_discount ?? 0);
//                   const gst = Math.round(((rawSub - disc) * taxPct) / 100 * 100) / 100;
//                   const liveBillTotal = Math.max(0, rawSub - disc + gst);

//                   return (
//                     <button
//                       key={tbl}
//                       type="button"
//                       onClick={() => handleSelectTarget(tbl)}
//                       className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
//                         isSelected
//                           ? 'border-orange-600 bg-orange-600 text-white shadow-xs'
//                           : isOccupied
//                             ? 'border-orange-300 bg-orange-50 text-orange-900'
//                             : 'border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100'
//                       }`}
//                     >
//                       <span>T-{tbl}</span>
//                       {isOccupied && (
//                         <span
//                           className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
//                             isSelected
//                               ? 'bg-white text-orange-700'
//                               : 'bg-orange-600 text-white'
//                           }`}
//                         >
//                           ₹{liveBillTotal.toFixed(0)}
//                         </span>
//                       )}
//                     </button>
//                   );
//                 })}
//               </div>
//             </div>

//             {/* Main 2-Column POS Terminal */}
//             <div className="mt-5 grid gap-5 lg:grid-cols-12">
//               {/* Left 7 Cols: 1-Tap Menu Grid */}
//               <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-7">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <div className="relative flex-1">
//                     <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
//                     <input
//                       type="text"
//                       value={searchQuery}
//                       onChange={(e) => setSearchQuery(e.target.value)}
//                       placeholder="Quick search dish..."
//                       className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-orange-500 focus:outline-none"
//                     />
//                   </div>
//                 </div>

//                 <div className="flex gap-1.5 overflow-x-auto pb-1">
//                   <button
//                     type="button"
//                     onClick={() => setSelectedCategoryId('all')}
//                     className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
//                       selectedCategoryId === 'all'
//                         ? 'bg-slate-900 text-white'
//                         : 'bg-slate-100 text-slate-700'
//                     }`}
//                   >
//                     All
//                   </button>
//                   {categories.map((cat) => (
//                     <button
//                       key={cat.id}
//                       type="button"
//                       onClick={() => setSelectedCategoryId(cat.id)}
//                       className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
//                         selectedCategoryId === cat.id
//                           ? 'bg-orange-600 text-white'
//                           : 'bg-slate-100 text-slate-700'
//                       }`}
//                     >
//                       {cat.name}
//                     </button>
//                   ))}
//                 </div>

//                 <div className="grid max-h-[520px] grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-3">
//                   {filteredMenu.map((item) => (
//                     <button
//                       key={item.id}
//                       type="button"
//                       onClick={() => addDishToPos(item)}
//                       className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-left transition hover:border-orange-500 hover:bg-orange-50/40"
//                     >
//                       <div className="flex items-start gap-1.5">
//                         <span
//                           className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
//                             item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                           }`}
//                         />
//                         <span className="line-clamp-2 text-xs font-bold text-slate-900">
//                           {item.name}
//                         </span>
//                       </div>
//                       <div className="mt-2 text-sm font-extrabold text-orange-600">
//                         ₹{Number(item.price).toFixed(0)}
//                       </div>
//                     </button>
//                   ))}
//                 </div>
//               </div>

//               {/* Right 5 Cols: Active Order Ticket & Settlement */}
//               <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
//                 <div className="space-y-4">
//                   <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//                     <div className="flex items-center gap-2">
//                       <Receipt className="h-5 w-5 text-orange-600" />
//                       <div>
//                         <h2 className="text-base font-extrabold text-slate-900">
//                           {selectedTable === 'counter'
//                             ? 'Quick Counter Bill'
//                             : `Table #${selectedTable} Order`}
//                         </h2>
//                         {currentDraft.hasUnsentEdits && selectedTable !== 'counter' && (
//                           <div className="text-[10px] font-bold text-amber-600">
//                             Unsent items preserved — tap Send KOT to save to kitchen
//                           </div>
//                         )}
//                       </div>
//                     </div>
//                     {cart.length > 0 && (
//                       <button
//                         type="button"
//                         onClick={handleClearCurrentCart}
//                         className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
//                       >
//                         <Trash2 className="h-3.5 w-3.5" />
//                         Clear
//                       </button>
//                     )}
//                   </div>

//                   <div className="grid grid-cols-2 gap-2">
//                     <input
//                       type="text"
//                       value={customerName}
//                       onChange={(e) =>
//                         updateCurrentDraft((d) => ({
//                           ...d,
//                           customerName: e.target.value,
//                           hasUnsentEdits: true,
//                         }))
//                       }
//                       placeholder="Guest Name (Optional)"
//                       className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
//                     />
//                     <input
//                       type="tel"
//                       maxLength={10}
//                       value={customerPhone}
//                       onChange={(e) =>
//                         updateCurrentDraft((d) => ({
//                           ...d,
//                           customerPhone: e.target.value.replace(/\D/g, ''),
//                           hasUnsentEdits: true,
//                         }))
//                       }
//                       placeholder="Mobile (Optional)"
//                       className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
//                     />
//                   </div>

//                   {/* Ticket Line Items */}
//                   <div className="max-h-56 space-y-2 overflow-y-auto">
//                     {cart.length === 0 ? (
//                       <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
//                         Tap dishes on the left to build bill
//                       </div>
//                     ) : (
//                       cart.map((line, idx) => (
//                         <div
//                           key={`${line.menu_item_id}-${idx}`}
//                           className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
//                         >
//                           <div className="min-w-0 flex-1 pr-2">
//                             <div className="truncate font-bold text-slate-900">{line.name}</div>
//                             <div className="text-[11px] text-slate-500">
//                               ₹{line.unit_price} × {line.quantity}
//                             </div>
//                           </div>

//                           <div className="flex items-center gap-1.5">
//                             <button
//                               type="button"
//                               onClick={() => updateCartQty(idx, -1)}
//                               className="rounded-lg border border-slate-300 bg-white p-1"
//                             >
//                               <Minus className="h-3 w-3" />
//                             </button>
//                             <span className="w-5 text-center font-extrabold">{line.quantity}</span>
//                             <button
//                               type="button"
//                               onClick={() => updateCartQty(idx, 1)}
//                               className="rounded-lg border border-slate-300 bg-white p-1 text-orange-600"
//                             >
//                               <Plus className="h-3 w-3" />
//                             </button>
//                           </div>

//                           <div className="w-16 text-right font-extrabold text-slate-900">
//                             ₹{(line.unit_price * line.quantity).toFixed(0)}
//                           </div>
//                         </div>
//                       ))
//                     )}
//                   </div>
//                 </div>

//                 {/* Totals & Payment Settlement */}
//                 <div className="mt-4 space-y-3 border-t border-slate-200 pt-3">
//                   <div className="flex items-center justify-between text-xs">
//                     <span className="font-semibold text-slate-600">Discount (₹)</span>
//                     <input
//                       type="number"
//                       min={0}
//                       value={discountAmount}
//                       onChange={(e) =>
//                         updateCurrentDraft((d) => ({
//                           ...d,
//                           discountAmount: Number(e.target.value),
//                           hasUnsentEdits: true,
//                         }))
//                       }
//                       className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-right font-bold"
//                     />
//                   </div>

//                   <div className="space-y-1 text-xs">
//                     <div className="flex justify-between text-slate-500">
//                       <span>Subtotal</span>
//                       <span>₹{subtotal.toFixed(2)}</span>
//                     </div>
//                     {taxAmount > 0 && (
//                       <div className="flex justify-between text-slate-500">
//                         <span>GST ({taxPct}%)</span>
//                         <span>₹{taxAmount.toFixed(2)}</span>
//                       </div>
//                     )}
//                     <div className="flex justify-between pt-1 text-base font-extrabold text-slate-900">
//                       <span>Payable Total</span>
//                       <span>₹{grandTotal.toFixed(2)}</span>
//                     </div>
//                   </div>

//                   <div className="grid grid-cols-3 gap-1.5">
//                     {(['cash', 'upi', 'card'] as const).map((pm) => (
//                       <button
//                         key={pm}
//                         type="button"
//                         onClick={() => setPaymentMethod(pm)}
//                         className={`rounded-xl border py-2 text-xs font-extrabold uppercase ${
//                           paymentMethod === pm
//                             ? 'border-slate-900 bg-slate-900 text-white'
//                             : 'border-slate-200 text-slate-700'
//                         }`}
//                       >
//                         {pm}
//                       </button>
//                     ))}
//                   </div>

//                   {statusBanner && (
//                     <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
//                       <CheckCircle2 className="h-4 w-4 shrink-0" />
//                       {statusBanner}
//                     </div>
//                   )}

//                   <div className="grid grid-cols-2 gap-2">
//                     {selectedTable !== 'counter' && (
//                       <button
//                         type="button"
//                         disabled={processing || cart.length === 0}
//                         onClick={() => handleSaveOrSettle(false, 'kot')}
//                         className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-white py-2.5 text-xs font-extrabold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
//                       >
//                         <Utensils className="h-3.5 w-3.5 text-orange-600" />
//                         Send KOT
//                       </button>
//                     )}

//                     <button
//                       type="button"
//                       disabled={processing || cart.length === 0}
//                       onClick={() => handleSaveOrSettle(true, 'bill')}
//                       className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50 ${
//                         selectedTable === 'counter' ? 'col-span-2' : ''
//                       }`}
//                     >
//                       <Printer className="h-3.5 w-3.5" />
//                       Settle &amp; Print Bill
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             </div>
//           </>
//         )}

//         {/* TAB 2: SETTLED BILL HISTORY, REPRINT & PAYMENT MODE REPORT */}
//         {activeTab === 'history' && (
//           <div className="space-y-6">
//             <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
//               <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
//                   <span>Total Settled Sales</span>
//                   <IndianRupee className="h-4 w-4 text-slate-700" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-slate-900">
//                   ₹{paymentSummary.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-semibold text-slate-500">
//                   {paymentSummary.totalCount} settled bill(s)
//                 </div>
//               </div>

//               <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
//                   <span>Cash Settled</span>
//                   <Banknote className="h-4 w-4 text-emerald-600" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-emerald-950">
//                   ₹{paymentSummary.cashAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-bold text-emerald-700">
//                   {paymentSummary.cashCount} bill(s) via Cash / COD
//                 </div>
//               </div>

//               <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-blue-800">
//                   <span>UPI / QR Accepted</span>
//                   <Smartphone className="h-4 w-4 text-blue-600" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-blue-950">
//                   ₹{paymentSummary.upiAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-bold text-blue-700">
//                   {paymentSummary.upiCount} bill(s) via UPI / Online
//                 </div>
//               </div>

//               <div className="rounded-2xl border border-purple-200 bg-purple-50/60 p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-purple-800">
//                   <span>Card Accepted</span>
//                   <CreditCard className="h-4 w-4 text-purple-600" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-purple-950">
//                   ₹{paymentSummary.cardAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-bold text-purple-700">
//                   {paymentSummary.cardCount} bill(s) via POS Card
//                 </div>
//               </div>
//             </div>

//             <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//               <div className="flex flex-wrap gap-1.5">
//                 {[
//                   { id: 'today', label: 'Today' },
//                   { id: '7d', label: 'Last 7 Days' },
//                   { id: '30d', label: 'Last 30 Days' },
//                   { id: 'all', label: 'All Time' },
//                 ].map((df) => (
//                   <button
//                     key={df.id}
//                     type="button"
//                     onClick={() => setHistoryDateFilter(df.id as typeof historyDateFilter)}
//                     className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
//                       historyDateFilter === df.id
//                         ? 'bg-slate-900 text-white'
//                         : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
//                     }`}
//                   >
//                     {df.label}
//                   </button>
//                 ))}
//               </div>

//               <div className="flex flex-wrap items-center gap-2">
//                 <select
//                   value={historyPaymentFilter}
//                   onChange={(e) => setHistoryPaymentFilter(e.target.value)}
//                   className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
//                 >
//                   <option value="all">All Payment Modes</option>
//                   <option value="cash">Cash / COD Only</option>
//                   <option value="upi">UPI / Online Only</option>
//                   <option value="card">Card Only</option>
//                 </select>

//                 <div className="relative">
//                   <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
//                   <input
//                     type="text"
//                     value={historySearch}
//                     onChange={(e) => setHistorySearch(e.target.value)}
//                     placeholder="Bill #, guest, table..."
//                     className="rounded-xl border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-orange-500 focus:outline-none"
//                   />
//                 </div>
//               </div>
//             </div>

//             <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
//               <div className="overflow-x-auto">
//                 <table className="w-full text-left text-xs">
//                   <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
//                     <tr>
//                       <th className="px-4 py-3">Bill #</th>
//                       <th className="px-4 py-3">Date &amp; Time</th>
//                       <th className="px-4 py-3">Table / Type</th>
//                       <th className="px-4 py-3">Guest</th>
//                       <th className="px-4 py-3">Items</th>
//                       <th className="px-4 py-3">Payment Mode</th>
//                       <th className="px-4 py-3 text-right">Amount</th>
//                       <th className="px-4 py-3 text-right">Action</th>
//                     </tr>
//                   </thead>
//                   <tbody className="divide-y divide-slate-100">
//                     {filteredBills.length === 0 ? (
//                       <tr>
//                         <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
//                           No settled bills match this filter.
//                         </td>
//                       </tr>
//                     ) : (
//                       filteredBills.map((bill) => {
//                         const pm = (bill.payment_method || 'cash').toUpperCase();
//                         return (
//                           <tr key={bill.id} className="hover:bg-slate-50/70">
//                             <td className="px-4 py-3 font-mono font-extrabold text-slate-900">
//                               {bill.order_number || bill.id.slice(0, 8).toUpperCase()}
//                             </td>
//                             <td className="px-4 py-3 text-slate-500">
//                               {new Date(bill.created_at).toLocaleString('en-IN', {
//                                 dateStyle: 'short',
//                                 timeStyle: 'short',
//                               })}
//                             </td>
//                             <td className="px-4 py-3 font-semibold uppercase text-slate-700">
//                               {bill.table_number
//                                 ? `Table #${bill.table_number}`
//                                 : bill.order_type.replace('_', ' ')}
//                             </td>
//                             <td className="px-4 py-3 font-medium text-slate-800">
//                               {bill.customer_name || 'Walk-in Guest'}
//                             </td>
//                             <td className="px-4 py-3 text-slate-600">
//                               {(bill.order_items ?? [])
//                                 .map((i) => `${i.quantity}× ${i.item_name}`)
//                                 .join(', ') || '—'}
//                             </td>
//                             <td className="px-4 py-3">
//                               <span
//                                 className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
//                                   pm === 'CASH' || pm === 'COD'
//                                     ? 'bg-emerald-100 text-emerald-800'
//                                     : pm === 'UPI' || pm === 'ONLINE'
//                                       ? 'bg-blue-100 text-blue-800'
//                                       : 'bg-purple-100 text-purple-800'
//                                 }`}
//                               >
//                                 {pm}
//                               </span>
//                             </td>
//                             <td className="px-4 py-3 text-right font-extrabold text-slate-900">
//                               ₹{Number(bill.total_amount).toFixed(2)}
//                             </td>
//                             <td className="px-4 py-3 text-right">
//                               <button
//                                 type="button"
//                                 onClick={() => handleReprintHistoricalBill(bill)}
//                                 className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-orange-50 hover:text-orange-700"
//                               >
//                                 <Printer className="h-3.5 w-3.5 text-orange-600" />
//                                 Reprint Bill
//                               </button>
//                             </td>
//                           </tr>
//                         );
//                       })
//                     )}
//                   </tbody>
//                 </table>
//               </div>
//             </div>
//           </div>
//         )}
//       </FeatureGate>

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


////////////////////////////////////////////////
////////////////////////////////////////////////
// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import {
//   LayoutGrid,
//   Plus,
//   Minus,
//   Printer,
//   CheckCircle2,
//   Search,
//   Utensils,
//   ShoppingBag,
//   Trash2,
//   Receipt,
//   History,
//   Banknote,
//   Smartphone,
//   CreditCard,
//   IndianRupee,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import { FeatureGate } from '@/components/FeatureGate';
// import {
//   ThermalReceiptPrintModal,
//   type PrintableOrderData,
// } from '@/components/ThermalReceiptPrintModal';

// interface PosMenuItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
// }

// interface PosCategory {
//   id: string;
//   name: string;
// }

// interface PosOrderItemRow {
//   id: string;
//   menu_item_id: string | null;
//   item_name: string;
//   variant_name?: string | null;
//   addons?: { name: string; price: number }[];
//   unit_price: number;
//   quantity: number;
//   total_price: number;
// }

// interface PosOrderRecord {
//   id: string;
//   order_number: string;
//   order_type: string;
//   status: string;
//   table_number: string | null;
//   customer_name: string | null;
//   customer_phone: string | null;
//   delivery_address?: string | null;
//   subtotal: number;
//   coupon_code?: string | null;
//   coupon_discount: number;
//   wallet_discount?: number;
//   delivery_fee?: number;
//   tax_amount: number;
//   total_amount: number;
//   payment_method: string;
//   payment_status: string;
//   created_at: string;
//   order_items?: PosOrderItemRow[];
// }

// interface PosCartLine {
//   menu_item_id: string;
//   name: string;
//   unit_price: number;
//   quantity: number;
// }

// interface TableDraftState {
//   cart: PosCartLine[];
//   customerName: string;
//   customerPhone: string;
//   discountAmount: number;
//   hasUnsentEdits: boolean;
// }

// const EMPTY_DRAFT: TableDraftState = {
//   cart: [],
//   customerName: '',
//   customerPhone: '',
//   discountAmount: 0,
//   hasUnsentEdits: false,
// };

// export const PosBillingPage: React.FC = () => {
//   const { activeOrg, activeOutlet, activeOutletSettings, refreshTenantData } = useTenant();

//   const [activeTab, setActiveTab] = useState<'terminal' | 'history'>('terminal');

//   const [categories, setCategories] = useState<PosCategory[]>([]);
//   const [menuItems, setMenuItems] = useState<PosMenuItem[]>([]);
//   const [runningOrders, setRunningOrders] = useState<PosOrderRecord[]>([]);
//   const [settledBills, setSettledBills] = useState<PosOrderRecord[]>([]);
//   const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');

//   // Dynamic Table Count
//   const [localTableCount, setLocalTableCount] = useState<number>(10);
//   const [updatingTables, setUpdatingTables] = useState(false);

//   // Selected Table ('counter' or '1'..'N') & Per-Table Draft Store
//   const [selectedTable, setSelectedTable] = useState<string>('counter');
//   const [draftsByTarget, setDraftsByTarget] = useState<Record<string, TableDraftState>>({});

//   const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card'>('cash');
//   const [processing, setProcessing] = useState(false);
//   const [statusBanner, setStatusBanner] = useState<string | null>(null);

//   // Bill History Filters
//   const [historyDateFilter, setHistoryDateFilter] = useState<'today' | '7d' | '30d' | 'all'>('today');
//   const [historyPaymentFilter, setHistoryPaymentFilter] = useState<string>('all');
//   const [historySearch, setHistorySearch] = useState('');

//   // Print Modal
//   const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
//   const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

//   const taxPct = Number(activeOutletSettings?.tax_percent ?? 5);

//   useEffect(() => {
//     setLocalTableCount(Number(activeOutletSettings?.table_count ?? 10));
//   }, [activeOutletSettings?.table_count]);

//   const loadPosData = useCallback(async () => {
//     if (!activeOutlet?.id) return;

//     const [catRes, itemRes, runningRes, settledRes] = await Promise.all([
//       supabase
//         .from('menu_categories')
//         .select('id, name')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('is_active', true)
//         .order('sort_order', { ascending: true }),
//       supabase
//         .from('menu_items')
//         .select('id, category_id, name, price, is_veg, is_available')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('is_available', true)
//         .order('name', { ascending: true }),
//       supabase
//         .from('orders')
//         .select('*, order_items(*)')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('order_type', 'dine_in')
//         .not('status', 'in', '("completed","cancelled")')
//         .order('created_at', { ascending: false }),
//       supabase
//         .from('orders')
//         .select('*, order_items(*)')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('status', 'completed')
//         .order('created_at', { ascending: false })
//         .limit(300),
//     ]);

//     if (catRes.data) setCategories(catRes.data as PosCategory[]);
//     if (itemRes.data) setMenuItems(itemRes.data as PosMenuItem[]);
//     if (settledRes.data) setSettledBills(settledRes.data as PosOrderRecord[]);

//     if (runningRes.data) {
//       const dbRunning = runningRes.data as PosOrderRecord[];
//       setRunningOrders(dbRunning);

//       // Sync DB running orders into draftsByTarget without overwriting tables that have unsent local edits
//       setDraftsByTarget((prev) => {
//         const next: Record<string, TableDraftState> = { ...prev };
//         const activeDbTables = new Set<string>();

//         dbRunning.forEach((ord) => {
//           const tblKey = String(ord.table_number ?? '');
//           if (!tblKey) return;
//           activeDbTables.add(tblKey);

//           if (!next[tblKey]?.hasUnsentEdits) {
//             next[tblKey] = {
//               cart: (ord.order_items ?? []).map((it) => ({
//                 menu_item_id: it.menu_item_id ?? '',
//                 name: it.item_name,
//                 unit_price: Number(it.unit_price),
//                 quantity: Number(it.quantity),
//               })),
//               customerName: ord.customer_name ?? '',
//               customerPhone: ord.customer_phone ?? '',
//               discountAmount: Number(ord.coupon_discount || 0),
//               hasUnsentEdits: false,
//             };
//           }
//         });

//         return next;
//       });
//     }
//   }, [activeOutlet?.id]);

//   useEffect(() => {
//     loadPosData();
//   }, [loadPosData]);

//   // Active running DB order for the currently selected table (if any)
//   const activeRunningOrder = useMemo(() => {
//     if (selectedTable === 'counter') return null;
//     return runningOrders.find((o) => String(o.table_number) === selectedTable) ?? null;
//   }, [selectedTable, runningOrders]);

//   // Current draft for the active target ('counter' or table number)
//   const currentDraft: TableDraftState = draftsByTarget[selectedTable] ?? EMPTY_DRAFT;
//   const cart = currentDraft.cart;
//   const customerName = currentDraft.customerName;
//   const customerPhone = currentDraft.customerPhone;
//   const discountAmount = currentDraft.discountAmount;

//   const updateCurrentDraft = (updater: (prev: TableDraftState) => TableDraftState) => {
//     setDraftsByTarget((prev) => {
//       const existing = prev[selectedTable] ?? EMPTY_DRAFT;
//       return {
//         ...prev,
//         [selectedTable]: updater(existing),
//       };
//     });
//   };

//   const occupiedTableSet = useMemo(() => {
//     const set = new Set<string>();
//     runningOrders.forEach((o) => {
//       if (o.table_number) set.add(String(o.table_number));
//     });
//     // Also mark tables with unsent local items as occupied so cashier sees them immediately
//     Object.entries(draftsByTarget).forEach(([key, draft]) => {
//       if (key !== 'counter' && draft.cart.length > 0) {
//         set.add(key);
//       }
//     });
//     return set;
//   }, [runningOrders, draftsByTarget]);

//   // Add or Remove Floor Tables
//   const handleChangeTableCount = async (delta: number) => {
//     if (!activeOutlet?.id || updatingTables) return;
//     const nextCount = localTableCount + delta;
//     if (nextCount < 0) return;

//     if (delta < 0 && occupiedTableSet.has(String(localTableCount))) {
//       setStatusBanner(
//         `Cannot remove Table T-${localTableCount} while it has an active order or items.`
//       );
//       return;
//     }

//     setUpdatingTables(true);
//     setLocalTableCount(nextCount);

//     if (selectedTable === String(localTableCount) && delta < 0) {
//       setSelectedTable('counter');
//     }

//     await supabase
//       .from('outlet_settings')
//       .upsert(
//         {
//           outlet_id: activeOutlet.id,
//           table_count: nextCount,
//         },
//         { onConflict: 'outlet_id' }
//       );

//     await refreshTenantData();
//     setUpdatingTables(false);
//   };

//   // Switch between Counter and any Table without losing unsent or KOT items
//   const handleSelectTarget = (target: string) => {
//     setSelectedTable(target);
//     setStatusBanner(null);
//   };

//   const addDishToPos = (item: PosMenuItem) => {
//     updateCurrentDraft((draft) => {
//       const idx = draft.cart.findIndex(
//         (l) => l.menu_item_id === item.id && l.name === item.name
//       );
//       const nextCart =
//         idx >= 0
//           ? draft.cart.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l))
//           : [
//               ...draft.cart,
//               {
//                 menu_item_id: item.id,
//                 name: item.name,
//                 unit_price: Number(item.price),
//                 quantity: 1,
//               },
//             ];
//       return {
//         ...draft,
//         cart: nextCart,
//         hasUnsentEdits: true,
//       };
//     });
//   };

//   const updateCartQty = (idx: number, delta: number) => {
//     updateCurrentDraft((draft) => ({
//       ...draft,
//       cart: draft.cart
//         .map((l, i) => (i === idx ? { ...l, quantity: l.quantity + delta } : l))
//         .filter((l) => l.quantity > 0),
//       hasUnsentEdits: true,
//     }));
//   };

//   const handleClearCurrentCart = () => {
//     updateCurrentDraft((draft) => ({
//       ...draft,
//       cart: [],
//       hasUnsentEdits: true,
//     }));
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((s, l) => s + l.unit_price * l.quantity, 0),
//     [cart]
//   );
//   const safeDiscount = Math.min(subtotal, Math.max(0, Number(discountAmount) || 0));
//   const taxAmount = Math.round(((subtotal - safeDiscount) * taxPct) / 100 * 100) / 100;
//   const grandTotal = Math.max(0, subtotal - safeDiscount + taxAmount);

//   // Save Running KOT or Settle & Print Bill
//   const handleSaveOrSettle = async (settleNow: boolean, openReceiptMode: 'kot' | 'bill') => {
//     if (!activeOrg || !activeOutlet || cart.length === 0) return;
//     setProcessing(true);
//     setStatusBanner(null);

//     const isCounter = selectedTable === 'counter';
//     const orderType = isCounter ? 'takeaway' : 'dine_in';
//     const finalStatus = settleNow || isCounter ? 'completed' : 'preparing';
//     const finalPaymentStatus = settleNow || isCounter ? 'paid' : 'pending';

//     let targetOrderId = activeRunningOrder?.id ?? null;
//     let targetOrderNumber =
//       activeRunningOrder?.order_number ??
//       `POS-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

//     const orderPayload = {
//       organization_id: activeOrg.id,
//       outlet_id: activeOutlet.id,
//       order_number: targetOrderNumber,
//       order_type: orderType,
//       status: finalStatus,
//       table_number: isCounter ? null : selectedTable,
//       customer_name:
//         customerName.trim() || (isCounter ? 'Counter Guest' : `Table ${selectedTable}`),
//       customer_phone: customerPhone.trim() || null,
//       subtotal,
//       coupon_discount: safeDiscount,
//       tax_amount: taxAmount,
//       total_amount: grandTotal,
//       payment_method: paymentMethod,
//       payment_status: finalPaymentStatus,
//       kot_printed_count: openReceiptMode === 'kot' ? 1 : 0,
//       updated_at: new Date().toISOString(),
//     };

//     if (targetOrderId) {
//       await supabase.from('orders').update(orderPayload).eq('id', targetOrderId);
//       await supabase.from('order_items').delete().eq('order_id', targetOrderId);
//     } else {
//       const { data: inserted } = await supabase
//         .from('orders')
//         .insert(orderPayload)
//         .select('id, order_number')
//         .single();
//       if (inserted) {
//         targetOrderId = inserted.id;
//         targetOrderNumber = inserted.order_number;
//       }
//     }

//     if (targetOrderId) {
//       await supabase.from('order_items').insert(
//         cart.map((line) => ({
//           order_id: targetOrderId,
//           menu_item_id: line.menu_item_id || null,
//           item_name: line.name,
//           unit_price: line.unit_price,
//           quantity: line.quantity,
//           total_price: line.unit_price * line.quantity,
//         }))
//       );

//       setPrintOrder({
//         id: targetOrderId,
//         order_number: targetOrderNumber,
//         order_type: orderType,
//         table_number: isCounter ? null : selectedTable,
//         customer_name: orderPayload.customer_name,
//         customer_phone: orderPayload.customer_phone,
//         subtotal,
//         coupon_discount: safeDiscount,
//         wallet_discount: 0,
//         delivery_fee: 0,
//         tax_amount: taxAmount,
//         total_amount: grandTotal,
//         payment_method: paymentMethod,
//         payment_status: finalPaymentStatus,
//         created_at: new Date().toISOString(),
//         items: cart.map((c) => ({
//           item_name: c.name,
//           unit_price: c.unit_price,
//           quantity: c.quantity,
//           total_price: c.unit_price * c.quantity,
//         })),
//       });
//       setPrintMode(openReceiptMode);
//     }

//     if (settleNow || isCounter) {
//       setDraftsByTarget((prev) => ({
//         ...prev,
//         [selectedTable]: EMPTY_DRAFT,
//       }));
//       setStatusBanner(`Bill ${targetOrderNumber} settled via ${paymentMethod.toUpperCase()}!`);
//     } else {
//       setDraftsByTarget((prev) => ({
//         ...prev,
//         [selectedTable]: {
//           ...(prev[selectedTable] ?? EMPTY_DRAFT),
//           hasUnsentEdits: false,
//         },
//       }));
//       setStatusBanner(`KOT saved & sent to kitchen for Table #${selectedTable}!`);
//     }

//     await loadPosData();
//     setProcessing(false);
//   };

//   const handleReprintHistoricalBill = (bill: PosOrderRecord) => {
//     setPrintOrder({
//       id: bill.id,
//       order_number: bill.order_number || bill.id.slice(0, 8).toUpperCase(),
//       order_type: bill.order_type,
//       table_number: bill.table_number,
//       customer_name: bill.customer_name,
//       customer_phone: bill.customer_phone,
//       delivery_address: bill.delivery_address,
//       subtotal: Number(bill.subtotal),
//       coupon_code: bill.coupon_code,
//       coupon_discount: Number(bill.coupon_discount || 0),
//       wallet_discount: Number(bill.wallet_discount || 0),
//       delivery_fee: Number(bill.delivery_fee || 0),
//       tax_amount: Number(bill.tax_amount || 0),
//       total_amount: Number(bill.total_amount),
//       payment_method: bill.payment_method,
//       payment_status: bill.payment_status,
//       created_at: bill.created_at,
//       items: (bill.order_items ?? []).map((it) => ({
//         item_name: it.item_name,
//         variant_name: it.variant_name,
//         addons: Array.isArray(it.addons) ? it.addons : [],
//         unit_price: Number(it.unit_price),
//         quantity: Number(it.quantity),
//         total_price: Number(it.total_price),
//       })),
//     });
//     setPrintMode('bill');
//   };

//   // Filtered Bill History & Payment Method Breakdown
//   const filteredBills = useMemo(() => {
//     const now = Date.now();
//     const startOfToday = new Date();
//     startOfToday.setHours(0, 0, 0, 0);

//     return settledBills.filter((bill) => {
//       const createdMs = new Date(bill.created_at).getTime();
//       if (historyDateFilter === 'today' && createdMs < startOfToday.getTime()) return false;
//       if (historyDateFilter === '7d' && now - createdMs > 7 * 86400000) return false;
//       if (historyDateFilter === '30d' && now - createdMs > 30 * 86400000) return false;

//       const pm = (bill.payment_method || 'cash').toLowerCase();
//       if (historyPaymentFilter !== 'all') {
//         if (historyPaymentFilter === 'cash' && pm !== 'cash' && pm !== 'cod') return false;
//         if (historyPaymentFilter === 'upi' && pm !== 'upi' && pm !== 'online') return false;
//         if (historyPaymentFilter === 'card' && pm !== 'card') return false;
//       }

//       if (!historySearch.trim()) return true;
//       const q = historySearch.toLowerCase();
//       return (
//         (bill.order_number ?? '').toLowerCase().includes(q) ||
//         (bill.customer_name ?? '').toLowerCase().includes(q) ||
//         (bill.table_number ?? '').toLowerCase().includes(q)
//       );
//     });
//   }, [settledBills, historyDateFilter, historyPaymentFilter, historySearch]);

//   const paymentSummary = useMemo(() => {
//     let totalAmount = 0;
//     let cashAmount = 0;
//     let cashCount = 0;
//     let upiAmount = 0;
//     let upiCount = 0;
//     let cardAmount = 0;
//     let cardCount = 0;

//     filteredBills.forEach((b) => {
//       const amt = Number(b.total_amount || 0);
//       const pm = (b.payment_method || 'cash').toLowerCase();
//       totalAmount += amt;

//       if (pm === 'cash' || pm === 'cod') {
//         cashAmount += amt;
//         cashCount += 1;
//       } else if (pm === 'upi' || pm === 'online') {
//         upiAmount += amt;
//         upiCount += 1;
//       } else if (pm === 'card') {
//         cardAmount += amt;
//         cardCount += 1;
//       } else {
//         cashAmount += amt;
//         cashCount += 1;
//       }
//     });

//     return {
//       totalAmount,
//       totalCount: filteredBills.length,
//       cashAmount,
//       cashCount,
//       upiAmount,
//       upiCount,
//       cardAmount,
//       cardCount,
//     };
//   }, [filteredBills]);

//   const filteredMenu = menuItems.filter((item) => {
//     if (selectedCategoryId !== 'all' && item.category_id !== selectedCategoryId) return false;
//     if (!searchQuery.trim()) return true;
//     return item.name.toLowerCase().includes(searchQuery.toLowerCase());
//   });

//   return (
//     <div className="space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-4">
//         <div>
//           <h1 className="text-2xl font-bold text-slate-900">
//             Counter POS, Table Floor &amp; Bill History
//           </h1>
//           <p className="text-sm text-slate-500">
//             Manage floor tables, punch 1-tap bills, reprint past invoices, and track Cash / UPI / Card settlement reports.
//           </p>
//         </div>

//         <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs">
//           <button
//             type="button"
//             onClick={() => setActiveTab('terminal')}
//             className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
//               activeTab === 'terminal'
//                 ? 'bg-orange-600 text-white shadow-xs'
//                 : 'text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             <Receipt className="h-3.5 w-3.5" />
//             POS Terminal
//           </button>
//           <button
//             type="button"
//             onClick={() => {
//               setActiveTab('history');
//               loadPosData();
//             }}
//             className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
//               activeTab === 'history'
//                 ? 'bg-slate-900 text-white shadow-xs'
//                 : 'text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             <History className="h-3.5 w-3.5" />
//             Bill History &amp; Payment Report ({settledBills.length})
//           </button>
//         </div>
//       </div>

//       <FeatureGate
//         feature="billing_pos"
//         title="Counter POS & Table Billing Requires Starter Plan (₹299/mo) or Above"
//         description="Upgrade to Starter or higher to unlock unlimited POS bills, table management, bill history reprints, and thermal KOT/GST invoice printing."
//       >
//         {activeTab === 'terminal' && (
//           <>
//             {/* Visual Table Floor Strip */}
//             <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//               <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
//                 <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
//                   <LayoutGrid className="h-4 w-4 text-orange-600" />
//                   Floor Tables ({localTableCount}) &amp; Quick Counter
//                 </div>

//                 <div className="flex flex-wrap items-center gap-3">
//                   <div className="flex items-center gap-3 text-[11px] font-semibold">
//                     <span className="inline-flex items-center gap-1 text-emerald-700">
//                       <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Available
//                     </span>
//                     <span className="inline-flex items-center gap-1 text-orange-700">
//                       <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Occupied / Running
//                     </span>
//                   </div>

//                   <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
//                     <button
//                       type="button"
//                       disabled={updatingTables || localTableCount <= 0}
//                       onClick={() => handleChangeTableCount(-1)}
//                       title="Remove Last Table"
//                       className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 font-bold text-slate-700 shadow-2xs hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
//                     >
//                       <Minus className="h-3 w-3" />
//                       Table
//                     </button>
//                     <button
//                       type="button"
//                       disabled={updatingTables}
//                       onClick={() => handleChangeTableCount(1)}
//                       title="Add New Table"
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-bold text-white hover:bg-slate-800 disabled:opacity-40"
//                     >
//                       <Plus className="h-3 w-3" />
//                       Add Table
//                     </button>
//                   </div>
//                 </div>
//               </div>

//               <div className="flex flex-wrap gap-2">
//                 <button
//                   type="button"
//                   onClick={() => handleSelectTarget('counter')}
//                   className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
//                     selectedTable === 'counter'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
//                   }`}
//                 >
//                   <ShoppingBag className="h-3.5 w-3.5 text-orange-400" />
//                   Quick Counter
//                   {(draftsByTarget['counter']?.cart.length ?? 0) > 0 && (
//                     <span className="rounded-full bg-orange-500 px-1.5 py-0.2 text-[10px] text-white">
//                       {draftsByTarget['counter'].cart.reduce((s, i) => s + i.quantity, 0)}
//                     </span>
//                   )}
//                 </button>

//                 {Array.from({ length: Math.max(0, localTableCount) }, (_, idx) =>
//                   String(idx + 1)
//                 ).map((tbl) => {
//                   const isOccupied = occupiedTableSet.has(tbl);
//                   const isSelected = selectedTable === tbl;
//                   const tblDraft = draftsByTarget[tbl];
//                   const itemQty =
//                     tblDraft?.cart.reduce((sum, l) => sum + l.quantity, 0) ?? 0;

//                   return (
//                     <button
//                       key={tbl}
//                       type="button"
//                       onClick={() => handleSelectTarget(tbl)}
//                       className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
//                         isSelected
//                           ? 'border-orange-600 bg-orange-600 text-white shadow-xs'
//                           : isOccupied
//                             ? 'border-orange-300 bg-orange-50 text-orange-900'
//                             : 'border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100'
//                       }`}
//                     >
//                       <span>T-{tbl}</span>
//                       {isOccupied && (
//                         <span
//                           className={`rounded-full px-1.5 py-0.2 text-[10px] ${
//                             isSelected
//                               ? 'bg-white text-orange-700'
//                               : 'bg-orange-600 text-white'
//                           }`}
//                         >
//                           {itemQty > 0 ? itemQty : '●'}
//                         </span>
//                       )}
//                     </button>
//                   );
//                 })}
//               </div>
//             </div>

//             {/* Main 2-Column POS Terminal */}
//             <div className="mt-5 grid gap-5 lg:grid-cols-12">
//               {/* Left 7 Cols: 1-Tap Menu Grid */}
//               <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-7">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <div className="relative flex-1">
//                     <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
//                     <input
//                       type="text"
//                       value={searchQuery}
//                       onChange={(e) => setSearchQuery(e.target.value)}
//                       placeholder="Quick search dish..."
//                       className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-orange-500 focus:outline-none"
//                     />
//                   </div>
//                 </div>

//                 <div className="flex gap-1.5 overflow-x-auto pb-1">
//                   <button
//                     type="button"
//                     onClick={() => setSelectedCategoryId('all')}
//                     className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
//                       selectedCategoryId === 'all'
//                         ? 'bg-slate-900 text-white'
//                         : 'bg-slate-100 text-slate-700'
//                     }`}
//                   >
//                     All
//                   </button>
//                   {categories.map((cat) => (
//                     <button
//                       key={cat.id}
//                       type="button"
//                       onClick={() => setSelectedCategoryId(cat.id)}
//                       className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
//                         selectedCategoryId === cat.id
//                           ? 'bg-orange-600 text-white'
//                           : 'bg-slate-100 text-slate-700'
//                       }`}
//                     >
//                       {cat.name}
//                     </button>
//                   ))}
//                 </div>

//                 <div className="grid max-h-[520px] grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-3">
//                   {filteredMenu.map((item) => (
//                     <button
//                       key={item.id}
//                       type="button"
//                       onClick={() => addDishToPos(item)}
//                       className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-left transition hover:border-orange-500 hover:bg-orange-50/40"
//                     >
//                       <div className="flex items-start gap-1.5">
//                         <span
//                           className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
//                             item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                           }`}
//                         />
//                         <span className="line-clamp-2 text-xs font-bold text-slate-900">
//                           {item.name}
//                         </span>
//                       </div>
//                       <div className="mt-2 text-sm font-extrabold text-orange-600">
//                         ₹{Number(item.price).toFixed(0)}
//                       </div>
//                     </button>
//                   ))}
//                 </div>
//               </div>

//               {/* Right 5 Cols: Active Order Ticket & Settlement */}
//               <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
//                 <div className="space-y-4">
//                   <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//                     <div className="flex items-center gap-2">
//                       <Receipt className="h-5 w-5 text-orange-600" />
//                       <div>
//                         <h2 className="text-base font-extrabold text-slate-900">
//                           {selectedTable === 'counter'
//                             ? 'Quick Counter Bill'
//                             : `Table #${selectedTable} Order`}
//                         </h2>
//                         {currentDraft.hasUnsentEdits && selectedTable !== 'counter' && (
//                           <div className="text-[10px] font-bold text-amber-600">
//                             Unsent items preserved — tap Send KOT to save to kitchen
//                           </div>
//                         )}
//                       </div>
//                     </div>
//                     {cart.length > 0 && (
//                       <button
//                         type="button"
//                         onClick={handleClearCurrentCart}
//                         className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
//                       >
//                         <Trash2 className="h-3.5 w-3.5" />
//                         Clear
//                       </button>
//                     )}
//                   </div>

//                   <div className="grid grid-cols-2 gap-2">
//                     <input
//                       type="text"
//                       value={customerName}
//                       onChange={(e) =>
//                         updateCurrentDraft((d) => ({
//                           ...d,
//                           customerName: e.target.value,
//                           hasUnsentEdits: true,
//                         }))
//                       }
//                       placeholder="Guest Name (Optional)"
//                       className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
//                     />
//                     <input
//                       type="tel"
//                       maxLength={10}
//                       value={customerPhone}
//                       onChange={(e) =>
//                         updateCurrentDraft((d) => ({
//                           ...d,
//                           customerPhone: e.target.value.replace(/\D/g, ''),
//                           hasUnsentEdits: true,
//                         }))
//                       }
//                       placeholder="Mobile (Optional)"
//                       className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
//                     />
//                   </div>

//                   {/* Ticket Line Items */}
//                   <div className="max-h-56 space-y-2 overflow-y-auto">
//                     {cart.length === 0 ? (
//                       <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
//                         Tap dishes on the left to build bill
//                       </div>
//                     ) : (
//                       cart.map((line, idx) => (
//                         <div
//                           key={`${line.menu_item_id}-${idx}`}
//                           className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
//                         >
//                           <div className="min-w-0 flex-1 pr-2">
//                             <div className="truncate font-bold text-slate-900">{line.name}</div>
//                             <div className="text-[11px] text-slate-500">
//                               ₹{line.unit_price} × {line.quantity}
//                             </div>
//                           </div>

//                           <div className="flex items-center gap-1.5">
//                             <button
//                               type="button"
//                               onClick={() => updateCartQty(idx, -1)}
//                               className="rounded-lg border border-slate-300 bg-white p-1"
//                             >
//                               <Minus className="h-3 w-3" />
//                             </button>
//                             <span className="w-5 text-center font-extrabold">{line.quantity}</span>
//                             <button
//                               type="button"
//                               onClick={() => updateCartQty(idx, 1)}
//                               className="rounded-lg border border-slate-300 bg-white p-1 text-orange-600"
//                             >
//                               <Plus className="h-3 w-3" />
//                             </button>
//                           </div>

//                           <div className="w-16 text-right font-extrabold text-slate-900">
//                             ₹{(line.unit_price * line.quantity).toFixed(0)}
//                           </div>
//                         </div>
//                       ))
//                     )}
//                   </div>
//                 </div>

//                 {/* Totals & Payment Settlement */}
//                 <div className="mt-4 space-y-3 border-t border-slate-200 pt-3">
//                   <div className="flex items-center justify-between text-xs">
//                     <span className="font-semibold text-slate-600">Discount (₹)</span>
//                     <input
//                       type="number"
//                       min={0}
//                       value={discountAmount}
//                       onChange={(e) =>
//                         updateCurrentDraft((d) => ({
//                           ...d,
//                           discountAmount: Number(e.target.value),
//                           hasUnsentEdits: true,
//                         }))
//                       }
//                       className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-right font-bold"
//                     />
//                   </div>

//                   <div className="space-y-1 text-xs">
//                     <div className="flex justify-between text-slate-500">
//                       <span>Subtotal</span>
//                       <span>₹{subtotal.toFixed(2)}</span>
//                     </div>
//                     {taxAmount > 0 && (
//                       <div className="flex justify-between text-slate-500">
//                         <span>GST ({taxPct}%)</span>
//                         <span>₹{taxAmount.toFixed(2)}</span>
//                       </div>
//                     )}
//                     <div className="flex justify-between pt-1 text-base font-extrabold text-slate-900">
//                       <span>Payable Total</span>
//                       <span>₹{grandTotal.toFixed(2)}</span>
//                     </div>
//                   </div>

//                   <div className="grid grid-cols-3 gap-1.5">
//                     {(['cash', 'upi', 'card'] as const).map((pm) => (
//                       <button
//                         key={pm}
//                         type="button"
//                         onClick={() => setPaymentMethod(pm)}
//                         className={`rounded-xl border py-2 text-xs font-extrabold uppercase ${
//                           paymentMethod === pm
//                             ? 'border-slate-900 bg-slate-900 text-white'
//                             : 'border-slate-200 text-slate-700'
//                         }`}
//                       >
//                         {pm}
//                       </button>
//                     ))}
//                   </div>

//                   {statusBanner && (
//                     <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
//                       <CheckCircle2 className="h-4 w-4 shrink-0" />
//                       {statusBanner}
//                     </div>
//                   )}

//                   <div className="grid grid-cols-2 gap-2">
//                     {selectedTable !== 'counter' && (
//                       <button
//                         type="button"
//                         disabled={processing || cart.length === 0}
//                         onClick={() => handleSaveOrSettle(false, 'kot')}
//                         className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-white py-2.5 text-xs font-extrabold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
//                       >
//                         <Utensils className="h-3.5 w-3.5 text-orange-600" />
//                         Send KOT
//                       </button>
//                     )}

//                     <button
//                       type="button"
//                       disabled={processing || cart.length === 0}
//                       onClick={() => handleSaveOrSettle(true, 'bill')}
//                       className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50 ${
//                         selectedTable === 'counter' ? 'col-span-2' : ''
//                       }`}
//                     >
//                       <Printer className="h-3.5 w-3.5" />
//                       Settle &amp; Print Bill
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             </div>
//           </>
//         )}

//         {/* TAB 2: SETTLED BILL HISTORY, REPRINT & PAYMENT MODE REPORT */}
//         {activeTab === 'history' && (
//           <div className="space-y-6">
//             <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
//               <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
//                   <span>Total Settled Sales</span>
//                   <IndianRupee className="h-4 w-4 text-slate-700" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-slate-900">
//                   ₹{paymentSummary.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-semibold text-slate-500">
//                   {paymentSummary.totalCount} settled bill(s)
//                 </div>
//               </div>

//               <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
//                   <span>Cash Settled</span>
//                   <Banknote className="h-4 w-4 text-emerald-600" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-emerald-950">
//                   ₹{paymentSummary.cashAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-bold text-emerald-700">
//                   {paymentSummary.cashCount} bill(s) via Cash / COD
//                 </div>
//               </div>

//               <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-blue-800">
//                   <span>UPI / QR Accepted</span>
//                   <Smartphone className="h-4 w-4 text-blue-600" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-blue-950">
//                   ₹{paymentSummary.upiAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-bold text-blue-700">
//                   {paymentSummary.upiCount} bill(s) via UPI / Online
//                 </div>
//               </div>

//               <div className="rounded-2xl border border-purple-200 bg-purple-50/60 p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-purple-800">
//                   <span>Card Accepted</span>
//                   <CreditCard className="h-4 w-4 text-purple-600" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-purple-950">
//                   ₹{paymentSummary.cardAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-bold text-purple-700">
//                   {paymentSummary.cardCount} bill(s) via POS Card
//                 </div>
//               </div>
//             </div>

//             <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//               <div className="flex flex-wrap gap-1.5">
//                 {[
//                   { id: 'today', label: 'Today' },
//                   { id: '7d', label: 'Last 7 Days' },
//                   { id: '30d', label: 'Last 30 Days' },
//                   { id: 'all', label: 'All Time' },
//                 ].map((df) => (
//                   <button
//                     key={df.id}
//                     type="button"
//                     onClick={() => setHistoryDateFilter(df.id as typeof historyDateFilter)}
//                     className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
//                       historyDateFilter === df.id
//                         ? 'bg-slate-900 text-white'
//                         : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
//                     }`}
//                   >
//                     {df.label}
//                   </button>
//                 ))}
//               </div>

//               <div className="flex flex-wrap items-center gap-2">
//                 <select
//                   value={historyPaymentFilter}
//                   onChange={(e) => setHistoryPaymentFilter(e.target.value)}
//                   className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
//                 >
//                   <option value="all">All Payment Modes</option>
//                   <option value="cash">Cash / COD Only</option>
//                   <option value="upi">UPI / Online Only</option>
//                   <option value="card">Card Only</option>
//                 </select>

//                 <div className="relative">
//                   <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
//                   <input
//                     type="text"
//                     value={historySearch}
//                     onChange={(e) => setHistorySearch(e.target.value)}
//                     placeholder="Bill #, guest, table..."
//                     className="rounded-xl border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-orange-500 focus:outline-none"
//                   />
//                 </div>
//               </div>
//             </div>

//             <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
//               <div className="overflow-x-auto">
//                 <table className="w-full text-left text-xs">
//                   <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
//                     <tr>
//                       <th className="px-4 py-3">Bill #</th>
//                       <th className="px-4 py-3">Date &amp; Time</th>
//                       <th className="px-4 py-3">Table / Type</th>
//                       <th className="px-4 py-3">Guest</th>
//                       <th className="px-4 py-3">Items</th>
//                       <th className="px-4 py-3">Payment Mode</th>
//                       <th className="px-4 py-3 text-right">Amount</th>
//                       <th className="px-4 py-3 text-right">Action</th>
//                     </tr>
//                   </thead>
//                   <tbody className="divide-y divide-slate-100">
//                     {filteredBills.length === 0 ? (
//                       <tr>
//                         <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
//                           No settled bills match this filter.
//                         </td>
//                       </tr>
//                     ) : (
//                       filteredBills.map((bill) => {
//                         const pm = (bill.payment_method || 'cash').toUpperCase();
//                         return (
//                           <tr key={bill.id} className="hover:bg-slate-50/70">
//                             <td className="px-4 py-3 font-mono font-extrabold text-slate-900">
//                               {bill.order_number || bill.id.slice(0, 8).toUpperCase()}
//                             </td>
//                             <td className="px-4 py-3 text-slate-500">
//                               {new Date(bill.created_at).toLocaleString('en-IN', {
//                                 dateStyle: 'short',
//                                 timeStyle: 'short',
//                               })}
//                             </td>
//                             <td className="px-4 py-3 font-semibold uppercase text-slate-700">
//                               {bill.table_number
//                                 ? `Table #${bill.table_number}`
//                                 : bill.order_type.replace('_', ' ')}
//                             </td>
//                             <td className="px-4 py-3 font-medium text-slate-800">
//                               {bill.customer_name || 'Walk-in Guest'}
//                             </td>
//                             <td className="px-4 py-3 text-slate-600">
//                               {(bill.order_items ?? [])
//                                 .map((i) => `${i.quantity}× ${i.item_name}`)
//                                 .join(', ') || '—'}
//                             </td>
//                             <td className="px-4 py-3">
//                               <span
//                                 className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
//                                   pm === 'CASH' || pm === 'COD'
//                                     ? 'bg-emerald-100 text-emerald-800'
//                                     : pm === 'UPI' || pm === 'ONLINE'
//                                       ? 'bg-blue-100 text-blue-800'
//                                       : 'bg-purple-100 text-purple-800'
//                                 }`}
//                               >
//                                 {pm}
//                               </span>
//                             </td>
//                             <td className="px-4 py-3 text-right font-extrabold text-slate-900">
//                               ₹{Number(bill.total_amount).toFixed(2)}
//                             </td>
//                             <td className="px-4 py-3 text-right">
//                               <button
//                                 type="button"
//                                 onClick={() => handleReprintHistoricalBill(bill)}
//                                 className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-orange-50 hover:text-orange-700"
//                               >
//                                 <Printer className="h-3.5 w-3.5 text-orange-600" />
//                                 Reprint Bill
//                               </button>
//                             </td>
//                           </tr>
//                         );
//                       })
//                     )}
//                   </tbody>
//                 </table>
//               </div>
//             </div>
//           </div>
//         )}
//       </FeatureGate>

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

///////////////////////////////////////////////
//////////////////////////////////////////
/////// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import {
//   LayoutGrid,
//   Plus,
//   Minus,
//   Printer,
//   CheckCircle2,
//   Search,
//   Utensils,
//   ShoppingBag,
//   Trash2,
//   Receipt,
//   History,
//   Banknote,
//   Smartphone,
//   CreditCard,
//   IndianRupee,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import { FeatureGate } from '@/components/FeatureGate';
// import {
//   ThermalReceiptPrintModal,
//   type PrintableOrderData,
// } from '@/components/ThermalReceiptPrintModal';

// interface PosMenuItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
// }

// interface PosCategory {
//   id: string;
//   name: string;
// }

// interface PosOrderItemRow {
//   id: string;
//   menu_item_id: string | null;
//   item_name: string;
//   variant_name?: string | null;
//   addons?: { name: string; price: number }[];
//   unit_price: number;
//   quantity: number;
//   total_price: number;
// }

// interface PosOrderRecord {
//   id: string;
//   order_number: string;
//   order_type: string;
//   status: string;
//   table_number: string | null;
//   customer_name: string | null;
//   customer_phone: string | null;
//   delivery_address?: string | null;
//   subtotal: number;
//   coupon_code?: string | null;
//   coupon_discount: number;
//   wallet_discount?: number;
//   delivery_fee?: number;
//   tax_amount: number;
//   total_amount: number;
//   payment_method: string;
//   payment_status: string;
//   created_at: string;
//   order_items?: PosOrderItemRow[];
// }

// interface PosCartLine {
//   menu_item_id: string;
//   name: string;
//   unit_price: number;
//   quantity: number;
// }

// export const PosBillingPage: React.FC = () => {
//   const { activeOrg, activeOutlet, activeOutletSettings, refreshTenantData } = useTenant();

//   // Top-level POS Tab ('terminal' | 'history')
//   const [activeTab, setActiveTab] = useState<'terminal' | 'history'>('terminal');

//   const [categories, setCategories] = useState<PosCategory[]>([]);
//   const [menuItems, setMenuItems] = useState<PosMenuItem[]>([]);
//   const [runningOrders, setRunningOrders] = useState<PosOrderRecord[]>([]);
//   const [settledBills, setSettledBills] = useState<PosOrderRecord[]>([]);
//   const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');

//   // Dynamic Table Count
//   const [localTableCount, setLocalTableCount] = useState<number>(10);
//   const [updatingTables, setUpdatingTables] = useState(false);

//   // Selected Table ('counter' or '1'..'N')
//   const [selectedTable, setSelectedTable] = useState<string>('counter');
//   const [activeRunningOrder, setActiveRunningOrder] = useState<PosOrderRecord | null>(null);

//   // Cart & Settlement Controls
//   const [cart, setCart] = useState<PosCartLine[]>([]);
//   const [customerName, setCustomerName] = useState('');
//   const [customerPhone, setCustomerPhone] = useState('');
//   const [discountAmount, setDiscountAmount] = useState<number>(0);
//   const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card'>('cash');
//   const [processing, setProcessing] = useState(false);
//   const [statusBanner, setStatusBanner] = useState<string | null>(null);

//   // Bill History Filters
//   const [historyDateFilter, setHistoryDateFilter] = useState<'today' | '7d' | '30d' | 'all'>('today');
//   const [historyPaymentFilter, setHistoryPaymentFilter] = useState<string>('all');
//   const [historySearch, setHistorySearch] = useState('');

//   // Print Modal
//   const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
//   const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

//   const taxPct = Number(activeOutletSettings?.tax_percent ?? 5);

//   useEffect(() => {
//     setLocalTableCount(Number(activeOutletSettings?.table_count ?? 10));
//   }, [activeOutletSettings?.table_count]);

//   const loadPosData = useCallback(async () => {
//     if (!activeOutlet?.id) return;

//     const [catRes, itemRes, runningRes, settledRes] = await Promise.all([
//       supabase
//         .from('menu_categories')
//         .select('id, name')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('is_active', true)
//         .order('sort_order', { ascending: true }),
//       supabase
//         .from('menu_items')
//         .select('id, category_id, name, price, is_veg, is_available')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('is_available', true)
//         .order('name', { ascending: true }),
//       supabase
//         .from('orders')
//         .select('*, order_items(*)')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('order_type', 'dine_in')
//         .not('status', 'in', '("completed","cancelled")')
//         .order('created_at', { ascending: false }),
//       supabase
//         .from('orders')
//         .select('*, order_items(*)')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('status', 'completed')
//         .order('created_at', { ascending: false })
//         .limit(300),
//     ]);

//     if (catRes.data) setCategories(catRes.data as PosCategory[]);
//     if (itemRes.data) setMenuItems(itemRes.data as PosMenuItem[]);
//     if (runningRes.data) setRunningOrders(runningRes.data as PosOrderRecord[]);
//     if (settledRes.data) setSettledBills(settledRes.data as PosOrderRecord[]);
//   }, [activeOutlet?.id]);

//   useEffect(() => {
//     loadPosData();
//   }, [loadPosData]);

//   const occupiedTableSet = useMemo(
//     () => new Set(runningOrders.map((o) => String(o.table_number))),
//     [runningOrders]
//   );

//   // Add or Remove Floor Tables
//   const handleChangeTableCount = async (delta: number) => {
//     if (!activeOutlet?.id || updatingTables) return;
//     const nextCount = localTableCount + delta;
//     if (nextCount < 0) return;

//     // Prevent removing a table that currently has an open running order
//     if (delta < 0 && occupiedTableSet.has(String(localTableCount))) {
//       setStatusBanner(
//         `Cannot remove Table T-${localTableCount} while it has an active running order.`
//       );
//       return;
//     }

//     setUpdatingTables(true);
//     setLocalTableCount(nextCount);

//     if (selectedTable === String(localTableCount) && delta < 0) {
//       setSelectedTable('counter');
//       setActiveRunningOrder(null);
//       setCart([]);
//     }

//     await supabase
//       .from('outlet_settings')
//       .upsert(
//         {
//           outlet_id: activeOutlet.id,
//           table_count: nextCount,
//         },
//         { onConflict: 'outlet_id' }
//       );

//     await refreshTenantData();
//     setUpdatingTables(false);
//   };

//   // Select a table or counter
//   const handleSelectTarget = (target: string) => {
//     setSelectedTable(target);
//     setStatusBanner(null);

//     if (target === 'counter') {
//       setActiveRunningOrder(null);
//       setCart([]);
//       setCustomerName('');
//       setCustomerPhone('');
//       setDiscountAmount(0);
//       return;
//     }

//     const existing = runningOrders.find((o) => String(o.table_number) === target);
//     if (existing) {
//       setActiveRunningOrder(existing);
//       setCustomerName(existing.customer_name ?? '');
//       setCustomerPhone(existing.customer_phone ?? '');
//       setDiscountAmount(Number(existing.coupon_discount || 0));
//       setCart(
//         (existing.order_items ?? []).map((it) => ({
//           menu_item_id: it.menu_item_id ?? '',
//           name: it.item_name,
//           unit_price: Number(it.unit_price),
//           quantity: Number(it.quantity),
//         }))
//       );
//     } else {
//       setActiveRunningOrder(null);
//       setCart([]);
//       setCustomerName('');
//       setCustomerPhone('');
//       setDiscountAmount(0);
//     }
//   };

//   const addDishToPos = (item: PosMenuItem) => {
//     setCart((prev) => {
//       const idx = prev.findIndex((l) => l.menu_item_id === item.id && l.name === item.name);
//       if (idx >= 0) {
//         return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
//       }
//       return [
//         ...prev,
//         {
//           menu_item_id: item.id,
//           name: item.name,
//           unit_price: Number(item.price),
//           quantity: 1,
//         },
//       ];
//     });
//   };

//   const updateCartQty = (idx: number, delta: number) => {
//     setCart((prev) =>
//       prev
//         .map((l, i) => (i === idx ? { ...l, quantity: l.quantity + delta } : l))
//         .filter((l) => l.quantity > 0)
//     );
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((s, l) => s + l.unit_price * l.quantity, 0),
//     [cart]
//   );
//   const safeDiscount = Math.min(subtotal, Math.max(0, Number(discountAmount) || 0));
//   const taxAmount = Math.round(((subtotal - safeDiscount) * taxPct) / 100 * 100) / 100;
//   const grandTotal = Math.max(0, subtotal - safeDiscount + taxAmount);

//   // Save Running KOT or Settle & Print Bill
//   const handleSaveOrSettle = async (settleNow: boolean, openReceiptMode: 'kot' | 'bill') => {
//     if (!activeOrg || !activeOutlet || cart.length === 0) return;
//     setProcessing(true);
//     setStatusBanner(null);

//     const isCounter = selectedTable === 'counter';
//     const orderType = isCounter ? 'takeaway' : 'dine_in';
//     const finalStatus = settleNow || isCounter ? 'completed' : 'preparing';
//     const finalPaymentStatus = settleNow || isCounter ? 'paid' : 'pending';

//     let targetOrderId = activeRunningOrder?.id ?? null;
//     let targetOrderNumber =
//       activeRunningOrder?.order_number ??
//       `POS-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

//     const orderPayload = {
//       organization_id: activeOrg.id,
//       outlet_id: activeOutlet.id,
//       order_number: targetOrderNumber,
//       order_type: orderType,
//       status: finalStatus,
//       table_number: isCounter ? null : selectedTable,
//       customer_name:
//         customerName.trim() || (isCounter ? 'Counter Guest' : `Table ${selectedTable}`),
//       customer_phone: customerPhone.trim() || null,
//       subtotal,
//       coupon_discount: safeDiscount,
//       tax_amount: taxAmount,
//       total_amount: grandTotal,
//       payment_method: paymentMethod,
//       payment_status: finalPaymentStatus,
//       kot_printed_count: openReceiptMode === 'kot' ? 1 : 0,
//       updated_at: new Date().toISOString(),
//     };

//     if (targetOrderId) {
//       await supabase.from('orders').update(orderPayload).eq('id', targetOrderId);
//       await supabase.from('order_items').delete().eq('order_id', targetOrderId);
//     } else {
//       const { data: inserted } = await supabase
//         .from('orders')
//         .insert(orderPayload)
//         .select('id, order_number')
//         .single();
//       if (inserted) {
//         targetOrderId = inserted.id;
//         targetOrderNumber = inserted.order_number;
//       }
//     }

//     if (targetOrderId) {
//       await supabase.from('order_items').insert(
//         cart.map((line) => ({
//           order_id: targetOrderId,
//           menu_item_id: line.menu_item_id || null,
//           item_name: line.name,
//           unit_price: line.unit_price,
//           quantity: line.quantity,
//           total_price: line.unit_price * line.quantity,
//         }))
//       );

//       setPrintOrder({
//         id: targetOrderId,
//         order_number: targetOrderNumber,
//         order_type: orderType,
//         table_number: isCounter ? null : selectedTable,
//         customer_name: orderPayload.customer_name,
//         customer_phone: orderPayload.customer_phone,
//         subtotal,
//         coupon_discount: safeDiscount,
//         wallet_discount: 0,
//         delivery_fee: 0,
//         tax_amount: taxAmount,
//         total_amount: grandTotal,
//         payment_method: paymentMethod,
//         payment_status: finalPaymentStatus,
//         created_at: new Date().toISOString(),
//         items: cart.map((c) => ({
//           item_name: c.name,
//           unit_price: c.unit_price,
//           quantity: c.quantity,
//           total_price: c.unit_price * c.quantity,
//         })),
//       });
//       setPrintMode(openReceiptMode);
//     }

//     await loadPosData();

//     if (settleNow || isCounter) {
//       setActiveRunningOrder(null);
//       setCart([]);
//       setCustomerName('');
//       setCustomerPhone('');
//       setDiscountAmount(0);
//       setStatusBanner(`Bill ${targetOrderNumber} settled via ${paymentMethod.toUpperCase()}!`);
//     } else {
//       setStatusBanner(`KOT sent to kitchen for Table #${selectedTable}!`);
//     }

//     setProcessing(false);
//   };

//   const handleReprintHistoricalBill = (bill: PosOrderRecord) => {
//     setPrintOrder({
//       id: bill.id,
//       order_number: bill.order_number || bill.id.slice(0, 8).toUpperCase(),
//       order_type: bill.order_type,
//       table_number: bill.table_number,
//       customer_name: bill.customer_name,
//       customer_phone: bill.customer_phone,
//       delivery_address: bill.delivery_address,
//       subtotal: Number(bill.subtotal),
//       coupon_code: bill.coupon_code,
//       coupon_discount: Number(bill.coupon_discount || 0),
//       wallet_discount: Number(bill.wallet_discount || 0),
//       delivery_fee: Number(bill.delivery_fee || 0),
//       tax_amount: Number(bill.tax_amount || 0),
//       total_amount: Number(bill.total_amount),
//       payment_method: bill.payment_method,
//       payment_status: bill.payment_status,
//       created_at: bill.created_at,
//       items: (bill.order_items ?? []).map((it) => ({
//         item_name: it.item_name,
//         variant_name: it.variant_name,
//         addons: Array.isArray(it.addons) ? it.addons : [],
//         unit_price: Number(it.unit_price),
//         quantity: Number(it.quantity),
//         total_price: Number(it.total_price),
//       })),
//     });
//     setPrintMode('bill');
//   };

//   // Filtered Bill History & Payment Method Breakdown
//   const filteredBills = useMemo(() => {
//     const now = Date.now();
//     const startOfToday = new Date();
//     startOfToday.setHours(0, 0, 0, 0);

//     return settledBills.filter((bill) => {
//       const createdMs = new Date(bill.created_at).getTime();
//       if (historyDateFilter === 'today' && createdMs < startOfToday.getTime()) return false;
//       if (historyDateFilter === '7d' && now - createdMs > 7 * 86400000) return false;
//       if (historyDateFilter === '30d' && now - createdMs > 30 * 86400000) return false;

//       const pm = (bill.payment_method || 'cash').toLowerCase();
//       if (historyPaymentFilter !== 'all') {
//         if (historyPaymentFilter === 'cash' && pm !== 'cash' && pm !== 'cod') return false;
//         if (historyPaymentFilter === 'upi' && pm !== 'upi' && pm !== 'online') return false;
//         if (historyPaymentFilter === 'card' && pm !== 'card') return false;
//       }

//       if (!historySearch.trim()) return true;
//       const q = historySearch.toLowerCase();
//       return (
//         (bill.order_number ?? '').toLowerCase().includes(q) ||
//         (bill.customer_name ?? '').toLowerCase().includes(q) ||
//         (bill.table_number ?? '').toLowerCase().includes(q)
//       );
//     });
//   }, [settledBills, historyDateFilter, historyPaymentFilter, historySearch]);

//   const paymentSummary = useMemo(() => {
//     let totalAmount = 0;
//     let cashAmount = 0;
//     let cashCount = 0;
//     let upiAmount = 0;
//     let upiCount = 0;
//     let cardAmount = 0;
//     let cardCount = 0;

//     filteredBills.forEach((b) => {
//       const amt = Number(b.total_amount || 0);
//       const pm = (b.payment_method || 'cash').toLowerCase();
//       totalAmount += amt;

//       if (pm === 'cash' || pm === 'cod') {
//         cashAmount += amt;
//         cashCount += 1;
//       } else if (pm === 'upi' || pm === 'online') {
//         upiAmount += amt;
//         upiCount += 1;
//       } else if (pm === 'card') {
//         cardAmount += amt;
//         cardCount += 1;
//       } else {
//         cashAmount += amt;
//         cashCount += 1;
//       }
//     });

//     return {
//       totalAmount,
//       totalCount: filteredBills.length,
//       cashAmount,
//       cashCount,
//       upiAmount,
//       upiCount,
//       cardAmount,
//       cardCount,
//     };
//   }, [filteredBills]);

//   const filteredMenu = menuItems.filter((item) => {
//     if (selectedCategoryId !== 'all' && item.category_id !== selectedCategoryId) return false;
//     if (!searchQuery.trim()) return true;
//     return item.name.toLowerCase().includes(searchQuery.toLowerCase());
//   });

//   return (
//     <div className="space-y-6">
//       {/* Header & Top Mode Switcher */}
//       <div className="flex flex-wrap items-center justify-between gap-4">
//         <div>
//           <h1 className="text-2xl font-bold text-slate-900">
//             Counter POS, Table Floor &amp; Bill History
//           </h1>
//           <p className="text-sm text-slate-500">
//             Manage floor tables, punch 1-tap bills, reprint past invoices, and track Cash / UPI / Card settlement reports.
//           </p>
//         </div>

//         <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs">
//           <button
//             type="button"
//             onClick={() => setActiveTab('terminal')}
//             className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
//               activeTab === 'terminal'
//                 ? 'bg-orange-600 text-white shadow-xs'
//                 : 'text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             <Receipt className="h-3.5 w-3.5" />
//             POS Terminal
//           </button>
//           <button
//             type="button"
//             onClick={() => {
//               setActiveTab('history');
//               loadPosData();
//             }}
//             className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
//               activeTab === 'history'
//                 ? 'bg-slate-900 text-white shadow-xs'
//                 : 'text-slate-700 hover:bg-slate-50'
//             }`}
//           >
//             <History className="h-3.5 w-3.5" />
//             Bill History &amp; Payment Report ({settledBills.length})
//           </button>
//         </div>
//       </div>

//       <FeatureGate
//         feature="billing_pos"
//         title="Counter POS & Table Billing Requires Starter Plan (₹299/mo) or Above"
//         description="Upgrade to Starter or higher to unlock unlimited POS bills, table management, bill history reprints, and thermal KOT/GST invoice printing."
//       >
//         {/* =================================================================== */}
//         {/* TAB 1: POS TERMINAL & DYNAMIC TABLE FLOOR                           */}
//         {/* =================================================================== */}
//         {activeTab === 'terminal' && (
//           <>
//             {/* Visual Table Floor Strip with + Add / - Remove Table Controls */}
//             <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//               <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
//                 <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
//                   <LayoutGrid className="h-4 w-4 text-orange-600" />
//                   Floor Tables ({localTableCount}) &amp; Quick Counter
//                 </div>

//                 <div className="flex flex-wrap items-center gap-3">
//                   <div className="flex items-center gap-3 text-[11px] font-semibold">
//                     <span className="inline-flex items-center gap-1 text-emerald-700">
//                       <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Available
//                     </span>
//                     <span className="inline-flex items-center gap-1 text-orange-700">
//                       <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Occupied / Running
//                     </span>
//                   </div>

//                   {/* Add / Remove Table Controls */}
//                   <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
//                     <button
//                       type="button"
//                       disabled={updatingTables || localTableCount <= 0}
//                       onClick={() => handleChangeTableCount(-1)}
//                       title="Remove Last Table"
//                       className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 font-bold text-slate-700 shadow-2xs hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
//                     >
//                       <Minus className="h-3 w-3" />
//                       Table
//                     </button>
//                     <button
//                       type="button"
//                       disabled={updatingTables}
//                       onClick={() => handleChangeTableCount(1)}
//                       title="Add New Table"
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-bold text-white hover:bg-slate-800 disabled:opacity-40"
//                     >
//                       <Plus className="h-3 w-3" />
//                       Add Table
//                     </button>
//                   </div>
//                 </div>
//               </div>

//               <div className="flex flex-wrap gap-2">
//                 <button
//                   type="button"
//                   onClick={() => handleSelectTarget('counter')}
//                   className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
//                     selectedTable === 'counter'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
//                   }`}
//                 >
//                   <ShoppingBag className="h-3.5 w-3.5 text-orange-400" />
//                   Quick Counter
//                 </button>

//                 {Array.from({ length: Math.max(0, localTableCount) }, (_, idx) =>
//                   String(idx + 1)
//                 ).map((tbl) => {
//                   const isOccupied = occupiedTableSet.has(tbl);
//                   const isSelected = selectedTable === tbl;
//                   return (
//                     <button
//                       key={tbl}
//                       type="button"
//                       onClick={() => handleSelectTarget(tbl)}
//                       className={`rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
//                         isSelected
//                           ? 'border-orange-600 bg-orange-600 text-white shadow-xs'
//                           : isOccupied
//                             ? 'border-orange-300 bg-orange-50 text-orange-900'
//                             : 'border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100'
//                       }`}
//                     >
//                       T-{tbl} {isOccupied ? '●' : ''}
//                     </button>
//                   );
//                 })}
//               </div>
//             </div>

//             {/* Main 2-Column POS Terminal */}
//             <div className="mt-5 grid gap-5 lg:grid-cols-12">
//               {/* Left 7 Cols: 1-Tap Menu Grid */}
//               <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-7">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <div className="relative flex-1">
//                     <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
//                     <input
//                       type="text"
//                       value={searchQuery}
//                       onChange={(e) => setSearchQuery(e.target.value)}
//                       placeholder="Quick search dish..."
//                       className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-orange-500 focus:outline-none"
//                     />
//                   </div>
//                 </div>

//                 <div className="flex gap-1.5 overflow-x-auto pb-1">
//                   <button
//                     type="button"
//                     onClick={() => setSelectedCategoryId('all')}
//                     className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
//                       selectedCategoryId === 'all'
//                         ? 'bg-slate-900 text-white'
//                         : 'bg-slate-100 text-slate-700'
//                     }`}
//                   >
//                     All
//                   </button>
//                   {categories.map((cat) => (
//                     <button
//                       key={cat.id}
//                       type="button"
//                       onClick={() => setSelectedCategoryId(cat.id)}
//                       className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
//                         selectedCategoryId === cat.id
//                           ? 'bg-orange-600 text-white'
//                           : 'bg-slate-100 text-slate-700'
//                       }`}
//                     >
//                       {cat.name}
//                     </button>
//                   ))}
//                 </div>

//                 <div className="grid max-h-[520px] grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-3">
//                   {filteredMenu.map((item) => (
//                     <button
//                       key={item.id}
//                       type="button"
//                       onClick={() => addDishToPos(item)}
//                       className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-left transition hover:border-orange-500 hover:bg-orange-50/40"
//                     >
//                       <div className="flex items-start gap-1.5">
//                         <span
//                           className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
//                             item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                           }`}
//                         />
//                         <span className="line-clamp-2 text-xs font-bold text-slate-900">
//                           {item.name}
//                         </span>
//                       </div>
//                       <div className="mt-2 text-sm font-extrabold text-orange-600">
//                         ₹{Number(item.price).toFixed(0)}
//                       </div>
//                     </button>
//                   ))}
//                 </div>
//               </div>

//               {/* Right 5 Cols: Active Order Ticket & Settlement */}
//               <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
//                 <div className="space-y-4">
//                   <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//                     <div className="flex items-center gap-2">
//                       <Receipt className="h-5 w-5 text-orange-600" />
//                       <h2 className="text-base font-extrabold text-slate-900">
//                         {selectedTable === 'counter'
//                           ? 'Quick Counter Bill'
//                           : `Table #${selectedTable} Order`}
//                       </h2>
//                     </div>
//                     {cart.length > 0 && (
//                       <button
//                         type="button"
//                         onClick={() => setCart([])}
//                         className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
//                       >
//                         <Trash2 className="h-3.5 w-3.5" />
//                         Clear
//                       </button>
//                     )}
//                   </div>

//                   <div className="grid grid-cols-2 gap-2">
//                     <input
//                       type="text"
//                       value={customerName}
//                       onChange={(e) => setCustomerName(e.target.value)}
//                       placeholder="Guest Name (Optional)"
//                       className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
//                     />
//                     <input
//                       type="tel"
//                       maxLength={10}
//                       value={customerPhone}
//                       onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, ''))}
//                       placeholder="Mobile (Optional)"
//                       className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
//                     />
//                   </div>

//                   {/* Ticket Line Items */}
//                   <div className="max-h-56 space-y-2 overflow-y-auto">
//                     {cart.length === 0 ? (
//                       <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
//                         Tap dishes on the left to build bill
//                       </div>
//                     ) : (
//                       cart.map((line, idx) => (
//                         <div
//                           key={`${line.menu_item_id}-${idx}`}
//                           className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
//                         >
//                           <div className="min-w-0 flex-1 pr-2">
//                             <div className="truncate font-bold text-slate-900">{line.name}</div>
//                             <div className="text-[11px] text-slate-500">
//                               ₹{line.unit_price} × {line.quantity}
//                             </div>
//                           </div>

//                           <div className="flex items-center gap-1.5">
//                             <button
//                               type="button"
//                               onClick={() => updateCartQty(idx, -1)}
//                               className="rounded-lg border border-slate-300 bg-white p-1"
//                             >
//                               <Minus className="h-3 w-3" />
//                             </button>
//                             <span className="w-5 text-center font-extrabold">{line.quantity}</span>
//                             <button
//                               type="button"
//                               onClick={() => updateCartQty(idx, 1)}
//                               className="rounded-lg border border-slate-300 bg-white p-1 text-orange-600"
//                             >
//                               <Plus className="h-3 w-3" />
//                             </button>
//                           </div>

//                           <div className="w-16 text-right font-extrabold text-slate-900">
//                             ₹{(line.unit_price * line.quantity).toFixed(0)}
//                           </div>
//                         </div>
//                       ))
//                     )}
//                   </div>
//                 </div>

//                 {/* Totals & Payment Settlement */}
//                 <div className="mt-4 space-y-3 border-t border-slate-200 pt-3">
//                   <div className="flex items-center justify-between text-xs">
//                     <span className="font-semibold text-slate-600">Discount (₹)</span>
//                     <input
//                       type="number"
//                       min={0}
//                       value={discountAmount}
//                       onChange={(e) => setDiscountAmount(Number(e.target.value))}
//                       className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-right font-bold"
//                     />
//                   </div>

//                   <div className="space-y-1 text-xs">
//                     <div className="flex justify-between text-slate-500">
//                       <span>Subtotal</span>
//                       <span>₹{subtotal.toFixed(2)}</span>
//                     </div>
//                     {taxAmount > 0 && (
//                       <div className="flex justify-between text-slate-500">
//                         <span>GST ({taxPct}%)</span>
//                         <span>₹{taxAmount.toFixed(2)}</span>
//                       </div>
//                     )}
//                     <div className="flex justify-between pt-1 text-base font-extrabold text-slate-900">
//                       <span>Payable Total</span>
//                       <span>₹{grandTotal.toFixed(2)}</span>
//                     </div>
//                   </div>

//                   <div className="grid grid-cols-3 gap-1.5">
//                     {(['cash', 'upi', 'card'] as const).map((pm) => (
//                       <button
//                         key={pm}
//                         type="button"
//                         onClick={() => setPaymentMethod(pm)}
//                         className={`rounded-xl border py-2 text-xs font-extrabold uppercase ${
//                           paymentMethod === pm
//                             ? 'border-slate-900 bg-slate-900 text-white'
//                             : 'border-slate-200 text-slate-700'
//                         }`}
//                       >
//                         {pm}
//                       </button>
//                     ))}
//                   </div>

//                   {statusBanner && (
//                     <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
//                       <CheckCircle2 className="h-4 w-4 shrink-0" />
//                       {statusBanner}
//                     </div>
//                   )}

//                   <div className="grid grid-cols-2 gap-2">
//                     {selectedTable !== 'counter' && (
//                       <button
//                         type="button"
//                         disabled={processing || cart.length === 0}
//                         onClick={() => handleSaveOrSettle(false, 'kot')}
//                         className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-white py-2.5 text-xs font-extrabold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
//                       >
//                         <Utensils className="h-3.5 w-3.5 text-orange-600" />
//                         Send KOT
//                       </button>
//                     )}

//                     <button
//                       type="button"
//                       disabled={processing || cart.length === 0}
//                       onClick={() => handleSaveOrSettle(true, 'bill')}
//                       className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50 ${
//                         selectedTable === 'counter' ? 'col-span-2' : ''
//                       }`}
//                     >
//                       <Printer className="h-3.5 w-3.5" />
//                       Settle &amp; Print Bill
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             </div>
//           </>
//         )}

//         {/* =================================================================== */}
//         {/* TAB 2: SETTLED BILL HISTORY, REPRINT & PAYMENT MODE REPORT          */}
//         {/* =================================================================== */}
//         {activeTab === 'history' && (
//           <div className="space-y-6">
//             {/* Payment Settlement Summary Cards */}
//             <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
//               <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
//                   <span>Total Settled Sales</span>
//                   <IndianRupee className="h-4 w-4 text-slate-700" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-slate-900">
//                   ₹{paymentSummary.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-semibold text-slate-500">
//                   {paymentSummary.totalCount} settled bill(s)
//                 </div>
//               </div>

//               <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
//                   <span>Cash Settled</span>
//                   <Banknote className="h-4 w-4 text-emerald-600" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-emerald-950">
//                   ₹{paymentSummary.cashAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-bold text-emerald-700">
//                   {paymentSummary.cashCount} bill(s) via Cash / COD
//                 </div>
//               </div>

//               <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-blue-800">
//                   <span>UPI / QR Accepted</span>
//                   <Smartphone className="h-4 w-4 text-blue-600" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-blue-950">
//                   ₹{paymentSummary.upiAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-bold text-blue-700">
//                   {paymentSummary.upiCount} bill(s) via UPI / Online
//                 </div>
//               </div>

//               <div className="rounded-2xl border border-purple-200 bg-purple-50/60 p-5 shadow-2xs">
//                 <div className="flex items-center justify-between text-xs font-semibold text-purple-800">
//                   <span>Card Accepted</span>
//                   <CreditCard className="h-4 w-4 text-purple-600" />
//                 </div>
//                 <div className="mt-2 text-2xl font-extrabold text-purple-950">
//                   ₹{paymentSummary.cardAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
//                 </div>
//                 <div className="mt-1 text-[11px] font-bold text-purple-700">
//                   {paymentSummary.cardCount} bill(s) via POS Card
//                 </div>
//               </div>
//             </div>

//             {/* Filter & Search Bar */}
//             <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//               <div className="flex flex-wrap gap-1.5">
//                 {[
//                   { id: 'today', label: 'Today' },
//                   { id: '7d', label: 'Last 7 Days' },
//                   { id: '30d', label: 'Last 30 Days' },
//                   { id: 'all', label: 'All Time' },
//                 ].map((df) => (
//                   <button
//                     key={df.id}
//                     type="button"
//                     onClick={() => setHistoryDateFilter(df.id as typeof historyDateFilter)}
//                     className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
//                       historyDateFilter === df.id
//                         ? 'bg-slate-900 text-white'
//                         : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
//                     }`}
//                   >
//                     {df.label}
//                   </button>
//                 ))}
//               </div>

//               <div className="flex flex-wrap items-center gap-2">
//                 <select
//                   value={historyPaymentFilter}
//                   onChange={(e) => setHistoryPaymentFilter(e.target.value)}
//                   className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
//                 >
//                   <option value="all">All Payment Modes</option>
//                   <option value="cash">Cash / COD Only</option>
//                   <option value="upi">UPI / Online Only</option>
//                   <option value="card">Card Only</option>
//                 </select>

//                 <div className="relative">
//                   <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
//                   <input
//                     type="text"
//                     value={historySearch}
//                     onChange={(e) => setHistorySearch(e.target.value)}
//                     placeholder="Bill #, guest, table..."
//                     className="rounded-xl border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-orange-500 focus:outline-none"
//                   />
//                 </div>
//               </div>
//             </div>

//             {/* Settled Bills Table */}
//             <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
//               <div className="overflow-x-auto">
//                 <table className="w-full text-left text-xs">
//                   <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
//                     <tr>
//                       <th className="px-4 py-3">Bill #</th>
//                       <th className="px-4 py-3">Date &amp; Time</th>
//                       <th className="px-4 py-3">Table / Type</th>
//                       <th className="px-4 py-3">Guest</th>
//                       <th className="px-4 py-3">Items</th>
//                       <th className="px-4 py-3">Payment Mode</th>
//                       <th className="px-4 py-3 text-right">Amount</th>
//                       <th className="px-4 py-3 text-right">Action</th>
//                     </tr>
//                   </thead>
//                   <tbody className="divide-y divide-slate-100">
//                     {filteredBills.length === 0 ? (
//                       <tr>
//                         <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
//                           No settled bills match this filter.
//                         </td>
//                       </tr>
//                     ) : (
//                       filteredBills.map((bill) => {
//                         const pm = (bill.payment_method || 'cash').toUpperCase();
//                         return (
//                           <tr key={bill.id} className="hover:bg-slate-50/70">
//                             <td className="px-4 py-3 font-mono font-extrabold text-slate-900">
//                               {bill.order_number || bill.id.slice(0, 8).toUpperCase()}
//                             </td>
//                             <td className="px-4 py-3 text-slate-500">
//                               {new Date(bill.created_at).toLocaleString('en-IN', {
//                                 dateStyle: 'short',
//                                 timeStyle: 'short',
//                               })}
//                             </td>
//                             <td className="px-4 py-3 font-semibold uppercase text-slate-700">
//                               {bill.table_number
//                                 ? `Table #${bill.table_number}`
//                                 : bill.order_type.replace('_', ' ')}
//                             </td>
//                             <td className="px-4 py-3 font-medium text-slate-800">
//                               {bill.customer_name || 'Walk-in Guest'}
//                             </td>
//                             <td className="px-4 py-3 text-slate-600">
//                               {(bill.order_items ?? [])
//                                 .map((i) => `${i.quantity}× ${i.item_name}`)
//                                 .join(', ') || '—'}
//                             </td>
//                             <td className="px-4 py-3">
//                               <span
//                                 className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
//                                   pm === 'CASH' || pm === 'COD'
//                                     ? 'bg-emerald-100 text-emerald-800'
//                                     : pm === 'UPI' || pm === 'ONLINE'
//                                       ? 'bg-blue-100 text-blue-800'
//                                       : 'bg-purple-100 text-purple-800'
//                                 }`}
//                               >
//                                 {pm}
//                               </span>
//                             </td>
//                             <td className="px-4 py-3 text-right font-extrabold text-slate-900">
//                               ₹{Number(bill.total_amount).toFixed(2)}
//                             </td>
//                             <td className="px-4 py-3 text-right">
//                               <button
//                                 type="button"
//                                 onClick={() => handleReprintHistoricalBill(bill)}
//                                 className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-orange-50 hover:text-orange-700"
//                               >
//                                 <Printer className="h-3.5 w-3.5 text-orange-600" />
//                                 Reprint Bill
//                               </button>
//                             </td>
//                           </tr>
//                         );
//                       })
//                     )}
//                   </tbody>
//                 </table>
//               </div>
//             </div>
//           </div>
//         )}
//       </FeatureGate>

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

////////////////////////
///////////////////////
// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import {
//   LayoutGrid,
//   Plus,
//   Minus,
//   Printer,
//   CheckCircle2,
//   Search,
//   Utensils,
//   ShoppingBag,
//   Trash2,
//   Receipt,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import { FeatureGate } from '@/components/FeatureGate';
// import {
//   ThermalReceiptPrintModal,
//   type PrintableOrderData,
// } from '@/components/ThermalReceiptPrintModal';

// interface PosMenuItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
// }

// interface PosCategory {
//   id: string;
//   name: string;
// }

// interface RunningTableOrder {
//   id: string;
//   order_number: string;
//   order_type: string;
//   status: string;
//   table_number: string | null;
//   customer_name: string | null;
//   customer_phone: string | null;
//   subtotal: number;
//   coupon_discount: number;
//   tax_amount: number;
//   total_amount: number;
//   payment_method: string;
//   payment_status: string;
//   created_at: string;
//   order_items?: {
//     id: string;
//     menu_item_id: string | null;
//     item_name: string;
//     unit_price: number;
//     quantity: number;
//     total_price: number;
//   }[];
// }

// interface PosCartLine {
//   menu_item_id: string;
//   name: string;
//   unit_price: number;
//   quantity: number;
// }

// export const PosBillingPage: React.FC = () => {
//   const { activeOrg, activeOutlet, activeOutletSettings } = useTenant();

//   const [categories, setCategories] = useState<PosCategory[]>([]);
//   const [menuItems, setMenuItems] = useState<PosMenuItem[]>([]);
//   const [runningOrders, setRunningOrders] = useState<RunningTableOrder[]>([]);
//   const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');

//   // Selected Table ('counter' or '1'..'N')
//   const [selectedTable, setSelectedTable] = useState<string>('counter');
//   const [activeRunningOrder, setActiveRunningOrder] = useState<RunningTableOrder | null>(null);

//   // Cart & Settlement Controls
//   const [cart, setCart] = useState<PosCartLine[]>([]);
//   const [customerName, setCustomerName] = useState('');
//   const [customerPhone, setCustomerPhone] = useState('');
//   const [discountAmount, setDiscountAmount] = useState<number>(0);
//   const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card'>('cash');
//   const [processing, setProcessing] = useState(false);
//   const [statusBanner, setStatusBanner] = useState<string | null>(null);

//   // Print Modal
//   const [printOrder, setPrintOrder] = useState<PrintableOrderData | null>(null);
//   const [printMode, setPrintMode] = useState<'kot' | 'bill'>('kot');

//   const tableCount = Number(activeOutletSettings?.table_count ?? 10);
//   const taxPct = Number(activeOutletSettings?.tax_percent ?? 5);

//   const loadPosData = useCallback(async () => {
//     if (!activeOutlet?.id) return;

//     const [catRes, itemRes, ordersRes] = await Promise.all([
//       supabase
//         .from('menu_categories')
//         .select('id, name')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('is_active', true)
//         .order('sort_order', { ascending: true }),
//       supabase
//         .from('menu_items')
//         .select('id, category_id, name, price, is_veg, is_available')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('is_available', true)
//         .order('name', { ascending: true }),
//       supabase
//         .from('orders')
//         .select('*, order_items(*)')
//         .eq('outlet_id', activeOutlet.id)
//         .eq('order_type', 'dine_in')
//         .not('status', 'in', '("completed","cancelled")')
//         .order('created_at', { ascending: false }),
//     ]);

//     if (catRes.data) setCategories(catRes.data as PosCategory[]);
//     if (itemRes.data) setMenuItems(itemRes.data as PosMenuItem[]);
//     if (ordersRes.data) setRunningOrders(ordersRes.data as RunningTableOrder[]);
//   }, [activeOutlet?.id]);

//   useEffect(() => {
//     loadPosData();
//   }, [loadPosData]);

//   // Select a table or counter
//   const handleSelectTarget = (target: string) => {
//     setSelectedTable(target);
//     setStatusBanner(null);

//     if (target === 'counter') {
//       setActiveRunningOrder(null);
//       setCart([]);
//       setCustomerName('');
//       setCustomerPhone('');
//       setDiscountAmount(0);
//       return;
//     }

//     const existing = runningOrders.find((o) => String(o.table_number) === target);
//     if (existing) {
//       setActiveRunningOrder(existing);
//       setCustomerName(existing.customer_name ?? '');
//       setCustomerPhone(existing.customer_phone ?? '');
//       setDiscountAmount(Number(existing.coupon_discount || 0));
//       setCart(
//         (existing.order_items ?? []).map((it) => ({
//           menu_item_id: it.menu_item_id ?? '',
//           name: it.item_name,
//           unit_price: Number(it.unit_price),
//           quantity: Number(it.quantity),
//         }))
//       );
//     } else {
//       setActiveRunningOrder(null);
//       setCart([]);
//       setCustomerName('');
//       setCustomerPhone('');
//       setDiscountAmount(0);
//     }
//   };

//   const addDishToPos = (item: PosMenuItem) => {
//     setCart((prev) => {
//       const idx = prev.findIndex(
//         (l) => l.menu_item_id === item.id && l.name === item.name
//       );
//       if (idx >= 0) {
//         return prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l));
//       }
//       return [
//         ...prev,
//         {
//           menu_item_id: item.id,
//           name: item.name,
//           unit_price: Number(item.price),
//           quantity: 1,
//         },
//       ];
//     });
//   };

//   const updateCartQty = (idx: number, delta: number) => {
//     setCart((prev) =>
//       prev
//         .map((l, i) => (i === idx ? { ...l, quantity: l.quantity + delta } : l))
//         .filter((l) => l.quantity > 0)
//     );
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((s, l) => s + l.unit_price * l.quantity, 0),
//     [cart]
//   );
//   const safeDiscount = Math.min(subtotal, Math.max(0, Number(discountAmount) || 0));
//   const taxAmount = Math.round(((subtotal - safeDiscount) * taxPct) / 100 * 100) / 100;
//   const grandTotal = Math.max(0, subtotal - safeDiscount + taxAmount);

//   // Save Running KOT (keeps table Occupied) or Settle & Print Bill (marks Completed/Paid)
//   const handleSaveOrSettle = async (settleNow: boolean, openReceiptMode: 'kot' | 'bill') => {
//     if (!activeOrg || !activeOutlet || cart.length === 0) return;
//     setProcessing(true);
//     setStatusBanner(null);

//     const isCounter = selectedTable === 'counter';
//     const orderType = isCounter ? 'takeaway' : 'dine_in';
//     const finalStatus = settleNow || isCounter ? 'completed' : 'preparing';
//     const finalPaymentStatus = settleNow || isCounter ? 'paid' : 'pending';

//     let targetOrderId = activeRunningOrder?.id ?? null;
//     let targetOrderNumber =
//       activeRunningOrder?.order_number ??
//       `POS-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

//     const orderPayload = {
//       organization_id: activeOrg.id,
//       outlet_id: activeOutlet.id,
//       order_number: targetOrderNumber,
//       order_type: orderType,
//       status: finalStatus,
//       table_number: isCounter ? null : selectedTable,
//       customer_name: customerName.trim() || (isCounter ? 'Counter Guest' : `Table ${selectedTable}`),
//       customer_phone: customerPhone.trim() || null,
//       subtotal,
//       coupon_discount: safeDiscount,
//       tax_amount: taxAmount,
//       total_amount: grandTotal,
//       payment_method: paymentMethod,
//       payment_status: finalPaymentStatus,
//       kot_printed_count: openReceiptMode === 'kot' ? 1 : 0,
//       updated_at: new Date().toISOString(),
//     };

//     if (targetOrderId) {
//       await supabase.from('orders').update(orderPayload).eq('id', targetOrderId);
//       await supabase.from('order_items').delete().eq('order_id', targetOrderId);
//     } else {
//       const { data: inserted } = await supabase
//         .from('orders')
//         .insert(orderPayload)
//         .select('id, order_number')
//         .single();
//       if (inserted) {
//         targetOrderId = inserted.id;
//         targetOrderNumber = inserted.order_number;
//       }
//     }

//     if (targetOrderId) {
//       await supabase.from('order_items').insert(
//         cart.map((line) => ({
//           order_id: targetOrderId,
//           menu_item_id: line.menu_item_id || null,
//           item_name: line.name,
//           unit_price: line.unit_price,
//           quantity: line.quantity,
//           total_price: line.unit_price * line.quantity,
//         }))
//       );

//       setPrintOrder({
//         id: targetOrderId,
//         order_number: targetOrderNumber,
//         order_type: orderType,
//         table_number: isCounter ? null : selectedTable,
//         customer_name: orderPayload.customer_name,
//         customer_phone: orderPayload.customer_phone,
//         subtotal,
//         coupon_discount: safeDiscount,
//         wallet_discount: 0,
//         delivery_fee: 0,
//         tax_amount: taxAmount,
//         total_amount: grandTotal,
//         payment_method: paymentMethod,
//         payment_status: finalPaymentStatus,
//         created_at: new Date().toISOString(),
//         items: cart.map((c) => ({
//           item_name: c.name,
//           unit_price: c.unit_price,
//           quantity: c.quantity,
//           total_price: c.unit_price * c.quantity,
//         })),
//       });
//       setPrintMode(openReceiptMode);
//     }

//     await loadPosData();

//     if (settleNow || isCounter) {
//       setActiveRunningOrder(null);
//       setCart([]);
//       setCustomerName('');
//       setCustomerPhone('');
//       setDiscountAmount(0);
//       setStatusBanner(`Bill ${targetOrderNumber} settled via ${paymentMethod.toUpperCase()}!`);
//     } else {
//       setStatusBanner(`KOT sent to kitchen for Table #${selectedTable}!`);
//     }

//     setProcessing(false);
//   };

//   const filteredMenu = menuItems.filter((item) => {
//     if (selectedCategoryId !== 'all' && item.category_id !== selectedCategoryId) return false;
//     if (!searchQuery.trim()) return true;
//     return item.name.toLowerCase().includes(searchQuery.toLowerCase());
//   });

//   const occupiedTableSet = useMemo(
//     () => new Set(runningOrders.map((o) => String(o.table_number))),
//     [runningOrders]
//   );

//   return (
//     <div className="space-y-6">
//       <div>
//         <h1 className="text-2xl font-bold text-slate-900">
//           Counter POS &amp; Visual Table Floor
//         </h1>
//         <p className="text-sm text-slate-500">
//           Manage dine-in tables, punch 1-tap counter bills, send KOTs to kitchen, and print 80mm/58mm GST invoices.
//         </p>
//       </div>

//       <FeatureGate
//         feature="billing_pos"
//         title="Counter POS & Table Billing Requires Starter Plan (₹299/mo) or Above"
//         description="Upgrade to Starter or higher to unlock unlimited POS bills, table management, and thermal KOT/GST invoice printing."
//       >
//         {/* Visual Table Floor Strip */}
//         <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//           <div className="mb-3 flex items-center justify-between">
//             <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
//               <LayoutGrid className="h-4 w-4 text-orange-600" />
//               Floor Tables &amp; Quick Counter
//             </div>
//             <div className="flex items-center gap-3 text-[11px] font-semibold">
//               <span className="inline-flex items-center gap-1 text-emerald-700">
//                 <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Available
//               </span>
//               <span className="inline-flex items-center gap-1 text-orange-700">
//                 <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Occupied / Running
//               </span>
//             </div>
//           </div>

//           <div className="flex flex-wrap gap-2">
//             <button
//               type="button"
//               onClick={() => handleSelectTarget('counter')}
//               className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
//                 selectedTable === 'counter'
//                   ? 'border-slate-900 bg-slate-900 text-white'
//                   : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
//               }`}
//             >
//               <ShoppingBag className="h-3.5 w-3.5 text-orange-400" />
//               Quick Counter
//             </button>

//             {Array.from({ length: Math.max(0, tableCount) }, (_, idx) => String(idx + 1)).map(
//               (tbl) => {
//                 const isOccupied = occupiedTableSet.has(tbl);
//                 const isSelected = selectedTable === tbl;
//                 return (
//                   <button
//                     key={tbl}
//                     type="button"
//                     onClick={() => handleSelectTarget(tbl)}
//                     className={`rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
//                       isSelected
//                         ? 'border-orange-600 bg-orange-600 text-white shadow-xs'
//                         : isOccupied
//                           ? 'border-orange-300 bg-orange-50 text-orange-900'
//                           : 'border-emerald-200 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100'
//                     }`}
//                   >
//                     T-{tbl} {isOccupied ? '●' : ''}
//                   </button>
//                 );
//               }
//             )}
//           </div>
//         </div>

//         {/* Main 2-Column POS Terminal */}
//         <div className="mt-5 grid gap-5 lg:grid-cols-12">
//           {/* Left 7 Cols: 1-Tap Menu Grid */}
//           <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-7">
//             <div className="flex flex-wrap items-center gap-2">
//               <div className="relative flex-1">
//                 <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
//                 <input
//                   type="text"
//                   value={searchQuery}
//                   onChange={(e) => setSearchQuery(e.target.value)}
//                   placeholder="Quick search dish..."
//                   className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-orange-500 focus:outline-none"
//                 />
//               </div>
//             </div>

//             <div className="flex gap-1.5 overflow-x-auto pb-1">
//               <button
//                 type="button"
//                 onClick={() => setSelectedCategoryId('all')}
//                 className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
//                   selectedCategoryId === 'all'
//                     ? 'bg-slate-900 text-white'
//                     : 'bg-slate-100 text-slate-700'
//                 }`}
//               >
//                 All
//               </button>
//               {categories.map((cat) => (
//                 <button
//                   key={cat.id}
//                   type="button"
//                   onClick={() => setSelectedCategoryId(cat.id)}
//                   className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${
//                     selectedCategoryId === cat.id
//                       ? 'bg-orange-600 text-white'
//                       : 'bg-slate-100 text-slate-700'
//                   }`}
//                 >
//                   {cat.name}
//                 </button>
//               ))}
//             </div>

//             <div className="grid max-h-[520px] grid-cols-2 gap-2.5 overflow-y-auto sm:grid-cols-3">
//               {filteredMenu.map((item) => (
//                 <button
//                   key={item.id}
//                   type="button"
//                   onClick={() => addDishToPos(item)}
//                   className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-left transition hover:border-orange-500 hover:bg-orange-50/40"
//                 >
//                   <div className="flex items-start gap-1.5">
//                     <span
//                       className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
//                         item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                       }`}
//                     />
//                     <span className="line-clamp-2 text-xs font-bold text-slate-900">
//                       {item.name}
//                     </span>
//                   </div>
//                   <div className="mt-2 text-sm font-extrabold text-orange-600">
//                     ₹{Number(item.price).toFixed(0)}
//                   </div>
//                 </button>
//               ))}
//             </div>
//           </div>

//           {/* Right 5 Cols: Active Order Ticket & Settlement */}
//           <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
//             <div className="space-y-4">
//               <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//                 <div className="flex items-center gap-2">
//                   <Receipt className="h-5 w-5 text-orange-600" />
//                   <h2 className="text-base font-extrabold text-slate-900">
//                     {selectedTable === 'counter'
//                       ? 'Quick Counter Bill'
//                       : `Table #${selectedTable} Order`}
//                   </h2>
//                 </div>
//                 {cart.length > 0 && (
//                   <button
//                     type="button"
//                     onClick={() => setCart([])}
//                     className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
//                   >
//                     <Trash2 className="h-3.5 w-3.5" />
//                     Clear
//                   </button>
//                 )}
//               </div>

//               <div className="grid grid-cols-2 gap-2">
//                 <input
//                   type="text"
//                   value={customerName}
//                   onChange={(e) => setCustomerName(e.target.value)}
//                   placeholder="Guest Name (Optional)"
//                   className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
//                 />
//                 <input
//                   type="tel"
//                   maxLength={10}
//                   value={customerPhone}
//                   onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, ''))}
//                   placeholder="Mobile (Optional)"
//                   className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
//                 />
//               </div>

//               {/* Ticket Line Items */}
//               <div className="max-h-56 space-y-2 overflow-y-auto">
//                 {cart.length === 0 ? (
//                   <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
//                     Tap dishes on the left to build bill
//                   </div>
//                 ) : (
//                   cart.map((line, idx) => (
//                     <div
//                       key={`${line.menu_item_id}-${idx}`}
//                       className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
//                     >
//                       <div className="min-w-0 flex-1 pr-2">
//                         <div className="truncate font-bold text-slate-900">{line.name}</div>
//                         <div className="text-[11px] text-slate-500">
//                           ₹{line.unit_price} × {line.quantity}
//                         </div>
//                       </div>

//                       <div className="flex items-center gap-1.5">
//                         <button
//                           type="button"
//                           onClick={() => updateCartQty(idx, -1)}
//                           className="rounded-lg border border-slate-300 bg-white p-1"
//                         >
//                           <Minus className="h-3 w-3" />
//                         </button>
//                         <span className="w-5 text-center font-extrabold">{line.quantity}</span>
//                         <button
//                           type="button"
//                           onClick={() => updateCartQty(idx, 1)}
//                           className="rounded-lg border border-slate-300 bg-white p-1 text-orange-600"
//                         >
//                           <Plus className="h-3 w-3" />
//                         </button>
//                       </div>

//                       <div className="w-16 text-right font-extrabold text-slate-900">
//                         ₹{(line.unit_price * line.quantity).toFixed(0)}
//                       </div>
//                     </div>
//                   ))
//                 )}
//               </div>
//             </div>

//             {/* Totals & Payment Settlement */}
//             <div className="mt-4 space-y-3 border-t border-slate-200 pt-3">
//               <div className="flex items-center justify-between text-xs">
//                 <span className="font-semibold text-slate-600">Discount (₹)</span>
//                 <input
//                   type="number"
//                   min={0}
//                   value={discountAmount}
//                   onChange={(e) => setDiscountAmount(Number(e.target.value))}
//                   className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-right font-bold"
//                 />
//               </div>

//               <div className="space-y-1 text-xs">
//                 <div className="flex justify-between text-slate-500">
//                   <span>Subtotal</span>
//                   <span>₹{subtotal.toFixed(2)}</span>
//                 </div>
//                 {taxAmount > 0 && (
//                   <div className="flex justify-between text-slate-500">
//                     <span>GST ({taxPct}%)</span>
//                     <span>₹{taxAmount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 <div className="flex justify-between pt-1 text-base font-extrabold text-slate-900">
//                   <span>Payable Total</span>
//                   <span>₹{grandTotal.toFixed(2)}</span>
//                 </div>
//               </div>

//               <div className="grid grid-cols-3 gap-1.5">
//                 {(['cash', 'upi', 'card'] as const).map((pm) => (
//                   <button
//                     key={pm}
//                     type="button"
//                     onClick={() => setPaymentMethod(pm)}
//                     className={`rounded-xl border py-2 text-xs font-extrabold uppercase ${
//                       paymentMethod === pm
//                         ? 'border-slate-900 bg-slate-900 text-white'
//                         : 'border-slate-200 text-slate-700'
//                     }`}
//                   >
//                     {pm}
//                   </button>
//                 ))}
//               </div>

//               {statusBanner && (
//                 <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
//                   <CheckCircle2 className="h-4 w-4 shrink-0" />
//                   {statusBanner}
//                 </div>
//               )}

//               <div className="grid grid-cols-2 gap-2">
//                 {selectedTable !== 'counter' && (
//                   <button
//                     type="button"
//                     disabled={processing || cart.length === 0}
//                     onClick={() => handleSaveOrSettle(false, 'kot')}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-white py-2.5 text-xs font-extrabold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
//                   >
//                     <Utensils className="h-3.5 w-3.5 text-orange-600" />
//                     Send KOT
//                   </button>
//                 )}

//                 <button
//                   type="button"
//                   disabled={processing || cart.length === 0}
//                   onClick={() => handleSaveOrSettle(true, 'bill')}
//                   className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50 ${
//                     selectedTable === 'counter' ? 'col-span-2' : ''
//                   }`}
//                 >
//                   <Printer className="h-3.5 w-3.5" />
//                   Settle &amp; Print Bill
//                 </button>
//               </div>
//             </div>
//           </div>
//         </div>
//       </FeatureGate>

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