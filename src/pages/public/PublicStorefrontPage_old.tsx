import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Leaf,
  MapPin,
  Search,
  ShoppingBag,
  Plus,
  Minus,
  X,
  Wallet,
  Gift,
  Navigation,
  AlertTriangle,
  CheckCircle2,
  Ticket,
  Copy,
  Check,
  Share2,
  Clock,
  Utensils,
  Store,
  Truck,
  PhoneCall,
  Bike,
  PackageSearch,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { evaluateOrganizationPlan } from '@/hooks/usePlanFeatures';
import {
  CustomerWalletModal,
  type CustomerWalletHubData,
} from '@/components/CustomerWalletModal';
import { InAppVoiceCallModal } from '@/components/InAppVoiceCallModal';
import type {
  Organization,
  Outlet,
  OutletSettings,
  SubscriptionPlan,
} from '@/types/database';

interface OperatingSessionConfig {
  enabled: boolean;
  open: string;
  close: string;
}

interface OperatingHoursConfig {
  morning?: OperatingSessionConfig;
  evening?: OperatingSessionConfig;
}

interface StorefrontOutletSettings extends OutletSettings {
  enable_dine_in?: boolean;
  enable_takeaway?: boolean;
  enable_delivery?: boolean;
  operating_hours?: OperatingHoursConfig | null;
}

interface StorefrontCategory {
  id: string;
  name: string;
  sort_order: number;
}

interface VariantOption {
  name: string;
  price: number;
}

interface AddonOption {
  name: string;
  price: number;
}

interface StorefrontItem {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  image_url: string | null;
  variants: VariantOption[];
  addons: AddonOption[];
}

interface DeliveryZoneInfo {
  id: string;
  zone_name: string;
  radius_km: number;
  min_order_amount: number;
  delivery_fee: number;
  free_delivery_above: number | null;
}

interface LoyaltyConfig {
  is_enabled: boolean;
  reward_type: 'percentage' | 'flat';
  reward_value: number;
  is_recurring: boolean;
  max_wallet_redeem_pct: number;
}

interface CartLineItem {
  cartKey: string;
  menu_item_id: string;
  name: string;
  is_veg: boolean;
  variant_name: string | null;
  addons: AddonOption[];
  unit_price: number;
  quantity: number;
}

interface PlacedOrderSummary {
  order_id: string;
  order_number: string;
  total_amount: number;
  referral_code: string;
  wallet_balance: number;
  status: string;
  estimated_minutes: number;
  assigned_rider_name: string | null;
  rejection_reason?: string | null;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((v) => Number(v) || 0);
  return h * 60 + m;
}

function format12Hour(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':').map((v) => Number(v) || 0);
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(mRaw).padStart(2, '0')} ${period}`;
}

function isWithinSession(nowMinutes: number, session?: OperatingSessionConfig): boolean {
  if (!session || !session.enabled || !session.open || !session.close) return false;
  const openMin = parseMinutes(session.open);
  const closeMin = parseMinutes(session.close);
  if (closeMin >= openMin) {
    return nowMinutes >= openMin && nowMinutes <= closeMin;
  }
  return nowMinutes >= openMin || nowMinutes <= closeMin;
}

function evaluateOperatingStatus(hours?: OperatingHoursConfig | null): {
  isOpenNow: boolean;
  statusLabel: string;
  scheduleSummary: string;
} {
  const morning = hours?.morning ?? { enabled: true, open: '11:00', close: '15:30' };
  const evening = hours?.evening ?? { enabled: true, open: '19:00', close: '23:00' };

  const parts: string[] = [];
  if (morning.enabled) {
    parts.push(`Morning: ${format12Hour(morning.open)} – ${format12Hour(morning.close)}`);
  }
  if (evening.enabled) {
    parts.push(`Evening: ${format12Hour(evening.open)} – ${format12Hour(evening.close)}`);
  }
  const scheduleSummary = parts.length > 0 ? parts.join('  |  ') : 'Closed Today';

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  if (isWithinSession(nowMinutes, morning)) {
    return {
      isOpenNow: true,
      statusLabel: `Open Now • Closes at ${format12Hour(morning.close)}`,
      scheduleSummary,
    };
  }

  if (isWithinSession(nowMinutes, evening)) {
    return {
      isOpenNow: true,
      statusLabel: `Open Now • Closes at ${format12Hour(evening.close)}`,
      scheduleSummary,
    };
  }

  const candidates: { openMin: number; label: string }[] = [];
  if (morning.enabled) {
    candidates.push({
      openMin: parseMinutes(morning.open),
      label: `Morning (${format12Hour(morning.open)})`,
    });
  }
  if (evening.enabled) {
    candidates.push({
      openMin: parseMinutes(evening.open),
      label: `Evening (${format12Hour(evening.open)})`,
    });
  }

  const upcomingToday = candidates
    .filter((c) => c.openMin > nowMinutes)
    .sort((a, b) => a.openMin - b.openMin)[0];

  if (upcomingToday) {
    return {
      isOpenNow: false,
      statusLabel: `Closed Now • Opens ${upcomingToday.label}`,
      scheduleSummary,
    };
  }

  const firstTomorrow = candidates.sort((a, b) => a.openMin - b.openMin)[0];
  return {
    isOpenNow: false,
    statusLabel: firstTomorrow
      ? `Closed Now • Opens Tomorrow ${firstTomorrow.label}`
      : 'Closed Today',
    scheduleSummary,
  };
}

function calculateHaversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

export const PublicStorefrontPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [org, setOrg] = useState<Organization | null>(null);
  const [outlet, setOutlet] = useState<Outlet | null>(null);
  const [settings, setSettings] = useState<StorefrontOutletSettings | null>(null);
  const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
  const [categories, setCategories] = useState<StorefrontCategory[]>([]);
  const [items, setItems] = useState<StorefrontItem[]>([]);
  const [zones, setZones] = useState<DeliveryZoneInfo[]>([]);
  const [loyalty, setLoyalty] = useState<LoyaltyConfig | null>(null);

  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [customizingItem, setCustomizingItem] = useState<StorefrontItem | null>(null);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
  const [selectedAddonIndices, setSelectedAddonIndices] = useState<number[]>([]);

  const [cart, setCart] = useState<CartLineItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [walletModalOpen, setWalletModalOpen] = useState(false);

  const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);

  const tableParam = searchParams.get('table')?.trim() || '';
  const sourceParam = searchParams.get('source');
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
    tableParam ? 'dine_in' : 'delivery'
  );
  const [tableNumber, setTableNumber] = useState<string>(tableParam);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [customerLat, setCustomerLat] = useState<number | null>(null);
  const [customerLng, setCustomerLng] = useState<number | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discount_type: 'percentage' | 'flat';
    discount_value: number;
    min_order_amount: number;
    max_discount_amount: number | null;
  } | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);

  const [customerWalletBalance, setCustomerWalletBalance] = useState<number>(0);
  const [useWalletBalance, setUseWalletBalance] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>('cod');

  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Active Order Tracking (Persisted in localStorage so closing/reopening never loses call or status)
  const [placedOrder, setPlacedOrder] = useState<PlacedOrderSummary | null>(null);
  const [trackingMinimized, setTrackingMinimized] = useState(false);
  const [copiedOrderRef, setCopiedOrderRef] = useState(false);

  // Track Order Lookup Modal (for recovering order on any device/tab via mobile or order #)
  const [trackModalOpen, setTrackModalOpen] = useState(false);
  const [trackLookupInput, setTrackLookupInput] = useState('');
  const [trackLookupLoading, setTrackLookupLoading] = useState(false);
  const [trackLookupError, setTrackLookupError] = useState<string | null>(null);

  // Customer In-App Voice Call Modal State (Messenger-style)
  const [customerCallOpen, setCustomerCallOpen] = useState(false);
  const [customerCallOutgoing, setCustomerCallOutgoing] = useState(false);
  const [customerIncomingOffer, setCustomerIncomingOffer] =
    useState<RTCSessionDescriptionInit | null>(null);

  useEffect(() => {
    if (tableParam) {
      setOrderType('dine_in');
      setTableNumber(tableParam);
    }
  }, [tableParam]);

  const saveActiveOrderLocally = useCallback(
    (outletId: string, summary: PlacedOrderSummary | null) => {
      const storageKey = `menuorbit_active_order_${outletId}`;
      if (!summary) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(storageKey, JSON.stringify(summary));
      }
    },
    []
  );

  const hydrateOrderById = useCallback(
    async (outletId: string, orderId: string, fallback?: PlacedOrderSummary | null) => {
      const { data } = await supabase
        .from('orders')
        .select(
          'id, order_number, total_amount, status, estimated_minutes, assigned_rider_name, rejection_reason, customer_name, customer_phone'
        )
        .eq('id', orderId)
        .maybeSingle();

      if (!data) return;

      const hydrated: PlacedOrderSummary = {
        order_id: data.id,
        order_number: data.order_number || fallback?.order_number || data.id.slice(0, 8).toUpperCase(),
        total_amount: Number(data.total_amount ?? fallback?.total_amount ?? 0),
        referral_code: fallback?.referral_code ?? '',
        wallet_balance: fallback?.wallet_balance ?? 0,
        status: data.status ?? 'pending',
        estimated_minutes: Number(data.estimated_minutes) || 35,
        assigned_rider_name: data.assigned_rider_name ?? null,
        rejection_reason: (data as { rejection_reason?: string | null }).rejection_reason ?? null,
      };

      setPlacedOrder(hydrated);
      if (data.customer_name && !customerName) setCustomerName(data.customer_name);
      if (data.customer_phone && !customerPhone) setCustomerPhone(data.customer_phone);

      if (['completed', 'cancelled'].includes(hydrated.status)) {
        saveActiveOrderLocally(outletId, null);
      } else {
        saveActiveOrderLocally(outletId, hydrated);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saveActiveOrderLocally]
  );

  useEffect(() => {
    let active = true;

    const fetchStorefront = async () => {
      if (!slug) return;
      setLoading(true);
      setNotFound(false);

      const { data: outletData, error: outletErr } = await supabase
        .from('outlets')
        .select('*')
        .eq('slug', slug)
        .maybeSingle();

      if (outletErr || !outletData) {
        if (active) {
          setNotFound(true);
          setLoading(false);
        }
        return;
      }

      const typedOutlet = outletData as Outlet;

      const [orgRes, settingsRes, catRes, itemRes, zoneRes, loyaltyRes] = await Promise.all([
        supabase
          .from('organizations')
          .select('*')
          .eq('id', typedOutlet.organization_id)
          .single(),
        supabase
          .from('outlet_settings')
          .select('*')
          .eq('outlet_id', typedOutlet.id)
          .maybeSingle(),
        supabase
          .from('menu_categories')
          .select('id, name, sort_order')
          .eq('outlet_id', typedOutlet.id)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('menu_items')
          .select('*')
          .eq('outlet_id', typedOutlet.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('delivery_zones')
          .select('*')
          .eq('outlet_id', typedOutlet.id)
          .eq('is_active', true)
          .order('radius_km', { ascending: true }),
        supabase
          .from('loyalty_programs')
          .select('*')
          .eq('organization_id', typedOutlet.organization_id)
          .maybeSingle(),
      ]);

      if (!active) return;

      const typedOrg = (orgRes.data as Organization) ?? null;
      setOutlet(typedOutlet);
      setOrg(typedOrg);
      setSettings((settingsRes.data as StorefrontOutletSettings) ?? null);
      setCategories((catRes.data as StorefrontCategory[]) ?? []);
      setItems(
        ((itemRes.data as StorefrontItem[]) ?? []).map((it) => ({
          ...it,
          variants: Array.isArray(it.variants) ? it.variants : [],
          addons: Array.isArray(it.addons) ? it.addons : [],
        }))
      );
      setZones((zoneRes.data as DeliveryZoneInfo[]) ?? []);
      setLoyalty((loyaltyRes.data as LoyaltyConfig) ?? null);

      const savedOrderRaw = localStorage.getItem(`menuorbit_active_order_${typedOutlet.id}`);
      if (savedOrderRaw) {
        try {
          const parsedOrder = JSON.parse(savedOrderRaw) as PlacedOrderSummary;
          if (parsedOrder?.order_id) {
            setPlacedOrder(parsedOrder);
            hydrateOrderById(typedOutlet.id, parsedOrder.order_id, parsedOrder);
          }
        } catch {
          localStorage.removeItem(`menuorbit_active_order_${typedOutlet.id}`);
        }
      }

      if (typedOrg) {
        const { data: planData } = await supabase
          .from('subscription_plans')
          .select('*')
          .eq('code', typedOrg.plan_code)
          .maybeSingle();
        if (active && planData) {
          setPlan(planData as SubscriptionPlan);
        }

        const storageKey = `menuorbit_ref_${typedOrg.id}`;
        const urlRef = searchParams.get('ref');
        if (urlRef && urlRef.trim()) {
          const cleanRef = urlRef.trim().toUpperCase();
          localStorage.setItem(storageKey, cleanRef);
          setCapturedRefCode(cleanRef);
        } else {
          const existingRef = localStorage.getItem(storageKey);
          if (existingRef) setCapturedRefCode(existingRef);
        }
      }

      setLoading(false);
    };

    fetchStorefront();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const planEval = useMemo(() => evaluateOrganizationPlan(org, plan, 3), [org, plan]);

  const allowedOrderTypes = useMemo(() => {
    const types: ('dine_in' | 'takeaway' | 'delivery')[] = [];
    if ((settings?.enable_dine_in ?? true) && planEval.features.table_ordering !== 'none') {
      types.push('dine_in');
    }
    if ((settings?.enable_takeaway ?? true) && planEval.features.takeaway) {
      types.push('takeaway');
    }
    if ((settings?.enable_delivery ?? true) && planEval.features.delivery_management) {
      types.push('delivery');
    }
    return types.length > 0 ? types : (['takeaway'] as ('dine_in' | 'takeaway' | 'delivery')[]);
  }, [settings, planEval.features]);

  useEffect(() => {
    if (tableParam) {
      setOrderType('dine_in');
      return;
    }
    if (allowedOrderTypes.length > 0 && !allowedOrderTypes.includes(orderType)) {
      setOrderType(allowedOrderTypes[0]);
    }
  }, [allowedOrderTypes, orderType, tableParam]);

  const checkCustomerWalletByPhone = useCallback(
    async (phoneDigits: string) => {
      if (!org?.id || phoneDigits.length !== 10) {
        setCustomerWalletBalance(0);
        return;
      }
      const { data } = await supabase.rpc('get_customer_wallet_hub', {
        p_organization_id: org.id,
        p_phone: phoneDigits,
      });
      const parsed = data as CustomerWalletHubData | null;
      if (parsed?.found) {
        setCustomerWalletBalance(Number(parsed.wallet_balance ?? 0));
        if (parsed.full_name && !customerName) {
          setCustomerName(parsed.full_name);
        }
      } else {
        setCustomerWalletBalance(0);
      }
    },
    [org?.id, customerName]
  );

  // Realtime Order Status, ETA, Rider & Incoming In-App Voice Call Listener
  useEffect(() => {
    if (!placedOrder?.order_id || !outlet?.id) return;

    const refreshPlacedOrder = async () => {
      await hydrateOrderById(outlet.id, placedOrder.order_id, placedOrder);
    };

    const interval = setInterval(refreshPlacedOrder, 5000);

    const orderDbSub = supabase
      .channel(`customer-order-status-${placedOrder.order_id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${placedOrder.order_id}`,
        },
        () => {
          refreshPlacedOrder();
        }
      )
      .subscribe();

    const callListener = supabase.channel(`order-voice-call-${placedOrder.order_id}`, {
      config: { broadcast: { self: false } },
    });

    callListener
      .on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
        if (payload?.kind === 'offer' && payload?.from !== 'customer' && payload?.sdp) {
          setTrackingMinimized(false);
          setCustomerIncomingOffer(payload.sdp);
          setCustomerCallOutgoing(false);
          setCustomerCallOpen(true);
        }
      })
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(orderDbSub);
      supabase.removeChannel(callListener);
    };
  }, [placedOrder, outlet?.id, hydrateOrderById]);

  // Live Order Sync for POS Edits (re-fetches order + order_items on changes)
  useEffect(() => {
    const activeOrderId = placedOrder?.order_id;
    if (!activeOrderId) return;

    const refreshActiveOrder = async () => {
      const { data, error } = await supabase
        .from('orders')
        .select(
          'id, order_number, status, subtotal, tax_amount, total_amount, payment_status, order_items(*)'
        )
        .eq('id', activeOrderId)
        .maybeSingle();

      if (!error && data) {
        setPlacedOrder((prev: any) => ({
          ...prev,
          ...data,
          order_id: data.id,
          items: data.order_items ?? [],
        }));
      }
    };

    // Live listener for POS edits on this order
    const channel = supabase
      .channel(`order-sync-${activeOrderId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${activeOrderId}` },
        () => {
          refreshActiveOrder();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'order_items', filter: `order_id=eq.${activeOrderId}` },
        () => {
          refreshActiveOrder();
        }
      )
      .subscribe();

    // Also refresh when the customer switches back to the browser tab on mobile
    const handleFocus = () => refreshActiveOrder();
    window.addEventListener('focus', handleFocus);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('focus', handleFocus);
    };
  }, [placedOrder?.order_id]);

  const handleLookupExistingOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outlet?.id || !trackLookupInput.trim()) return;
    setTrackLookupLoading(true);
    setTrackLookupError(null);

    const raw = trackLookupInput.trim();
    const digits = raw.replace(/\D/g, '');

    let query = supabase
      .from('orders')
      .select(
        'id, order_number, total_amount, status, estimated_minutes, assigned_rider_name, rejection_reason, customer_name, customer_phone'
      )
      .eq('outlet_id', outlet.id)
      .order('created_at', { ascending: false })
      .limit(1);

    if (digits.length >= 10) {
      query = query.ilike('customer_phone', `%${digits.slice(-10)}`);
    } else {
      query = query.ilike('order_number', raw.toUpperCase());
    }

    const { data, error } = await query.maybeSingle();

    if (error || !data) {
      setTrackLookupError('No matching order found for that mobile number or order ID.');
      setTrackLookupLoading(false);
      return;
    }

    const foundSummary: PlacedOrderSummary = {
      order_id: data.id,
      order_number: data.order_number || data.id.slice(0, 8).toUpperCase(),
      total_amount: Number(data.total_amount ?? 0),
      referral_code: '',
      wallet_balance: 0,
      status: data.status ?? 'pending',
      estimated_minutes: Number(data.estimated_minutes) || 35,
      assigned_rider_name: data.assigned_rider_name ?? null,
      rejection_reason: (data as { rejection_reason?: string | null }).rejection_reason ?? null,
    };

    setPlacedOrder(foundSummary);
    setTrackingMinimized(false);
    if (!['completed', 'cancelled'].includes(foundSummary.status)) {
      saveActiveOrderLocally(outlet.id, foundSummary);
    }
    setTrackLookupLoading(false);
    setTrackModalOpen(false);
  };

  const addToCart = (
    item: StorefrontItem,
    variant: VariantOption | null,
    addons: AddonOption[]
  ) => {
    const basePrice = variant ? Number(variant.price) : Number(item.price);
    const addonsTotal = addons.reduce((acc, a) => acc + Number(a.price), 0);
    const unitPrice = basePrice + addonsTotal;

    const addonNames = addons
      .map((a) => a.name)
      .sort()
      .join('+');
    const cartKey = `${item.id}::${variant?.name ?? 'std'}::${addonNames}`;

    setCart((prev) => {
      const existing = prev.find((line) => line.cartKey === cartKey);
      if (existing) {
        return prev.map((line) =>
          line.cartKey === cartKey ? { ...line, quantity: line.quantity + 1 } : line
        );
      }
      return [
        ...prev,
        {
          cartKey,
          menu_item_id: item.id,
          name: item.name,
          is_veg: item.is_veg,
          variant_name: variant?.name ?? null,
          addons,
          unit_price: unitPrice,
          quantity: 1,
        },
      ];
    });
  };

  const handleItemAddClick = (item: StorefrontItem) => {
    if ((item.variants && item.variants.length > 0) || (item.addons && item.addons.length > 0)) {
      setCustomizingItem(item);
      setSelectedVariantIdx(0);
      setSelectedAddonIndices([]);
    } else {
      addToCart(item, null, []);
    }
  };

  const updateLineQuantity = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) =>
          line.cartKey === cartKey ? { ...line, quantity: line.quantity + delta } : line
        )
        .filter((line) => line.quantity > 0)
    );
  };

  const maxRadiusKm = useMemo(() => {
    if (zones.length > 0) {
      return Math.max(...zones.map((z) => Number(z.radius_km) || 0));
    }
    return Number(settings?.max_delivery_radius_km ?? 8);
  }, [zones, settings?.max_delivery_radius_km]);

  const effectiveOrderType: 'dine_in' | 'takeaway' | 'delivery' = tableParam
    ? 'dine_in'
    : orderType;

  const deliveryDistanceKm = useMemo(() => {
    if (
      effectiveOrderType !== 'delivery' ||
      outlet?.latitude === null ||
      outlet?.latitude === undefined ||
      outlet?.longitude === null ||
      outlet?.longitude === undefined ||
      customerLat === null ||
      customerLng === null
    ) {
      return null;
    }
    return calculateHaversineKm(
      Number(outlet.latitude),
      Number(outlet.longitude),
      customerLat,
      customerLng
    );
  }, [effectiveOrderType, outlet?.latitude, outlet?.longitude, customerLat, customerLng]);

  const isOutOfDeliveryRadius =
    effectiveOrderType === 'delivery' &&
    deliveryDistanceKm !== null &&
    deliveryDistanceKm > maxRadiusKm;

  const matchingDeliveryZone = useMemo(() => {
    if (effectiveOrderType !== 'delivery' || zones.length === 0) return null;
    if (deliveryDistanceKm === null) return zones[0];
    return zones.find((z) => Number(z.radius_km) >= deliveryDistanceKm) ?? null;
  }, [effectiveOrderType, zones, deliveryDistanceKm]);

  const handleCaptureCustomerGps = () => {
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustomerLat(Number(pos.coords.latitude.toFixed(6)));
        setCustomerLng(Number(pos.coords.longitude.toFixed(6)));
        setLocatingGps(false);
      },
      (err) => {
        setGpsError(`Location access denied: ${err.message}`);
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleApplyCoupon = async () => {
    if (!org?.id || !couponInput.trim()) return;
    setCouponMsg(null);

    const cleanCode = couponInput.trim().toUpperCase();
    const { data, error } = await supabase
      .from('coupons')
      .select('*')
      .eq('organization_id', org.id)
      .eq('code', cleanCode)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !data) {
      setAppliedCoupon(null);
      setCouponMsg('Invalid or expired promo code.');
      return;
    }

    if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
      setAppliedCoupon(null);
      setCouponMsg('This promo code has expired.');
      return;
    }

    if (data.usage_limit !== null && data.used_count >= data.usage_limit) {
      setAppliedCoupon(null);
      setCouponMsg('This promo code has reached its redemption limit.');
      return;
    }

    if (subtotal < Number(data.min_order_amount || 0)) {
      setAppliedCoupon(null);
      setCouponMsg(`Minimum order of ₹${data.min_order_amount} required for ${cleanCode}.`);
      return;
    }

    setAppliedCoupon({
      code: data.code,
      discount_type: data.discount_type,
      discount_value: Number(data.discount_value),
      min_order_amount: Number(data.min_order_amount || 0),
      max_discount_amount:
        data.max_discount_amount !== null ? Number(data.max_discount_amount) : null,
    });
    setCouponMsg(`Promo ${data.code} applied!`);
  };

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
    [cart]
  );

  const couponDiscount = useMemo(() => {
    if (!appliedCoupon || subtotal < appliedCoupon.min_order_amount) return 0;
    if (appliedCoupon.discount_type === 'flat') {
      return Math.min(subtotal, appliedCoupon.discount_value);
    }
    const rawPct = Math.round(((subtotal * appliedCoupon.discount_value) / 100) * 100) / 100;
    return appliedCoupon.max_discount_amount
      ? Math.min(rawPct, appliedCoupon.max_discount_amount)
      : rawPct;
  }, [appliedCoupon, subtotal]);

  const maxWalletRedeemPct = Number(loyalty?.max_wallet_redeem_pct ?? 20);
  const maxWalletUsable = useMemo(() => {
    if (!useWalletBalance || customerWalletBalance <= 0) return 0;
    const capByPct =
      Math.round(((Math.max(0, subtotal - couponDiscount) * maxWalletRedeemPct) / 100) * 100) /
      100;
    return Math.min(customerWalletBalance, capByPct);
  }, [useWalletBalance, customerWalletBalance, subtotal, couponDiscount, maxWalletRedeemPct]);

  const deliveryFee = useMemo(() => {
    if (effectiveOrderType !== 'delivery' || !matchingDeliveryZone) return 0;
    if (
      matchingDeliveryZone.free_delivery_above !== null &&
      subtotal >= Number(matchingDeliveryZone.free_delivery_above)
    ) {
      return 0;
    }
    return Number(matchingDeliveryZone.delivery_fee || 0);
  }, [effectiveOrderType, matchingDeliveryZone, subtotal]);

  const taxPct = Number(settings?.tax_percent ?? 0);
  const taxAmount = useMemo(() => {
    const taxable = Math.max(0, subtotal - couponDiscount - maxWalletUsable);
    return Math.round(((taxable * taxPct) / 100) * 100) / 100;
  }, [subtotal, couponDiscount, maxWalletUsable, taxPct]);

  const grandTotal = Math.max(
    0,
    subtotal - couponDiscount - maxWalletUsable + deliveryFee + taxAmount
  );

  const minOrderRequired =
    effectiveOrderType === 'delivery' && matchingDeliveryZone
      ? Number(matchingDeliveryZone.min_order_amount || 0)
      : 0;
  const belowMinOrder = effectiveOrderType === 'delivery' && subtotal < minOrderRequired;

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!org || !outlet || cart.length === 0) return;

    if (isOutOfDeliveryRadius) {
      setCheckoutError(
        `Your location is ${deliveryDistanceKm} km away, outside our ${maxRadiusKm} km delivery radius.`
      );
      return;
    }

    if (belowMinOrder) {
      setCheckoutError(`Minimum order for delivery is ₹${minOrderRequired}.`);
      return;
    }

    setSubmittingOrder(true);
    setCheckoutError(null);

    const itemsPayload = cart.map((line) => ({
      menu_item_id: line.menu_item_id,
      name: line.name,
      variant_name: line.variant_name,
      addons: line.addons,
      unit_price: line.unit_price,
      quantity: line.quantity,
    }));

    const { data, error } = await supabase.rpc('submit_public_storefront_order', {
      p_organization_id: org.id,
      p_outlet_id: outlet.id,
      p_order_type: effectiveOrderType,
      p_customer_name: customerName.trim(),
      p_customer_phone: customerPhone.trim(),
      p_delivery_address: effectiveOrderType === 'delivery' ? deliveryAddress.trim() : null,
      p_delivery_lat: effectiveOrderType === 'delivery' ? customerLat : null,
      p_delivery_lng: effectiveOrderType === 'delivery' ? customerLng : null,
      p_delivery_distance_km: effectiveOrderType === 'delivery' ? deliveryDistanceKm : null,
      p_table_number:
        effectiveOrderType === 'dine_in' ? (tableNumber.trim() || tableParam || null) : null,
      p_coupon_code: appliedCoupon?.code ?? null,
      p_wallet_redeem_requested: maxWalletUsable,
      p_ref_code: capturedRefCode,
      p_payment_method: paymentMethod,
      p_source_channel: sourceParam || (tableParam ? 'qr_table' : 'direct_link'),
      p_items: itemsPayload,
    });

    if (error) {
      setCheckoutError(error.message);
      setSubmittingOrder(false);
      return;
    }

    const result = data as {
      order_id: string;
      order_number: string;
      total_amount: number;
      referral_code: string;
      wallet_balance: number;
    };

    const newSummary: PlacedOrderSummary = {
      order_id: result.order_id,
      order_number: result.order_number,
      total_amount: result.total_amount,
      referral_code: result.referral_code,
      wallet_balance: result.wallet_balance,
      status: 'pending',
      estimated_minutes: 35,
      assigned_rider_name: null,
      rejection_reason: null,
    };

    setPlacedOrder(newSummary);
    setTrackingMinimized(false);
    saveActiveOrderLocally(outlet.id, newSummary);
    setCart([]);
    setCartOpen(false);
    setSubmittingOrder(false);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading Restaurant Menu...
      </div>
    );
  }

  if (notFound || !org || !outlet) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <Store className="h-12 w-12 text-slate-300" />
        <h1 className="mt-3 text-xl font-bold text-slate-900">Storefront Not Found</h1>
        <p className="mt-1 text-sm text-slate-500">
          Please check the restaurant QR code or ordering URL and try again.
        </p>
      </div>
    );
  }

  const isPausedByTimer = Boolean(
    outlet.paused_until && new Date(outlet.paused_until).getTime() > Date.now()
  );
  const operatingStatus = evaluateOperatingStatus(settings?.operating_hours);

  const isAcceptingOrders =
    Boolean(outlet.is_accepting_orders) &&
    !isPausedByTimer &&
    !planEval.isExpiredOrSuspended &&
    operatingStatus.isOpenNow;

  const filteredMenu = items.filter((item) => {
    if (vegOnly && !item.is_veg) return false;
    if (selectedCatId !== 'all' && item.category_id !== selectedCatId) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      (item.description ?? '').toLowerCase().includes(q)
    );
  });

  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://h2hv1.vercel.app';
  const customerOwnShareLink = placedOrder?.referral_code
    ? `${originUrl}/r/${outlet.slug}?ref=${placedOrder.referral_code}`
    : '';
  const whatsappShareText = `Order directly from ${org.brand_name} using my VIP link & get exclusive rewards! 🍽️👉 ${customerOwnShareLink}`;
  const whatsappShareHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappShareText)}`;

  const isOrderActiveForCall =
    placedOrder && !['completed', 'cancelled'].includes(placedOrder.status);

  return (
    <div className="min-h-screen bg-slate-50 pb-28 text-slate-900">
      {capturedRefCode && (
        <div className="bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white">
          <span className="inline-flex items-center gap-1.5">
            <Gift className="h-3.5 w-3.5" />
            VIP Invite Code <strong>{capturedRefCode}</strong> applied! Order directly from{' '}
            {org.brand_name} to unlock rewards.
          </span>
        </div>
      )}

      <header className="border-b border-slate-200 bg-white">
        {/* Cover Banner Image */}
        <div className="relative z-0 h-44 w-full overflow-hidden bg-slate-900 sm:h-56">
          {outlet.cover_url ? (
            <img
              src={outlet.cover_url}
              alt={org.brand_name}
              className="h-full w-full object-cover opacity-90"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-r from-orange-600 to-amber-600 text-white/20">
              <Utensils className="h-16 w-16" />
            </div>
          )}

          {/* Top-Right Action Pills: Track Order + My Wallet & Refer */}
          <div className="absolute right-4 top-4 z-20 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (placedOrder && trackingMinimized) {
                  setTrackingMinimized(false);
                } else {
                  setTrackLookupError(null);
                  setTrackModalOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 px-3.5 py-2 text-xs font-extrabold text-white shadow-md backdrop-blur-xs hover:bg-slate-900"
            >
              <PackageSearch className="h-3.5 w-3.5 text-emerald-400" />
              {isOrderActiveForCall
                ? `Live Order (${placedOrder.order_number})`
                : 'Track Order'}
            </button>

            <button
              type="button"
              onClick={() => setWalletModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-md backdrop-blur-xs hover:bg-white"
            >
              <Wallet className="h-3.5 w-3.5 text-orange-600" />
              My Wallet &amp; Refer
            </button>
          </div>
        </div>

        {/* Overlapping Logo & Brand Info */}
        <div className="relative z-10 mx-auto max-w-3xl px-4 pb-5">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-3.5">
              {org.logo_url ? (
                <img
                  src={org.logo_url}
                  alt={org.brand_name}
                  className="h-24 w-24 shrink-0 rounded-2xl border-4 border-white bg-white object-cover shadow-lg"
                />
              ) : (
                <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border-4 border-white bg-orange-600 text-2xl font-extrabold text-white shadow-lg">
                  {org.brand_name.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                    {org.brand_name}
                  </h1>
                  {outlet.is_pure_veg && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold text-green-800">
                      <Leaf className="h-3 w-3" />
                      100% Pure Veg
                    </span>
                  )}
                </div>
                <p className="text-xs font-medium text-slate-500">
                  {outlet.name}
                  {outlet.city ? ` • ${outlet.city}` : ''}
                  {outlet.description ? ` — ${outlet.description}` : ''}
                </p>
              </div>
            </div>

            <div className="text-right">
              {isAcceptingOrders ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {operatingStatus.statusLabel}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
                  <Clock className="h-3.5 w-3.5" />
                  {!outlet.is_accepting_orders || isPausedByTimer
                    ? 'Temporarily Paused'
                    : operatingStatus.statusLabel}
                </span>
              )}
              <div className="mt-1 text-[11px] font-medium text-slate-500">
                {operatingStatus.scheduleSummary}
              </div>
            </div>
          </div>

          {tableParam && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800">
              <Utensils className="h-3.5 w-3.5" />
              Ordering for Table #{tableParam} (Dine-In)
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 pt-5">
        {/* Minimized Live Order Pill */}
        {placedOrder && trackingMinimized && (
          <div
            className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs shadow-2xs ${
              placedOrder.status === 'cancelled'
                ? 'border-red-300 bg-red-50'
                : 'border-emerald-400 bg-emerald-50'
            }`}
          >
            <div
              className={`flex items-center gap-2 font-bold ${
                placedOrder.status === 'cancelled' ? 'text-red-900' : 'text-emerald-950'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  placedOrder.status === 'cancelled'
                    ? 'bg-red-600'
                    : 'animate-pulse bg-emerald-600'
                }`}
              />
              <span>
                Order {placedOrder.order_number}:{' '}
                <strong className="uppercase">{placedOrder.status.replace(/_/g, ' ')}</strong>
                {isOrderActiveForCall ? ` (~${placedOrder.estimated_minutes} mins)` : ''}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {isOrderActiveForCall && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomerIncomingOffer(null);
                    setCustomerCallOutgoing(true);
                    setCustomerCallOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white"
                >
                  <PhoneCall className="h-3 w-3" />
                  Call
                </button>
              )}
              <button
                type="button"
                onClick={() => setTrackingMinimized(false)}
                className={`font-bold underline ${
                  placedOrder.status === 'cancelled' ? 'text-red-800' : 'text-emerald-800'
                }`}
              >
                Expand
              </button>
            </div>
          </div>
        )}

        {/* Expanded Live Order Tracking Card */}
        {placedOrder && !trackingMinimized && (
          <div
            className={`space-y-4 rounded-3xl border-2 bg-white p-6 shadow-md ${
              placedOrder.status === 'cancelled' ? 'border-red-500' : 'border-emerald-500'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                {placedOrder.status === 'cancelled' ? (
                  <AlertTriangle className="h-7 w-7 text-red-600" />
                ) : (
                  <CheckCircle2 className="h-7 w-7 text-emerald-600" />
                )}
                <div>
                  <div
                    className={`text-xs font-bold uppercase ${
                      placedOrder.status === 'cancelled' ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {placedOrder.status === 'cancelled' ? 'Order Cancelled / Rejected' : 'Order Confirmed'}{' '}
                    • {placedOrder.order_number}
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Status:{' '}
                    <span
                      className={`uppercase ${
                        placedOrder.status === 'cancelled' ? 'text-red-600' : 'text-orange-600'
                      }`}
                    >
                      {placedOrder.status.replace(/_/g, ' ')}
                    </span>
                  </h2>
                  {isOrderActiveForCall && (
                    <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-slate-600">
                      <Clock className="h-3.5 w-3.5 text-orange-600" />
                      Approx. Time: ~{placedOrder.estimated_minutes} mins
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="text-right">
                  <div className="text-xs text-slate-500">Total Payable</div>
                  <div className="text-xl font-extrabold text-slate-900">
                    ₹{Number(placedOrder.total_amount).toFixed(2)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTrackingMinimized(true)}
                  title="Minimize"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Rejection Reason Notice for Customer */}
            {placedOrder.status === 'cancelled' && (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
                <div className="font-extrabold">Message from {org.brand_name}:</div>
                <p className="mt-1 font-medium">
                  {placedOrder.rejection_reason ||
                    'Sorry, your order could not be fulfilled at this time.'}
                </p>
              </div>
            )}

            {/* Messenger-Style In-App Call Strip */}
            {isOrderActiveForCall && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <Bike className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      {placedOrder.assigned_rider_name
                        ? `Delivery Rider: ${placedOrder.assigned_rider_name}`
                        : `${org.brand_name} Kitchen & Dispatch`}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Private in-app voice call • Active until delivery
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCustomerIncomingOffer(null);
                    setCustomerCallOutgoing(true);
                    setCustomerCallOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  {placedOrder.assigned_rider_name ? 'Call Delivery Rider' : 'In-App Call Kitchen'}
                </button>
              </div>
            )}

            {/* Personal Affiliate Share Box */}
            {placedOrder.referral_code && placedOrder.status !== 'cancelled' && (
              <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4">
                <div className="text-xs font-extrabold text-orange-950">
                  🎁 Share your personal link — earn wallet cash every time your friends order from{' '}
                  {org.brand_name}!
                </div>
                <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">
                  {customerOwnShareLink}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(customerOwnShareLink);
                      setCopiedOrderRef(true);
                      setTimeout(() => setCopiedOrderRef(false), 2500);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                  >
                    {copiedOrderRef ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy My Link
                      </>
                    )}
                  </button>
                  <a
                    href={whatsappShareHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(customerOwnShareLink);
                      } catch {
                        // Ignore clipboard fallback
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Share on WhatsApp
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Search & Veg Filter */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, biryani, thali..."
              className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm shadow-2xs focus:border-orange-500 focus:outline-none"
            />
          </div>
          {!outlet.is_pure_veg && (
            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
                vegOnly
                  ? 'border-green-600 bg-green-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <Leaf className="h-3.5 w-3.5" />
              Veg Only
            </button>
          )}
        </div>

        {/* Category Pills */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCatId('all')}
            className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
              selectedCatId === 'all'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            All ({items.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCatId(cat.id)}
              className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
                selectedCatId === cat.id
                  ? 'bg-orange-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Menu Dish List */}
        <div className="space-y-3">
          {filteredMenu.map((item) => {
            const totalQtyInCart = cart
              .filter((c) => c.menu_item_id === item.id)
              .reduce((sum, c) => sum + c.quantity, 0);

            return (
              <div
                key={item.id}
                className={`flex items-start justify-between gap-4 rounded-2xl border bg-white p-4 shadow-2xs ${
                  item.is_available ? 'border-slate-200' : 'border-slate-200 opacity-60'
                }`}
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
                        item.is_veg ? 'border-green-600' : 'border-red-600'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          item.is_veg ? 'bg-green-600' : 'bg-red-600'
                        }`}
                      />
                    </span>
                    <h3 className="font-bold text-slate-900">{item.name}</h3>
                  </div>

                  <div className="mt-1 text-sm font-extrabold text-slate-900">
                    ₹{Number(item.price).toFixed(0)}
                    {item.variants?.length > 0 && (
                      <span className="ml-2 text-xs font-medium text-slate-500">
                        ({item.variants.map((v) => v.name).join(' / ')})
                      </span>
                    )}
                  </div>

                  {item.description && (
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                      {item.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-col items-center gap-2">
                  {item.image_url && (
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className="h-20 w-24 rounded-xl border border-slate-100 object-cover"
                    />
                  )}

                  {!item.is_available ? (
                    <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
                      Sold Out
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!isAcceptingOrders}
                      onClick={() => handleItemAddClick(item)}
                      className="inline-flex items-center gap-1 rounded-xl border border-orange-600 bg-orange-50 px-4 py-1.5 text-xs font-extrabold text-orange-700 hover:bg-orange-600 hover:text-white disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {totalQtyInCart > 0 ? `Add (${totalQtyInCart})` : 'ADD'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <footer className="border-t border-slate-200 pt-6 text-center text-xs leading-relaxed text-slate-500">
          Powered by <strong>MenuOrbit Software</strong>. Food preparation, quality, quantity, and
          delivery are fulfilled directly by <strong>{org.brand_name}</strong>.
        </footer>
      </main>

      {cart.length > 0 && isAcceptingOrders && (
        <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-white shadow-xl hover:bg-orange-700"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 font-extrabold">
                {cart.reduce((sum, l) => sum + l.quantity, 0)}
              </div>
              <div className="text-left">
                <div className="text-xs font-semibold opacity-90">
                  {cart.length} item(s) selected
                </div>
                <div className="text-base font-extrabold">₹{subtotal.toFixed(0)} + taxes/fees</div>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
              View Cart &amp; Checkout
              <ShoppingBag className="h-4 w-4" />
            </div>
          </button>
        </div>
      )}

      {/* Track Order Recovery Modal */}
      {trackModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">Track Live Order</h3>
              <button
                type="button"
                onClick={() => setTrackModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleLookupExistingOrder} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Enter 10-Digit Mobile or Order Number (e.g., H2H-XXXXXX)
                </label>
                <input
                  type="text"
                  required
                  value={trackLookupInput}
                  onChange={(e) => setTrackLookupInput(e.target.value)}
                  placeholder="98XXXXXXXX or H2H-805C77"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-orange-500 focus:outline-none"
                />
              </div>
              {trackLookupError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {trackLookupError}
                </div>
              )}
              <button
                type="submit"
                disabled={trackLookupLoading}
                className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700"
              >
                {trackLookupLoading ? 'Finding Order...' : 'Load Live Status & Call'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Variant & Add-On Modal */}
      {customizingItem && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-extrabold text-slate-900">{customizingItem.name}</h3>
              <button
                type="button"
                onClick={() => setCustomizingItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {customizingItem.variants.length > 0 && (
                <div>
                  <div className="text-xs font-bold uppercase text-slate-500">Select Portion</div>
                  <div className="mt-2 space-y-2">
                    {customizingItem.variants.map((v, idx) => (
                      <label
                        key={idx}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-sm font-semibold ${
                          selectedVariantIdx === idx
                            ? 'border-orange-600 bg-orange-50'
                            : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="variant"
                            checked={selectedVariantIdx === idx}
                            onChange={() => setSelectedVariantIdx(idx)}
                            className="accent-orange-600"
                          />
                          <span>{v.name}</span>
                        </div>
                        <span>₹{v.price}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {customizingItem.addons.length > 0 && (
                <div>
                  <div className="text-xs font-bold uppercase text-slate-500">Extra Add-ons</div>
                  <div className="mt-2 space-y-2">
                    {customizingItem.addons.map((a, idx) => {
                      const checked = selectedAddonIndices.includes(idx);
                      return (
                        <label
                          key={idx}
                          className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedAddonIndices((prev) => [...prev, idx]);
                                } else {
                                  setSelectedAddonIndices((prev) =>
                                    prev.filter((i) => i !== idx)
                                  );
                                }
                              }}
                              className="accent-orange-600"
                            />
                            <span>{a.name}</span>
                          </div>
                          <span className="font-semibold">+₹{a.price}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const chosenVar =
                    customizingItem.variants.length > 0
                      ? customizingItem.variants[selectedVariantIdx] ?? null
                      : null;
                  const chosenAddons = selectedAddonIndices
                    .map((i) => customizingItem.addons[i])
                    .filter(Boolean);
                  addToCart(customizingItem, chosenVar, chosenAddons);
                  setCustomizingItem(null);
                }}
                className="w-full rounded-2xl bg-orange-600 py-3 text-sm font-extrabold text-white hover:bg-orange-700"
              >
                Add Item to Cart
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60">
          <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-lg font-extrabold text-slate-900">Your Order &amp; Checkout</h3>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handlePlaceOrder} className="flex-1 space-y-5 overflow-y-auto p-5">
              <div className="space-y-2.5">
                {cart.map((line) => (
                  <div
                    key={line.cartKey}
                    className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {line.name} {line.variant_name ? `(${line.variant_name})` : ''}
                      </div>
                      {line.addons.length > 0 && (
                        <div className="text-[11px] text-slate-500">
                          + {line.addons.map((a) => a.name).join(', ')}
                        </div>
                      )}
                      <div className="mt-0.5 font-semibold text-slate-700">
                        ₹{(line.unit_price * line.quantity).toFixed(0)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
                      <button
                        type="button"
                        onClick={() => updateLineQuantity(line.cartKey, -1)}
                        className="p-0.5 text-slate-700"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-extrabold">{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateLineQuantity(line.cartKey, 1)}
                        className="p-0.5 text-orange-600"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500">
                  Order Type
                </label>
                {tableParam ? (
                  <div className="mt-2 flex items-center gap-2 rounded-xl border border-orange-300 bg-orange-50 px-3.5 py-2.5 text-xs font-extrabold text-orange-900">
                    <Utensils className="h-4 w-4 text-orange-600" />
                    Dine-In • Table #{tableParam} (Locked from QR Code)
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {allowedOrderTypes.includes('delivery') && (
                      <button
                        type="button"
                        onClick={() => setOrderType('delivery')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
                          effectiveOrderType === 'delivery'
                            ? 'border-orange-600 bg-orange-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Delivery
                      </button>
                    )}
                    {allowedOrderTypes.includes('takeaway') && (
                      <button
                        type="button"
                        onClick={() => setOrderType('takeaway')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
                          effectiveOrderType === 'takeaway'
                            ? 'border-orange-600 bg-orange-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        Takeaway
                      </button>
                    )}
                    {allowedOrderTypes.includes('dine_in') && (
                      <button
                        type="button"
                        onClick={() => setOrderType('dine_in')}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
                          effectiveOrderType === 'dine_in'
                            ? 'border-orange-600 bg-orange-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <Utensils className="h-3.5 w-3.5" />
                        Dine-In
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Your Name *</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full Name"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    10-Digit Mobile *
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={customerPhone}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setCustomerPhone(digits);
                      if (digits.length === 10) {
                        checkCustomerWalletByPhone(digits);
                      }
                    }}
                    placeholder="98XXXXXXXX"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
                  />
                </div>
              </div>

              {effectiveOrderType === 'dine_in' && !tableParam && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Table Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={tableNumber}
                    onChange={(e) => setTableNumber(e.target.value)}
                    placeholder="e.g., 4"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>
              )}

              {effectiveOrderType === 'delivery' && (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      Delivery Location &amp; Distance Check (Max {maxRadiusKm} km)
                    </span>
                    <button
                      type="button"
                      onClick={handleCaptureCustomerGps}
                      disabled={locatingGps}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white"
                    >
                      <Navigation className="h-3 w-3 text-orange-400" />
                      {locatingGps ? 'Locating...' : 'Verify My GPS'}
                    </button>
                  </div>

                  {deliveryDistanceKm !== null && (
                    <div
                      className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                        isOutOfDeliveryRadius
                          ? 'border border-red-300 bg-red-50 text-red-800'
                          : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 shrink-0" />
                        <span>
                          Distance from kitchen: <strong>{deliveryDistanceKm} km</strong> (Limit:{' '}
                          {maxRadiusKm} km)
                        </span>
                      </div>

                      {isOutOfDeliveryRadius && (
                        <div className="mt-2">
                          <p className="text-[11px]">
                            Sorry, your location is outside our {maxRadiusKm} km delivery radius.
                          </p>
                          <button
                            type="button"
                            onClick={() => setOrderType('takeaway')}
                            className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Switch to Takeaway / Pickup
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {gpsError && <div className="text-xs text-red-600">{gpsError}</div>}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Complete Delivery Address *
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Flat/House No., Building, Landmark, Area..."
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5">
                <div className="flex items-center gap-2">
                  <Ticket className="h-4 w-4 text-orange-600" />
                  <span className="text-xs font-bold text-slate-800">Apply Promo Code</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Enter coupon code"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-bold uppercase"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                  >
                    Apply
                  </button>
                </div>
                {couponMsg && (
                  <div
                    className={`text-xs font-semibold ${
                      appliedCoupon ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {couponMsg}
                  </div>
                )}
              </div>

              {customerWalletBalance > 0 && (
                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs">
                  <div>
                    <div className="font-extrabold text-orange-950">
                      Use {org.brand_name} Wallet (₹{customerWalletBalance.toFixed(0)} available)
                    </div>
                    <div className="text-[11px] text-orange-800">
                      Redeem up to {maxWalletRedeemPct}% of order value on this checkout
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={useWalletBalance}
                    onChange={(e) => setUseWalletBalance(e.target.checked)}
                    className="h-4 w-4 accent-orange-600"
                  />
                </label>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('cod')}
                  className={`rounded-xl border py-2.5 text-xs font-bold ${
                    paymentMethod === 'cod'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 text-slate-700'
                  }`}
                >
                  Pay on Delivery / Counter
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('online')}
                  className={`rounded-xl border py-2.5 text-xs font-bold ${
                    paymentMethod === 'online'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 text-slate-700'
                  }`}
                >
                  UPI / Online Payment
                </button>
              </div>

              <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Item Subtotal</span>
                  <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Promo Discount ({appliedCoupon?.code})</span>
                    <span className="font-bold">-₹{couponDiscount.toFixed(2)}</span>
                  </div>
                )}
                {maxWalletUsable > 0 && (
                  <div className="flex justify-between text-orange-700">
                    <span>Wallet Cash Redeemed</span>
                    <span className="font-bold">-₹{maxWalletUsable.toFixed(2)}</span>
                  </div>
                )}
                {effectiveOrderType === 'delivery' && (
                  <div className="flex justify-between text-slate-600">
                    <span>Delivery Fee</span>
                    <span className="font-semibold">
                      {deliveryFee === 0 ? 'FREE' : `₹${deliveryFee.toFixed(2)}`}
                    </span>
                  </div>
                )}
                {taxAmount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>GST / Taxes ({taxPct}%)</span>
                    <span className="font-semibold">₹{taxAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
                  <span>Grand Total</span>
                  <span>₹{grandTotal.toFixed(2)}</span>
                </div>
              </div>

              {belowMinOrder && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Add ₹{(minOrderRequired - subtotal).toFixed(0)} more to reach the ₹
                  {minOrderRequired} minimum delivery order.
                </div>
              )}

              {checkoutError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {checkoutError}
                </div>
              )}

              <button
                type="submit"
                disabled={submittingOrder || isOutOfDeliveryRadius || belowMinOrder}
                className="w-full rounded-2xl bg-orange-600 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-orange-700 disabled:opacity-50"
              >
                {submittingOrder
                  ? 'Placing Direct Order...'
                  : `Place Order • ₹${grandTotal.toFixed(2)}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Customer Messenger-Style In-App Voice Call Modal */}
      {placedOrder && (
        <InAppVoiceCallModal
          isOpen={customerCallOpen}
          onClose={() => {
            setCustomerCallOpen(false);
            setCustomerIncomingOffer(null);
          }}
          orderId={placedOrder.order_id}
          orderNumber={placedOrder.order_number}
          orderStatus={placedOrder.status}
          localRole="customer"
          localDisplayName={customerName || 'Customer'}
          remoteDisplayName={
            placedOrder.assigned_rider_name
              ? `Rider: ${placedOrder.assigned_rider_name}`
              : org.brand_name
          }
          autoStartOutgoing={customerCallOutgoing}
          initialIncomingOffer={customerIncomingOffer}
        />
      )}

      <CustomerWalletModal
        isOpen={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        organizationId={org.id}
        brandName={org.brand_name}
        outletSlug={outlet.slug}
        restaurantPhone={outlet.phone || '7262944998'}
        initialPhone={customerPhone}
        onWalletLoaded={(w) => {
          if (w.found) {
            setCustomerPhone(w.phone);
            setCustomerWalletBalance(Number(w.wallet_balance ?? 0));
          }
        }}
      />
    </div>
  );
};

/////////////////////////////////
////////////////////////////////////
/////////////////////////////////////////
// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import { useParams, useSearchParams } from 'react-router-dom';
// import {
//   Leaf,
//   MapPin,
//   Search,
//   ShoppingBag,
//   Plus,
//   Minus,
//   X,
//   Wallet,
//   Gift,
//   Navigation,
//   AlertTriangle,
//   CheckCircle2,
//   Ticket,
//   Copy,
//   Check,
//   Share2,
//   Clock,
//   Utensils,
//   Store,
//   Truck,
//   PhoneCall,
//   Bike,
//   PackageSearch,
// } from 'lucide-react';
// import { supabase } from '@/lib/supabase';
// import { evaluateOrganizationPlan } from '@/hooks/usePlanFeatures';
// import {
//   CustomerWalletModal,
//   type CustomerWalletHubData,
// } from '@/components/CustomerWalletModal';
// import { InAppVoiceCallModal } from '@/components/InAppVoiceCallModal';
// import type {
//   Organization,
//   Outlet,
//   OutletSettings,
//   SubscriptionPlan,
// } from '@/types/database';

// interface OperatingSessionConfig {
//   enabled: boolean;
//   open: string;
//   close: string;
// }

// interface OperatingHoursConfig {
//   morning?: OperatingSessionConfig;
//   evening?: OperatingSessionConfig;
// }

// interface StorefrontOutletSettings extends OutletSettings {
//   enable_dine_in?: boolean;
//   enable_takeaway?: boolean;
//   enable_delivery?: boolean;
//   operating_hours?: OperatingHoursConfig | null;
// }

// interface StorefrontCategory {
//   id: string;
//   name: string;
//   sort_order: number;
// }

// interface VariantOption {
//   name: string;
//   price: number;
// }

// interface AddonOption {
//   name: string;
//   price: number;
// }

// interface StorefrontItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   description: string | null;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
//   image_url: string | null;
//   variants: VariantOption[];
//   addons: AddonOption[];
// }

// interface DeliveryZoneInfo {
//   id: string;
//   zone_name: string;
//   radius_km: number;
//   min_order_amount: number;
//   delivery_fee: number;
//   free_delivery_above: number | null;
// }

// interface LoyaltyConfig {
//   is_enabled: boolean;
//   reward_type: 'percentage' | 'flat';
//   reward_value: number;
//   is_recurring: boolean;
//   max_wallet_redeem_pct: number;
// }

// interface CartLineItem {
//   cartKey: string;
//   menu_item_id: string;
//   name: string;
//   is_veg: boolean;
//   variant_name: string | null;
//   addons: AddonOption[];
//   unit_price: number;
//   quantity: number;
// }

// interface PlacedOrderSummary {
//   order_id: string;
//   order_number: string;
//   total_amount: number;
//   referral_code: string;
//   wallet_balance: number;
//   status: string;
//   estimated_minutes: number;
//   assigned_rider_name: string | null;
//   rejection_reason?: string | null;
// }

// function parseMinutes(hhmm: string): number {
//   const [h, m] = hhmm.split(':').map((v) => Number(v) || 0);
//   return h * 60 + m;
// }

// function format12Hour(hhmm: string): string {
//   const [hRaw, mRaw] = hhmm.split(':').map((v) => Number(v) || 0);
//   const period = hRaw >= 12 ? 'PM' : 'AM';
//   const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
//   return `${h12}:${String(mRaw).padStart(2, '0')} ${period}`;
// }

// function isWithinSession(nowMinutes: number, session?: OperatingSessionConfig): boolean {
//   if (!session || !session.enabled || !session.open || !session.close) return false;
//   const openMin = parseMinutes(session.open);
//   const closeMin = parseMinutes(session.close);
//   if (closeMin >= openMin) {
//     return nowMinutes >= openMin && nowMinutes <= closeMin;
//   }
//   return nowMinutes >= openMin || nowMinutes <= closeMin;
// }

// function evaluateOperatingStatus(hours?: OperatingHoursConfig | null): {
//   isOpenNow: boolean;
//   statusLabel: string;
//   scheduleSummary: string;
// } {
//   const morning = hours?.morning ?? { enabled: true, open: '11:00', close: '15:30' };
//   const evening = hours?.evening ?? { enabled: true, open: '19:00', close: '23:00' };

//   const parts: string[] = [];
//   if (morning.enabled) {
//     parts.push(`Morning: ${format12Hour(morning.open)} – ${format12Hour(morning.close)}`);
//   }
//   if (evening.enabled) {
//     parts.push(`Evening: ${format12Hour(evening.open)} – ${format12Hour(evening.close)}`);
//   }
//   const scheduleSummary = parts.length > 0 ? parts.join('  |  ') : 'Closed Today';

//   const now = new Date();
//   const nowMinutes = now.getHours() * 60 + now.getMinutes();

//   if (isWithinSession(nowMinutes, morning)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(morning.close)}`,
//       scheduleSummary,
//     };
//   }

//   if (isWithinSession(nowMinutes, evening)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(evening.close)}`,
//       scheduleSummary,
//     };
//   }

//   const candidates: { openMin: number; label: string }[] = [];
//   if (morning.enabled) {
//     candidates.push({
//       openMin: parseMinutes(morning.open),
//       label: `Morning (${format12Hour(morning.open)})`,
//     });
//   }
//   if (evening.enabled) {
//     candidates.push({
//       openMin: parseMinutes(evening.open),
//       label: `Evening (${format12Hour(evening.open)})`,
//     });
//   }

//   const upcomingToday = candidates
//     .filter((c) => c.openMin > nowMinutes)
//     .sort((a, b) => a.openMin - b.openMin)[0];

//   if (upcomingToday) {
//     return {
//       isOpenNow: false,
//       statusLabel: `Closed Now • Opens ${upcomingToday.label}`,
//       scheduleSummary,
//     };
//   }

//   const firstTomorrow = candidates.sort((a, b) => a.openMin - b.openMin)[0];
//   return {
//     isOpenNow: false,
//     statusLabel: firstTomorrow
//       ? `Closed Now • Opens Tomorrow ${firstTomorrow.label}`
//       : 'Closed Today',
//     scheduleSummary,
//   };
// }

// function calculateHaversineKm(
//   lat1: number,
//   lon1: number,
//   lat2: number,
//   lon2: number
// ): number {
//   const toRad = (deg: number) => (deg * Math.PI) / 180;
//   const R = 6371;
//   const dLat = toRad(lat2 - lat1);
//   const dLon = toRad(lon2 - lon1);
//   const a =
//     Math.sin(dLat / 2) * Math.sin(dLat / 2) +
//     Math.cos(toRad(lat1)) *
//       Math.cos(toRad(lat2)) *
//       Math.sin(dLon / 2) *
//       Math.sin(dLon / 2);
//   const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
//   return Number((R * c).toFixed(2));
// }

// export const PublicStorefrontPage: React.FC = () => {
//   const { slug } = useParams<{ slug: string }>();
//   const [searchParams] = useSearchParams();

//   const [loading, setLoading] = useState(true);
//   const [notFound, setNotFound] = useState(false);

//   const [org, setOrg] = useState<Organization | null>(null);
//   const [outlet, setOutlet] = useState<Outlet | null>(null);
//   const [settings, setSettings] = useState<StorefrontOutletSettings | null>(null);
//   const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
//   const [categories, setCategories] = useState<StorefrontCategory[]>([]);
//   const [items, setItems] = useState<StorefrontItem[]>([]);
//   const [zones, setZones] = useState<DeliveryZoneInfo[]>([]);
//   const [loyalty, setLoyalty] = useState<LoyaltyConfig | null>(null);

//   const [selectedCatId, setSelectedCatId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');
//   const [vegOnly, setVegOnly] = useState(false);
//   const [customizingItem, setCustomizingItem] = useState<StorefrontItem | null>(null);
//   const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
//   const [selectedAddonIndices, setSelectedAddonIndices] = useState<number[]>([]);

//   const [cart, setCart] = useState<CartLineItem[]>([]);
//   const [cartOpen, setCartOpen] = useState(false);
//   const [walletModalOpen, setWalletModalOpen] = useState(false);

//   const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);

//   const tableParam = searchParams.get('table')?.trim() || '';
//   const sourceParam = searchParams.get('source');
//   const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
//     tableParam ? 'dine_in' : 'delivery'
//   );
//   const [tableNumber, setTableNumber] = useState<string>(tableParam);
//   const [customerName, setCustomerName] = useState('');
//   const [customerPhone, setCustomerPhone] = useState('');
//   const [deliveryAddress, setDeliveryAddress] = useState('');
//   const [customerLat, setCustomerLat] = useState<number | null>(null);
//   const [customerLng, setCustomerLng] = useState<number | null>(null);
//   const [locatingGps, setLocatingGps] = useState(false);
//   const [gpsError, setGpsError] = useState<string | null>(null);

//   const [couponInput, setCouponInput] = useState('');
//   const [appliedCoupon, setAppliedCoupon] = useState<{
//     code: string;
//     discount_type: 'percentage' | 'flat';
//     discount_value: number;
//     min_order_amount: number;
//     max_discount_amount: number | null;
//   } | null>(null);
//   const [couponMsg, setCouponMsg] = useState<string | null>(null);

//   const [customerWalletBalance, setCustomerWalletBalance] = useState<number>(0);
//   const [useWalletBalance, setUseWalletBalance] = useState<boolean>(false);
//   const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>('cod');

//   const [submittingOrder, setSubmittingOrder] = useState(false);
//   const [checkoutError, setCheckoutError] = useState<string | null>(null);

//   // Active Order Tracking (Persisted in localStorage so closing/reopening never loses call or status)
//   const [placedOrder, setPlacedOrder] = useState<PlacedOrderSummary | null>(null);
//   const [trackingMinimized, setTrackingMinimized] = useState(false);
//   const [copiedOrderRef, setCopiedOrderRef] = useState(false);

//   // Track Order Lookup Modal (for recovering order on any device/tab via mobile or order #)
//   const [trackModalOpen, setTrackModalOpen] = useState(false);
//   const [trackLookupInput, setTrackLookupInput] = useState('');
//   const [trackLookupLoading, setTrackLookupLoading] = useState(false);
//   const [trackLookupError, setTrackLookupError] = useState<string | null>(null);

//   // Customer In-App Voice Call Modal State (Messenger-style)
//   const [customerCallOpen, setCustomerCallOpen] = useState(false);
//   const [customerCallOutgoing, setCustomerCallOutgoing] = useState(false);
//   const [customerIncomingOffer, setCustomerIncomingOffer] =
//     useState<RTCSessionDescriptionInit | null>(null);

//   useEffect(() => {
//     if (tableParam) {
//       setOrderType('dine_in');
//       setTableNumber(tableParam);
//     }
//   }, [tableParam]);

//   const saveActiveOrderLocally = useCallback(
//     (outletId: string, summary: PlacedOrderSummary | null) => {
//       const storageKey = `menuorbit_active_order_${outletId}`;
//       if (!summary) {
//         localStorage.removeItem(storageKey);
//       } else {
//         localStorage.setItem(storageKey, JSON.stringify(summary));
//       }
//     },
//     []
//   );

//   const hydrateOrderById = useCallback(
//     async (outletId: string, orderId: string, fallback?: PlacedOrderSummary | null) => {
//       const { data } = await supabase
//         .from('orders')
//         .select(
//           'id, order_number, total_amount, status, estimated_minutes, assigned_rider_name, rejection_reason, customer_name, customer_phone'
//         )
//         .eq('id', orderId)
//         .maybeSingle();

//       if (!data) return;

//       const hydrated: PlacedOrderSummary = {
//         order_id: data.id,
//         order_number: data.order_number || fallback?.order_number || data.id.slice(0, 8).toUpperCase(),
//         total_amount: Number(data.total_amount ?? fallback?.total_amount ?? 0),
//         referral_code: fallback?.referral_code ?? '',
//         wallet_balance: fallback?.wallet_balance ?? 0,
//         status: data.status ?? 'pending',
//         estimated_minutes: Number(data.estimated_minutes) || 35,
//         assigned_rider_name: data.assigned_rider_name ?? null,
//         rejection_reason: (data as { rejection_reason?: string | null }).rejection_reason ?? null,
//       };

//       setPlacedOrder(hydrated);
//       if (data.customer_name && !customerName) setCustomerName(data.customer_name);
//       if (data.customer_phone && !customerPhone) setCustomerPhone(data.customer_phone);

//       if (['completed', 'cancelled'].includes(hydrated.status)) {
//         saveActiveOrderLocally(outletId, null);
//       } else {
//         saveActiveOrderLocally(outletId, hydrated);
//       }
//     },
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//     [saveActiveOrderLocally]
//   );

//   useEffect(() => {
//     let active = true;

//     const fetchStorefront = async () => {
//       if (!slug) return;
//       setLoading(true);
//       setNotFound(false);

//       const { data: outletData, error: outletErr } = await supabase
//         .from('outlets')
//         .select('*')
//         .eq('slug', slug)
//         .maybeSingle();

//       if (outletErr || !outletData) {
//         if (active) {
//           setNotFound(true);
//           setLoading(false);
//         }
//         return;
//       }

//       const typedOutlet = outletData as Outlet;

//       const [orgRes, settingsRes, catRes, itemRes, zoneRes, loyaltyRes] = await Promise.all([
//         supabase
//           .from('organizations')
//           .select('*')
//           .eq('id', typedOutlet.organization_id)
//           .single(),
//         supabase
//           .from('outlet_settings')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .maybeSingle(),
//         supabase
//           .from('menu_categories')
//           .select('id, name, sort_order')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('sort_order', { ascending: true }),
//         supabase
//           .from('menu_items')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .order('created_at', { ascending: true }),
//         supabase
//           .from('delivery_zones')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('radius_km', { ascending: true }),
//         supabase
//           .from('loyalty_programs')
//           .select('*')
//           .eq('organization_id', typedOutlet.organization_id)
//           .maybeSingle(),
//       ]);

//       if (!active) return;

//       const typedOrg = (orgRes.data as Organization) ?? null;
//       setOutlet(typedOutlet);
//       setOrg(typedOrg);
//       setSettings((settingsRes.data as StorefrontOutletSettings) ?? null);
//       setCategories((catRes.data as StorefrontCategory[]) ?? []);
//       setItems(
//         ((itemRes.data as StorefrontItem[]) ?? []).map((it) => ({
//           ...it,
//           variants: Array.isArray(it.variants) ? it.variants : [],
//           addons: Array.isArray(it.addons) ? it.addons : [],
//         }))
//       );
//       setZones((zoneRes.data as DeliveryZoneInfo[]) ?? []);
//       setLoyalty((loyaltyRes.data as LoyaltyConfig) ?? null);

//       const savedOrderRaw = localStorage.getItem(`menuorbit_active_order_${typedOutlet.id}`);
//       if (savedOrderRaw) {
//         try {
//           const parsedOrder = JSON.parse(savedOrderRaw) as PlacedOrderSummary;
//           if (parsedOrder?.order_id) {
//             setPlacedOrder(parsedOrder);
//             hydrateOrderById(typedOutlet.id, parsedOrder.order_id, parsedOrder);
//           }
//         } catch {
//           localStorage.removeItem(`menuorbit_active_order_${typedOutlet.id}`);
//         }
//       }

//       if (typedOrg) {
//         const { data: planData } = await supabase
//           .from('subscription_plans')
//           .select('*')
//           .eq('code', typedOrg.plan_code)
//           .maybeSingle();
//         if (active && planData) {
//           setPlan(planData as SubscriptionPlan);
//         }

//         const storageKey = `menuorbit_ref_${typedOrg.id}`;
//         const urlRef = searchParams.get('ref');
//         if (urlRef && urlRef.trim()) {
//           const cleanRef = urlRef.trim().toUpperCase();
//           localStorage.setItem(storageKey, cleanRef);
//           setCapturedRefCode(cleanRef);
//         } else {
//           const existingRef = localStorage.getItem(storageKey);
//           if (existingRef) setCapturedRefCode(existingRef);
//         }
//       }

//       setLoading(false);
//     };

//     fetchStorefront();
//     return () => {
//       active = false;
//     };
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//   }, [slug]);

//   const planEval = useMemo(() => evaluateOrganizationPlan(org, plan, 3), [org, plan]);

//   const allowedOrderTypes = useMemo(() => {
//     const types: ('dine_in' | 'takeaway' | 'delivery')[] = [];
//     if ((settings?.enable_dine_in ?? true) && planEval.features.table_ordering !== 'none') {
//       types.push('dine_in');
//     }
//     if ((settings?.enable_takeaway ?? true) && planEval.features.takeaway) {
//       types.push('takeaway');
//     }
//     if ((settings?.enable_delivery ?? true) && planEval.features.delivery_management) {
//       types.push('delivery');
//     }
//     return types.length > 0 ? types : (['takeaway'] as ('dine_in' | 'takeaway' | 'delivery')[]);
//   }, [settings, planEval.features]);

//   useEffect(() => {
//     if (tableParam) {
//       setOrderType('dine_in');
//       return;
//     }
//     if (allowedOrderTypes.length > 0 && !allowedOrderTypes.includes(orderType)) {
//       setOrderType(allowedOrderTypes[0]);
//     }
//   }, [allowedOrderTypes, orderType, tableParam]);

//   const checkCustomerWalletByPhone = useCallback(
//     async (phoneDigits: string) => {
//       if (!org?.id || phoneDigits.length !== 10) {
//         setCustomerWalletBalance(0);
//         return;
//       }
//       const { data } = await supabase.rpc('get_customer_wallet_hub', {
//         p_organization_id: org.id,
//         p_phone: phoneDigits,
//       });
//       const parsed = data as CustomerWalletHubData | null;
//       if (parsed?.found) {
//         setCustomerWalletBalance(Number(parsed.wallet_balance ?? 0));
//         if (parsed.full_name && !customerName) {
//           setCustomerName(parsed.full_name);
//         }
//       } else {
//         setCustomerWalletBalance(0);
//       }
//     },
//     [org?.id, customerName]
//   );

//   // Realtime Order Status, ETA, Rider & Incoming In-App Voice Call Listener
//   useEffect(() => {
//     if (!placedOrder?.order_id || !outlet?.id) return;

//     const refreshPlacedOrder = async () => {
//       await hydrateOrderById(outlet.id, placedOrder.order_id, placedOrder);
//     };

//     const interval = setInterval(refreshPlacedOrder, 5000);

//     const orderDbSub = supabase
//       .channel(`customer-order-status-${placedOrder.order_id}`)
//       .on(
//         'postgres_changes',
//         {
//           event: 'UPDATE',
//           schema: 'public',
//           table: 'orders',
//           filter: `id=eq.${placedOrder.order_id}`,
//         },
//         () => {
//           refreshPlacedOrder();
//         }
//       )
//       .subscribe();

//     const callListener = supabase.channel(`order-voice-call-${placedOrder.order_id}`, {
//       config: { broadcast: { self: false } },
//     });

//     callListener
//       .on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
//         if (payload?.kind === 'offer' && payload?.from !== 'customer' && payload?.sdp) {
//           setTrackingMinimized(false);
//           setCustomerIncomingOffer(payload.sdp);
//           setCustomerCallOutgoing(false);
//           setCustomerCallOpen(true);
//         }
//       })
//       .subscribe();

//     return () => {
//       clearInterval(interval);
//       supabase.removeChannel(orderDbSub);
//       supabase.removeChannel(callListener);
//     };
//   }, [placedOrder, outlet?.id, hydrateOrderById]);

//   const handleLookupExistingOrder = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!outlet?.id || !trackLookupInput.trim()) return;
//     setTrackLookupLoading(true);
//     setTrackLookupError(null);

//     const raw = trackLookupInput.trim();
//     const digits = raw.replace(/\D/g, '');

//     let query = supabase
//       .from('orders')
//       .select(
//         'id, order_number, total_amount, status, estimated_minutes, assigned_rider_name, rejection_reason, customer_name, customer_phone'
//       )
//       .eq('outlet_id', outlet.id)
//       .order('created_at', { ascending: false })
//       .limit(1);

//     if (digits.length >= 10) {
//       query = query.ilike('customer_phone', `%${digits.slice(-10)}`);
//     } else {
//       query = query.ilike('order_number', raw.toUpperCase());
//     }

//     const { data, error } = await query.maybeSingle();

//     if (error || !data) {
//       setTrackLookupError('No matching order found for that mobile number or order ID.');
//       setTrackLookupLoading(false);
//       return;
//     }

//     const foundSummary: PlacedOrderSummary = {
//       order_id: data.id,
//       order_number: data.order_number || data.id.slice(0, 8).toUpperCase(),
//       total_amount: Number(data.total_amount ?? 0),
//       referral_code: '',
//       wallet_balance: 0,
//       status: data.status ?? 'pending',
//       estimated_minutes: Number(data.estimated_minutes) || 35,
//       assigned_rider_name: data.assigned_rider_name ?? null,
//       rejection_reason: (data as { rejection_reason?: string | null }).rejection_reason ?? null,
//     };

//     setPlacedOrder(foundSummary);
//     setTrackingMinimized(false);
//     if (!['completed', 'cancelled'].includes(foundSummary.status)) {
//       saveActiveOrderLocally(outlet.id, foundSummary);
//     }
//     setTrackLookupLoading(false);
//     setTrackModalOpen(false);
//   };

//   const addToCart = (
//     item: StorefrontItem,
//     variant: VariantOption | null,
//     addons: AddonOption[]
//   ) => {
//     const basePrice = variant ? Number(variant.price) : Number(item.price);
//     const addonsTotal = addons.reduce((acc, a) => acc + Number(a.price), 0);
//     const unitPrice = basePrice + addonsTotal;

//     const addonNames = addons
//       .map((a) => a.name)
//       .sort()
//       .join('+');
//     const cartKey = `${item.id}::${variant?.name ?? 'std'}::${addonNames}`;

//     setCart((prev) => {
//       const existing = prev.find((line) => line.cartKey === cartKey);
//       if (existing) {
//         return prev.map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + 1 } : line
//         );
//       }
//       return [
//         ...prev,
//         {
//           cartKey,
//           menu_item_id: item.id,
//           name: item.name,
//           is_veg: item.is_veg,
//           variant_name: variant?.name ?? null,
//           addons,
//           unit_price: unitPrice,
//           quantity: 1,
//         },
//       ];
//     });
//   };

//   const handleItemAddClick = (item: StorefrontItem) => {
//     if ((item.variants && item.variants.length > 0) || (item.addons && item.addons.length > 0)) {
//       setCustomizingItem(item);
//       setSelectedVariantIdx(0);
//       setSelectedAddonIndices([]);
//     } else {
//       addToCart(item, null, []);
//     }
//   };

//   const updateLineQuantity = (cartKey: string, delta: number) => {
//     setCart((prev) =>
//       prev
//         .map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + delta } : line
//         )
//         .filter((line) => line.quantity > 0)
//     );
//   };

//   const maxRadiusKm = useMemo(() => {
//     if (zones.length > 0) {
//       return Math.max(...zones.map((z) => Number(z.radius_km) || 0));
//     }
//     return Number(settings?.max_delivery_radius_km ?? 8);
//   }, [zones, settings?.max_delivery_radius_km]);

//   const effectiveOrderType: 'dine_in' | 'takeaway' | 'delivery' = tableParam
//     ? 'dine_in'
//     : orderType;

//   const deliveryDistanceKm = useMemo(() => {
//     if (
//       effectiveOrderType !== 'delivery' ||
//       outlet?.latitude === null ||
//       outlet?.latitude === undefined ||
//       outlet?.longitude === null ||
//       outlet?.longitude === undefined ||
//       customerLat === null ||
//       customerLng === null
//     ) {
//       return null;
//     }
//     return calculateHaversineKm(
//       Number(outlet.latitude),
//       Number(outlet.longitude),
//       customerLat,
//       customerLng
//     );
//   }, [effectiveOrderType, outlet?.latitude, outlet?.longitude, customerLat, customerLng]);

//   const isOutOfDeliveryRadius =
//     effectiveOrderType === 'delivery' &&
//     deliveryDistanceKm !== null &&
//     deliveryDistanceKm > maxRadiusKm;

//   const matchingDeliveryZone = useMemo(() => {
//     if (effectiveOrderType !== 'delivery' || zones.length === 0) return null;
//     if (deliveryDistanceKm === null) return zones[0];
//     return zones.find((z) => Number(z.radius_km) >= deliveryDistanceKm) ?? null;
//   }, [effectiveOrderType, zones, deliveryDistanceKm]);

//   const handleCaptureCustomerGps = () => {
//     setGpsError(null);
//     if (!navigator.geolocation) {
//       setGpsError('Geolocation is not supported by this browser.');
//       return;
//     }
//     setLocatingGps(true);
//     navigator.geolocation.getCurrentPosition(
//       (pos) => {
//         setCustomerLat(Number(pos.coords.latitude.toFixed(6)));
//         setCustomerLng(Number(pos.coords.longitude.toFixed(6)));
//         setLocatingGps(false);
//       },
//       (err) => {
//         setGpsError(`Location access denied: ${err.message}`);
//         setLocatingGps(false);
//       },
//       { enableHighAccuracy: true, timeout: 10000 }
//     );
//   };

//   const handleApplyCoupon = async () => {
//     if (!org?.id || !couponInput.trim()) return;
//     setCouponMsg(null);

//     const cleanCode = couponInput.trim().toUpperCase();
//     const { data, error } = await supabase
//       .from('coupons')
//       .select('*')
//       .eq('organization_id', org.id)
//       .eq('code', cleanCode)
//       .eq('is_active', true)
//       .maybeSingle();

//     if (error || !data) {
//       setAppliedCoupon(null);
//       setCouponMsg('Invalid or expired promo code.');
//       return;
//     }

//     if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has expired.');
//       return;
//     }

//     if (data.usage_limit !== null && data.used_count >= data.usage_limit) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has reached its redemption limit.');
//       return;
//     }

//     if (subtotal < Number(data.min_order_amount || 0)) {
//       setAppliedCoupon(null);
//       setCouponMsg(`Minimum order of ₹${data.min_order_amount} required for ${cleanCode}.`);
//       return;
//     }

//     setAppliedCoupon({
//       code: data.code,
//       discount_type: data.discount_type,
//       discount_value: Number(data.discount_value),
//       min_order_amount: Number(data.min_order_amount || 0),
//       max_discount_amount:
//         data.max_discount_amount !== null ? Number(data.max_discount_amount) : null,
//     });
//     setCouponMsg(`Promo ${data.code} applied!`);
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
//     [cart]
//   );

//   const couponDiscount = useMemo(() => {
//     if (!appliedCoupon || subtotal < appliedCoupon.min_order_amount) return 0;
//     if (appliedCoupon.discount_type === 'flat') {
//       return Math.min(subtotal, appliedCoupon.discount_value);
//     }
//     const rawPct = Math.round(((subtotal * appliedCoupon.discount_value) / 100) * 100) / 100;
//     return appliedCoupon.max_discount_amount
//       ? Math.min(rawPct, appliedCoupon.max_discount_amount)
//       : rawPct;
//   }, [appliedCoupon, subtotal]);

//   const maxWalletRedeemPct = Number(loyalty?.max_wallet_redeem_pct ?? 20);
//   const maxWalletUsable = useMemo(() => {
//     if (!useWalletBalance || customerWalletBalance <= 0) return 0;
//     const capByPct =
//       Math.round(((Math.max(0, subtotal - couponDiscount) * maxWalletRedeemPct) / 100) * 100) /
//       100;
//     return Math.min(customerWalletBalance, capByPct);
//   }, [useWalletBalance, customerWalletBalance, subtotal, couponDiscount, maxWalletRedeemPct]);

//   const deliveryFee = useMemo(() => {
//     if (effectiveOrderType !== 'delivery' || !matchingDeliveryZone) return 0;
//     if (
//       matchingDeliveryZone.free_delivery_above !== null &&
//       subtotal >= Number(matchingDeliveryZone.free_delivery_above)
//     ) {
//       return 0;
//     }
//     return Number(matchingDeliveryZone.delivery_fee || 0);
//   }, [effectiveOrderType, matchingDeliveryZone, subtotal]);

//   const taxPct = Number(settings?.tax_percent ?? 0);
//   const taxAmount = useMemo(() => {
//     const taxable = Math.max(0, subtotal - couponDiscount - maxWalletUsable);
//     return Math.round(((taxable * taxPct) / 100) * 100) / 100;
//   }, [subtotal, couponDiscount, maxWalletUsable, taxPct]);

//   const grandTotal = Math.max(
//     0,
//     subtotal - couponDiscount - maxWalletUsable + deliveryFee + taxAmount
//   );

//   const minOrderRequired =
//     effectiveOrderType === 'delivery' && matchingDeliveryZone
//       ? Number(matchingDeliveryZone.min_order_amount || 0)
//       : 0;
//   const belowMinOrder = effectiveOrderType === 'delivery' && subtotal < minOrderRequired;

//   const handlePlaceOrder = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!org || !outlet || cart.length === 0) return;

//     if (isOutOfDeliveryRadius) {
//       setCheckoutError(
//         `Your location is ${deliveryDistanceKm} km away, outside our ${maxRadiusKm} km delivery radius.`
//       );
//       return;
//     }

//     if (belowMinOrder) {
//       setCheckoutError(`Minimum order for delivery is ₹${minOrderRequired}.`);
//       return;
//     }

//     setSubmittingOrder(true);
//     setCheckoutError(null);

//     const itemsPayload = cart.map((line) => ({
//       menu_item_id: line.menu_item_id,
//       name: line.name,
//       variant_name: line.variant_name,
//       addons: line.addons,
//       unit_price: line.unit_price,
//       quantity: line.quantity,
//     }));

//     const { data, error } = await supabase.rpc('submit_public_storefront_order', {
//       p_organization_id: org.id,
//       p_outlet_id: outlet.id,
//       p_order_type: effectiveOrderType,
//       p_customer_name: customerName.trim(),
//       p_customer_phone: customerPhone.trim(),
//       p_delivery_address: effectiveOrderType === 'delivery' ? deliveryAddress.trim() : null,
//       p_delivery_lat: effectiveOrderType === 'delivery' ? customerLat : null,
//       p_delivery_lng: effectiveOrderType === 'delivery' ? customerLng : null,
//       p_delivery_distance_km: effectiveOrderType === 'delivery' ? deliveryDistanceKm : null,
//       p_table_number:
//         effectiveOrderType === 'dine_in' ? (tableNumber.trim() || tableParam || null) : null,
//       p_coupon_code: appliedCoupon?.code ?? null,
//       p_wallet_redeem_requested: maxWalletUsable,
//       p_ref_code: capturedRefCode,
//       p_payment_method: paymentMethod,
//       p_source_channel: sourceParam || (tableParam ? 'qr_table' : 'direct_link'),
//       p_items: itemsPayload,
//     });

//     if (error) {
//       setCheckoutError(error.message);
//       setSubmittingOrder(false);
//       return;
//     }

//     const result = data as {
//       order_id: string;
//       order_number: string;
//       total_amount: number;
//       referral_code: string;
//       wallet_balance: number;
//     };

//     const newSummary: PlacedOrderSummary = {
//       order_id: result.order_id,
//       order_number: result.order_number,
//       total_amount: result.total_amount,
//       referral_code: result.referral_code,
//       wallet_balance: result.wallet_balance,
//       status: 'pending',
//       estimated_minutes: 35,
//       assigned_rider_name: null,
//       rejection_reason: null,
//     };

//     setPlacedOrder(newSummary);
//     setTrackingMinimized(false);
//     saveActiveOrderLocally(outlet.id, newSummary);
//     setCart([]);
//     setCartOpen(false);
//     setSubmittingOrder(false);
//   };

//   if (loading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Loading Restaurant Menu...
//       </div>
//     );
//   }

//   if (notFound || !org || !outlet) {
//     return (
//       <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
//         <Store className="h-12 w-12 text-slate-300" />
//         <h1 className="mt-3 text-xl font-bold text-slate-900">Storefront Not Found</h1>
//         <p className="mt-1 text-sm text-slate-500">
//           Please check the restaurant QR code or ordering URL and try again.
//         </p>
//       </div>
//     );
//   }

//   const isPausedByTimer = Boolean(
//     outlet.paused_until && new Date(outlet.paused_until).getTime() > Date.now()
//   );
//   const operatingStatus = evaluateOperatingStatus(settings?.operating_hours);

//   const isAcceptingOrders =
//     Boolean(outlet.is_accepting_orders) &&
//     !isPausedByTimer &&
//     !planEval.isExpiredOrSuspended &&
//     operatingStatus.isOpenNow;

//   const filteredMenu = items.filter((item) => {
//     if (vegOnly && !item.is_veg) return false;
//     if (selectedCatId !== 'all' && item.category_id !== selectedCatId) return false;
//     if (!searchQuery.trim()) return true;
//     const q = searchQuery.toLowerCase();
//     return (
//       item.name.toLowerCase().includes(q) ||
//       (item.description ?? '').toLowerCase().includes(q)
//     );
//   });

//   const originUrl =
//     typeof window !== 'undefined' ? window.location.origin : 'https://h2hv1.vercel.app';
//   const customerOwnShareLink = placedOrder?.referral_code
//     ? `${originUrl}/r/${outlet.slug}?ref=${placedOrder.referral_code}`
//     : '';
//   const whatsappShareText = `Order directly from ${org.brand_name} using my VIP link & get exclusive rewards! 🍽️👉 ${customerOwnShareLink}`;
//   const whatsappShareHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappShareText)}`;

//   const isOrderActiveForCall =
//     placedOrder && !['completed', 'cancelled'].includes(placedOrder.status);

//   return (
//     <div className="min-h-screen bg-slate-50 pb-28 text-slate-900">
//       {capturedRefCode && (
//         <div className="bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white">
//           <span className="inline-flex items-center gap-1.5">
//             <Gift className="h-3.5 w-3.5" />
//             VIP Invite Code <strong>{capturedRefCode}</strong> applied! Order directly from{' '}
//             {org.brand_name} to unlock rewards.
//           </span>
//         </div>
//       )}

//       <header className="border-b border-slate-200 bg-white">
//         {/* Cover Banner Image */}
//         <div className="relative z-0 h-44 w-full overflow-hidden bg-slate-900 sm:h-56">
//           {outlet.cover_url ? (
//             <img
//               src={outlet.cover_url}
//               alt={org.brand_name}
//               className="h-full w-full object-cover opacity-90"
//             />
//           ) : (
//             <div className="flex h-full w-full items-center justify-center bg-gradient-to-r from-orange-600 to-amber-600 text-white/20">
//               <Utensils className="h-16 w-16" />
//             </div>
//           )}

//           {/* Top-Right Action Pills: Track Order + My Wallet & Refer */}
//           <div className="absolute right-4 top-4 z-20 flex flex-wrap items-center gap-2">
//             <button
//               type="button"
//               onClick={() => {
//                 if (placedOrder && trackingMinimized) {
//                   setTrackingMinimized(false);
//                 } else {
//                   setTrackLookupError(null);
//                   setTrackModalOpen(true);
//                 }
//               }}
//               className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 px-3.5 py-2 text-xs font-extrabold text-white shadow-md backdrop-blur-xs hover:bg-slate-900"
//             >
//               <PackageSearch className="h-3.5 w-3.5 text-emerald-400" />
//               {isOrderActiveForCall
//                 ? `Live Order (${placedOrder.order_number})`
//                 : 'Track Order'}
//             </button>

//             <button
//               type="button"
//               onClick={() => setWalletModalOpen(true)}
//               className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-md backdrop-blur-xs hover:bg-white"
//             >
//               <Wallet className="h-3.5 w-3.5 text-orange-600" />
//               My Wallet &amp; Refer
//             </button>
//           </div>
//         </div>

//         {/* Overlapping Logo & Brand Info */}
//         <div className="relative z-10 mx-auto max-w-3xl px-4 pb-5">
//           <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
//             <div className="flex items-end gap-3.5">
//               {org.logo_url ? (
//                 <img
//                   src={org.logo_url}
//                   alt={org.brand_name}
//                   className="h-24 w-24 shrink-0 rounded-2xl border-4 border-white bg-white object-cover shadow-lg"
//                 />
//               ) : (
//                 <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border-4 border-white bg-orange-600 text-2xl font-extrabold text-white shadow-lg">
//                   {org.brand_name.slice(0, 2).toUpperCase()}
//                 </div>
//               )}

//               <div className="pb-1">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
//                     {org.brand_name}
//                   </h1>
//                   {outlet.is_pure_veg && (
//                     <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold text-green-800">
//                       <Leaf className="h-3 w-3" />
//                       100% Pure Veg
//                     </span>
//                   )}
//                 </div>
//                 <p className="text-xs font-medium text-slate-500">
//                   {outlet.name}
//                   {outlet.city ? ` • ${outlet.city}` : ''}
//                   {outlet.description ? ` — ${outlet.description}` : ''}
//                 </p>
//               </div>
//             </div>

//             <div className="text-right">
//               {isAcceptingOrders ? (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
//                   <span className="h-2 w-2 rounded-full bg-emerald-500" />
//                   {operatingStatus.statusLabel}
//                 </span>
//               ) : (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
//                   <Clock className="h-3.5 w-3.5" />
//                   {!outlet.is_accepting_orders || isPausedByTimer
//                     ? 'Temporarily Paused'
//                     : operatingStatus.statusLabel}
//                 </span>
//               )}
//               <div className="mt-1 text-[11px] font-medium text-slate-500">
//                 {operatingStatus.scheduleSummary}
//               </div>
//             </div>
//           </div>

//           {tableParam && (
//             <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800">
//               <Utensils className="h-3.5 w-3.5" />
//               Ordering for Table #{tableParam} (Dine-In)
//             </div>
//           )}
//         </div>
//       </header>

//       <main className="mx-auto max-w-3xl space-y-6 px-4 pt-5">
//         {/* Minimized Live Order Pill */}
//         {placedOrder && trackingMinimized && (
//           <div
//             className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs shadow-2xs ${
//               placedOrder.status === 'cancelled'
//                 ? 'border-red-300 bg-red-50'
//                 : 'border-emerald-400 bg-emerald-50'
//             }`}
//           >
//             <div
//               className={`flex items-center gap-2 font-bold ${
//                 placedOrder.status === 'cancelled' ? 'text-red-900' : 'text-emerald-950'
//               }`}
//             >
//               <span
//                 className={`h-2.5 w-2.5 rounded-full ${
//                   placedOrder.status === 'cancelled'
//                     ? 'bg-red-600'
//                     : 'animate-pulse bg-emerald-600'
//                 }`}
//               />
//               <span>
//                 Order {placedOrder.order_number}:{' '}
//                 <strong className="uppercase">{placedOrder.status.replace(/_/g, ' ')}</strong>
//                 {isOrderActiveForCall ? ` (~${placedOrder.estimated_minutes} mins)` : ''}
//               </span>
//             </div>
//             <div className="flex items-center gap-2">
//               {isOrderActiveForCall && (
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setCustomerIncomingOffer(null);
//                     setCustomerCallOutgoing(true);
//                     setCustomerCallOpen(true);
//                   }}
//                   className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white"
//                 >
//                   <PhoneCall className="h-3 w-3" />
//                   Call
//                 </button>
//               )}
//               <button
//                 type="button"
//                 onClick={() => setTrackingMinimized(false)}
//                 className={`font-bold underline ${
//                   placedOrder.status === 'cancelled' ? 'text-red-800' : 'text-emerald-800'
//                 }`}
//               >
//                 Expand
//               </button>
//             </div>
//           </div>
//         )}

//         {/* Expanded Live Order Tracking Card */}
//         {placedOrder && !trackingMinimized && (
//           <div
//             className={`space-y-4 rounded-3xl border-2 bg-white p-6 shadow-md ${
//               placedOrder.status === 'cancelled' ? 'border-red-500' : 'border-emerald-500'
//             }`}
//           >
//             <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
//               <div className="flex items-center gap-2.5">
//                 {placedOrder.status === 'cancelled' ? (
//                   <AlertTriangle className="h-7 w-7 text-red-600" />
//                 ) : (
//                   <CheckCircle2 className="h-7 w-7 text-emerald-600" />
//                 )}
//                 <div>
//                   <div
//                     className={`text-xs font-bold uppercase ${
//                       placedOrder.status === 'cancelled' ? 'text-red-700' : 'text-emerald-700'
//                     }`}
//                   >
//                     {placedOrder.status === 'cancelled' ? 'Order Cancelled / Rejected' : 'Order Confirmed'}{' '}
//                     • {placedOrder.order_number}
//                   </div>
//                   <h2 className="text-lg font-extrabold text-slate-900">
//                     Status:{' '}
//                     <span
//                       className={`uppercase ${
//                         placedOrder.status === 'cancelled' ? 'text-red-600' : 'text-orange-600'
//                       }`}
//                     >
//                       {placedOrder.status.replace(/_/g, ' ')}
//                     </span>
//                   </h2>
//                   {isOrderActiveForCall && (
//                     <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-slate-600">
//                       <Clock className="h-3.5 w-3.5 text-orange-600" />
//                       Approx. Time: ~{placedOrder.estimated_minutes} mins
//                     </div>
//                   )}
//                 </div>
//               </div>

//               <div className="flex items-start gap-3">
//                 <div className="text-right">
//                   <div className="text-xs text-slate-500">Total Payable</div>
//                   <div className="text-xl font-extrabold text-slate-900">
//                     ₹{Number(placedOrder.total_amount).toFixed(2)}
//                   </div>
//                 </div>
//                 <button
//                   type="button"
//                   onClick={() => setTrackingMinimized(true)}
//                   title="Minimize"
//                   className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
//                 >
//                   <X className="h-4 w-4" />
//                 </button>
//               </div>
//             </div>

//             {/* Rejection Reason Notice for Customer */}
//             {placedOrder.status === 'cancelled' && (
//               <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
//                 <div className="font-extrabold">Message from {org.brand_name}:</div>
//                 <p className="mt-1 font-medium">
//                   {placedOrder.rejection_reason ||
//                     'Sorry, your order could not be fulfilled at this time.'}
//                 </p>
//               </div>
//             )}

//             {/* Messenger-Style In-App Call Strip */}
//             {isOrderActiveForCall && (
//               <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                 <div className="flex items-center gap-2.5">
//                   <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
//                     <Bike className="h-5 w-5" />
//                   </div>
//                   <div>
//                     <div className="text-xs font-extrabold text-slate-900">
//                       {placedOrder.assigned_rider_name
//                         ? `Delivery Rider: ${placedOrder.assigned_rider_name}`
//                         : `${org.brand_name} Kitchen & Dispatch`}
//                     </div>
//                     <div className="text-[11px] text-slate-500">
//                       Private in-app voice call • Active until delivery
//                     </div>
//                   </div>
//                 </div>

//                 <button
//                   type="button"
//                   onClick={() => {
//                     setCustomerIncomingOffer(null);
//                     setCustomerCallOutgoing(true);
//                     setCustomerCallOpen(true);
//                   }}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
//                 >
//                   <PhoneCall className="h-3.5 w-3.5" />
//                   {placedOrder.assigned_rider_name ? 'Call Delivery Rider' : 'In-App Call Kitchen'}
//                 </button>
//               </div>
//             )}

//             {/* Personal Affiliate Share Box */}
//             {placedOrder.referral_code && placedOrder.status !== 'cancelled' && (
//               <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4">
//                 <div className="text-xs font-extrabold text-orange-950">
//                   🎁 Share your personal link — earn wallet cash every time your friends order from{' '}
//                   {org.brand_name}!
//                 </div>
//                 <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">
//                   {customerOwnShareLink}
//                 </div>
//                 <div className="mt-3 grid grid-cols-2 gap-2">
//                   <button
//                     type="button"
//                     onClick={async () => {
//                       await navigator.clipboard.writeText(customerOwnShareLink);
//                       setCopiedOrderRef(true);
//                       setTimeout(() => setCopiedOrderRef(false), 2500);
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                   >
//                     {copiedOrderRef ? (
//                       <>
//                         <Check className="h-3.5 w-3.5 text-emerald-600" />
//                         Copied!
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3.5 w-3.5" />
//                         Copy My Link
//                       </>
//                     )}
//                   </button>
//                   <a
//                     href={whatsappShareHref}
//                     target="_blank"
//                     rel="noopener noreferrer"
//                     onClick={async () => {
//                       try {
//                         await navigator.clipboard.writeText(customerOwnShareLink);
//                       } catch {
//                         // Ignore clipboard fallback
//                       }
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
//                   >
//                     <Share2 className="h-3.5 w-3.5" />
//                     Share on WhatsApp
//                   </a>
//                 </div>
//               </div>
//             )}
//           </div>
//         )}

//         {/* Search & Veg Filter */}
//         <div className="flex flex-wrap items-center gap-2.5">
//           <div className="relative min-w-[200px] flex-1">
//             <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
//             <input
//               type="text"
//               value={searchQuery}
//               onChange={(e) => setSearchQuery(e.target.value)}
//               placeholder="Search dishes, biryani, thali..."
//               className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm shadow-2xs focus:border-orange-500 focus:outline-none"
//             />
//           </div>
//           {!outlet.is_pure_veg && (
//             <button
//               type="button"
//               onClick={() => setVegOnly((v) => !v)}
//               className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
//                 vegOnly
//                   ? 'border-green-600 bg-green-600 text-white'
//                   : 'border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               <Leaf className="h-3.5 w-3.5" />
//               Veg Only
//             </button>
//           )}
//         </div>

//         {/* Category Pills */}
//         <div className="flex gap-2 overflow-x-auto pb-1">
//           <button
//             type="button"
//             onClick={() => setSelectedCatId('all')}
//             className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//               selectedCatId === 'all'
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700'
//             }`}
//           >
//             All ({items.length})
//           </button>
//           {categories.map((cat) => (
//             <button
//               key={cat.id}
//               type="button"
//               onClick={() => setSelectedCatId(cat.id)}
//               className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//                 selectedCatId === cat.id
//                   ? 'bg-orange-600 text-white'
//                   : 'border border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               {cat.name}
//             </button>
//           ))}
//         </div>

//         {/* Menu Dish List */}
//         <div className="space-y-3">
//           {filteredMenu.map((item) => {
//             const totalQtyInCart = cart
//               .filter((c) => c.menu_item_id === item.id)
//               .reduce((sum, c) => sum + c.quantity, 0);

//             return (
//               <div
//                 key={item.id}
//                 className={`flex items-start justify-between gap-4 rounded-2xl border bg-white p-4 shadow-2xs ${
//                   item.is_available ? 'border-slate-200' : 'border-slate-200 opacity-60'
//                 }`}
//               >
//                 <div className="flex-1">
//                   <div className="flex items-center gap-2">
//                     <span
//                       className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
//                         item.is_veg ? 'border-green-600' : 'border-red-600'
//                       }`}
//                     >
//                       <span
//                         className={`h-2 w-2 rounded-full ${
//                           item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                         }`}
//                       />
//                     </span>
//                     <h3 className="font-bold text-slate-900">{item.name}</h3>
//                   </div>

//                   <div className="mt-1 text-sm font-extrabold text-slate-900">
//                     ₹{Number(item.price).toFixed(0)}
//                     {item.variants?.length > 0 && (
//                       <span className="ml-2 text-xs font-medium text-slate-500">
//                         ({item.variants.map((v) => v.name).join(' / ')})
//                       </span>
//                     )}
//                   </div>

//                   {item.description && (
//                     <p className="mt-1 text-xs leading-relaxed text-slate-500">
//                       {item.description}
//                     </p>
//                   )}
//                 </div>

//                 <div className="flex flex-col items-center gap-2">
//                   {item.image_url && (
//                     <img
//                       src={item.image_url}
//                       alt={item.name}
//                       className="h-20 w-24 rounded-xl border border-slate-100 object-cover"
//                     />
//                   )}

//                   {!item.is_available ? (
//                     <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
//                       Sold Out
//                     </span>
//                   ) : (
//                     <button
//                       type="button"
//                       disabled={!isAcceptingOrders}
//                       onClick={() => handleItemAddClick(item)}
//                       className="inline-flex items-center gap-1 rounded-xl border border-orange-600 bg-orange-50 px-4 py-1.5 text-xs font-extrabold text-orange-700 hover:bg-orange-600 hover:text-white disabled:opacity-50"
//                     >
//                       <Plus className="h-3.5 w-3.5" />
//                       {totalQtyInCart > 0 ? `Add (${totalQtyInCart})` : 'ADD'}
//                     </button>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>

//         <footer className="border-t border-slate-200 pt-6 text-center text-xs leading-relaxed text-slate-500">
//           Powered by <strong>MenuOrbit Software</strong>. Food preparation, quality, quantity, and
//           delivery are fulfilled directly by <strong>{org.brand_name}</strong>.
//         </footer>
//       </main>

//       {cart.length > 0 && isAcceptingOrders && (
//         <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
//           <button
//             type="button"
//             onClick={() => setCartOpen(true)}
//             className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-white shadow-xl hover:bg-orange-700"
//           >
//             <div className="flex items-center gap-3">
//               <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 font-extrabold">
//                 {cart.reduce((sum, l) => sum + l.quantity, 0)}
//               </div>
//               <div className="text-left">
//                 <div className="text-xs font-semibold opacity-90">
//                   {cart.length} item(s) selected
//                 </div>
//                 <div className="text-base font-extrabold">₹{subtotal.toFixed(0)} + taxes/fees</div>
//               </div>
//             </div>
//             <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
//               View Cart &amp; Checkout
//               <ShoppingBag className="h-4 w-4" />
//             </div>
//           </button>
//         </div>
//       )}

//       {/* Track Order Recovery Modal */}
//       {trackModalOpen && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
//           <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-base font-extrabold text-slate-900">Track Live Order</h3>
//               <button
//                 type="button"
//                 onClick={() => setTrackModalOpen(false)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>
//             <form onSubmit={handleLookupExistingOrder} className="mt-4 space-y-3">
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Enter 10-Digit Mobile or Order Number (e.g., H2H-XXXXXX)
//                 </label>
//                 <input
//                   type="text"
//                   required
//                   value={trackLookupInput}
//                   onChange={(e) => setTrackLookupInput(e.target.value)}
//                   placeholder="98XXXXXXXX or H2H-805C77"
//                   className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-orange-500 focus:outline-none"
//                 />
//               </div>
//               {trackLookupError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
//                   {trackLookupError}
//                 </div>
//               )}
//               <button
//                 type="submit"
//                 disabled={trackLookupLoading}
//                 className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700"
//               >
//                 {trackLookupLoading ? 'Finding Order...' : 'Load Live Status & Call'}
//               </button>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* Variant & Add-On Modal */}
//       {customizingItem && (
//         <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
//           <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-lg font-extrabold text-slate-900">{customizingItem.name}</h3>
//               <button
//                 type="button"
//                 onClick={() => setCustomizingItem(null)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <div className="mt-4 space-y-4">
//               {customizingItem.variants.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Select Portion</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.variants.map((v, idx) => (
//                       <label
//                         key={idx}
//                         className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-sm font-semibold ${
//                           selectedVariantIdx === idx
//                             ? 'border-orange-600 bg-orange-50'
//                             : 'border-slate-200'
//                         }`}
//                       >
//                         <div className="flex items-center gap-2">
//                           <input
//                             type="radio"
//                             name="variant"
//                             checked={selectedVariantIdx === idx}
//                             onChange={() => setSelectedVariantIdx(idx)}
//                             className="accent-orange-600"
//                           />
//                           <span>{v.name}</span>
//                         </div>
//                         <span>₹{v.price}</span>
//                       </label>
//                     ))}
//                   </div>
//                 </div>
//               )}

//               {customizingItem.addons.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Extra Add-ons</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.addons.map((a, idx) => {
//                       const checked = selectedAddonIndices.includes(idx);
//                       return (
//                         <label
//                           key={idx}
//                           className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"
//                         >
//                           <div className="flex items-center gap-2">
//                             <input
//                               type="checkbox"
//                               checked={checked}
//                               onChange={(e) => {
//                                 if (e.target.checked) {
//                                   setSelectedAddonIndices((prev) => [...prev, idx]);
//                                 } else {
//                                   setSelectedAddonIndices((prev) =>
//                                     prev.filter((i) => i !== idx)
//                                   );
//                                 }
//                               }}
//                               className="accent-orange-600"
//                             />
//                             <span>{a.name}</span>
//                           </div>
//                           <span className="font-semibold">+₹{a.price}</span>
//                         </label>
//                       );
//                     })}
//                   </div>
//                 </div>
//               )}

//               <button
//                 type="button"
//                 onClick={() => {
//                   const chosenVar =
//                     customizingItem.variants.length > 0
//                       ? customizingItem.variants[selectedVariantIdx] ?? null
//                       : null;
//                   const chosenAddons = selectedAddonIndices
//                     .map((i) => customizingItem.addons[i])
//                     .filter(Boolean);
//                   addToCart(customizingItem, chosenVar, chosenAddons);
//                   setCustomizingItem(null);
//                 }}
//                 className="w-full rounded-2xl bg-orange-600 py-3 text-sm font-extrabold text-white hover:bg-orange-700"
//               >
//                 Add Item to Cart
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* Checkout Drawer */}
//       {cartOpen && (
//         <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60">
//           <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
//               <h3 className="text-lg font-extrabold text-slate-900">Your Order &amp; Checkout</h3>
//               <button
//                 type="button"
//                 onClick={() => setCartOpen(false)}
//                 className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handlePlaceOrder} className="flex-1 space-y-5 overflow-y-auto p-5">
//               <div className="space-y-2.5">
//                 {cart.map((line) => (
//                   <div
//                     key={line.cartKey}
//                     className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
//                   >
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {line.name} {line.variant_name ? `(${line.variant_name})` : ''}
//                       </div>
//                       {line.addons.length > 0 && (
//                         <div className="text-[11px] text-slate-500">
//                           + {line.addons.map((a) => a.name).join(', ')}
//                         </div>
//                       )}
//                       <div className="mt-0.5 font-semibold text-slate-700">
//                         ₹{(line.unit_price * line.quantity).toFixed(0)}
//                       </div>
//                     </div>

//                     <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, -1)}
//                         className="p-0.5 text-slate-700"
//                       >
//                         <Minus className="h-3.5 w-3.5" />
//                       </button>
//                       <span className="font-extrabold">{line.quantity}</span>
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, 1)}
//                         className="p-0.5 text-orange-600"
//                       >
//                         <Plus className="h-3.5 w-3.5" />
//                       </button>
//                     </div>
//                   </div>
//                 ))}
//               </div>

//               <div>
//                 <label className="block text-xs font-bold uppercase text-slate-500">
//                   Order Type
//                 </label>
//                 {tableParam ? (
//                   <div className="mt-2 flex items-center gap-2 rounded-xl border border-orange-300 bg-orange-50 px-3.5 py-2.5 text-xs font-extrabold text-orange-900">
//                     <Utensils className="h-4 w-4 text-orange-600" />
//                     Dine-In • Table #{tableParam} (Locked from QR Code)
//                   </div>
//                 ) : (
//                   <div className="mt-2 grid grid-cols-3 gap-2">
//                     {allowedOrderTypes.includes('delivery') && (
//                       <button
//                         type="button"
//                         onClick={() => setOrderType('delivery')}
//                         className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                           effectiveOrderType === 'delivery'
//                             ? 'border-orange-600 bg-orange-600 text-white'
//                             : 'border-slate-200 bg-white text-slate-700'
//                         }`}
//                       >
//                         <Truck className="h-3.5 w-3.5" />
//                         Delivery
//                       </button>
//                     )}
//                     {allowedOrderTypes.includes('takeaway') && (
//                       <button
//                         type="button"
//                         onClick={() => setOrderType('takeaway')}
//                         className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                           effectiveOrderType === 'takeaway'
//                             ? 'border-orange-600 bg-orange-600 text-white'
//                             : 'border-slate-200 bg-white text-slate-700'
//                         }`}
//                       >
//                         <ShoppingBag className="h-3.5 w-3.5" />
//                         Takeaway
//                       </button>
//                     )}
//                     {allowedOrderTypes.includes('dine_in') && (
//                       <button
//                         type="button"
//                         onClick={() => setOrderType('dine_in')}
//                         className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                           effectiveOrderType === 'dine_in'
//                             ? 'border-orange-600 bg-orange-600 text-white'
//                             : 'border-slate-200 bg-white text-slate-700'
//                         }`}
//                       >
//                         <Utensils className="h-3.5 w-3.5" />
//                         Dine-In
//                       </button>
//                     )}
//                   </div>
//                 )}
//               </div>

//               <div className="grid gap-3 sm:grid-cols-2">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Your Name *</label>
//                   <input
//                     type="text"
//                     required
//                     value={customerName}
//                     onChange={(e) => setCustomerName(e.target.value)}
//                     placeholder="Full Name"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     10-Digit Mobile *
//                   </label>
//                   <input
//                     type="tel"
//                     required
//                     maxLength={10}
//                     value={customerPhone}
//                     onChange={(e) => {
//                       const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
//                       setCustomerPhone(digits);
//                       if (digits.length === 10) {
//                         checkCustomerWalletByPhone(digits);
//                       }
//                     }}
//                     placeholder="98XXXXXXXX"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
//                   />
//                 </div>
//               </div>

//               {effectiveOrderType === 'dine_in' && !tableParam && (
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     Table Number *
//                   </label>
//                   <input
//                     type="text"
//                     required
//                     value={tableNumber}
//                     onChange={(e) => setTableNumber(e.target.value)}
//                     placeholder="e.g., 4"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
//                   />
//                 </div>
//               )}

//               {effectiveOrderType === 'delivery' && (
//                 <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                   <div className="flex items-center justify-between">
//                     <span className="text-xs font-bold text-slate-800">
//                       Delivery Location &amp; Distance Check (Max {maxRadiusKm} km)
//                     </span>
//                     <button
//                       type="button"
//                       onClick={handleCaptureCustomerGps}
//                       disabled={locatingGps}
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white"
//                     >
//                       <Navigation className="h-3 w-3 text-orange-400" />
//                       {locatingGps ? 'Locating...' : 'Verify My GPS'}
//                     </button>
//                   </div>

//                   {deliveryDistanceKm !== null && (
//                     <div
//                       className={`rounded-xl px-3 py-2 text-xs font-semibold ${
//                         isOutOfDeliveryRadius
//                           ? 'border border-red-300 bg-red-50 text-red-800'
//                           : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
//                       }`}
//                     >
//                       <div className="flex items-center gap-1.5">
//                         <MapPin className="h-4 w-4 shrink-0" />
//                         <span>
//                           Distance from kitchen: <strong>{deliveryDistanceKm} km</strong> (Limit:{' '}
//                           {maxRadiusKm} km)
//                         </span>
//                       </div>

//                       {isOutOfDeliveryRadius && (
//                         <div className="mt-2">
//                           <p className="text-[11px]">
//                             Sorry, your location is outside our {maxRadiusKm} km delivery radius.
//                           </p>
//                           <button
//                             type="button"
//                             onClick={() => setOrderType('takeaway')}
//                             className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
//                           >
//                             Switch to Takeaway / Pickup
//                           </button>
//                         </div>
//                       )}
//                     </div>
//                   )}

//                   {gpsError && <div className="text-xs text-red-600">{gpsError}</div>}

//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       Complete Delivery Address *
//                     </label>
//                     <textarea
//                       required
//                       rows={2}
//                       value={deliveryAddress}
//                       onChange={(e) => setDeliveryAddress(e.target.value)}
//                       placeholder="Flat/House No., Building, Landmark, Area..."
//                       className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
//                     />
//                   </div>
//                 </div>
//               )}

//               <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5">
//                 <div className="flex items-center gap-2">
//                   <Ticket className="h-4 w-4 text-orange-600" />
//                   <span className="text-xs font-bold text-slate-800">Apply Promo Code</span>
//                 </div>
//                 <div className="flex gap-2">
//                   <input
//                     type="text"
//                     value={couponInput}
//                     onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
//                     placeholder="Enter coupon code"
//                     className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-bold uppercase"
//                   />
//                   <button
//                     type="button"
//                     onClick={handleApplyCoupon}
//                     className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
//                   >
//                     Apply
//                   </button>
//                 </div>
//                 {couponMsg && (
//                   <div
//                     className={`text-xs font-semibold ${
//                       appliedCoupon ? 'text-emerald-700' : 'text-red-600'
//                     }`}
//                   >
//                     {couponMsg}
//                   </div>
//                 )}
//               </div>

//               {customerWalletBalance > 0 && (
//                 <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs">
//                   <div>
//                     <div className="font-extrabold text-orange-950">
//                       Use {org.brand_name} Wallet (₹{customerWalletBalance.toFixed(0)} available)
//                     </div>
//                     <div className="text-[11px] text-orange-800">
//                       Redeem up to {maxWalletRedeemPct}% of order value on this checkout
//                     </div>
//                   </div>
//                   <input
//                     type="checkbox"
//                     checked={useWalletBalance}
//                     onChange={(e) => setUseWalletBalance(e.target.checked)}
//                     className="h-4 w-4 accent-orange-600"
//                   />
//                 </label>
//               )}

//               <div className="grid grid-cols-2 gap-2">
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('cod')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'cod'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   Pay on Delivery / Counter
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('online')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'online'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   UPI / Online Payment
//                 </button>
//               </div>

//               <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-xs">
//                 <div className="flex justify-between text-slate-600">
//                   <span>Item Subtotal</span>
//                   <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
//                 </div>
//                 {couponDiscount > 0 && (
//                   <div className="flex justify-between text-emerald-700">
//                     <span>Promo Discount ({appliedCoupon?.code})</span>
//                     <span className="font-bold">-₹{couponDiscount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {maxWalletUsable > 0 && (
//                   <div className="flex justify-between text-orange-700">
//                     <span>Wallet Cash Redeemed</span>
//                     <span className="font-bold">-₹{maxWalletUsable.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {effectiveOrderType === 'delivery' && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>Delivery Fee</span>
//                     <span className="font-semibold">
//                       {deliveryFee === 0 ? 'FREE' : `₹${deliveryFee.toFixed(2)}`}
//                     </span>
//                   </div>
//                 )}
//                 {taxAmount > 0 && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>GST / Taxes ({taxPct}%)</span>
//                     <span className="font-semibold">₹{taxAmount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
//                   <span>Grand Total</span>
//                   <span>₹{grandTotal.toFixed(2)}</span>
//                 </div>
//               </div>

//               {belowMinOrder && (
//                 <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
//                   <AlertTriangle className="h-4 w-4 shrink-0" />
//                   Add ₹{(minOrderRequired - subtotal).toFixed(0)} more to reach the ₹
//                   {minOrderRequired} minimum delivery order.
//                 </div>
//               )}

//               {checkoutError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
//                   {checkoutError}
//                 </div>
//               )}

//               <button
//                 type="submit"
//                 disabled={submittingOrder || isOutOfDeliveryRadius || belowMinOrder}
//                 className="w-full rounded-2xl bg-orange-600 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-orange-700 disabled:opacity-50"
//               >
//                 {submittingOrder
//                   ? 'Placing Direct Order...'
//                   : `Place Order • ₹${grandTotal.toFixed(2)}`}
//               </button>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* Customer Messenger-Style In-App Voice Call Modal */}
//       {placedOrder && (
//         <InAppVoiceCallModal
//           isOpen={customerCallOpen}
//           onClose={() => {
//             setCustomerCallOpen(false);
//             setCustomerIncomingOffer(null);
//           }}
//           orderId={placedOrder.order_id}
//           orderNumber={placedOrder.order_number}
//           orderStatus={placedOrder.status}
//           localRole="customer"
//           localDisplayName={customerName || 'Customer'}
//           remoteDisplayName={
//             placedOrder.assigned_rider_name
//               ? `Rider: ${placedOrder.assigned_rider_name}`
//               : org.brand_name
//           }
//           autoStartOutgoing={customerCallOutgoing}
//           initialIncomingOffer={customerIncomingOffer}
//         />
//       )}

//       <CustomerWalletModal
//         isOpen={walletModalOpen}
//         onClose={() => setWalletModalOpen(false)}
//         organizationId={org.id}
//         brandName={org.brand_name}
//         outletSlug={outlet.slug}
//         initialPhone={customerPhone}
//         onWalletLoaded={(w) => {
//           if (w.found) {
//             setCustomerPhone(w.phone);
//             setCustomerWalletBalance(Number(w.wallet_balance ?? 0));
//           }
//         }}
//       />
//     </div>
//   );
// };

///////////////////////////////////
/////////////////////////////////////
// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import { useParams, useSearchParams } from 'react-router-dom';
// import {
//   Leaf,
//   MapPin,
//   Search,
//   ShoppingBag,
//   Plus,
//   Minus,
//   X,
//   Wallet,
//   Gift,
//   Navigation,
//   AlertTriangle,
//   CheckCircle2,
//   Ticket,
//   Copy,
//   Check,
//   Share2,
//   Clock,
//   Utensils,
//   Store,
//   Truck,
//   PhoneCall,
//   Bike,
//   PackageSearch,
// } from 'lucide-react';
// import { supabase } from '@/lib/supabase';
// import { evaluateOrganizationPlan } from '@/hooks/usePlanFeatures';
// import {
//   CustomerWalletModal,
//   type CustomerWalletHubData,
// } from '@/components/CustomerWalletModal';
// import { InAppVoiceCallModal } from '@/components/InAppVoiceCallModal';
// import type {
//   Organization,
//   Outlet,
//   OutletSettings,
//   SubscriptionPlan,
// } from '@/types/database';

// interface OperatingSessionConfig {
//   enabled: boolean;
//   open: string;
//   close: string;
// }

// interface OperatingHoursConfig {
//   morning?: OperatingSessionConfig;
//   evening?: OperatingSessionConfig;
// }

// interface StorefrontOutletSettings extends OutletSettings {
//   enable_dine_in?: boolean;
//   enable_takeaway?: boolean;
//   enable_delivery?: boolean;
//   operating_hours?: OperatingHoursConfig | null;
// }

// interface StorefrontCategory {
//   id: string;
//   name: string;
//   sort_order: number;
// }

// interface VariantOption {
//   name: string;
//   price: number;
// }

// interface AddonOption {
//   name: string;
//   price: number;
// }

// interface StorefrontItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   description: string | null;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
//   image_url: string | null;
//   variants: VariantOption[];
//   addons: AddonOption[];
// }

// interface DeliveryZoneInfo {
//   id: string;
//   zone_name: string;
//   radius_km: number;
//   min_order_amount: number;
//   delivery_fee: number;
//   free_delivery_above: number | null;
// }

// interface LoyaltyConfig {
//   is_enabled: boolean;
//   reward_type: 'percentage' | 'flat';
//   reward_value: number;
//   is_recurring: boolean;
//   max_wallet_redeem_pct: number;
// }

// interface CartLineItem {
//   cartKey: string;
//   menu_item_id: string;
//   name: string;
//   is_veg: boolean;
//   variant_name: string | null;
//   addons: AddonOption[];
//   unit_price: number;
//   quantity: number;
// }

// interface PlacedOrderSummary {
//   order_id: string;
//   order_number: string;
//   total_amount: number;
//   referral_code: string;
//   wallet_balance: number;
//   status: string;
//   estimated_minutes: number;
//   assigned_rider_name: string | null;
// }

// function parseMinutes(hhmm: string): number {
//   const [h, m] = hhmm.split(':').map((v) => Number(v) || 0);
//   return h * 60 + m;
// }

// function format12Hour(hhmm: string): string {
//   const [hRaw, mRaw] = hhmm.split(':').map((v) => Number(v) || 0);
//   const period = hRaw >= 12 ? 'PM' : 'AM';
//   const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
//   return `${h12}:${String(mRaw).padStart(2, '0')} ${period}`;
// }

// function isWithinSession(nowMinutes: number, session?: OperatingSessionConfig): boolean {
//   if (!session || !session.enabled || !session.open || !session.close) return false;
//   const openMin = parseMinutes(session.open);
//   const closeMin = parseMinutes(session.close);
//   if (closeMin >= openMin) {
//     return nowMinutes >= openMin && nowMinutes <= closeMin;
//   }
//   return nowMinutes >= openMin || nowMinutes <= closeMin;
// }

// function evaluateOperatingStatus(hours?: OperatingHoursConfig | null): {
//   isOpenNow: boolean;
//   statusLabel: string;
//   scheduleSummary: string;
// } {
//   const morning = hours?.morning ?? { enabled: true, open: '11:00', close: '15:30' };
//   const evening = hours?.evening ?? { enabled: true, open: '19:00', close: '23:00' };

//   const parts: string[] = [];
//   if (morning.enabled) {
//     parts.push(`Morning: ${format12Hour(morning.open)} – ${format12Hour(morning.close)}`);
//   }
//   if (evening.enabled) {
//     parts.push(`Evening: ${format12Hour(evening.open)} – ${format12Hour(evening.close)}`);
//   }
//   const scheduleSummary = parts.length > 0 ? parts.join('  |  ') : 'Closed Today';

//   const now = new Date();
//   const nowMinutes = now.getHours() * 60 + now.getMinutes();

//   if (isWithinSession(nowMinutes, morning)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(morning.close)}`,
//       scheduleSummary,
//     };
//   }

//   if (isWithinSession(nowMinutes, evening)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(evening.close)}`,
//       scheduleSummary,
//     };
//   }

//   const candidates: { openMin: number; label: string }[] = [];
//   if (morning.enabled) {
//     candidates.push({
//       openMin: parseMinutes(morning.open),
//       label: `Morning (${format12Hour(morning.open)})`,
//     });
//   }
//   if (evening.enabled) {
//     candidates.push({
//       openMin: parseMinutes(evening.open),
//       label: `Evening (${format12Hour(evening.open)})`,
//     });
//   }

//   const upcomingToday = candidates
//     .filter((c) => c.openMin > nowMinutes)
//     .sort((a, b) => a.openMin - b.openMin)[0];

//   if (upcomingToday) {
//     return {
//       isOpenNow: false,
//       statusLabel: `Closed Now • Opens ${upcomingToday.label}`,
//       scheduleSummary,
//     };
//   }

//   const firstTomorrow = candidates.sort((a, b) => a.openMin - b.openMin)[0];
//   return {
//     isOpenNow: false,
//     statusLabel: firstTomorrow
//       ? `Closed Now • Opens Tomorrow ${firstTomorrow.label}`
//       : 'Closed Today',
//     scheduleSummary,
//   };
// }

// function calculateHaversineKm(
//   lat1: number,
//   lon1: number,
//   lat2: number,
//   lon2: number
// ): number {
//   const toRad = (deg: number) => (deg * Math.PI) / 180;
//   const R = 6371;
//   const dLat = toRad(lat2 - lat1);
//   const dLon = toRad(lon2 - lon1);
//   const a =
//     Math.sin(dLat / 2) * Math.sin(dLat / 2) +
//     Math.cos(toRad(lat1)) *
//       Math.cos(toRad(lat2)) *
//       Math.sin(dLon / 2) *
//       Math.sin(dLon / 2);
//   const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
//   return Number((R * c).toFixed(2));
// }

// export const PublicStorefrontPage: React.FC = () => {
//   const { slug } = useParams<{ slug: string }>();
//   const [searchParams] = useSearchParams();

//   const [loading, setLoading] = useState(true);
//   const [notFound, setNotFound] = useState(false);

//   const [org, setOrg] = useState<Organization | null>(null);
//   const [outlet, setOutlet] = useState<Outlet | null>(null);
//   const [settings, setSettings] = useState<StorefrontOutletSettings | null>(null);
//   const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
//   const [categories, setCategories] = useState<StorefrontCategory[]>([]);
//   const [items, setItems] = useState<StorefrontItem[]>([]);
//   const [zones, setZones] = useState<DeliveryZoneInfo[]>([]);
//   const [loyalty, setLoyalty] = useState<LoyaltyConfig | null>(null);

//   const [selectedCatId, setSelectedCatId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');
//   const [vegOnly, setVegOnly] = useState(false);
//   const [customizingItem, setCustomizingItem] = useState<StorefrontItem | null>(null);
//   const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
//   const [selectedAddonIndices, setSelectedAddonIndices] = useState<number[]>([]);

//   const [cart, setCart] = useState<CartLineItem[]>([]);
//   const [cartOpen, setCartOpen] = useState(false);
//   const [walletModalOpen, setWalletModalOpen] = useState(false);

//   const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);

//   const tableParam = searchParams.get('table');
//   const sourceParam = searchParams.get('source');
//   const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
//     tableParam ? 'dine_in' : 'delivery'
//   );
//   const [tableNumber, setTableNumber] = useState<string>(tableParam ?? '');
//   const [customerName, setCustomerName] = useState('');
//   const [customerPhone, setCustomerPhone] = useState('');
//   const [deliveryAddress, setDeliveryAddress] = useState('');
//   const [customerLat, setCustomerLat] = useState<number | null>(null);
//   const [customerLng, setCustomerLng] = useState<number | null>(null);
//   const [locatingGps, setLocatingGps] = useState(false);
//   const [gpsError, setGpsError] = useState<string | null>(null);

//   const [couponInput, setCouponInput] = useState('');
//   const [appliedCoupon, setAppliedCoupon] = useState<{
//     code: string;
//     discount_type: 'percentage' | 'flat';
//     discount_value: number;
//     min_order_amount: number;
//     max_discount_amount: number | null;
//   } | null>(null);
//   const [couponMsg, setCouponMsg] = useState<string | null>(null);

//   const [customerWalletBalance, setCustomerWalletBalance] = useState<number>(0);
//   const [useWalletBalance, setUseWalletBalance] = useState<boolean>(false);
//   const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>('cod');

//   const [submittingOrder, setSubmittingOrder] = useState(false);
//   const [checkoutError, setCheckoutError] = useState<string | null>(null);

//   // Active Order Tracking (Persisted in localStorage so closing/reopening never loses call or status)
//   const [placedOrder, setPlacedOrder] = useState<PlacedOrderSummary | null>(null);
//   const [trackingMinimized, setTrackingMinimized] = useState(false);
//   const [copiedOrderRef, setCopiedOrderRef] = useState(false);

//   // Track Order Lookup Modal (for recovering order on any device/tab via mobile or order #)
//   const [trackModalOpen, setTrackModalOpen] = useState(false);
//   const [trackLookupInput, setTrackLookupInput] = useState('');
//   const [trackLookupLoading, setTrackLookupLoading] = useState(false);
//   const [trackLookupError, setTrackLookupError] = useState<string | null>(null);

//   // Customer In-App Voice Call Modal State (Messenger-style)
//   const [customerCallOpen, setCustomerCallOpen] = useState(false);
//   const [customerCallOutgoing, setCustomerCallOutgoing] = useState(false);
//   const [customerIncomingOffer, setCustomerIncomingOffer] =
//     useState<RTCSessionDescriptionInit | null>(null);

//   const saveActiveOrderLocally = useCallback(
//     (outletId: string, summary: PlacedOrderSummary | null) => {
//       const storageKey = `menuorbit_active_order_${outletId}`;
//       if (!summary) {
//         localStorage.removeItem(storageKey);
//       } else {
//         localStorage.setItem(storageKey, JSON.stringify(summary));
//       }
//     },
//     []
//   );

//   const hydrateOrderById = useCallback(
//     async (outletId: string, orderId: string, fallback?: PlacedOrderSummary | null) => {
//       const { data } = await supabase
//         .from('orders')
//         .select(
//           'id, order_number, total_amount, status, estimated_minutes, assigned_rider_name, customer_name, customer_phone'
//         )
//         .eq('id', orderId)
//         .maybeSingle();

//       if (!data) return;

//       const hydrated: PlacedOrderSummary = {
//         order_id: data.id,
//         order_number: data.order_number || fallback?.order_number || data.id.slice(0, 8).toUpperCase(),
//         total_amount: Number(data.total_amount ?? fallback?.total_amount ?? 0),
//         referral_code: fallback?.referral_code ?? '',
//         wallet_balance: fallback?.wallet_balance ?? 0,
//         status: data.status ?? 'pending',
//         estimated_minutes: Number(data.estimated_minutes) || 35,
//         assigned_rider_name: data.assigned_rider_name ?? null,
//       };

//       setPlacedOrder(hydrated);
//       if (data.customer_name && !customerName) setCustomerName(data.customer_name);
//       if (data.customer_phone && !customerPhone) setCustomerPhone(data.customer_phone);

//       if (['completed', 'cancelled'].includes(hydrated.status)) {
//         saveActiveOrderLocally(outletId, null);
//       } else {
//         saveActiveOrderLocally(outletId, hydrated);
//       }
//     },
//     //[customerName, customerPhone, saveActiveOrderLocally]
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//     [saveActiveOrderLocally]
//   );

//   useEffect(() => {
//     let active = true;

//     const fetchStorefront = async () => {
//       if (!slug) return;
//       setLoading(true);
//       setNotFound(false);

//       const { data: outletData, error: outletErr } = await supabase
//         .from('outlets')
//         .select('*')
//         .eq('slug', slug)
//         .maybeSingle();

//       if (outletErr || !outletData) {
//         if (active) {
//           setNotFound(true);
//           setLoading(false);
//         }
//         return;
//       }

//       const typedOutlet = outletData as Outlet;

//       const [orgRes, settingsRes, catRes, itemRes, zoneRes, loyaltyRes] = await Promise.all([
//         supabase
//           .from('organizations')
//           .select('*')
//           .eq('id', typedOutlet.organization_id)
//           .single(),
//         supabase
//           .from('outlet_settings')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .maybeSingle(),
//         supabase
//           .from('menu_categories')
//           .select('id, name, sort_order')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('sort_order', { ascending: true }),
//         supabase
//           .from('menu_items')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .order('created_at', { ascending: true }),
//         supabase
//           .from('delivery_zones')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('radius_km', { ascending: true }),
//         supabase
//           .from('loyalty_programs')
//           .select('*')
//           .eq('organization_id', typedOutlet.organization_id)
//           .maybeSingle(),
//       ]);

//       if (!active) return;

//       const typedOrg = (orgRes.data as Organization) ?? null;
//       setOutlet(typedOutlet);
//       setOrg(typedOrg);
//       setSettings((settingsRes.data as StorefrontOutletSettings) ?? null);
//       setCategories((catRes.data as StorefrontCategory[]) ?? []);
//       setItems(
//         ((itemRes.data as StorefrontItem[]) ?? []).map((it) => ({
//           ...it,
//           variants: Array.isArray(it.variants) ? it.variants : [],
//           addons: Array.isArray(it.addons) ? it.addons : [],
//         }))
//       );
//       setZones((zoneRes.data as DeliveryZoneInfo[]) ?? []);
//       setLoyalty((loyaltyRes.data as LoyaltyConfig) ?? null);

//       // Rehydrate any active order from localStorage if customer closed or refreshed tab
//       const savedOrderRaw = localStorage.getItem(`menuorbit_active_order_${typedOutlet.id}`);
//       if (savedOrderRaw) {
//         try {
//           const parsedOrder = JSON.parse(savedOrderRaw) as PlacedOrderSummary;
//           if (parsedOrder?.order_id) {
//             setPlacedOrder(parsedOrder);
//             hydrateOrderById(typedOutlet.id, parsedOrder.order_id, parsedOrder);
//           }
//         } catch {
//           localStorage.removeItem(`menuorbit_active_order_${typedOutlet.id}`);
//         }
//       }

//       if (typedOrg) {
//         const { data: planData } = await supabase
//           .from('subscription_plans')
//           .select('*')
//           .eq('code', typedOrg.plan_code)
//           .maybeSingle();
//         if (active && planData) {
//           setPlan(planData as SubscriptionPlan);
//         }

//         const storageKey = `menuorbit_ref_${typedOrg.id}`;
//         const urlRef = searchParams.get('ref');
//         if (urlRef && urlRef.trim()) {
//           const cleanRef = urlRef.trim().toUpperCase();
//           localStorage.setItem(storageKey, cleanRef);
//           setCapturedRefCode(cleanRef);
//         } else {
//           const existingRef = localStorage.getItem(storageKey);
//           if (existingRef) setCapturedRefCode(existingRef);
//         }
//       }

//       setLoading(false);
//     };

//     fetchStorefront();
//     return () => {
//       active = false;
//     };
//   // }, [slug, searchParams, hydrateOrderById]);
//   // eslint-disable-next-line react-hooks/exhaustive-deps
//   }, [slug]);
  

//   const planEval = useMemo(() => evaluateOrganizationPlan(org, plan, 3), [org, plan]);

//   const allowedOrderTypes = useMemo(() => {
//     const types: ('dine_in' | 'takeaway' | 'delivery')[] = [];
//     if ((settings?.enable_dine_in ?? true) && planEval.features.table_ordering !== 'none') {
//       types.push('dine_in');
//     }
//     if ((settings?.enable_takeaway ?? true) && planEval.features.takeaway) {
//       types.push('takeaway');
//     }
//     if ((settings?.enable_delivery ?? true) && planEval.features.delivery_management) {
//       types.push('delivery');
//     }
//     return types.length > 0 ? types : (['takeaway'] as ('dine_in' | 'takeaway' | 'delivery')[]);
//   }, [settings, planEval.features]);

//   useEffect(() => {
//     if (allowedOrderTypes.length > 0 && !allowedOrderTypes.includes(orderType)) {
//       setOrderType(
//         tableParam && allowedOrderTypes.includes('dine_in') ? 'dine_in' : allowedOrderTypes[0]
//       );
//     }
//   }, [allowedOrderTypes, orderType, tableParam]);

//   const checkCustomerWalletByPhone = useCallback(
//     async (phoneDigits: string) => {
//       if (!org?.id || phoneDigits.length !== 10) {
//         setCustomerWalletBalance(0);
//         return;
//       }
//       const { data } = await supabase.rpc('get_customer_wallet_hub', {
//         p_organization_id: org.id,
//         p_phone: phoneDigits,
//       });
//       const parsed = data as CustomerWalletHubData | null;
//       if (parsed?.found) {
//         setCustomerWalletBalance(Number(parsed.wallet_balance ?? 0));
//         if (parsed.full_name && !customerName) {
//           setCustomerName(parsed.full_name);
//         }
//       } else {
//         setCustomerWalletBalance(0);
//       }
//     },
//     [org?.id, customerName]
//   );

//   // Realtime Order Status, ETA, Rider & Incoming In-App Voice Call Listener
//   useEffect(() => {
//     if (!placedOrder?.order_id || !outlet?.id) return;

//     const refreshPlacedOrder = async () => {
//       await hydrateOrderById(outlet.id, placedOrder.order_id, placedOrder);
//     };

//     const interval = setInterval(refreshPlacedOrder, 5000);

//     // Subscribe to order DB updates immediately
//     const orderDbSub = supabase
//       .channel(`customer-order-status-${placedOrder.order_id}`)
//       .on(
//         'postgres_changes',
//         {
//           event: 'UPDATE',
//           schema: 'public',
//           table: 'orders',
//           filter: `id=eq.${placedOrder.order_id}`,
//         },
//         () => {
//           refreshPlacedOrder();
//         }
//       )
//       .subscribe();

//     // Listen for incoming WebRTC voice call from restaurant / delivery rider while order is active
//     const callListener = supabase.channel(`order-voice-call-${placedOrder.order_id}`, {
//       config: { broadcast: { self: false } },
//     });

//     callListener
//       .on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
//         if (payload?.kind === 'offer' && payload?.from !== 'customer' && payload?.sdp) {
//           setTrackingMinimized(false);
//           setCustomerIncomingOffer(payload.sdp);
//           setCustomerCallOutgoing(false);
//           setCustomerCallOpen(true);
//         }
//       })
//       .subscribe();

//     return () => {
//       clearInterval(interval);
//       supabase.removeChannel(orderDbSub);
//       supabase.removeChannel(callListener);
//     };
//   }, [placedOrder, outlet?.id, hydrateOrderById]);

//   const handleLookupExistingOrder = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!outlet?.id || !trackLookupInput.trim()) return;
//     setTrackLookupLoading(true);
//     setTrackLookupError(null);

//     const raw = trackLookupInput.trim();
//     const digits = raw.replace(/\D/g, '');

//     let query = supabase
//       .from('orders')
//       .select(
//         'id, order_number, total_amount, status, estimated_minutes, assigned_rider_name, customer_name, customer_phone'
//       )
//       .eq('outlet_id', outlet.id)
//       .order('created_at', { ascending: false })
//       .limit(1);

//     if (digits.length >= 10) {
//       query = query.ilike('customer_phone', `%${digits.slice(-10)}`);
//     } else {
//       query = query.ilike('order_number', raw.toUpperCase());
//     }

//     const { data, error } = await query.maybeSingle();

//     if (error || !data) {
//       setTrackLookupError('No matching order found for that mobile number or order ID.');
//       setTrackLookupLoading(false);
//       return;
//     }

//     const foundSummary: PlacedOrderSummary = {
//       order_id: data.id,
//       order_number: data.order_number || data.id.slice(0, 8).toUpperCase(),
//       total_amount: Number(data.total_amount ?? 0),
//       referral_code: '',
//       wallet_balance: 0,
//       status: data.status ?? 'pending',
//       estimated_minutes: Number(data.estimated_minutes) || 35,
//       assigned_rider_name: data.assigned_rider_name ?? null,
//     };

//     setPlacedOrder(foundSummary);
//     setTrackingMinimized(false);
//     if (!['completed', 'cancelled'].includes(foundSummary.status)) {
//       saveActiveOrderLocally(outlet.id, foundSummary);
//     }
//     setTrackLookupLoading(false);
//     setTrackModalOpen(false);
//   };

//   const addToCart = (
//     item: StorefrontItem,
//     variant: VariantOption | null,
//     addons: AddonOption[]
//   ) => {
//     const basePrice = variant ? Number(variant.price) : Number(item.price);
//     const addonsTotal = addons.reduce((acc, a) => acc + Number(a.price), 0);
//     const unitPrice = basePrice + addonsTotal;

//     const addonNames = addons
//       .map((a) => a.name)
//       .sort()
//       .join('+');
//     const cartKey = `${item.id}::${variant?.name ?? 'std'}::${addonNames}`;

//     setCart((prev) => {
//       const existing = prev.find((line) => line.cartKey === cartKey);
//       if (existing) {
//         return prev.map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + 1 } : line
//         );
//       }
//       return [
//         ...prev,
//         {
//           cartKey,
//           menu_item_id: item.id,
//           name: item.name,
//           is_veg: item.is_veg,
//           variant_name: variant?.name ?? null,
//           addons,
//           unit_price: unitPrice,
//           quantity: 1,
//         },
//       ];
//     });
//   };

//   const handleItemAddClick = (item: StorefrontItem) => {
//     if ((item.variants && item.variants.length > 0) || (item.addons && item.addons.length > 0)) {
//       setCustomizingItem(item);
//       setSelectedVariantIdx(0);
//       setSelectedAddonIndices([]);
//     } else {
//       addToCart(item, null, []);
//     }
//   };

//   const updateLineQuantity = (cartKey: string, delta: number) => {
//     setCart((prev) =>
//       prev
//         .map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + delta } : line
//         )
//         .filter((line) => line.quantity > 0)
//     );
//   };

//   const maxRadiusKm = useMemo(() => {
//     if (zones.length > 0) {
//       return Math.max(...zones.map((z) => Number(z.radius_km) || 0));
//     }
//     return Number(settings?.max_delivery_radius_km ?? 8);
//   }, [zones, settings?.max_delivery_radius_km]);

//   const deliveryDistanceKm = useMemo(() => {
//     if (
//       orderType !== 'delivery' ||
//       outlet?.latitude === null ||
//       outlet?.latitude === undefined ||
//       outlet?.longitude === null ||
//       outlet?.longitude === undefined ||
//       customerLat === null ||
//       customerLng === null
//     ) {
//       return null;
//     }
//     return calculateHaversineKm(
//       Number(outlet.latitude),
//       Number(outlet.longitude),
//       customerLat,
//       customerLng
//     );
//   }, [orderType, outlet?.latitude, outlet?.longitude, customerLat, customerLng]);

//   const isOutOfDeliveryRadius =
//     orderType === 'delivery' &&
//     deliveryDistanceKm !== null &&
//     deliveryDistanceKm > maxRadiusKm;

//   const matchingDeliveryZone = useMemo(() => {
//     if (orderType !== 'delivery' || zones.length === 0) return null;
//     if (deliveryDistanceKm === null) return zones[0];
//     return zones.find((z) => Number(z.radius_km) >= deliveryDistanceKm) ?? null;
//   }, [orderType, zones, deliveryDistanceKm]);

//   const handleCaptureCustomerGps = () => {
//     setGpsError(null);
//     if (!navigator.geolocation) {
//       setGpsError('Geolocation is not supported by this browser.');
//       return;
//     }
//     setLocatingGps(true);
//     navigator.geolocation.getCurrentPosition(
//       (pos) => {
//         setCustomerLat(Number(pos.coords.latitude.toFixed(6)));
//         setCustomerLng(Number(pos.coords.longitude.toFixed(6)));
//         setLocatingGps(false);
//       },
//       (err) => {
//         setGpsError(`Location access denied: ${err.message}`);
//         setLocatingGps(false);
//       },
//       { enableHighAccuracy: true, timeout: 10000 }
//     );
//   };

//   const handleApplyCoupon = async () => {
//     if (!org?.id || !couponInput.trim()) return;
//     setCouponMsg(null);

//     const cleanCode = couponInput.trim().toUpperCase();
//     const { data, error } = await supabase
//       .from('coupons')
//       .select('*')
//       .eq('organization_id', org.id)
//       .eq('code', cleanCode)
//       .eq('is_active', true)
//       .maybeSingle();

//     if (error || !data) {
//       setAppliedCoupon(null);
//       setCouponMsg('Invalid or expired promo code.');
//       return;
//     }

//     if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has expired.');
//       return;
//     }

//     if (data.usage_limit !== null && data.used_count >= data.usage_limit) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has reached its redemption limit.');
//       return;
//     }

//     if (subtotal < Number(data.min_order_amount || 0)) {
//       setAppliedCoupon(null);
//       setCouponMsg(`Minimum order of ₹${data.min_order_amount} required for ${cleanCode}.`);
//       return;
//     }

//     setAppliedCoupon({
//       code: data.code,
//       discount_type: data.discount_type,
//       discount_value: Number(data.discount_value),
//       min_order_amount: Number(data.min_order_amount || 0),
//       max_discount_amount:
//         data.max_discount_amount !== null ? Number(data.max_discount_amount) : null,
//     });
//     setCouponMsg(`Promo ${data.code} applied!`);
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
//     [cart]
//   );

//   const couponDiscount = useMemo(() => {
//     if (!appliedCoupon || subtotal < appliedCoupon.min_order_amount) return 0;
//     if (appliedCoupon.discount_type === 'flat') {
//       return Math.min(subtotal, appliedCoupon.discount_value);
//     }
//     const rawPct = Math.round(((subtotal * appliedCoupon.discount_value) / 100) * 100) / 100;
//     return appliedCoupon.max_discount_amount
//       ? Math.min(rawPct, appliedCoupon.max_discount_amount)
//       : rawPct;
//   }, [appliedCoupon, subtotal]);

//   const maxWalletRedeemPct = Number(loyalty?.max_wallet_redeem_pct ?? 20);
//   const maxWalletUsable = useMemo(() => {
//     if (!useWalletBalance || customerWalletBalance <= 0) return 0;
//     const capByPct =
//       Math.round(((Math.max(0, subtotal - couponDiscount) * maxWalletRedeemPct) / 100) * 100) /
//       100;
//     return Math.min(customerWalletBalance, capByPct);
//   }, [useWalletBalance, customerWalletBalance, subtotal, couponDiscount, maxWalletRedeemPct]);

//   const deliveryFee = useMemo(() => {
//     if (orderType !== 'delivery' || !matchingDeliveryZone) return 0;
//     if (
//       matchingDeliveryZone.free_delivery_above !== null &&
//       subtotal >= Number(matchingDeliveryZone.free_delivery_above)
//     ) {
//       return 0;
//     }
//     return Number(matchingDeliveryZone.delivery_fee || 0);
//   }, [orderType, matchingDeliveryZone, subtotal]);

//   const taxPct = Number(settings?.tax_percent ?? 0);
//   const taxAmount = useMemo(() => {
//     const taxable = Math.max(0, subtotal - couponDiscount - maxWalletUsable);
//     return Math.round(((taxable * taxPct) / 100) * 100) / 100;
//   }, [subtotal, couponDiscount, maxWalletUsable, taxPct]);

//   const grandTotal = Math.max(
//     0,
//     subtotal - couponDiscount - maxWalletUsable + deliveryFee + taxAmount
//   );

//   const minOrderRequired =
//     orderType === 'delivery' && matchingDeliveryZone
//       ? Number(matchingDeliveryZone.min_order_amount || 0)
//       : 0;
//   const belowMinOrder = orderType === 'delivery' && subtotal < minOrderRequired;

//   const handlePlaceOrder = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!org || !outlet || cart.length === 0) return;

//     if (isOutOfDeliveryRadius) {
//       setCheckoutError(
//         `Your location is ${deliveryDistanceKm} km away, outside our ${maxRadiusKm} km delivery radius.`
//       );
//       return;
//     }

//     if (belowMinOrder) {
//       setCheckoutError(`Minimum order for delivery is ₹${minOrderRequired}.`);
//       return;
//     }

//     setSubmittingOrder(true);
//     setCheckoutError(null);

//     const itemsPayload = cart.map((line) => ({
//       menu_item_id: line.menu_item_id,
//       name: line.name,
//       variant_name: line.variant_name,
//       addons: line.addons,
//       unit_price: line.unit_price,
//       quantity: line.quantity,
//     }));

//     const { data, error } = await supabase.rpc('submit_public_storefront_order', {
//       p_organization_id: org.id,
//       p_outlet_id: outlet.id,
//       p_order_type: orderType,
//       p_customer_name: customerName.trim(),
//       p_customer_phone: customerPhone.trim(),
//       p_delivery_address: orderType === 'delivery' ? deliveryAddress.trim() : null,
//       p_delivery_lat: orderType === 'delivery' ? customerLat : null,
//       p_delivery_lng: orderType === 'delivery' ? customerLng : null,
//       p_delivery_distance_km: orderType === 'delivery' ? deliveryDistanceKm : null,
//       p_table_number: orderType === 'dine_in' ? tableNumber.trim() : null,
//       p_coupon_code: appliedCoupon?.code ?? null,
//       p_wallet_redeem_requested: maxWalletUsable,
//       p_ref_code: capturedRefCode,
//       p_payment_method: paymentMethod,
//       p_source_channel: sourceParam || (tableParam ? 'qr_table' : 'direct_link'),
//       p_items: itemsPayload,
//     });

//     if (error) {
//       setCheckoutError(error.message);
//       setSubmittingOrder(false);
//       return;
//     }

//     const result = data as {
//       order_id: string;
//       order_number: string;
//       total_amount: number;
//       referral_code: string;
//       wallet_balance: number;
//     };

//     const newSummary: PlacedOrderSummary = {
//       order_id: result.order_id,
//       order_number: result.order_number,
//       total_amount: result.total_amount,
//       referral_code: result.referral_code,
//       wallet_balance: result.wallet_balance,
//       status: 'pending',
//       estimated_minutes: 35,
//       assigned_rider_name: null,
//     };

//     setPlacedOrder(newSummary);
//     setTrackingMinimized(false);
//     saveActiveOrderLocally(outlet.id, newSummary);
//     setCart([]);
//     setCartOpen(false);
//     setSubmittingOrder(false);
//   };

//   if (loading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Loading Restaurant Menu...
//       </div>
//     );
//   }

//   if (notFound || !org || !outlet) {
//     return (
//       <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
//         <Store className="h-12 w-12 text-slate-300" />
//         <h1 className="mt-3 text-xl font-bold text-slate-900">Storefront Not Found</h1>
//         <p className="mt-1 text-sm text-slate-500">
//           Please check the restaurant QR code or ordering URL and try again.
//         </p>
//       </div>
//     );
//   }

//   const isPausedByTimer = Boolean(
//     outlet.paused_until && new Date(outlet.paused_until).getTime() > Date.now()
//   );
//   const operatingStatus = evaluateOperatingStatus(settings?.operating_hours);

//   const isAcceptingOrders =
//     Boolean(outlet.is_accepting_orders) &&
//     !isPausedByTimer &&
//     !planEval.isExpiredOrSuspended &&
//     operatingStatus.isOpenNow;

//   const filteredMenu = items.filter((item) => {
//     if (vegOnly && !item.is_veg) return false;
//     if (selectedCatId !== 'all' && item.category_id !== selectedCatId) return false;
//     if (!searchQuery.trim()) return true;
//     const q = searchQuery.toLowerCase();
//     return (
//       item.name.toLowerCase().includes(q) ||
//       (item.description ?? '').toLowerCase().includes(q)
//     );
//   });

//   const originUrl =
//     typeof window !== 'undefined' ? window.location.origin : 'https://h2hv1.vercel.app';
//   const customerOwnShareLink = placedOrder?.referral_code
//     ? `${originUrl}/r/${outlet.slug}?ref=${placedOrder.referral_code}`
//     : '';
//   const whatsappShareText = `Order directly from ${org.brand_name} using my VIP link & get exclusive rewards! 🍽️👉 ${customerOwnShareLink}`;
//   const whatsappShareHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappShareText)}`;

//   const isOrderActiveForCall =
//     placedOrder && !['completed', 'cancelled'].includes(placedOrder.status);

//   return (
//     <div className="min-h-screen bg-slate-50 pb-28 text-slate-900">
//       {capturedRefCode && (
//         <div className="bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white">
//           <span className="inline-flex items-center gap-1.5">
//             <Gift className="h-3.5 w-3.5" />
//             VIP Invite Code <strong>{capturedRefCode}</strong> applied! Order directly from{' '}
//             {org.brand_name} to unlock rewards.
//           </span>
//         </div>
//       )}

//       <header className="border-b border-slate-200 bg-white">
//         {/* Cover Banner Image */}
//         <div className="relative z-0 h-44 w-full overflow-hidden bg-slate-900 sm:h-56">
//           {outlet.cover_url ? (
//             <img
//               src={outlet.cover_url}
//               alt={org.brand_name}
//               className="h-full w-full object-cover opacity-90"
//             />
//           ) : (
//             <div className="flex h-full w-full items-center justify-center bg-gradient-to-r from-orange-600 to-amber-600 text-white/20">
//               <Utensils className="h-16 w-16" />
//             </div>
//           )}

//           {/* Top-Right Action Pills: Track Order + My Wallet & Refer */}
//           <div className="absolute right-4 top-4 z-20 flex flex-wrap items-center gap-2">
//             <button
//               type="button"
//               onClick={() => {
//                 if (placedOrder && trackingMinimized) {
//                   setTrackingMinimized(false);
//                 } else {
//                   setTrackLookupError(null);
//                   setTrackModalOpen(true);
//                 }
//               }}
//               className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 px-3.5 py-2 text-xs font-extrabold text-white shadow-md backdrop-blur-xs hover:bg-slate-900"
//             >
//               <PackageSearch className="h-3.5 w-3.5 text-emerald-400" />
//               {isOrderActiveForCall
//                 ? `Live Order (${placedOrder.order_number})`
//                 : 'Track Order'}
//             </button>

//             <button
//               type="button"
//               onClick={() => setWalletModalOpen(true)}
//               className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-md backdrop-blur-xs hover:bg-white"
//             >
//               <Wallet className="h-3.5 w-3.5 text-orange-600" />
//               My Wallet &amp; Refer
//             </button>
//           </div>
//         </div>

//         {/* Overlapping Logo & Brand Info */}
//         <div className="relative z-10 mx-auto max-w-3xl px-4 pb-5">
//           <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
//             <div className="flex items-end gap-3.5">
//               {org.logo_url ? (
//                 <img
//                   src={org.logo_url}
//                   alt={org.brand_name}
//                   className="h-24 w-24 shrink-0 rounded-2xl border-4 border-white bg-white object-cover shadow-lg"
//                 />
//               ) : (
//                 <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border-4 border-white bg-orange-600 text-2xl font-extrabold text-white shadow-lg">
//                   {org.brand_name.slice(0, 2).toUpperCase()}
//                 </div>
//               )}

//               <div className="pb-1">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
//                     {org.brand_name}
//                   </h1>
//                   {outlet.is_pure_veg && (
//                     <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold text-green-800">
//                       <Leaf className="h-3 w-3" />
//                       100% Pure Veg
//                     </span>
//                   )}
//                 </div>
//                 <p className="text-xs font-medium text-slate-500">
//                   {outlet.name}
//                   {outlet.city ? ` • ${outlet.city}` : ''}
//                   {outlet.description ? ` — ${outlet.description}` : ''}
//                 </p>
//               </div>
//             </div>

//             <div className="text-right">
//               {isAcceptingOrders ? (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
//                   <span className="h-2 w-2 rounded-full bg-emerald-500" />
//                   {operatingStatus.statusLabel}
//                 </span>
//               ) : (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
//                   <Clock className="h-3.5 w-3.5" />
//                   {!outlet.is_accepting_orders || isPausedByTimer
//                     ? 'Temporarily Paused'
//                     : operatingStatus.statusLabel}
//                 </span>
//               )}
//               <div className="mt-1 text-[11px] font-medium text-slate-500">
//                 {operatingStatus.scheduleSummary}
//               </div>
//             </div>
//           </div>

//           {tableParam && (
//             <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800">
//               <Utensils className="h-3.5 w-3.5" />
//               Ordering for Table #{tableParam}
//             </div>
//           )}
//         </div>
//       </header>

//       <main className="mx-auto max-w-3xl space-y-6 px-4 pt-5">
//         {/* Minimized Live Order Pill (keeps call listener active even when collapsed) */}
//         {placedOrder && trackingMinimized && (
//           <div className="flex items-center justify-between rounded-2xl border border-emerald-400 bg-emerald-50 px-4 py-3 text-xs shadow-2xs">
//             <div className="flex items-center gap-2 font-bold text-emerald-950">
//               <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-600" />
//               <span>
//                 Order {placedOrder.order_number}:{' '}
//                 <strong className="uppercase">{placedOrder.status.replace(/_/g, ' ')}</strong>
//                 {isOrderActiveForCall ? ` (~${placedOrder.estimated_minutes} mins)` : ''}
//               </span>
//             </div>
//             <div className="flex items-center gap-2">
//               {isOrderActiveForCall && (
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setCustomerIncomingOffer(null);
//                     setCustomerCallOutgoing(true);
//                     setCustomerCallOpen(true);
//                   }}
//                   className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white"
//                 >
//                   <PhoneCall className="h-3 w-3" />
//                   Call
//                 </button>
//               )}
//               <button
//                 type="button"
//                 onClick={() => setTrackingMinimized(false)}
//                 className="font-bold text-emerald-800 underline"
//               >
//                 Expand
//               </button>
//             </div>
//           </div>
//         )}

//         {/* Expanded Live Order Tracking Card */}
//         {placedOrder && !trackingMinimized && (
//           <div className="space-y-4 rounded-3xl border-2 border-emerald-500 bg-white p-6 shadow-md">
//             <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
//               <div className="flex items-center gap-2.5">
//                 <CheckCircle2 className="h-7 w-7 text-emerald-600" />
//                 <div>
//                   <div className="text-xs font-bold uppercase text-emerald-700">
//                     Order Confirmed • {placedOrder.order_number}
//                   </div>
//                   <h2 className="text-lg font-extrabold text-slate-900">
//                     Status:{' '}
//                     <span className="uppercase text-orange-600">
//                       {placedOrder.status.replace(/_/g, ' ')}
//                     </span>
//                   </h2>
//                   {isOrderActiveForCall && (
//                     <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-slate-600">
//                       <Clock className="h-3.5 w-3.5 text-orange-600" />
//                       Approx. Time: ~{placedOrder.estimated_minutes} mins
//                     </div>
//                   )}
//                 </div>
//               </div>

//               <div className="flex items-start gap-3">
//                 <div className="text-right">
//                   <div className="text-xs text-slate-500">Total Payable</div>
//                   <div className="text-xl font-extrabold text-slate-900">
//                     ₹{Number(placedOrder.total_amount).toFixed(2)}
//                   </div>
//                 </div>
//                 <button
//                   type="button"
//                   onClick={() => setTrackingMinimized(true)}
//                   title="Minimize (keeps call receiver active)"
//                   className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
//                 >
//                   <X className="h-4 w-4" />
//                 </button>
//               </div>
//             </div>

//             {/* Messenger-Style In-App Call Strip */}
//             {isOrderActiveForCall && (
//               <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                 <div className="flex items-center gap-2.5">
//                   <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
//                     <Bike className="h-5 w-5" />
//                   </div>
//                   <div>
//                     <div className="text-xs font-extrabold text-slate-900">
//                       {placedOrder.assigned_rider_name
//                         ? `Delivery Rider: ${placedOrder.assigned_rider_name}`
//                         : `${org.brand_name} Kitchen & Dispatch`}
//                     </div>
//                     <div className="text-[11px] text-slate-500">
//                       Private in-app voice call • Active until delivery
//                     </div>
//                   </div>
//                 </div>

//                 <button
//                   type="button"
//                   onClick={() => {
//                     setCustomerIncomingOffer(null);
//                     setCustomerCallOutgoing(true);
//                     setCustomerCallOpen(true);
//                   }}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
//                 >
//                   <PhoneCall className="h-3.5 w-3.5" />
//                   {placedOrder.assigned_rider_name ? 'Call Delivery Rider' : 'In-App Call Kitchen'}
//                 </button>
//               </div>
//             )}

//             {/* Personal Affiliate Share Box */}
//             {placedOrder.referral_code && (
//               <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4">
//                 <div className="text-xs font-extrabold text-orange-950">
//                   🎁 Share your personal link — earn wallet cash every time your friends order from{' '}
//                   {org.brand_name}!
//                 </div>
//                 <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">
//                   {customerOwnShareLink}
//                 </div>
//                 <div className="mt-3 grid grid-cols-2 gap-2">
//                   <button
//                     type="button"
//                     onClick={async () => {
//                       await navigator.clipboard.writeText(customerOwnShareLink);
//                       setCopiedOrderRef(true);
//                       setTimeout(() => setCopiedOrderRef(false), 2500);
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                   >
//                     {copiedOrderRef ? (
//                       <>
//                         <Check className="h-3.5 w-3.5 text-emerald-600" />
//                         Copied!
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3.5 w-3.5" />
//                         Copy My Link
//                       </>
//                     )}
//                   </button>
//                   <a
//                     href={whatsappShareHref}
//                     target="_blank"
//                     rel="noopener noreferrer"
//                     onClick={async () => {
//                       try {
//                         await navigator.clipboard.writeText(customerOwnShareLink);
//                       } catch {
//                         // Ignore clipboard fallback
//                       }
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
//                   >
//                     <Share2 className="h-3.5 w-3.5" />
//                     Share on WhatsApp
//                   </a>
//                 </div>
//               </div>
//             )}
//           </div>
//         )}

//         {/* Search & Veg Filter */}
//         <div className="flex flex-wrap items-center gap-2.5">
//           <div className="relative min-w-[200px] flex-1">
//             <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
//             <input
//               type="text"
//               value={searchQuery}
//               onChange={(e) => setSearchQuery(e.target.value)}
//               placeholder="Search dishes, biryani, thali..."
//               className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm shadow-2xs focus:border-orange-500 focus:outline-none"
//             />
//           </div>
//           {!outlet.is_pure_veg && (
//             <button
//               type="button"
//               onClick={() => setVegOnly((v) => !v)}
//               className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
//                 vegOnly
//                   ? 'border-green-600 bg-green-600 text-white'
//                   : 'border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               <Leaf className="h-3.5 w-3.5" />
//               Veg Only
//             </button>
//           )}
//         </div>

//         {/* Category Pills */}
//         <div className="flex gap-2 overflow-x-auto pb-1">
//           <button
//             type="button"
//             onClick={() => setSelectedCatId('all')}
//             className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//               selectedCatId === 'all'
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700'
//             }`}
//           >
//             All ({items.length})
//           </button>
//           {categories.map((cat) => (
//             <button
//               key={cat.id}
//               type="button"
//               onClick={() => setSelectedCatId(cat.id)}
//               className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//                 selectedCatId === cat.id
//                   ? 'bg-orange-600 text-white'
//                   : 'border border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               {cat.name}
//             </button>
//           ))}
//         </div>

//         {/* Menu Dish List */}
//         <div className="space-y-3">
//           {filteredMenu.map((item) => {
//             const totalQtyInCart = cart
//               .filter((c) => c.menu_item_id === item.id)
//               .reduce((sum, c) => sum + c.quantity, 0);

//             return (
//               <div
//                 key={item.id}
//                 className={`flex items-start justify-between gap-4 rounded-2xl border bg-white p-4 shadow-2xs ${
//                   item.is_available ? 'border-slate-200' : 'border-slate-200 opacity-60'
//                 }`}
//               >
//                 <div className="flex-1">
//                   <div className="flex items-center gap-2">
//                     <span
//                       className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
//                         item.is_veg ? 'border-green-600' : 'border-red-600'
//                       }`}
//                     >
//                       <span
//                         className={`h-2 w-2 rounded-full ${
//                           item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                         }`}
//                       />
//                     </span>
//                     <h3 className="font-bold text-slate-900">{item.name}</h3>
//                   </div>

//                   <div className="mt-1 text-sm font-extrabold text-slate-900">
//                     ₹{Number(item.price).toFixed(0)}
//                     {item.variants?.length > 0 && (
//                       <span className="ml-2 text-xs font-medium text-slate-500">
//                         ({item.variants.map((v) => v.name).join(' / ')})
//                       </span>
//                     )}
//                   </div>

//                   {item.description && (
//                     <p className="mt-1 text-xs leading-relaxed text-slate-500">
//                       {item.description}
//                     </p>
//                   )}
//                 </div>

//                 <div className="flex flex-col items-center gap-2">
//                   {item.image_url && (
//                     <img
//                       src={item.image_url}
//                       alt={item.name}
//                       className="h-20 w-24 rounded-xl border border-slate-100 object-cover"
//                     />
//                   )}

//                   {!item.is_available ? (
//                     <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
//                       Sold Out
//                     </span>
//                   ) : (
//                     <button
//                       type="button"
//                       disabled={!isAcceptingOrders}
//                       onClick={() => handleItemAddClick(item)}
//                       className="inline-flex items-center gap-1 rounded-xl border border-orange-600 bg-orange-50 px-4 py-1.5 text-xs font-extrabold text-orange-700 hover:bg-orange-600 hover:text-white disabled:opacity-50"
//                     >
//                       <Plus className="h-3.5 w-3.5" />
//                       {totalQtyInCart > 0 ? `Add (${totalQtyInCart})` : 'ADD'}
//                     </button>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>

//         <footer className="border-t border-slate-200 pt-6 text-center text-xs leading-relaxed text-slate-500">
//           Powered by <strong>MenuOrbit Software</strong>. Food preparation, quality, quantity, and
//           delivery are fulfilled directly by <strong>{org.brand_name}</strong>.
//         </footer>
//       </main>

//       {cart.length > 0 && isAcceptingOrders && (
//         <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
//           <button
//             type="button"
//             onClick={() => setCartOpen(true)}
//             className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-white shadow-xl hover:bg-orange-700"
//           >
//             <div className="flex items-center gap-3">
//               <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 font-extrabold">
//                 {cart.reduce((sum, l) => sum + l.quantity, 0)}
//               </div>
//               <div className="text-left">
//                 <div className="text-xs font-semibold opacity-90">
//                   {cart.length} item(s) selected
//                 </div>
//                 <div className="text-base font-extrabold">₹{subtotal.toFixed(0)} + taxes/fees</div>
//               </div>
//             </div>
//             <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
//               View Cart &amp; Checkout
//               <ShoppingBag className="h-4 w-4" />
//             </div>
//           </button>
//         </div>
//       )}

//       {/* Track Order Recovery Modal */}
//       {trackModalOpen && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
//           <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-base font-extrabold text-slate-900">Track Live Order</h3>
//               <button
//                 type="button"
//                 onClick={() => setTrackModalOpen(false)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>
//             <form onSubmit={handleLookupExistingOrder} className="mt-4 space-y-3">
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Enter 10-Digit Mobile or Order Number (e.g., H2H-XXXXXX)
//                 </label>
//                 <input
//                   type="text"
//                   required
//                   value={trackLookupInput}
//                   onChange={(e) => setTrackLookupInput(e.target.value)}
//                   placeholder="98XXXXXXXX or H2H-805C77"
//                   className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-orange-500 focus:outline-none"
//                 />
//               </div>
//               {trackLookupError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
//                   {trackLookupError}
//                 </div>
//               )}
//               <button
//                 type="submit"
//                 disabled={trackLookupLoading}
//                 className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700"
//               >
//                 {trackLookupLoading ? 'Finding Order...' : 'Load Live Status & Call'}
//               </button>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* Variant & Add-On Modal */}
//       {customizingItem && (
//         <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
//           <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-lg font-extrabold text-slate-900">{customizingItem.name}</h3>
//               <button
//                 type="button"
//                 onClick={() => setCustomizingItem(null)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <div className="mt-4 space-y-4">
//               {customizingItem.variants.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Select Portion</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.variants.map((v, idx) => (
//                       <label
//                         key={idx}
//                         className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-sm font-semibold ${
//                           selectedVariantIdx === idx
//                             ? 'border-orange-600 bg-orange-50'
//                             : 'border-slate-200'
//                         }`}
//                       >
//                         <div className="flex items-center gap-2">
//                           <input
//                             type="radio"
//                             name="variant"
//                             checked={selectedVariantIdx === idx}
//                             onChange={() => setSelectedVariantIdx(idx)}
//                             className="accent-orange-600"
//                           />
//                           <span>{v.name}</span>
//                         </div>
//                         <span>₹{v.price}</span>
//                       </label>
//                     ))}
//                   </div>
//                 </div>
//               )}

//               {customizingItem.addons.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Extra Add-ons</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.addons.map((a, idx) => {
//                       const checked = selectedAddonIndices.includes(idx);
//                       return (
//                         <label
//                           key={idx}
//                           className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"
//                         >
//                           <div className="flex items-center gap-2">
//                             <input
//                               type="checkbox"
//                               checked={checked}
//                               onChange={(e) => {
//                                 if (e.target.checked) {
//                                   setSelectedAddonIndices((prev) => [...prev, idx]);
//                                 } else {
//                                   setSelectedAddonIndices((prev) =>
//                                     prev.filter((i) => i !== idx)
//                                   );
//                                 }
//                               }}
//                               className="accent-orange-600"
//                             />
//                             <span>{a.name}</span>
//                           </div>
//                           <span className="font-semibold">+₹{a.price}</span>
//                         </label>
//                       );
//                     })}
//                   </div>
//                 </div>
//               )}

//               <button
//                 type="button"
//                 onClick={() => {
//                   const chosenVar =
//                     customizingItem.variants.length > 0
//                       ? customizingItem.variants[selectedVariantIdx] ?? null
//                       : null;
//                   const chosenAddons = selectedAddonIndices
//                     .map((i) => customizingItem.addons[i])
//                     .filter(Boolean);
//                   addToCart(customizingItem, chosenVar, chosenAddons);
//                   setCustomizingItem(null);
//                 }}
//                 className="w-full rounded-2xl bg-orange-600 py-3 text-sm font-extrabold text-white hover:bg-orange-700"
//               >
//                 Add Item to Cart
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* Checkout Drawer */}
//       {cartOpen && (
//         <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60">
//           <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
//               <h3 className="text-lg font-extrabold text-slate-900">Your Order &amp; Checkout</h3>
//               <button
//                 type="button"
//                 onClick={() => setCartOpen(false)}
//                 className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handlePlaceOrder} className="flex-1 space-y-5 overflow-y-auto p-5">
//               <div className="space-y-2.5">
//                 {cart.map((line) => (
//                   <div
//                     key={line.cartKey}
//                     className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
//                   >
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {line.name} {line.variant_name ? `(${line.variant_name})` : ''}
//                       </div>
//                       {line.addons.length > 0 && (
//                         <div className="text-[11px] text-slate-500">
//                           + {line.addons.map((a) => a.name).join(', ')}
//                         </div>
//                       )}
//                       <div className="mt-0.5 font-semibold text-slate-700">
//                         ₹{(line.unit_price * line.quantity).toFixed(0)}
//                       </div>
//                     </div>

//                     <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, -1)}
//                         className="p-0.5 text-slate-700"
//                       >
//                         <Minus className="h-3.5 w-3.5" />
//                       </button>
//                       <span className="font-extrabold">{line.quantity}</span>
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, 1)}
//                         className="p-0.5 text-orange-600"
//                       >
//                         <Plus className="h-3.5 w-3.5" />
//                       </button>
//                     </div>
//                   </div>
//                 ))}
//               </div>

//               <div>
//                 <label className="block text-xs font-bold uppercase text-slate-500">
//                   Order Type
//                 </label>
//                 <div className="mt-2 grid grid-cols-3 gap-2">
//                   {allowedOrderTypes.includes('delivery') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('delivery')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'delivery'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Truck className="h-3.5 w-3.5" />
//                       Delivery
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('takeaway') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('takeaway')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'takeaway'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <ShoppingBag className="h-3.5 w-3.5" />
//                       Takeaway
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('dine_in') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('dine_in')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'dine_in'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Utensils className="h-3.5 w-3.5" />
//                       Dine-In
//                     </button>
//                   )}
//                 </div>
//               </div>

//               <div className="grid gap-3 sm:grid-cols-2">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Your Name *</label>
//                   <input
//                     type="text"
//                     required
//                     value={customerName}
//                     onChange={(e) => setCustomerName(e.target.value)}
//                     placeholder="Full Name"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     10-Digit Mobile *
//                   </label>
//                   <input
//                     type="tel"
//                     required
//                     maxLength={10}
//                     value={customerPhone}
//                     onChange={(e) => {
//                       const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
//                       setCustomerPhone(digits);
//                       if (digits.length === 10) {
//                         checkCustomerWalletByPhone(digits);
//                       }
//                     }}
//                     placeholder="98XXXXXXXX"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
//                   />
//                 </div>
//               </div>

//               {orderType === 'dine_in' && (
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     Table Number *
//                   </label>
//                   <input
//                     type="text"
//                     required
//                     value={tableNumber}
//                     onChange={(e) => setTableNumber(e.target.value)}
//                     placeholder="e.g., 4"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
//                   />
//                 </div>
//               )}

//               {orderType === 'delivery' && (
//                 <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                   <div className="flex items-center justify-between">
//                     <span className="text-xs font-bold text-slate-800">
//                       Delivery Location &amp; Distance Check (Max {maxRadiusKm} km)
//                     </span>
//                     <button
//                       type="button"
//                       onClick={handleCaptureCustomerGps}
//                       disabled={locatingGps}
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white"
//                     >
//                       <Navigation className="h-3 w-3 text-orange-400" />
//                       {locatingGps ? 'Locating...' : 'Verify My GPS'}
//                     </button>
//                   </div>

//                   {deliveryDistanceKm !== null && (
//                     <div
//                       className={`rounded-xl px-3 py-2 text-xs font-semibold ${
//                         isOutOfDeliveryRadius
//                           ? 'border border-red-300 bg-red-50 text-red-800'
//                           : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
//                       }`}
//                     >
//                       <div className="flex items-center gap-1.5">
//                         <MapPin className="h-4 w-4 shrink-0" />
//                         <span>
//                           Distance from kitchen: <strong>{deliveryDistanceKm} km</strong> (Limit:{' '}
//                           {maxRadiusKm} km)
//                         </span>
//                       </div>

//                       {isOutOfDeliveryRadius && (
//                         <div className="mt-2">
//                           <p className="text-[11px]">
//                             Sorry, your location is outside our {maxRadiusKm} km delivery radius.
//                           </p>
//                           <button
//                             type="button"
//                             onClick={() => setOrderType('takeaway')}
//                             className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
//                           >
//                             Switch to Takeaway / Pickup
//                           </button>
//                         </div>
//                       )}
//                     </div>
//                   )}

//                   {gpsError && <div className="text-xs text-red-600">{gpsError}</div>}

//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       Complete Delivery Address *
//                     </label>
//                     <textarea
//                       required
//                       rows={2}
//                       value={deliveryAddress}
//                       onChange={(e) => setDeliveryAddress(e.target.value)}
//                       placeholder="Flat/House No., Building, Landmark, Area..."
//                       className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
//                     />
//                   </div>
//                 </div>
//               )}

//               <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5">
//                 <div className="flex items-center gap-2">
//                   <Ticket className="h-4 w-4 text-orange-600" />
//                   <span className="text-xs font-bold text-slate-800">Apply Promo Code</span>
//                 </div>
//                 <div className="flex gap-2">
//                   <input
//                     type="text"
//                     value={couponInput}
//                     onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
//                     placeholder="Enter coupon code"
//                     className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-bold uppercase"
//                   />
//                   <button
//                     type="button"
//                     onClick={handleApplyCoupon}
//                     className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
//                   >
//                     Apply
//                   </button>
//                 </div>
//                 {couponMsg && (
//                   <div
//                     className={`text-xs font-semibold ${
//                       appliedCoupon ? 'text-emerald-700' : 'text-red-600'
//                     }`}
//                   >
//                     {couponMsg}
//                   </div>
//                 )}
//               </div>

//               {customerWalletBalance > 0 && (
//                 <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs">
//                   <div>
//                     <div className="font-extrabold text-orange-950">
//                       Use {org.brand_name} Wallet (₹{customerWalletBalance.toFixed(0)} available)
//                     </div>
//                     <div className="text-[11px] text-orange-800">
//                       Redeem up to {maxWalletRedeemPct}% of order value on this checkout
//                     </div>
//                   </div>
//                   <input
//                     type="checkbox"
//                     checked={useWalletBalance}
//                     onChange={(e) => setUseWalletBalance(e.target.checked)}
//                     className="h-4 w-4 accent-orange-600"
//                   />
//                 </label>
//               )}

//               <div className="grid grid-cols-2 gap-2">
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('cod')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'cod'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   Pay on Delivery / Counter
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('online')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'online'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   UPI / Online Payment
//                 </button>
//               </div>

//               <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-xs">
//                 <div className="flex justify-between text-slate-600">
//                   <span>Item Subtotal</span>
//                   <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
//                 </div>
//                 {couponDiscount > 0 && (
//                   <div className="flex justify-between text-emerald-700">
//                     <span>Promo Discount ({appliedCoupon?.code})</span>
//                     <span className="font-bold">-₹{couponDiscount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {maxWalletUsable > 0 && (
//                   <div className="flex justify-between text-orange-700">
//                     <span>Wallet Cash Redeemed</span>
//                     <span className="font-bold">-₹{maxWalletUsable.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {orderType === 'delivery' && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>Delivery Fee</span>
//                     <span className="font-semibold">
//                       {deliveryFee === 0 ? 'FREE' : `₹${deliveryFee.toFixed(2)}`}
//                     </span>
//                   </div>
//                 )}
//                 {taxAmount > 0 && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>GST / Taxes ({taxPct}%)</span>
//                     <span className="font-semibold">₹{taxAmount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
//                   <span>Grand Total</span>
//                   <span>₹{grandTotal.toFixed(2)}</span>
//                 </div>
//               </div>

//               {belowMinOrder && (
//                 <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
//                   <AlertTriangle className="h-4 w-4 shrink-0" />
//                   Add ₹{(minOrderRequired - subtotal).toFixed(0)} more to reach the ₹
//                   {minOrderRequired} minimum delivery order.
//                 </div>
//               )}

//               {checkoutError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
//                   {checkoutError}
//                 </div>
//               )}

//               <button
//                 type="submit"
//                 disabled={submittingOrder || isOutOfDeliveryRadius || belowMinOrder}
//                 className="w-full rounded-2xl bg-orange-600 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-orange-700 disabled:opacity-50"
//               >
//                 {submittingOrder
//                   ? 'Placing Direct Order...'
//                   : `Place Order • ₹${grandTotal.toFixed(2)}`}
//               </button>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* Customer Messenger-Style In-App Voice Call Modal */}
//       {placedOrder && (
//         <InAppVoiceCallModal
//           isOpen={customerCallOpen}
//           onClose={() => {
//             setCustomerCallOpen(false);
//             setCustomerIncomingOffer(null);
//           }}
//           orderId={placedOrder.order_id}
//           orderNumber={placedOrder.order_number}
//           orderStatus={placedOrder.status}
//           localRole="customer"
//           localDisplayName={customerName || 'Customer'}
//           remoteDisplayName={
//             placedOrder.assigned_rider_name
//               ? `Rider: ${placedOrder.assigned_rider_name}`
//               : org.brand_name
//           }
//           autoStartOutgoing={customerCallOutgoing}
//           initialIncomingOffer={customerIncomingOffer}
//         />
//       )}

//       <CustomerWalletModal
//         isOpen={walletModalOpen}
//         onClose={() => setWalletModalOpen(false)}
//         organizationId={org.id}
//         brandName={org.brand_name}
//         outletSlug={outlet.slug}
//         initialPhone={customerPhone}
//         onWalletLoaded={(w) => {
//           if (w.found) {
//             setCustomerPhone(w.phone);
//             setCustomerWalletBalance(Number(w.wallet_balance ?? 0));
//           }
//         }}
//       />
//     </div>
//   );
// };

/////////////////////////////////////
//////////////////////////////////////
// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import { useParams, useSearchParams } from 'react-router-dom';
// import {
//   Leaf,
//   MapPin,
//   Search,
//   ShoppingBag,
//   Plus,
//   Minus,
//   X,
//   Wallet,
//   Gift,
//   Navigation,
//   AlertTriangle,
//   CheckCircle2,
//   Ticket,
//   Copy,
//   Check,
//   Share2,
//   Clock,
//   Utensils,
//   Store,
//   Truck,
//   PhoneCall,
//   Bike,
// } from 'lucide-react';
// import { supabase } from '@/lib/supabase';
// import { evaluateOrganizationPlan } from '@/hooks/usePlanFeatures';
// import {
//   CustomerWalletModal,
//   type CustomerWalletHubData,
// } from '@/components/CustomerWalletModal';
// import { InAppVoiceCallModal } from '@/components/InAppVoiceCallModal';
// import type {
//   Organization,
//   Outlet,
//   OutletSettings,
//   SubscriptionPlan,
// } from '@/types/database';

// interface OperatingSessionConfig {
//   enabled: boolean;
//   open: string;
//   close: string;
// }

// interface OperatingHoursConfig {
//   morning?: OperatingSessionConfig;
//   evening?: OperatingSessionConfig;
// }

// interface StorefrontOutletSettings extends OutletSettings {
//   enable_dine_in?: boolean;
//   enable_takeaway?: boolean;
//   enable_delivery?: boolean;
//   operating_hours?: OperatingHoursConfig | null;
// }

// interface StorefrontCategory {
//   id: string;
//   name: string;
//   sort_order: number;
// }

// interface VariantOption {
//   name: string;
//   price: number;
// }

// interface AddonOption {
//   name: string;
//   price: number;
// }

// interface StorefrontItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   description: string | null;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
//   image_url: string | null;
//   variants: VariantOption[];
//   addons: AddonOption[];
// }

// interface DeliveryZoneInfo {
//   id: string;
//   zone_name: string;
//   radius_km: number;
//   min_order_amount: number;
//   delivery_fee: number;
//   free_delivery_above: number | null;
// }

// interface LoyaltyConfig {
//   is_enabled: boolean;
//   reward_type: 'percentage' | 'flat';
//   reward_value: number;
//   is_recurring: boolean;
//   max_wallet_redeem_pct: number;
// }

// interface CartLineItem {
//   cartKey: string;
//   menu_item_id: string;
//   name: string;
//   is_veg: boolean;
//   variant_name: string | null;
//   addons: AddonOption[];
//   unit_price: number;
//   quantity: number;
// }

// interface PlacedOrderSummary {
//   order_id: string;
//   order_number: string;
//   total_amount: number;
//   referral_code: string;
//   wallet_balance: number;
//   status: string;
//   estimated_minutes: number;
//   assigned_rider_name: string | null;
// }

// function parseMinutes(hhmm: string): number {
//   const [h, m] = hhmm.split(':').map((v) => Number(v) || 0);
//   return h * 60 + m;
// }

// function format12Hour(hhmm: string): string {
//   const [hRaw, mRaw] = hhmm.split(':').map((v) => Number(v) || 0);
//   const period = hRaw >= 12 ? 'PM' : 'AM';
//   const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
//   return `${h12}:${String(mRaw).padStart(2, '0')} ${period}`;
// }

// function isWithinSession(nowMinutes: number, session?: OperatingSessionConfig): boolean {
//   if (!session || !session.enabled || !session.open || !session.close) return false;
//   const openMin = parseMinutes(session.open);
//   const closeMin = parseMinutes(session.close);
//   if (closeMin >= openMin) {
//     return nowMinutes >= openMin && nowMinutes <= closeMin;
//   }
//   return nowMinutes >= openMin || nowMinutes <= closeMin;
// }

// function evaluateOperatingStatus(hours?: OperatingHoursConfig | null): {
//   isOpenNow: boolean;
//   statusLabel: string;
//   scheduleSummary: string;
// } {
//   const morning = hours?.morning ?? { enabled: true, open: '11:00', close: '15:30' };
//   const evening = hours?.evening ?? { enabled: true, open: '19:00', close: '23:00' };

//   const parts: string[] = [];
//   if (morning.enabled) {
//     parts.push(`Morning: ${format12Hour(morning.open)} – ${format12Hour(morning.close)}`);
//   }
//   if (evening.enabled) {
//     parts.push(`Evening: ${format12Hour(evening.open)} – ${format12Hour(evening.close)}`);
//   }
//   const scheduleSummary = parts.length > 0 ? parts.join('  |  ') : 'Closed Today';

//   const now = new Date();
//   const nowMinutes = now.getHours() * 60 + now.getMinutes();

//   if (isWithinSession(nowMinutes, morning)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(morning.close)}`,
//       scheduleSummary,
//     };
//   }

//   if (isWithinSession(nowMinutes, evening)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(evening.close)}`,
//       scheduleSummary,
//     };
//   }

//   const candidates: { openMin: number; label: string }[] = [];
//   if (morning.enabled) {
//     candidates.push({
//       openMin: parseMinutes(morning.open),
//       label: `Morning (${format12Hour(morning.open)})`,
//     });
//   }
//   if (evening.enabled) {
//     candidates.push({
//       openMin: parseMinutes(evening.open),
//       label: `Evening (${format12Hour(evening.open)})`,
//     });
//   }

//   const upcomingToday = candidates
//     .filter((c) => c.openMin > nowMinutes)
//     .sort((a, b) => a.openMin - b.openMin)[0];

//   if (upcomingToday) {
//     return {
//       isOpenNow: false,
//       statusLabel: `Closed Now • Opens ${upcomingToday.label}`,
//       scheduleSummary,
//     };
//   }

//   const firstTomorrow = candidates.sort((a, b) => a.openMin - b.openMin)[0];
//   return {
//     isOpenNow: false,
//     statusLabel: firstTomorrow
//       ? `Closed Now • Opens Tomorrow ${firstTomorrow.label}`
//       : 'Closed Today',
//     scheduleSummary,
//   };
// }

// function calculateHaversineKm(
//   lat1: number,
//   lon1: number,
//   lat2: number,
//   lon2: number
// ): number {
//   const toRad = (deg: number) => (deg * Math.PI) / 180;
//   const R = 6371;
//   const dLat = toRad(lat2 - lat1);
//   const dLon = toRad(lon2 - lon1);
//   const a =
//     Math.sin(dLat / 2) * Math.sin(dLat / 2) +
//     Math.cos(toRad(lat1)) *
//       Math.cos(toRad(lat2)) *
//       Math.sin(dLon / 2) *
//       Math.sin(dLon / 2);
//   const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
//   return Number((R * c).toFixed(2));
// }

// export const PublicStorefrontPage: React.FC = () => {
//   const { slug } = useParams<{ slug: string }>();
//   const [searchParams] = useSearchParams();

//   const [loading, setLoading] = useState(true);
//   const [notFound, setNotFound] = useState(false);

//   const [org, setOrg] = useState<Organization | null>(null);
//   const [outlet, setOutlet] = useState<Outlet | null>(null);
//   const [settings, setSettings] = useState<StorefrontOutletSettings | null>(null);
//   const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
//   const [categories, setCategories] = useState<StorefrontCategory[]>([]);
//   const [items, setItems] = useState<StorefrontItem[]>([]);
//   const [zones, setZones] = useState<DeliveryZoneInfo[]>([]);
//   const [loyalty, setLoyalty] = useState<LoyaltyConfig | null>(null);

//   const [selectedCatId, setSelectedCatId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');
//   const [vegOnly, setVegOnly] = useState(false);
//   const [customizingItem, setCustomizingItem] = useState<StorefrontItem | null>(null);
//   const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
//   const [selectedAddonIndices, setSelectedAddonIndices] = useState<number[]>([]);

//   const [cart, setCart] = useState<CartLineItem[]>([]);
//   const [cartOpen, setCartOpen] = useState(false);
//   const [walletModalOpen, setWalletModalOpen] = useState(false);

//   const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);

//   const tableParam = searchParams.get('table');
//   const sourceParam = searchParams.get('source');
//   const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
//     tableParam ? 'dine_in' : 'delivery'
//   );
//   const [tableNumber, setTableNumber] = useState<string>(tableParam ?? '');
//   const [customerName, setCustomerName] = useState('');
//   const [customerPhone, setCustomerPhone] = useState('');
//   const [deliveryAddress, setDeliveryAddress] = useState('');
//   const [customerLat, setCustomerLat] = useState<number | null>(null);
//   const [customerLng, setCustomerLng] = useState<number | null>(null);
//   const [locatingGps, setLocatingGps] = useState(false);
//   const [gpsError, setGpsError] = useState<string | null>(null);

//   const [couponInput, setCouponInput] = useState('');
//   const [appliedCoupon, setAppliedCoupon] = useState<{
//     code: string;
//     discount_type: 'percentage' | 'flat';
//     discount_value: number;
//     min_order_amount: number;
//     max_discount_amount: number | null;
//   } | null>(null);
//   const [couponMsg, setCouponMsg] = useState<string | null>(null);

//   const [customerWalletBalance, setCustomerWalletBalance] = useState<number>(0);
//   const [useWalletBalance, setUseWalletBalance] = useState<boolean>(false);
//   const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>('cod');

//   const [submittingOrder, setSubmittingOrder] = useState(false);
//   const [checkoutError, setCheckoutError] = useState<string | null>(null);
//   const [placedOrder, setPlacedOrder] = useState<PlacedOrderSummary | null>(null);
//   const [copiedOrderRef, setCopiedOrderRef] = useState(false);

//   // Customer In-App Voice Call Modal State (Messenger-style)
//   const [customerCallOpen, setCustomerCallOpen] = useState(false);
//   const [customerCallOutgoing, setCustomerCallOutgoing] = useState(false);
//   const [customerIncomingOffer, setCustomerIncomingOffer] =
//     useState<RTCSessionDescriptionInit | null>(null);

//   useEffect(() => {
//     let active = true;

//     const fetchStorefront = async () => {
//       if (!slug) return;
//       setLoading(true);
//       setNotFound(false);

//       const { data: outletData, error: outletErr } = await supabase
//         .from('outlets')
//         .select('*')
//         .eq('slug', slug)
//         .maybeSingle();

//       if (outletErr || !outletData) {
//         if (active) {
//           setNotFound(true);
//           setLoading(false);
//         }
//         return;
//       }

//       const typedOutlet = outletData as Outlet;

//       const [orgRes, settingsRes, catRes, itemRes, zoneRes, loyaltyRes] = await Promise.all([
//         supabase
//           .from('organizations')
//           .select('*')
//           .eq('id', typedOutlet.organization_id)
//           .single(),
//         supabase
//           .from('outlet_settings')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .maybeSingle(),
//         supabase
//           .from('menu_categories')
//           .select('id, name, sort_order')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('sort_order', { ascending: true }),
//         supabase
//           .from('menu_items')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .order('created_at', { ascending: true }),
//         supabase
//           .from('delivery_zones')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('radius_km', { ascending: true }),
//         supabase
//           .from('loyalty_programs')
//           .select('*')
//           .eq('organization_id', typedOutlet.organization_id)
//           .maybeSingle(),
//       ]);

//       if (!active) return;

//       const typedOrg = (orgRes.data as Organization) ?? null;
//       setOutlet(typedOutlet);
//       setOrg(typedOrg);
//       setSettings((settingsRes.data as StorefrontOutletSettings) ?? null);
//       setCategories((catRes.data as StorefrontCategory[]) ?? []);
//       setItems(
//         ((itemRes.data as StorefrontItem[]) ?? []).map((it) => ({
//           ...it,
//           variants: Array.isArray(it.variants) ? it.variants : [],
//           addons: Array.isArray(it.addons) ? it.addons : [],
//         }))
//       );
//       setZones((zoneRes.data as DeliveryZoneInfo[]) ?? []);
//       setLoyalty((loyaltyRes.data as LoyaltyConfig) ?? null);

//       if (typedOrg) {
//         const { data: planData } = await supabase
//           .from('subscription_plans')
//           .select('*')
//           .eq('code', typedOrg.plan_code)
//           .maybeSingle();
//         if (active && planData) {
//           setPlan(planData as SubscriptionPlan);
//         }

//         const storageKey = `menuorbit_ref_${typedOrg.id}`;
//         const urlRef = searchParams.get('ref');
//         if (urlRef && urlRef.trim()) {
//           const cleanRef = urlRef.trim().toUpperCase();
//           localStorage.setItem(storageKey, cleanRef);
//           setCapturedRefCode(cleanRef);
//         } else {
//           const existingRef = localStorage.getItem(storageKey);
//           if (existingRef) setCapturedRefCode(existingRef);
//         }
//       }

//       setLoading(false);
//     };

//     fetchStorefront();
//     return () => {
//       active = false;
//     };
//   }, [slug, searchParams]);

//   const planEval = useMemo(() => evaluateOrganizationPlan(org, plan, 3), [org, plan]);

//   const allowedOrderTypes = useMemo(() => {
//     const types: ('dine_in' | 'takeaway' | 'delivery')[] = [];
//     if ((settings?.enable_dine_in ?? true) && planEval.features.table_ordering !== 'none') {
//       types.push('dine_in');
//     }
//     if ((settings?.enable_takeaway ?? true) && planEval.features.takeaway) {
//       types.push('takeaway');
//     }
//     if ((settings?.enable_delivery ?? true) && planEval.features.delivery_management) {
//       types.push('delivery');
//     }
//     return types.length > 0 ? types : (['takeaway'] as ('dine_in' | 'takeaway' | 'delivery')[]);
//   }, [settings, planEval.features]);

//   useEffect(() => {
//     if (allowedOrderTypes.length > 0 && !allowedOrderTypes.includes(orderType)) {
//       setOrderType(
//         tableParam && allowedOrderTypes.includes('dine_in') ? 'dine_in' : allowedOrderTypes[0]
//       );
//     }
//   }, [allowedOrderTypes, orderType, tableParam]);

//   const checkCustomerWalletByPhone = useCallback(
//     async (phoneDigits: string) => {
//       if (!org?.id || phoneDigits.length !== 10) {
//         setCustomerWalletBalance(0);
//         return;
//       }
//       const { data } = await supabase.rpc('get_customer_wallet_hub', {
//         p_organization_id: org.id,
//         p_phone: phoneDigits,
//       });
//       const parsed = data as CustomerWalletHubData | null;
//       if (parsed?.found) {
//         setCustomerWalletBalance(Number(parsed.wallet_balance ?? 0));
//         if (parsed.full_name && !customerName) {
//           setCustomerName(parsed.full_name);
//         }
//       } else {
//         setCustomerWalletBalance(0);
//       }
//     },
//     [org?.id, customerName]
//   );

//   // Realtime Order Status, ETA, Rider & Incoming In-App Voice Call Listener
//   useEffect(() => {
//     if (!placedOrder?.order_id) return;

//     const refreshPlacedOrder = async () => {
//       const { data } = await supabase
//         .from('orders')
//         .select('status, estimated_minutes, assigned_rider_name')
//         .eq('id', placedOrder.order_id)
//         .maybeSingle();
//       if (data) {
//         setPlacedOrder((prev) =>
//           prev
//             ? {
//                 ...prev,
//                 status: data.status ?? prev.status,
//                 estimated_minutes: Number(data.estimated_minutes) || prev.estimated_minutes,
//                 assigned_rider_name: data.assigned_rider_name ?? null,
//               }
//             : null
//         );
//       }
//     };

//     const interval = setInterval(refreshPlacedOrder, 6000);

//     // Listen for incoming WebRTC voice call from restaurant / delivery rider while order is active
//     const callListener = supabase.channel(`order-voice-call-${placedOrder.order_id}`, {
//       config: { broadcast: { self: false } },
//     });

//     callListener
//       .on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
//         if (payload?.kind === 'offer' && payload?.from !== 'customer' && payload?.sdp) {
//           setCustomerIncomingOffer(payload.sdp);
//           setCustomerCallOutgoing(false);
//           setCustomerCallOpen(true);
//         }
//       })
//       .subscribe();

//     return () => {
//       clearInterval(interval);
//       supabase.removeChannel(callListener);
//     };
//   }, [placedOrder?.order_id]);

//   const addToCart = (
//     item: StorefrontItem,
//     variant: VariantOption | null,
//     addons: AddonOption[]
//   ) => {
//     const basePrice = variant ? Number(variant.price) : Number(item.price);
//     const addonsTotal = addons.reduce((acc, a) => acc + Number(a.price), 0);
//     const unitPrice = basePrice + addonsTotal;

//     const addonNames = addons
//       .map((a) => a.name)
//       .sort()
//       .join('+');
//     const cartKey = `${item.id}::${variant?.name ?? 'std'}::${addonNames}`;

//     setCart((prev) => {
//       const existing = prev.find((line) => line.cartKey === cartKey);
//       if (existing) {
//         return prev.map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + 1 } : line
//         );
//       }
//       return [
//         ...prev,
//         {
//           cartKey,
//           menu_item_id: item.id,
//           name: item.name,
//           is_veg: item.is_veg,
//           variant_name: variant?.name ?? null,
//           addons,
//           unit_price: unitPrice,
//           quantity: 1,
//         },
//       ];
//     });
//   };

//   const handleItemAddClick = (item: StorefrontItem) => {
//     if ((item.variants && item.variants.length > 0) || (item.addons && item.addons.length > 0)) {
//       setCustomizingItem(item);
//       setSelectedVariantIdx(0);
//       setSelectedAddonIndices([]);
//     } else {
//       addToCart(item, null, []);
//     }
//   };

//   const updateLineQuantity = (cartKey: string, delta: number) => {
//     setCart((prev) =>
//       prev
//         .map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + delta } : line
//         )
//         .filter((line) => line.quantity > 0)
//     );
//   };

//   const maxRadiusKm = useMemo(() => {
//     if (zones.length > 0) {
//       return Math.max(...zones.map((z) => Number(z.radius_km) || 0));
//     }
//     return Number(settings?.max_delivery_radius_km ?? 8);
//   }, [zones, settings?.max_delivery_radius_km]);

//   const deliveryDistanceKm = useMemo(() => {
//     if (
//       orderType !== 'delivery' ||
//       outlet?.latitude === null ||
//       outlet?.latitude === undefined ||
//       outlet?.longitude === null ||
//       outlet?.longitude === undefined ||
//       customerLat === null ||
//       customerLng === null
//     ) {
//       return null;
//     }
//     return calculateHaversineKm(
//       Number(outlet.latitude),
//       Number(outlet.longitude),
//       customerLat,
//       customerLng
//     );
//   }, [orderType, outlet?.latitude, outlet?.longitude, customerLat, customerLng]);

//   const isOutOfDeliveryRadius =
//     orderType === 'delivery' &&
//     deliveryDistanceKm !== null &&
//     deliveryDistanceKm > maxRadiusKm;

//   const matchingDeliveryZone = useMemo(() => {
//     if (orderType !== 'delivery' || zones.length === 0) return null;
//     if (deliveryDistanceKm === null) return zones[0];
//     return zones.find((z) => Number(z.radius_km) >= deliveryDistanceKm) ?? null;
//   }, [orderType, zones, deliveryDistanceKm]);

//   const handleCaptureCustomerGps = () => {
//     setGpsError(null);
//     if (!navigator.geolocation) {
//       setGpsError('Geolocation is not supported by this browser.');
//       return;
//     }
//     setLocatingGps(true);
//     navigator.geolocation.getCurrentPosition(
//       (pos) => {
//         setCustomerLat(Number(pos.coords.latitude.toFixed(6)));
//         setCustomerLng(Number(pos.coords.longitude.toFixed(6)));
//         setLocatingGps(false);
//       },
//       (err) => {
//         setGpsError(`Location access denied: ${err.message}`);
//         setLocatingGps(false);
//       },
//       { enableHighAccuracy: true, timeout: 10000 }
//     );
//   };

//   const handleApplyCoupon = async () => {
//     if (!org?.id || !couponInput.trim()) return;
//     setCouponMsg(null);

//     const cleanCode = couponInput.trim().toUpperCase();
//     const { data, error } = await supabase
//       .from('coupons')
//       .select('*')
//       .eq('organization_id', org.id)
//       .eq('code', cleanCode)
//       .eq('is_active', true)
//       .maybeSingle();

//     if (error || !data) {
//       setAppliedCoupon(null);
//       setCouponMsg('Invalid or expired promo code.');
//       return;
//     }

//     if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has expired.');
//       return;
//     }

//     if (data.usage_limit !== null && data.used_count >= data.usage_limit) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has reached its redemption limit.');
//       return;
//     }

//     if (subtotal < Number(data.min_order_amount || 0)) {
//       setAppliedCoupon(null);
//       setCouponMsg(`Minimum order of ₹${data.min_order_amount} required for ${cleanCode}.`);
//       return;
//     }

//     setAppliedCoupon({
//       code: data.code,
//       discount_type: data.discount_type,
//       discount_value: Number(data.discount_value),
//       min_order_amount: Number(data.min_order_amount || 0),
//       max_discount_amount:
//         data.max_discount_amount !== null ? Number(data.max_discount_amount) : null,
//     });
//     setCouponMsg(`Promo ${data.code} applied!`);
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
//     [cart]
//   );

//   const couponDiscount = useMemo(() => {
//     if (!appliedCoupon || subtotal < appliedCoupon.min_order_amount) return 0;
//     if (appliedCoupon.discount_type === 'flat') {
//       return Math.min(subtotal, appliedCoupon.discount_value);
//     }
//     const rawPct = Math.round(((subtotal * appliedCoupon.discount_value) / 100) * 100) / 100;
//     return appliedCoupon.max_discount_amount
//       ? Math.min(rawPct, appliedCoupon.max_discount_amount)
//       : rawPct;
//   }, [appliedCoupon, subtotal]);

//   const maxWalletRedeemPct = Number(loyalty?.max_wallet_redeem_pct ?? 20);
//   const maxWalletUsable = useMemo(() => {
//     if (!useWalletBalance || customerWalletBalance <= 0) return 0;
//     const capByPct =
//       Math.round(((Math.max(0, subtotal - couponDiscount) * maxWalletRedeemPct) / 100) * 100) /
//       100;
//     return Math.min(customerWalletBalance, capByPct);
//   }, [useWalletBalance, customerWalletBalance, subtotal, couponDiscount, maxWalletRedeemPct]);

//   const deliveryFee = useMemo(() => {
//     if (orderType !== 'delivery' || !matchingDeliveryZone) return 0;
//     if (
//       matchingDeliveryZone.free_delivery_above !== null &&
//       subtotal >= Number(matchingDeliveryZone.free_delivery_above)
//     ) {
//       return 0;
//     }
//     return Number(matchingDeliveryZone.delivery_fee || 0);
//   }, [orderType, matchingDeliveryZone, subtotal]);

//   const taxPct = Number(settings?.tax_percent ?? 0);
//   const taxAmount = useMemo(() => {
//     const taxable = Math.max(0, subtotal - couponDiscount - maxWalletUsable);
//     return Math.round(((taxable * taxPct) / 100) * 100) / 100;
//   }, [subtotal, couponDiscount, maxWalletUsable, taxPct]);

//   const grandTotal = Math.max(
//     0,
//     subtotal - couponDiscount - maxWalletUsable + deliveryFee + taxAmount
//   );

//   const minOrderRequired =
//     orderType === 'delivery' && matchingDeliveryZone
//       ? Number(matchingDeliveryZone.min_order_amount || 0)
//       : 0;
//   const belowMinOrder = orderType === 'delivery' && subtotal < minOrderRequired;

//   const handlePlaceOrder = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!org || !outlet || cart.length === 0) return;

//     if (isOutOfDeliveryRadius) {
//       setCheckoutError(
//         `Your location is ${deliveryDistanceKm} km away, outside our ${maxRadiusKm} km delivery radius.`
//       );
//       return;
//     }

//     if (belowMinOrder) {
//       setCheckoutError(`Minimum order for delivery is ₹${minOrderRequired}.`);
//       return;
//     }

//     setSubmittingOrder(true);
//     setCheckoutError(null);

//     const itemsPayload = cart.map((line) => ({
//       menu_item_id: line.menu_item_id,
//       name: line.name,
//       variant_name: line.variant_name,
//       addons: line.addons,
//       unit_price: line.unit_price,
//       quantity: line.quantity,
//     }));

//     const { data, error } = await supabase.rpc('submit_public_storefront_order', {
//       p_organization_id: org.id,
//       p_outlet_id: outlet.id,
//       p_order_type: orderType,
//       p_customer_name: customerName.trim(),
//       p_customer_phone: customerPhone.trim(),
//       p_delivery_address: orderType === 'delivery' ? deliveryAddress.trim() : null,
//       p_delivery_lat: orderType === 'delivery' ? customerLat : null,
//       p_delivery_lng: orderType === 'delivery' ? customerLng : null,
//       p_delivery_distance_km: orderType === 'delivery' ? deliveryDistanceKm : null,
//       p_table_number: orderType === 'dine_in' ? tableNumber.trim() : null,
//       p_coupon_code: appliedCoupon?.code ?? null,
//       p_wallet_redeem_requested: maxWalletUsable,
//       p_ref_code: capturedRefCode,
//       p_payment_method: paymentMethod,
//       p_source_channel: sourceParam || (tableParam ? 'qr_table' : 'direct_link'),
//       p_items: itemsPayload,
//     });

//     if (error) {
//       setCheckoutError(error.message);
//       setSubmittingOrder(false);
//       return;
//     }

//     const result = data as {
//       order_id: string;
//       order_number: string;
//       total_amount: number;
//       referral_code: string;
//       wallet_balance: number;
//     };

//     setPlacedOrder({
//       order_id: result.order_id,
//       order_number: result.order_number,
//       total_amount: result.total_amount,
//       referral_code: result.referral_code,
//       wallet_balance: result.wallet_balance,
//       status: 'pending',
//       estimated_minutes: 35,
//       assigned_rider_name: null,
//     });
//     setCart([]);
//     setCartOpen(false);
//     setSubmittingOrder(false);
//   };

//   if (loading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Loading Restaurant Menu...
//       </div>
//     );
//   }

//   if (notFound || !org || !outlet) {
//     return (
//       <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
//         <Store className="h-12 w-12 text-slate-300" />
//         <h1 className="mt-3 text-xl font-bold text-slate-900">Storefront Not Found</h1>
//         <p className="mt-1 text-sm text-slate-500">
//           Please check the restaurant QR code or ordering URL and try again.
//         </p>
//       </div>
//     );
//   }

//   const isPausedByTimer = Boolean(
//     outlet.paused_until && new Date(outlet.paused_until).getTime() > Date.now()
//   );
//   const operatingStatus = evaluateOperatingStatus(settings?.operating_hours);

//   const isAcceptingOrders =
//     Boolean(outlet.is_accepting_orders) &&
//     !isPausedByTimer &&
//     !planEval.isExpiredOrSuspended &&
//     operatingStatus.isOpenNow;

//   const filteredMenu = items.filter((item) => {
//     if (vegOnly && !item.is_veg) return false;
//     if (selectedCatId !== 'all' && item.category_id !== selectedCatId) return false;
//     if (!searchQuery.trim()) return true;
//     const q = searchQuery.toLowerCase();
//     return (
//       item.name.toLowerCase().includes(q) ||
//       (item.description ?? '').toLowerCase().includes(q)
//     );
//   });

//   const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2hv1.vercel.app';
//   const customerOwnShareLink = placedOrder?.referral_code
//     ? `${originUrl}/r/${outlet.slug}?ref=${placedOrder.referral_code}`
//     : '';
//   const whatsappShareText = `Order directly from ${org.brand_name} using my VIP link & get exclusive rewards! 🍽️👉 ${customerOwnShareLink}`;
//   const whatsappShareHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappShareText)}`;

//   const isOrderActiveForCall =
//     placedOrder && !['completed', 'cancelled'].includes(placedOrder.status);

//   return (
//     <div className="min-h-screen bg-slate-50 pb-28 text-slate-900">
//       {capturedRefCode && (
//         <div className="bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white">
//           <span className="inline-flex items-center gap-1.5">
//             <Gift className="h-3.5 w-3.5" />
//             VIP Invite Code <strong>{capturedRefCode}</strong> applied! Order directly from{' '}
//             {org.brand_name} to unlock rewards.
//           </span>
//         </div>
//       )}

//       <header className="border-b border-slate-200 bg-white">
//         {/* Cover Banner Image */}
//         <div className="relative z-0 h-44 w-full overflow-hidden bg-slate-900 sm:h-56">
//           {outlet.cover_url ? (
//             <img
//               src={outlet.cover_url}
//               alt={org.brand_name}
//               className="h-full w-full object-cover opacity-90"
//             />
//           ) : (
//             <div className="flex h-full w-full items-center justify-center bg-gradient-to-r from-orange-600 to-amber-600 text-white/20">
//               <Utensils className="h-16 w-16" />
//             </div>
//           )}

//           <button
//             type="button"
//             onClick={() => setWalletModalOpen(true)}
//             className="absolute right-4 top-4 z-20 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-md backdrop-blur-xs hover:bg-white"
//           >
//             <Wallet className="h-3.5 w-3.5 text-orange-600" />
//             My Wallet &amp; Refer
//           </button>
//         </div>

//         {/* Overlapping Logo & Brand Info (relative z-10 sits cleanly ABOVE cover image) */}
//         <div className="relative z-10 mx-auto max-w-3xl px-4 pb-5">
//           <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
//             <div className="flex items-end gap-3.5">
//               {org.logo_url ? (
//                 <img
//                   src={org.logo_url}
//                   alt={org.brand_name}
//                   className="h-24 w-24 shrink-0 rounded-2xl border-4 border-white bg-white object-cover shadow-lg"
//                 />
//               ) : (
//                 <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border-4 border-white bg-orange-600 text-2xl font-extrabold text-white shadow-lg">
//                   {org.brand_name.slice(0, 2).toUpperCase()}
//                 </div>
//               )}

//               <div className="pb-1">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
//                     {org.brand_name}
//                   </h1>
//                   {outlet.is_pure_veg && (
//                     <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold text-green-800">
//                       <Leaf className="h-3 w-3" />
//                       100% Pure Veg
//                     </span>
//                   )}
//                 </div>
//                 <p className="text-xs font-medium text-slate-500">
//                   {outlet.name}
//                   {outlet.city ? ` • ${outlet.city}` : ''}
//                   {outlet.description ? ` — ${outlet.description}` : ''}
//                 </p>
//               </div>
//             </div>

//             <div className="text-right">
//               {isAcceptingOrders ? (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
//                   <span className="h-2 w-2 rounded-full bg-emerald-500" />
//                   {operatingStatus.statusLabel}
//                 </span>
//               ) : (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
//                   <Clock className="h-3.5 w-3.5" />
//                   {!outlet.is_accepting_orders || isPausedByTimer
//                     ? 'Temporarily Paused'
//                     : operatingStatus.statusLabel}
//                 </span>
//               )}
//               <div className="mt-1 text-[11px] font-medium text-slate-500">
//                 {operatingStatus.scheduleSummary}
//               </div>
//             </div>
//           </div>

//           {tableParam && (
//             <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800">
//               <Utensils className="h-3.5 w-3.5" />
//               Ordering for Table #{tableParam}
//             </div>
//           )}
//         </div>
//       </header>

//       <main className="mx-auto max-w-3xl space-y-6 px-4 pt-5">
//         {/* Live Order Tracking Card */}
//         {placedOrder && (
//           <div className="space-y-4 rounded-3xl border-2 border-emerald-500 bg-white p-6 shadow-md">
//             <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
//               <div className="flex items-center gap-2.5">
//                 <CheckCircle2 className="h-7 w-7 text-emerald-600" />
//                 <div>
//                   <div className="text-xs font-bold uppercase text-emerald-700">
//                     Order Confirmed • {placedOrder.order_number}
//                   </div>
//                   <h2 className="text-lg font-extrabold text-slate-900">
//                     Status:{' '}
//                     <span className="uppercase text-orange-600">
//                       {placedOrder.status.replace(/_/g, ' ')}
//                     </span>
//                   </h2>
//                   {isOrderActiveForCall && (
//                     <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-slate-600">
//                       <Clock className="h-3.5 w-3.5 text-orange-600" />
//                       Approx. Time: ~{placedOrder.estimated_minutes} mins
//                     </div>
//                   )}
//                 </div>
//               </div>

//               <div className="text-right">
//                 <div className="text-xs text-slate-500">Total Payable</div>
//                 <div className="text-xl font-extrabold text-slate-900">
//                   ₹{Number(placedOrder.total_amount).toFixed(2)}
//                 </div>
//               </div>
//             </div>

//             {/* Messenger-Style In-App Call Strip (Customer <-> Delivery Rider / Restaurant) */}
//             {isOrderActiveForCall && (
//               <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                 <div className="flex items-center gap-2.5">
//                   <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
//                     <Bike className="h-5 w-5" />
//                   </div>
//                   <div>
//                     <div className="text-xs font-extrabold text-slate-900">
//                       {placedOrder.assigned_rider_name
//                         ? `Delivery Rider: ${placedOrder.assigned_rider_name}`
//                         : `${org.brand_name} Kitchen & Dispatch`}
//                     </div>
//                     <div className="text-[11px] text-slate-500">
//                       Private in-app voice call • Active until delivery
//                     </div>
//                   </div>
//                 </div>

//                 <button
//                   type="button"
//                   onClick={() => {
//                     setCustomerIncomingOffer(null);
//                     setCustomerCallOutgoing(true);
//                     setCustomerCallOpen(true);
//                   }}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
//                 >
//                   <PhoneCall className="h-3.5 w-3.5" />
//                   {placedOrder.assigned_rider_name ? 'Call Delivery Rider' : 'In-App Call Kitchen'}
//                 </button>
//               </div>
//             )}

//             {/* Personal Affiliate Share Box */}
//             {placedOrder.referral_code && (
//               <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4">
//                 <div className="text-xs font-extrabold text-orange-950">
//                   🎁 Share your personal link — earn wallet cash every time your friends order from{' '}
//                   {org.brand_name}!
//                 </div>
//                 <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">
//                   {customerOwnShareLink}
//                 </div>
//                 <div className="mt-3 grid grid-cols-2 gap-2">
//                   <button
//                     type="button"
//                     onClick={async () => {
//                       await navigator.clipboard.writeText(customerOwnShareLink);
//                       setCopiedOrderRef(true);
//                       setTimeout(() => setCopiedOrderRef(false), 2500);
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                   >
//                     {copiedOrderRef ? (
//                       <>
//                         <Check className="h-3.5 w-3.5 text-emerald-600" />
//                         Copied!
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3.5 w-3.5" />
//                         Copy My Link
//                       </>
//                     )}
//                   </button>
//                   <a
//                     href={whatsappShareHref}
//                     target="_blank"
//                     rel="noopener noreferrer"
//                     onClick={async () => {
//                       try {
//                         await navigator.clipboard.writeText(customerOwnShareLink);
//                       } catch {
//                         // Ignore clipboard fallback
//                       }
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
//                   >
//                     <Share2 className="h-3.5 w-3.5" />
//                     Share on WhatsApp
//                   </a>
//                 </div>
//               </div>
//             )}
//           </div>
//         )}

//         {/* Search & Veg Filter */}
//         <div className="flex flex-wrap items-center gap-2.5">
//           <div className="relative min-w-[200px] flex-1">
//             <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
//             <input
//               type="text"
//               value={searchQuery}
//               onChange={(e) => setSearchQuery(e.target.value)}
//               placeholder="Search dishes, biryani, thali..."
//               className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm shadow-2xs focus:border-orange-500 focus:outline-none"
//             />
//           </div>
//           {!outlet.is_pure_veg && (
//             <button
//               type="button"
//               onClick={() => setVegOnly((v) => !v)}
//               className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
//                 vegOnly
//                   ? 'border-green-600 bg-green-600 text-white'
//                   : 'border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               <Leaf className="h-3.5 w-3.5" />
//               Veg Only
//             </button>
//           )}
//         </div>

//         {/* Category Pills */}
//         <div className="flex gap-2 overflow-x-auto pb-1">
//           <button
//             type="button"
//             onClick={() => setSelectedCatId('all')}
//             className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//               selectedCatId === 'all'
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700'
//             }`}
//           >
//             All ({items.length})
//           </button>
//           {categories.map((cat) => (
//             <button
//               key={cat.id}
//               type="button"
//               onClick={() => setSelectedCatId(cat.id)}
//               className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//                 selectedCatId === cat.id
//                   ? 'bg-orange-600 text-white'
//                   : 'border border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               {cat.name}
//             </button>
//           ))}
//         </div>

//         {/* Menu Dish List */}
//         <div className="space-y-3">
//           {filteredMenu.map((item) => {
//             const totalQtyInCart = cart
//               .filter((c) => c.menu_item_id === item.id)
//               .reduce((sum, c) => sum + c.quantity, 0);

//             return (
//               <div
//                 key={item.id}
//                 className={`flex items-start justify-between gap-4 rounded-2xl border bg-white p-4 shadow-2xs ${
//                   item.is_available ? 'border-slate-200' : 'border-slate-200 opacity-60'
//                 }`}
//               >
//                 <div className="flex-1">
//                   <div className="flex items-center gap-2">
//                     <span
//                       className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
//                         item.is_veg ? 'border-green-600' : 'border-red-600'
//                       }`}
//                     >
//                       <span
//                         className={`h-2 w-2 rounded-full ${
//                           item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                         }`}
//                       />
//                     </span>
//                     <h3 className="font-bold text-slate-900">{item.name}</h3>
//                   </div>

//                   <div className="mt-1 text-sm font-extrabold text-slate-900">
//                     ₹{Number(item.price).toFixed(0)}
//                     {item.variants?.length > 0 && (
//                       <span className="ml-2 text-xs font-medium text-slate-500">
//                         ({item.variants.map((v) => v.name).join(' / ')})
//                       </span>
//                     )}
//                   </div>

//                   {item.description && (
//                     <p className="mt-1 text-xs leading-relaxed text-slate-500">
//                       {item.description}
//                     </p>
//                   )}
//                 </div>

//                 <div className="flex flex-col items-center gap-2">
//                   {item.image_url && (
//                     <img
//                       src={item.image_url}
//                       alt={item.name}
//                       className="h-20 w-24 rounded-xl border border-slate-100 object-cover"
//                     />
//                   )}

//                   {!item.is_available ? (
//                     <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
//                       Sold Out
//                     </span>
//                   ) : (
//                     <button
//                       type="button"
//                       disabled={!isAcceptingOrders}
//                       onClick={() => handleItemAddClick(item)}
//                       className="inline-flex items-center gap-1 rounded-xl border border-orange-600 bg-orange-50 px-4 py-1.5 text-xs font-extrabold text-orange-700 hover:bg-orange-600 hover:text-white disabled:opacity-50"
//                     >
//                       <Plus className="h-3.5 w-3.5" />
//                       {totalQtyInCart > 0 ? `Add (${totalQtyInCart})` : 'ADD'}
//                     </button>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>

//         <footer className="border-t border-slate-200 pt-6 text-center text-xs leading-relaxed text-slate-500">
//           Powered by <strong>MenuOrbit Software</strong>. Food preparation, quality, quantity, and
//           delivery are fulfilled directly by <strong>{org.brand_name}</strong>.
//         </footer>
//       </main>

//       {cart.length > 0 && isAcceptingOrders && (
//         <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
//           <button
//             type="button"
//             onClick={() => setCartOpen(true)}
//             className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-white shadow-xl hover:bg-orange-700"
//           >
//             <div className="flex items-center gap-3">
//               <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 font-extrabold">
//                 {cart.reduce((sum, l) => sum + l.quantity, 0)}
//               </div>
//               <div className="text-left">
//                 <div className="text-xs font-semibold opacity-90">
//                   {cart.length} item(s) selected
//                 </div>
//                 <div className="text-base font-extrabold">₹{subtotal.toFixed(0)} + taxes/fees</div>
//               </div>
//             </div>
//             <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
//               View Cart &amp; Checkout
//               <ShoppingBag className="h-4 w-4" />
//             </div>
//           </button>
//         </div>
//       )}

//       {/* Variant & Add-On Modal */}
//       {customizingItem && (
//         <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
//           <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-lg font-extrabold text-slate-900">{customizingItem.name}</h3>
//               <button
//                 type="button"
//                 onClick={() => setCustomizingItem(null)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <div className="mt-4 space-y-4">
//               {customizingItem.variants.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Select Portion</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.variants.map((v, idx) => (
//                       <label
//                         key={idx}
//                         className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-sm font-semibold ${
//                           selectedVariantIdx === idx
//                             ? 'border-orange-600 bg-orange-50'
//                             : 'border-slate-200'
//                         }`}
//                       >
//                         <div className="flex items-center gap-2">
//                           <input
//                             type="radio"
//                             name="variant"
//                             checked={selectedVariantIdx === idx}
//                             onChange={() => setSelectedVariantIdx(idx)}
//                             className="accent-orange-600"
//                           />
//                           <span>{v.name}</span>
//                         </div>
//                         <span>₹{v.price}</span>
//                       </label>
//                     ))}
//                   </div>
//                 </div>
//               )}

//               {customizingItem.addons.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Extra Add-ons</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.addons.map((a, idx) => {
//                       const checked = selectedAddonIndices.includes(idx);
//                       return (
//                         <label
//                           key={idx}
//                           className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"
//                         >
//                           <div className="flex items-center gap-2">
//                             <input
//                               type="checkbox"
//                               checked={checked}
//                               onChange={(e) => {
//                                 if (e.target.checked) {
//                                   setSelectedAddonIndices((prev) => [...prev, idx]);
//                                 } else {
//                                   setSelectedAddonIndices((prev) =>
//                                     prev.filter((i) => i !== idx)
//                                   );
//                                 }
//                               }}
//                               className="accent-orange-600"
//                             />
//                             <span>{a.name}</span>
//                           </div>
//                           <span className="font-semibold">+₹{a.price}</span>
//                         </label>
//                       );
//                     })}
//                   </div>
//                 </div>
//               )}

//               <button
//                 type="button"
//                 onClick={() => {
//                   const chosenVar =
//                     customizingItem.variants.length > 0
//                       ? customizingItem.variants[selectedVariantIdx] ?? null
//                       : null;
//                   const chosenAddons = selectedAddonIndices
//                     .map((i) => customizingItem.addons[i])
//                     .filter(Boolean);
//                   addToCart(customizingItem, chosenVar, chosenAddons);
//                   setCustomizingItem(null);
//                 }}
//                 className="w-full rounded-2xl bg-orange-600 py-3 text-sm font-extrabold text-white hover:bg-orange-700"
//               >
//                 Add Item to Cart
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* Checkout Drawer */}
//       {cartOpen && (
//         <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60">
//           <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
//               <h3 className="text-lg font-extrabold text-slate-900">Your Order &amp; Checkout</h3>
//               <button
//                 type="button"
//                 onClick={() => setCartOpen(false)}
//                 className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handlePlaceOrder} className="flex-1 space-y-5 overflow-y-auto p-5">
//               <div className="space-y-2.5">
//                 {cart.map((line) => (
//                   <div
//                     key={line.cartKey}
//                     className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
//                   >
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {line.name} {line.variant_name ? `(${line.variant_name})` : ''}
//                       </div>
//                       {line.addons.length > 0 && (
//                         <div className="text-[11px] text-slate-500">
//                           + {line.addons.map((a) => a.name).join(', ')}
//                         </div>
//                       )}
//                       <div className="mt-0.5 font-semibold text-slate-700">
//                         ₹{(line.unit_price * line.quantity).toFixed(0)}
//                       </div>
//                     </div>

//                     <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, -1)}
//                         className="p-0.5 text-slate-700"
//                       >
//                         <Minus className="h-3.5 w-3.5" />
//                       </button>
//                       <span className="font-extrabold">{line.quantity}</span>
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, 1)}
//                         className="p-0.5 text-orange-600"
//                       >
//                         <Plus className="h-3.5 w-3.5" />
//                       </button>
//                     </div>
//                   </div>
//                 ))}
//               </div>

//               <div>
//                 <label className="block text-xs font-bold uppercase text-slate-500">
//                   Order Type
//                 </label>
//                 <div className="mt-2 grid grid-cols-3 gap-2">
//                   {allowedOrderTypes.includes('delivery') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('delivery')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'delivery'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Truck className="h-3.5 w-3.5" />
//                       Delivery
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('takeaway') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('takeaway')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'takeaway'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <ShoppingBag className="h-3.5 w-3.5" />
//                       Takeaway
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('dine_in') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('dine_in')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'dine_in'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Utensils className="h-3.5 w-3.5" />
//                       Dine-In
//                     </button>
//                   )}
//                 </div>
//               </div>

//               <div className="grid gap-3 sm:grid-cols-2">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Your Name *</label>
//                   <input
//                     type="text"
//                     required
//                     value={customerName}
//                     onChange={(e) => setCustomerName(e.target.value)}
//                     placeholder="Full Name"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     10-Digit Mobile *
//                   </label>
//                   <input
//                     type="tel"
//                     required
//                     maxLength={10}
//                     value={customerPhone}
//                     onChange={(e) => {
//                       const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
//                       setCustomerPhone(digits);
//                       if (digits.length === 10) {
//                         checkCustomerWalletByPhone(digits);
//                       }
//                     }}
//                     placeholder="98XXXXXXXX"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
//                   />
//                 </div>
//               </div>

//               {orderType === 'dine_in' && (
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     Table Number *
//                   </label>
//                   <input
//                     type="text"
//                     required
//                     value={tableNumber}
//                     onChange={(e) => setTableNumber(e.target.value)}
//                     placeholder="e.g., 4"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
//                   />
//                 </div>
//               )}

//               {orderType === 'delivery' && (
//                 <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                   <div className="flex items-center justify-between">
//                     <span className="text-xs font-bold text-slate-800">
//                       Delivery Location &amp; Distance Check (Max {maxRadiusKm} km)
//                     </span>
//                     <button
//                       type="button"
//                       onClick={handleCaptureCustomerGps}
//                       disabled={locatingGps}
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white"
//                     >
//                       <Navigation className="h-3 w-3 text-orange-400" />
//                       {locatingGps ? 'Locating...' : 'Verify My GPS'}
//                     </button>
//                   </div>

//                   {deliveryDistanceKm !== null && (
//                     <div
//                       className={`rounded-xl px-3 py-2 text-xs font-semibold ${
//                         isOutOfDeliveryRadius
//                           ? 'border border-red-300 bg-red-50 text-red-800'
//                           : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
//                       }`}
//                     >
//                       <div className="flex items-center gap-1.5">
//                         <MapPin className="h-4 w-4 shrink-0" />
//                         <span>
//                           Distance from kitchen: <strong>{deliveryDistanceKm} km</strong> (Limit:{' '}
//                           {maxRadiusKm} km)
//                         </span>
//                       </div>

//                       {isOutOfDeliveryRadius && (
//                         <div className="mt-2">
//                           <p className="text-[11px]">
//                             Sorry, your location is outside our {maxRadiusKm} km delivery radius.
//                           </p>
//                           <button
//                             type="button"
//                             onClick={() => setOrderType('takeaway')}
//                             className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
//                           >
//                             Switch to Takeaway / Pickup
//                           </button>
//                         </div>
//                       )}
//                     </div>
//                   )}

//                   {gpsError && <div className="text-xs text-red-600">{gpsError}</div>}

//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       Complete Delivery Address *
//                     </label>
//                     <textarea
//                       required
//                       rows={2}
//                       value={deliveryAddress}
//                       onChange={(e) => setDeliveryAddress(e.target.value)}
//                       placeholder="Flat/House No., Building, Landmark, Area..."
//                       className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
//                     />
//                   </div>
//                 </div>
//               )}

//               <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5">
//                 <div className="flex items-center gap-2">
//                   <Ticket className="h-4 w-4 text-orange-600" />
//                   <span className="text-xs font-bold text-slate-800">Apply Promo Code</span>
//                 </div>
//                 <div className="flex gap-2">
//                   <input
//                     type="text"
//                     value={couponInput}
//                     onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
//                     placeholder="Enter coupon code"
//                     className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-bold uppercase"
//                   />
//                   <button
//                     type="button"
//                     onClick={handleApplyCoupon}
//                     className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
//                   >
//                     Apply
//                   </button>
//                 </div>
//                 {couponMsg && (
//                   <div
//                     className={`text-xs font-semibold ${
//                       appliedCoupon ? 'text-emerald-700' : 'text-red-600'
//                     }`}
//                   >
//                     {couponMsg}
//                   </div>
//                 )}
//               </div>

//               {customerWalletBalance > 0 && (
//                 <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs">
//                   <div>
//                     <div className="font-extrabold text-orange-950">
//                       Use {org.brand_name} Wallet (₹{customerWalletBalance.toFixed(0)} available)
//                     </div>
//                     <div className="text-[11px] text-orange-800">
//                       Redeem up to {maxWalletRedeemPct}% of order value on this checkout
//                     </div>
//                   </div>
//                   <input
//                     type="checkbox"
//                     checked={useWalletBalance}
//                     onChange={(e) => setUseWalletBalance(e.target.checked)}
//                     className="h-4 w-4 accent-orange-600"
//                   />
//                 </label>
//               )}

//               <div className="grid grid-cols-2 gap-2">
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('cod')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'cod'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   Pay on Delivery / Counter
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('online')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'online'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   UPI / Online Payment
//                 </button>
//               </div>

//               <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-xs">
//                 <div className="flex justify-between text-slate-600">
//                   <span>Item Subtotal</span>
//                   <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
//                 </div>
//                 {couponDiscount > 0 && (
//                   <div className="flex justify-between text-emerald-700">
//                     <span>Promo Discount ({appliedCoupon?.code})</span>
//                     <span className="font-bold">-₹{couponDiscount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {maxWalletUsable > 0 && (
//                   <div className="flex justify-between text-orange-700">
//                     <span>Wallet Cash Redeemed</span>
//                     <span className="font-bold">-₹{maxWalletUsable.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {orderType === 'delivery' && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>Delivery Fee</span>
//                     <span className="font-semibold">
//                       {deliveryFee === 0 ? 'FREE' : `₹${deliveryFee.toFixed(2)}`}
//                     </span>
//                   </div>
//                 )}
//                 {taxAmount > 0 && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>GST / Taxes ({taxPct}%)</span>
//                     <span className="font-semibold">₹{taxAmount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
//                   <span>Grand Total</span>
//                   <span>₹{grandTotal.toFixed(2)}</span>
//                 </div>
//               </div>

//               {belowMinOrder && (
//                 <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
//                   <AlertTriangle className="h-4 w-4 shrink-0" />
//                   Add ₹{(minOrderRequired - subtotal).toFixed(0)} more to reach the ₹
//                   {minOrderRequired} minimum delivery order.
//                 </div>
//               )}

//               {checkoutError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
//                   {checkoutError}
//                 </div>
//               )}

//               <button
//                 type="submit"
//                 disabled={submittingOrder || isOutOfDeliveryRadius || belowMinOrder}
//                 className="w-full rounded-2xl bg-orange-600 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-orange-700 disabled:opacity-50"
//               >
//                 {submittingOrder
//                   ? 'Placing Direct Order...'
//                   : `Place Order • ₹${grandTotal.toFixed(2)}`}
//               </button>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* Customer Messenger-Style In-App Voice Call Modal */}
//       {placedOrder && (
//         <InAppVoiceCallModal
//           isOpen={customerCallOpen}
//           onClose={() => {
//             setCustomerCallOpen(false);
//             setCustomerIncomingOffer(null);
//           }}
//           orderId={placedOrder.order_id}
//           orderNumber={placedOrder.order_number}
//           orderStatus={placedOrder.status}
//           localRole="customer"
//           localDisplayName={customerName || 'Customer'}
//           remoteDisplayName={
//             placedOrder.assigned_rider_name
//               ? `Rider: ${placedOrder.assigned_rider_name}`
//               : org.brand_name
//           }
//           autoStartOutgoing={customerCallOutgoing}
//           initialIncomingOffer={customerIncomingOffer}
//         />
//       )}

//       <CustomerWalletModal
//         isOpen={walletModalOpen}
//         onClose={() => setWalletModalOpen(false)}
//         organizationId={org.id}
//         brandName={org.brand_name}
//         outletSlug={outlet.slug}
//         initialPhone={customerPhone}
//         onWalletLoaded={(w) => {
//           if (w.found) {
//             setCustomerPhone(w.phone);
//             setCustomerWalletBalance(Number(w.wallet_balance ?? 0));
//           }
//         }}
//       />
//     </div>
//   );
// };

/////////////////////////////////
///////////////////////////////////////////////
// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import { useParams, useSearchParams } from 'react-router-dom';
// import {
//   Leaf,
//   MapPin,
//   Search,
//   ShoppingBag,
//   Plus,
//   Minus,
//   X,
//   Wallet,
//   Gift,
//   Navigation,
//   AlertTriangle,
//   CheckCircle2,
//   Ticket,
//   Copy,
//   Check,
//   Share2,
//   Clock,
//   Utensils,
//   Store,
//   Truck,
//   PhoneCall,
//   Bike,
// } from 'lucide-react';
// import { supabase } from '@/lib/supabase';
// import { evaluateOrganizationPlan } from '@/hooks/usePlanFeatures';
// import {
//   CustomerWalletModal,
//   type CustomerWalletHubData,
// } from '@/components/CustomerWalletModal';
// import { InAppVoiceCallModal } from '@/components/InAppVoiceCallModal';
// import type {
//   Organization,
//   Outlet,
//   OutletSettings,
//   SubscriptionPlan,
// } from '@/types/database';

// interface OperatingSessionConfig {
//   enabled: boolean;
//   open: string;
//   close: string;
// }

// interface OperatingHoursConfig {
//   morning?: OperatingSessionConfig;
//   evening?: OperatingSessionConfig;
// }

// interface StorefrontOutletSettings extends OutletSettings {
//   enable_dine_in?: boolean;
//   enable_takeaway?: boolean;
//   enable_delivery?: boolean;
//   operating_hours?: OperatingHoursConfig | null;
// }

// interface StorefrontCategory {
//   id: string;
//   name: string;
//   sort_order: number;
// }

// interface VariantOption {
//   name: string;
//   price: number;
// }

// interface AddonOption {
//   name: string;
//   price: number;
// }

// interface StorefrontItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   description: string | null;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
//   image_url: string | null;
//   variants: VariantOption[];
//   addons: AddonOption[];
// }

// interface DeliveryZoneInfo {
//   id: string;
//   zone_name: string;
//   radius_km: number;
//   min_order_amount: number;
//   delivery_fee: number;
//   free_delivery_above: number | null;
// }

// interface LoyaltyConfig {
//   is_enabled: boolean;
//   reward_type: 'percentage' | 'flat';
//   reward_value: number;
//   is_recurring: boolean;
//   max_wallet_redeem_pct: number;
// }

// interface CartLineItem {
//   cartKey: string;
//   menu_item_id: string;
//   name: string;
//   is_veg: boolean;
//   variant_name: string | null;
//   addons: AddonOption[];
//   unit_price: number;
//   quantity: number;
// }

// interface PlacedOrderSummary {
//   order_id: string;
//   order_number: string;
//   total_amount: number;
//   referral_code: string;
//   wallet_balance: number;
//   status: string;
//   estimated_minutes: number;
//   assigned_rider_name: string | null;
// }

// function parseMinutes(hhmm: string): number {
//   const [h, m] = hhmm.split(':').map((v) => Number(v) || 0);
//   return h * 60 + m;
// }

// function format12Hour(hhmm: string): string {
//   const [hRaw, mRaw] = hhmm.split(':').map((v) => Number(v) || 0);
//   const period = hRaw >= 12 ? 'PM' : 'AM';
//   const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
//   return `${h12}:${String(mRaw).padStart(2, '0')} ${period}`;
// }

// function isWithinSession(nowMinutes: number, session?: OperatingSessionConfig): boolean {
//   if (!session || !session.enabled || !session.open || !session.close) return false;
//   const openMin = parseMinutes(session.open);
//   const closeMin = parseMinutes(session.close);
//   if (closeMin >= openMin) {
//     return nowMinutes >= openMin && nowMinutes <= closeMin;
//   }
//   return nowMinutes >= openMin || nowMinutes <= closeMin;
// }

// function evaluateOperatingStatus(hours?: OperatingHoursConfig | null): {
//   isOpenNow: boolean;
//   statusLabel: string;
//   scheduleSummary: string;
// } {
//   const morning = hours?.morning ?? { enabled: true, open: '11:00', close: '15:30' };
//   const evening = hours?.evening ?? { enabled: true, open: '19:00', close: '23:00' };

//   const parts: string[] = [];
//   if (morning.enabled) {
//     parts.push(`Morning: ${format12Hour(morning.open)} – ${format12Hour(morning.close)}`);
//   }
//   if (evening.enabled) {
//     parts.push(`Evening: ${format12Hour(evening.open)} – ${format12Hour(evening.close)}`);
//   }
//   const scheduleSummary = parts.length > 0 ? parts.join('  |  ') : 'Closed Today';

//   const now = new Date();
//   const nowMinutes = now.getHours() * 60 + now.getMinutes();

//   if (isWithinSession(nowMinutes, morning)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(morning.close)}`,
//       scheduleSummary,
//     };
//   }

//   if (isWithinSession(nowMinutes, evening)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(evening.close)}`,
//       scheduleSummary,
//     };
//   }

//   const candidates: { openMin: number; label: string }[] = [];
//   if (morning.enabled) {
//     candidates.push({
//       openMin: parseMinutes(morning.open),
//       label: `Morning (${format12Hour(morning.open)})`,
//     });
//   }
//   if (evening.enabled) {
//     candidates.push({
//       openMin: parseMinutes(evening.open),
//       label: `Evening (${format12Hour(evening.open)})`,
//     });
//   }

//   const upcomingToday = candidates
//     .filter((c) => c.openMin > nowMinutes)
//     .sort((a, b) => a.openMin - b.openMin)[0];

//   if (upcomingToday) {
//     return {
//       isOpenNow: false,
//       statusLabel: `Closed Now • Opens ${upcomingToday.label}`,
//       scheduleSummary,
//     };
//   }

//   const firstTomorrow = candidates.sort((a, b) => a.openMin - b.openMin)[0];
//   return {
//     isOpenNow: false,
//     statusLabel: firstTomorrow
//       ? `Closed Now • Opens Tomorrow ${firstTomorrow.label}`
//       : 'Closed Today',
//     scheduleSummary,
//   };
// }

// function calculateHaversineKm(
//   lat1: number,
//   lon1: number,
//   lat2: number,
//   lon2: number
// ): number {
//   const toRad = (deg: number) => (deg * Math.PI) / 180;
//   const R = 6371;
//   const dLat = toRad(lat2 - lat1);
//   const dLon = toRad(lon2 - lon1);
//   const a =
//     Math.sin(dLat / 2) * Math.sin(dLat / 2) +
//     Math.cos(toRad(lat1)) *
//       Math.cos(toRad(lat2)) *
//       Math.sin(dLon / 2) *
//       Math.sin(dLon / 2);
//   const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
//   return Number((R * c).toFixed(2));
// }

// export const PublicStorefrontPage: React.FC = () => {
//   const { slug } = useParams<{ slug: string }>();
//   const [searchParams] = useSearchParams();

//   const [loading, setLoading] = useState(true);
//   const [notFound, setNotFound] = useState(false);

//   const [org, setOrg] = useState<Organization | null>(null);
//   const [outlet, setOutlet] = useState<Outlet | null>(null);
//   const [settings, setSettings] = useState<StorefrontOutletSettings | null>(null);
//   const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
//   const [categories, setCategories] = useState<StorefrontCategory[]>([]);
//   const [items, setItems] = useState<StorefrontItem[]>([]);
//   const [zones, setZones] = useState<DeliveryZoneInfo[]>([]);
//   const [loyalty, setLoyalty] = useState<LoyaltyConfig | null>(null);

//   const [selectedCatId, setSelectedCatId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');
//   const [vegOnly, setVegOnly] = useState(false);
//   const [customizingItem, setCustomizingItem] = useState<StorefrontItem | null>(null);
//   const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
//   const [selectedAddonIndices, setSelectedAddonIndices] = useState<number[]>([]);

//   const [cart, setCart] = useState<CartLineItem[]>([]);
//   const [cartOpen, setCartOpen] = useState(false);
//   const [walletModalOpen, setWalletModalOpen] = useState(false);

//   const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);

//   const tableParam = searchParams.get('table');
//   const sourceParam = searchParams.get('source');
//   const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
//     tableParam ? 'dine_in' : 'delivery'
//   );
//   const [tableNumber, setTableNumber] = useState<string>(tableParam ?? '');
//   const [customerName, setCustomerName] = useState('');
//   const [customerPhone, setCustomerPhone] = useState('');
//   const [deliveryAddress, setDeliveryAddress] = useState('');
//   const [customerLat, setCustomerLat] = useState<number | null>(null);
//   const [customerLng, setCustomerLng] = useState<number | null>(null);
//   const [locatingGps, setLocatingGps] = useState(false);
//   const [gpsError, setGpsError] = useState<string | null>(null);

//   const [couponInput, setCouponInput] = useState('');
//   const [appliedCoupon, setAppliedCoupon] = useState<{
//     code: string;
//     discount_type: 'percentage' | 'flat';
//     discount_value: number;
//     min_order_amount: number;
//     max_discount_amount: number | null;
//   } | null>(null);
//   const [couponMsg, setCouponMsg] = useState<string | null>(null);

//   const [customerWalletBalance, setCustomerWalletBalance] = useState<number>(0);
//   const [useWalletBalance, setUseWalletBalance] = useState<boolean>(false);
//   const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>('cod');

//   const [submittingOrder, setSubmittingOrder] = useState(false);
//   const [checkoutError, setCheckoutError] = useState<string | null>(null);
//   const [placedOrder, setPlacedOrder] = useState<PlacedOrderSummary | null>(null);
//   const [copiedOrderRef, setCopiedOrderRef] = useState(false);

//   // Customer In-App Voice Call Modal State (Messenger-style)
//   const [customerCallOpen, setCustomerCallOpen] = useState(false);
//   const [customerCallOutgoing, setCustomerCallOutgoing] = useState(false);

//   useEffect(() => {
//     let active = true;

//     const fetchStorefront = async () => {
//       if (!slug) return;
//       setLoading(true);
//       setNotFound(false);

//       const { data: outletData, error: outletErr } = await supabase
//         .from('outlets')
//         .select('*')
//         .eq('slug', slug)
//         .maybeSingle();

//       if (outletErr || !outletData) {
//         if (active) {
//           setNotFound(true);
//           setLoading(false);
//         }
//         return;
//       }

//       const typedOutlet = outletData as Outlet;

//       const [orgRes, settingsRes, catRes, itemRes, zoneRes, loyaltyRes] = await Promise.all([
//         supabase
//           .from('organizations')
//           .select('*')
//           .eq('id', typedOutlet.organization_id)
//           .single(),
//         supabase
//           .from('outlet_settings')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .maybeSingle(),
//         supabase
//           .from('menu_categories')
//           .select('id, name, sort_order')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('sort_order', { ascending: true }),
//         supabase
//           .from('menu_items')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .order('created_at', { ascending: true }),
//         supabase
//           .from('delivery_zones')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('radius_km', { ascending: true }),
//         supabase
//           .from('loyalty_programs')
//           .select('*')
//           .eq('organization_id', typedOutlet.organization_id)
//           .maybeSingle(),
//       ]);

//       if (!active) return;

//       const typedOrg = (orgRes.data as Organization) ?? null;
//       setOutlet(typedOutlet);
//       setOrg(typedOrg);
//       setSettings((settingsRes.data as StorefrontOutletSettings) ?? null);
//       setCategories((catRes.data as StorefrontCategory[]) ?? []);
//       setItems(
//         ((itemRes.data as StorefrontItem[]) ?? []).map((it) => ({
//           ...it,
//           variants: Array.isArray(it.variants) ? it.variants : [],
//           addons: Array.isArray(it.addons) ? it.addons : [],
//         }))
//       );
//       setZones((zoneRes.data as DeliveryZoneInfo[]) ?? []);
//       setLoyalty((loyaltyRes.data as LoyaltyConfig) ?? null);

//       if (typedOrg) {
//         const { data: planData } = await supabase
//           .from('subscription_plans')
//           .select('*')
//           .eq('code', typedOrg.plan_code)
//           .maybeSingle();
//         if (active && planData) {
//           setPlan(planData as SubscriptionPlan);
//         }

//         const storageKey = `menuorbit_ref_${typedOrg.id}`;
//         const urlRef = searchParams.get('ref');
//         if (urlRef && urlRef.trim()) {
//           const cleanRef = urlRef.trim().toUpperCase();
//           localStorage.setItem(storageKey, cleanRef);
//           setCapturedRefCode(cleanRef);
//         } else {
//           const existingRef = localStorage.getItem(storageKey);
//           if (existingRef) setCapturedRefCode(existingRef);
//         }
//       }

//       setLoading(false);
//     };

//     fetchStorefront();
//     return () => {
//       active = false;
//     };
//   }, [slug, searchParams]);

//   const planEval = useMemo(() => evaluateOrganizationPlan(org, plan, 3), [org, plan]);

//   const allowedOrderTypes = useMemo(() => {
//     const types: ('dine_in' | 'takeaway' | 'delivery')[] = [];
//     if ((settings?.enable_dine_in ?? true) && planEval.features.table_ordering !== 'none') {
//       types.push('dine_in');
//     }
//     if ((settings?.enable_takeaway ?? true) && planEval.features.takeaway) {
//       types.push('takeaway');
//     }
//     if ((settings?.enable_delivery ?? true) && planEval.features.delivery_management) {
//       types.push('delivery');
//     }
//     return types.length > 0 ? types : (['takeaway'] as ('dine_in' | 'takeaway' | 'delivery')[]);
//   }, [settings, planEval.features]);

//   useEffect(() => {
//     if (allowedOrderTypes.length > 0 && !allowedOrderTypes.includes(orderType)) {
//       setOrderType(
//         tableParam && allowedOrderTypes.includes('dine_in') ? 'dine_in' : allowedOrderTypes[0]
//       );
//     }
//   }, [allowedOrderTypes, orderType, tableParam]);

//   const checkCustomerWalletByPhone = useCallback(
//     async (phoneDigits: string) => {
//       if (!org?.id || phoneDigits.length !== 10) {
//         setCustomerWalletBalance(0);
//         return;
//       }
//       const { data } = await supabase.rpc('get_customer_wallet_hub', {
//         p_organization_id: org.id,
//         p_phone: phoneDigits,
//       });
//       const parsed = data as CustomerWalletHubData | null;
//       if (parsed?.found) {
//         setCustomerWalletBalance(Number(parsed.wallet_balance ?? 0));
//         if (parsed.full_name && !customerName) {
//           setCustomerName(parsed.full_name);
//         }
//       } else {
//         setCustomerWalletBalance(0);
//       }
//     },
//     [org?.id, customerName]
//   );

//   // Realtime Order Status, ETA, Rider & Incoming In-App Voice Call Listener
//   useEffect(() => {
//     if (!placedOrder?.order_id) return;

//     const refreshPlacedOrder = async () => {
//       const { data } = await supabase
//         .from('orders')
//         .select('status, estimated_minutes, assigned_rider_name')
//         .eq('id', placedOrder.order_id)
//         .maybeSingle();
//       if (data) {
//         setPlacedOrder((prev) =>
//           prev
//             ? {
//                 ...prev,
//                 status: data.status ?? prev.status,
//                 estimated_minutes: Number(data.estimated_minutes) || prev.estimated_minutes,
//                 assigned_rider_name: data.assigned_rider_name ?? null,
//               }
//             : null
//         );
//       }
//     };

//     const interval = setInterval(refreshPlacedOrder, 6000);

//     // Listen for incoming WebRTC voice call from restaurant / delivery rider while order is active
//     const callListener = supabase.channel(`order-voice-call-${placedOrder.order_id}`, {
//       config: { broadcast: { self: false } },
//     });

//     callListener
//       .on('broadcast', { event: 'webrtc-signal' }, ({ payload }) => {
//         if (payload?.kind === 'offer' && payload?.from !== 'customer') {
//           setCustomerCallOutgoing(false);
//           setCustomerCallOpen(true);
//         }
//       })
//       .subscribe();

//     return () => {
//       clearInterval(interval);
//       supabase.removeChannel(callListener);
//     };
//   }, [placedOrder?.order_id]);

//   const addToCart = (
//     item: StorefrontItem,
//     variant: VariantOption | null,
//     addons: AddonOption[]
//   ) => {
//     const basePrice = variant ? Number(variant.price) : Number(item.price);
//     const addonsTotal = addons.reduce((acc, a) => acc + Number(a.price), 0);
//     const unitPrice = basePrice + addonsTotal;

//     const addonNames = addons
//       .map((a) => a.name)
//       .sort()
//       .join('+');
//     const cartKey = `${item.id}::${variant?.name ?? 'std'}::${addonNames}`;

//     setCart((prev) => {
//       const existing = prev.find((line) => line.cartKey === cartKey);
//       if (existing) {
//         return prev.map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + 1 } : line
//         );
//       }
//       return [
//         ...prev,
//         {
//           cartKey,
//           menu_item_id: item.id,
//           name: item.name,
//           is_veg: item.is_veg,
//           variant_name: variant?.name ?? null,
//           addons,
//           unit_price: unitPrice,
//           quantity: 1,
//         },
//       ];
//     });
//   };

//   const handleItemAddClick = (item: StorefrontItem) => {
//     if ((item.variants && item.variants.length > 0) || (item.addons && item.addons.length > 0)) {
//       setCustomizingItem(item);
//       setSelectedVariantIdx(0);
//       setSelectedAddonIndices([]);
//     } else {
//       addToCart(item, null, []);
//     }
//   };

//   const updateLineQuantity = (cartKey: string, delta: number) => {
//     setCart((prev) =>
//       prev
//         .map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + delta } : line
//         )
//         .filter((line) => line.quantity > 0)
//     );
//   };

//   const maxRadiusKm = useMemo(() => {
//     if (zones.length > 0) {
//       return Math.max(...zones.map((z) => Number(z.radius_km) || 0));
//     }
//     return Number(settings?.max_delivery_radius_km ?? 8);
//   }, [zones, settings?.max_delivery_radius_km]);

//   const deliveryDistanceKm = useMemo(() => {
//     if (
//       orderType !== 'delivery' ||
//       outlet?.latitude === null ||
//       outlet?.latitude === undefined ||
//       outlet?.longitude === null ||
//       outlet?.longitude === undefined ||
//       customerLat === null ||
//       customerLng === null
//     ) {
//       return null;
//     }
//     return calculateHaversineKm(
//       Number(outlet.latitude),
//       Number(outlet.longitude),
//       customerLat,
//       customerLng
//     );
//   }, [orderType, outlet?.latitude, outlet?.longitude, customerLat, customerLng]);

//   const isOutOfDeliveryRadius =
//     orderType === 'delivery' &&
//     deliveryDistanceKm !== null &&
//     deliveryDistanceKm > maxRadiusKm;

//   const matchingDeliveryZone = useMemo(() => {
//     if (orderType !== 'delivery' || zones.length === 0) return null;
//     if (deliveryDistanceKm === null) return zones[0];
//     return zones.find((z) => Number(z.radius_km) >= deliveryDistanceKm) ?? null;
//   }, [orderType, zones, deliveryDistanceKm]);

//   const handleCaptureCustomerGps = () => {
//     setGpsError(null);
//     if (!navigator.geolocation) {
//       setGpsError('Geolocation is not supported by this browser.');
//       return;
//     }
//     setLocatingGps(true);
//     navigator.geolocation.getCurrentPosition(
//       (pos) => {
//         setCustomerLat(Number(pos.coords.latitude.toFixed(6)));
//         setCustomerLng(Number(pos.coords.longitude.toFixed(6)));
//         setLocatingGps(false);
//       },
//       (err) => {
//         setGpsError(`Location access denied: ${err.message}`);
//         setLocatingGps(false);
//       },
//       { enableHighAccuracy: true, timeout: 10000 }
//     );
//   };

//   const handleApplyCoupon = async () => {
//     if (!org?.id || !couponInput.trim()) return;
//     setCouponMsg(null);

//     const cleanCode = couponInput.trim().toUpperCase();
//     const { data, error } = await supabase
//       .from('coupons')
//       .select('*')
//       .eq('organization_id', org.id)
//       .eq('code', cleanCode)
//       .eq('is_active', true)
//       .maybeSingle();

//     if (error || !data) {
//       setAppliedCoupon(null);
//       setCouponMsg('Invalid or expired promo code.');
//       return;
//     }

//     if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has expired.');
//       return;
//     }

//     if (data.usage_limit !== null && data.used_count >= data.usage_limit) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has reached its redemption limit.');
//       return;
//     }

//     if (subtotal < Number(data.min_order_amount || 0)) {
//       setAppliedCoupon(null);
//       setCouponMsg(`Minimum order of ₹${data.min_order_amount} required for ${cleanCode}.`);
//       return;
//     }

//     setAppliedCoupon({
//       code: data.code,
//       discount_type: data.discount_type,
//       discount_value: Number(data.discount_value),
//       min_order_amount: Number(data.min_order_amount || 0),
//       max_discount_amount:
//         data.max_discount_amount !== null ? Number(data.max_discount_amount) : null,
//     });
//     setCouponMsg(`Promo ${data.code} applied!`);
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
//     [cart]
//   );

//   const couponDiscount = useMemo(() => {
//     if (!appliedCoupon || subtotal < appliedCoupon.min_order_amount) return 0;
//     if (appliedCoupon.discount_type === 'flat') {
//       return Math.min(subtotal, appliedCoupon.discount_value);
//     }
//     const rawPct = Math.round(((subtotal * appliedCoupon.discount_value) / 100) * 100) / 100;
//     return appliedCoupon.max_discount_amount
//       ? Math.min(rawPct, appliedCoupon.max_discount_amount)
//       : rawPct;
//   }, [appliedCoupon, subtotal]);

//   const maxWalletRedeemPct = Number(loyalty?.max_wallet_redeem_pct ?? 20);
//   const maxWalletUsable = useMemo(() => {
//     if (!useWalletBalance || customerWalletBalance <= 0) return 0;
//     const capByPct =
//       Math.round(((Math.max(0, subtotal - couponDiscount) * maxWalletRedeemPct) / 100) * 100) /
//       100;
//     return Math.min(customerWalletBalance, capByPct);
//   }, [useWalletBalance, customerWalletBalance, subtotal, couponDiscount, maxWalletRedeemPct]);

//   const deliveryFee = useMemo(() => {
//     if (orderType !== 'delivery' || !matchingDeliveryZone) return 0;
//     if (
//       matchingDeliveryZone.free_delivery_above !== null &&
//       subtotal >= Number(matchingDeliveryZone.free_delivery_above)
//     ) {
//       return 0;
//     }
//     return Number(matchingDeliveryZone.delivery_fee || 0);
//   }, [orderType, matchingDeliveryZone, subtotal]);

//   const taxPct = Number(settings?.tax_percent ?? 0);
//   const taxAmount = useMemo(() => {
//     const taxable = Math.max(0, subtotal - couponDiscount - maxWalletUsable);
//     return Math.round(((taxable * taxPct) / 100) * 100) / 100;
//   }, [subtotal, couponDiscount, maxWalletUsable, taxPct]);

//   const grandTotal = Math.max(
//     0,
//     subtotal - couponDiscount - maxWalletUsable + deliveryFee + taxAmount
//   );

//   const minOrderRequired =
//     orderType === 'delivery' && matchingDeliveryZone
//       ? Number(matchingDeliveryZone.min_order_amount || 0)
//       : 0;
//   const belowMinOrder = orderType === 'delivery' && subtotal < minOrderRequired;

//   const handlePlaceOrder = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!org || !outlet || cart.length === 0) return;

//     if (isOutOfDeliveryRadius) {
//       setCheckoutError(
//         `Your location is ${deliveryDistanceKm} km away, outside our ${maxRadiusKm} km delivery radius.`
//       );
//       return;
//     }

//     if (belowMinOrder) {
//       setCheckoutError(`Minimum order for delivery is ₹${minOrderRequired}.`);
//       return;
//     }

//     setSubmittingOrder(true);
//     setCheckoutError(null);

//     const itemsPayload = cart.map((line) => ({
//       menu_item_id: line.menu_item_id,
//       name: line.name,
//       variant_name: line.variant_name,
//       addons: line.addons,
//       unit_price: line.unit_price,
//       quantity: line.quantity,
//     }));

//     const { data, error } = await supabase.rpc('submit_public_storefront_order', {
//       p_organization_id: org.id,
//       p_outlet_id: outlet.id,
//       p_order_type: orderType,
//       p_customer_name: customerName.trim(),
//       p_customer_phone: customerPhone.trim(),
//       p_delivery_address: orderType === 'delivery' ? deliveryAddress.trim() : null,
//       p_delivery_lat: orderType === 'delivery' ? customerLat : null,
//       p_delivery_lng: orderType === 'delivery' ? customerLng : null,
//       p_delivery_distance_km: orderType === 'delivery' ? deliveryDistanceKm : null,
//       p_table_number: orderType === 'dine_in' ? tableNumber.trim() : null,
//       p_coupon_code: appliedCoupon?.code ?? null,
//       p_wallet_redeem_requested: maxWalletUsable,
//       p_ref_code: capturedRefCode,
//       p_payment_method: paymentMethod,
//       p_source_channel: sourceParam || (tableParam ? 'qr_table' : 'direct_link'),
//       p_items: itemsPayload,
//     });

//     if (error) {
//       setCheckoutError(error.message);
//       setSubmittingOrder(false);
//       return;
//     }

//     const result = data as {
//       order_id: string;
//       order_number: string;
//       total_amount: number;
//       referral_code: string;
//       wallet_balance: number;
//     };

//     setPlacedOrder({
//       order_id: result.order_id,
//       order_number: result.order_number,
//       total_amount: result.total_amount,
//       referral_code: result.referral_code,
//       wallet_balance: result.wallet_balance,
//       status: 'pending',
//       estimated_minutes: 35,
//       assigned_rider_name: null,
//     });
//     setCart([]);
//     setCartOpen(false);
//     setSubmittingOrder(false);
//   };

//   if (loading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Loading Restaurant Menu...
//       </div>
//     );
//   }

//   if (notFound || !org || !outlet) {
//     return (
//       <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
//         <Store className="h-12 w-12 text-slate-300" />
//         <h1 className="mt-3 text-xl font-bold text-slate-900">Storefront Not Found</h1>
//         <p className="mt-1 text-sm text-slate-500">
//           Please check the restaurant QR code or ordering URL and try again.
//         </p>
//       </div>
//     );
//   }

//   const isPausedByTimer = Boolean(
//     outlet.paused_until && new Date(outlet.paused_until).getTime() > Date.now()
//   );
//   const operatingStatus = evaluateOperatingStatus(settings?.operating_hours);

//   const isAcceptingOrders =
//     Boolean(outlet.is_accepting_orders) &&
//     !isPausedByTimer &&
//     !planEval.isExpiredOrSuspended &&
//     operatingStatus.isOpenNow;

//   const filteredMenu = items.filter((item) => {
//     if (vegOnly && !item.is_veg) return false;
//     if (selectedCatId !== 'all' && item.category_id !== selectedCatId) return false;
//     if (!searchQuery.trim()) return true;
//     const q = searchQuery.toLowerCase();
//     return (
//       item.name.toLowerCase().includes(q) ||
//       (item.description ?? '').toLowerCase().includes(q)
//     );
//   });

//   const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2hv1.vercel.app';
//   const customerOwnShareLink = placedOrder?.referral_code
//     ? `${originUrl}/r/${outlet.slug}?ref=${placedOrder.referral_code}`
//     : '';
//   const whatsappShareText = `Order directly from ${org.brand_name} using my VIP link & get exclusive rewards! 🍽️👉 ${customerOwnShareLink}`;
//   const whatsappShareHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappShareText)}`;

//   const isOrderActiveForCall =
//     placedOrder && !['completed', 'cancelled'].includes(placedOrder.status);

//   return (
//     <div className="min-h-screen bg-slate-50 pb-28 text-slate-900">
//       {capturedRefCode && (
//         <div className="bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white">
//           <span className="inline-flex items-center gap-1.5">
//             <Gift className="h-3.5 w-3.5" />
//             VIP Invite Code <strong>{capturedRefCode}</strong> applied! Order directly from{' '}
//             {org.brand_name} to unlock rewards.
//           </span>
//         </div>
//       )}

//       <header className="border-b border-slate-200 bg-white">
//         {/* Cover Banner Image */}
//         <div className="relative z-0 h-44 w-full overflow-hidden bg-slate-900 sm:h-56">
//           {outlet.cover_url ? (
//             <img
//               src={outlet.cover_url}
//               alt={org.brand_name}
//               className="h-full w-full object-cover opacity-90"
//             />
//           ) : (
//             <div className="flex h-full w-full items-center justify-center bg-gradient-to-r from-orange-600 to-amber-600 text-white/20">
//               <Utensils className="h-16 w-16" />
//             </div>
//           )}

//           <button
//             type="button"
//             onClick={() => setWalletModalOpen(true)}
//             className="absolute right-4 top-4 z-20 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-md backdrop-blur-xs hover:bg-white"
//           >
//             <Wallet className="h-3.5 w-3.5 text-orange-600" />
//             My Wallet &amp; Refer
//           </button>
//         </div>

//         {/* Overlapping Logo & Brand Info (relative z-10 sits cleanly ABOVE cover image) */}
//         <div className="relative z-10 mx-auto max-w-3xl px-4 pb-5">
//           <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
//             <div className="flex items-end gap-3.5">
//               {org.logo_url ? (
//                 <img
//                   src={org.logo_url}
//                   alt={org.brand_name}
//                   className="h-24 w-24 shrink-0 rounded-2xl border-4 border-white bg-white object-cover shadow-lg"
//                 />
//               ) : (
//                 <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border-4 border-white bg-orange-600 text-2xl font-extrabold text-white shadow-lg">
//                   {org.brand_name.slice(0, 2).toUpperCase()}
//                 </div>
//               )}

//               <div className="pb-1">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
//                     {org.brand_name}
//                   </h1>
//                   {outlet.is_pure_veg && (
//                     <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold text-green-800">
//                       <Leaf className="h-3 w-3" />
//                       100% Pure Veg
//                     </span>
//                   )}
//                 </div>
//                 <p className="text-xs font-medium text-slate-500">
//                   {outlet.name}
//                   {outlet.city ? ` • ${outlet.city}` : ''}
//                   {outlet.description ? ` — ${outlet.description}` : ''}
//                 </p>
//               </div>
//             </div>

//             <div className="text-right">
//               {isAcceptingOrders ? (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
//                   <span className="h-2 w-2 rounded-full bg-emerald-500" />
//                   {operatingStatus.statusLabel}
//                 </span>
//               ) : (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
//                   <Clock className="h-3.5 w-3.5" />
//                   {!outlet.is_accepting_orders || isPausedByTimer
//                     ? 'Temporarily Paused'
//                     : operatingStatus.statusLabel}
//                 </span>
//               )}
//               <div className="mt-1 text-[11px] font-medium text-slate-500">
//                 {operatingStatus.scheduleSummary}
//               </div>
//             </div>
//           </div>

//           {tableParam && (
//             <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800">
//               <Utensils className="h-3.5 w-3.5" />
//               Ordering for Table #{tableParam}
//             </div>
//           )}
//         </div>
//       </header>

//       <main className="mx-auto max-w-3xl space-y-6 px-4 pt-5">
//         {/* Live Order Tracking Card */}
//         {placedOrder && (
//           <div className="space-y-4 rounded-3xl border-2 border-emerald-500 bg-white p-6 shadow-md">
//             <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
//               <div className="flex items-center gap-2.5">
//                 <CheckCircle2 className="h-7 w-7 text-emerald-600" />
//                 <div>
//                   <div className="text-xs font-bold uppercase text-emerald-700">
//                     Order Confirmed • {placedOrder.order_number}
//                   </div>
//                   <h2 className="text-lg font-extrabold text-slate-900">
//                     Status:{' '}
//                     <span className="uppercase text-orange-600">
//                       {placedOrder.status.replace(/_/g, ' ')}
//                     </span>
//                   </h2>
//                   {isOrderActiveForCall && (
//                     <div className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-slate-600">
//                       <Clock className="h-3.5 w-3.5 text-orange-600" />
//                       Approx. Time: ~{placedOrder.estimated_minutes} mins
//                     </div>
//                   )}
//                 </div>
//               </div>

//               <div className="text-right">
//                 <div className="text-xs text-slate-500">Total Payable</div>
//                 <div className="text-xl font-extrabold text-slate-900">
//                   ₹{Number(placedOrder.total_amount).toFixed(2)}
//                 </div>
//               </div>
//             </div>

//             {/* Messenger-Style In-App Call Strip (Customer <-> Delivery Rider / Restaurant) */}
//             {isOrderActiveForCall && (
//               <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                 <div className="flex items-center gap-2.5">
//                   <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
//                     <Bike className="h-5 w-5" />
//                   </div>
//                   <div>
//                     <div className="text-xs font-extrabold text-slate-900">
//                       {placedOrder.assigned_rider_name
//                         ? `Delivery Rider: ${placedOrder.assigned_rider_name}`
//                         : `${org.brand_name} Kitchen & Dispatch`}
//                     </div>
//                     <div className="text-[11px] text-slate-500">
//                       Private in-app voice call • Active until delivery
//                     </div>
//                   </div>
//                 </div>

//                 <button
//                   type="button"
//                   onClick={() => {
//                     setCustomerCallOutgoing(true);
//                     setCustomerCallOpen(true);
//                   }}
//                   className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
//                 >
//                   <PhoneCall className="h-3.5 w-3.5" />
//                   {placedOrder.assigned_rider_name ? 'Call Delivery Rider' : 'In-App Call Kitchen'}
//                 </button>
//               </div>
//             )}

//             {/* Personal Affiliate Share Box */}
//             {placedOrder.referral_code && (
//               <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4">
//                 <div className="text-xs font-extrabold text-orange-950">
//                   🎁 Share your personal link — earn wallet cash every time your friends order from{' '}
//                   {org.brand_name}!
//                 </div>
//                 <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">
//                   {customerOwnShareLink}
//                 </div>
//                 <div className="mt-3 grid grid-cols-2 gap-2">
//                   <button
//                     type="button"
//                     onClick={async () => {
//                       await navigator.clipboard.writeText(customerOwnShareLink);
//                       setCopiedOrderRef(true);
//                       setTimeout(() => setCopiedOrderRef(false), 2500);
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                   >
//                     {copiedOrderRef ? (
//                       <>
//                         <Check className="h-3.5 w-3.5 text-emerald-600" />
//                         Copied!
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3.5 w-3.5" />
//                         Copy My Link
//                       </>
//                     )}
//                   </button>
//                   <a
//                     href={whatsappShareHref}
//                     target="_blank"
//                     rel="noopener noreferrer"
//                     onClick={async () => {
//                       try {
//                         await navigator.clipboard.writeText(customerOwnShareLink);
//                       } catch {
//                         // Ignore clipboard fallback
//                       }
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
//                   >
//                     <Share2 className="h-3.5 w-3.5" />
//                     Share on WhatsApp
//                   </a>
//                 </div>
//               </div>
//             )}
//           </div>
//         )}

//         {/* Search & Veg Filter */}
//         <div className="flex flex-wrap items-center gap-2.5">
//           <div className="relative min-w-[200px] flex-1">
//             <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
//             <input
//               type="text"
//               value={searchQuery}
//               onChange={(e) => setSearchQuery(e.target.value)}
//               placeholder="Search dishes, biryani, thali..."
//               className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm shadow-2xs focus:border-orange-500 focus:outline-none"
//             />
//           </div>
//           {!outlet.is_pure_veg && (
//             <button
//               type="button"
//               onClick={() => setVegOnly((v) => !v)}
//               className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
//                 vegOnly
//                   ? 'border-green-600 bg-green-600 text-white'
//                   : 'border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               <Leaf className="h-3.5 w-3.5" />
//               Veg Only
//             </button>
//           )}
//         </div>

//         {/* Category Pills */}
//         <div className="flex gap-2 overflow-x-auto pb-1">
//           <button
//             type="button"
//             onClick={() => setSelectedCatId('all')}
//             className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//               selectedCatId === 'all'
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700'
//             }`}
//           >
//             All ({items.length})
//           </button>
//           {categories.map((cat) => (
//             <button
//               key={cat.id}
//               type="button"
//               onClick={() => setSelectedCatId(cat.id)}
//               className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//                 selectedCatId === cat.id
//                   ? 'bg-orange-600 text-white'
//                   : 'border border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               {cat.name}
//             </button>
//           ))}
//         </div>

//         {/* Menu Dish List */}
//         <div className="space-y-3">
//           {filteredMenu.map((item) => {
//             const totalQtyInCart = cart
//               .filter((c) => c.menu_item_id === item.id)
//               .reduce((sum, c) => sum + c.quantity, 0);

//             return (
//               <div
//                 key={item.id}
//                 className={`flex items-start justify-between gap-4 rounded-2xl border bg-white p-4 shadow-2xs ${
//                   item.is_available ? 'border-slate-200' : 'border-slate-200 opacity-60'
//                 }`}
//               >
//                 <div className="flex-1">
//                   <div className="flex items-center gap-2">
//                     <span
//                       className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
//                         item.is_veg ? 'border-green-600' : 'border-red-600'
//                       }`}
//                     >
//                       <span
//                         className={`h-2 w-2 rounded-full ${
//                           item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                         }`}
//                       />
//                     </span>
//                     <h3 className="font-bold text-slate-900">{item.name}</h3>
//                   </div>

//                   <div className="mt-1 text-sm font-extrabold text-slate-900">
//                     ₹{Number(item.price).toFixed(0)}
//                     {item.variants?.length > 0 && (
//                       <span className="ml-2 text-xs font-medium text-slate-500">
//                         ({item.variants.map((v) => v.name).join(' / ')})
//                       </span>
//                     )}
//                   </div>

//                   {item.description && (
//                     <p className="mt-1 text-xs leading-relaxed text-slate-500">
//                       {item.description}
//                     </p>
//                   )}
//                 </div>

//                 <div className="flex flex-col items-center gap-2">
//                   {item.image_url && (
//                     <img
//                       src={item.image_url}
//                       alt={item.name}
//                       className="h-20 w-24 rounded-xl border border-slate-100 object-cover"
//                     />
//                   )}

//                   {!item.is_available ? (
//                     <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
//                       Sold Out
//                     </span>
//                   ) : (
//                     <button
//                       type="button"
//                       disabled={!isAcceptingOrders}
//                       onClick={() => handleItemAddClick(item)}
//                       className="inline-flex items-center gap-1 rounded-xl border border-orange-600 bg-orange-50 px-4 py-1.5 text-xs font-extrabold text-orange-700 hover:bg-orange-600 hover:text-white disabled:opacity-50"
//                     >
//                       <Plus className="h-3.5 w-3.5" />
//                       {totalQtyInCart > 0 ? `Add (${totalQtyInCart})` : 'ADD'}
//                     </button>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>

//         <footer className="border-t border-slate-200 pt-6 text-center text-xs leading-relaxed text-slate-500">
//           Powered by <strong>MenuOrbit Software</strong>. Food preparation, quality, quantity, and
//           delivery are fulfilled directly by <strong>{org.brand_name}</strong>.
//         </footer>
//       </main>

//       {cart.length > 0 && isAcceptingOrders && (
//         <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
//           <button
//             type="button"
//             onClick={() => setCartOpen(true)}
//             className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-white shadow-xl hover:bg-orange-700"
//           >
//             <div className="flex items-center gap-3">
//               <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 font-extrabold">
//                 {cart.reduce((sum, l) => sum + l.quantity, 0)}
//               </div>
//               <div className="text-left">
//                 <div className="text-xs font-semibold opacity-90">
//                   {cart.length} item(s) selected
//                 </div>
//                 <div className="text-base font-extrabold">₹{subtotal.toFixed(0)} + taxes/fees</div>
//               </div>
//             </div>
//             <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
//               View Cart &amp; Checkout
//               <ShoppingBag className="h-4 w-4" />
//             </div>
//           </button>
//         </div>
//       )}

//       {/* Variant & Add-On Modal */}
//       {customizingItem && (
//         <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
//           <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-lg font-extrabold text-slate-900">{customizingItem.name}</h3>
//               <button
//                 type="button"
//                 onClick={() => setCustomizingItem(null)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <div className="mt-4 space-y-4">
//               {customizingItem.variants.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Select Portion</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.variants.map((v, idx) => (
//                       <label
//                         key={idx}
//                         className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-sm font-semibold ${
//                           selectedVariantIdx === idx
//                             ? 'border-orange-600 bg-orange-50'
//                             : 'border-slate-200'
//                         }`}
//                       >
//                         <div className="flex items-center gap-2">
//                           <input
//                             type="radio"
//                             name="variant"
//                             checked={selectedVariantIdx === idx}
//                             onChange={() => setSelectedVariantIdx(idx)}
//                             className="accent-orange-600"
//                           />
//                           <span>{v.name}</span>
//                         </div>
//                         <span>₹{v.price}</span>
//                       </label>
//                     ))}
//                   </div>
//                 </div>
//               )}

//               {customizingItem.addons.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Extra Add-ons</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.addons.map((a, idx) => {
//                       const checked = selectedAddonIndices.includes(idx);
//                       return (
//                         <label
//                           key={idx}
//                           className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"
//                         >
//                           <div className="flex items-center gap-2">
//                             <input
//                               type="checkbox"
//                               checked={checked}
//                               onChange={(e) => {
//                                 if (e.target.checked) {
//                                   setSelectedAddonIndices((prev) => [...prev, idx]);
//                                 } else {
//                                   setSelectedAddonIndices((prev) =>
//                                     prev.filter((i) => i !== idx)
//                                   );
//                                 }
//                               }}
//                               className="accent-orange-600"
//                             />
//                             <span>{a.name}</span>
//                           </div>
//                           <span className="font-semibold">+₹{a.price}</span>
//                         </label>
//                       );
//                     })}
//                   </div>
//                 </div>
//               )}

//               <button
//                 type="button"
//                 onClick={() => {
//                   const chosenVar =
//                     customizingItem.variants.length > 0
//                       ? customizingItem.variants[selectedVariantIdx] ?? null
//                       : null;
//                   const chosenAddons = selectedAddonIndices
//                     .map((i) => customizingItem.addons[i])
//                     .filter(Boolean);
//                   addToCart(customizingItem, chosenVar, chosenAddons);
//                   setCustomizingItem(null);
//                 }}
//                 className="w-full rounded-2xl bg-orange-600 py-3 text-sm font-extrabold text-white hover:bg-orange-700"
//               >
//                 Add Item to Cart
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* Checkout Drawer */}
//       {cartOpen && (
//         <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60">
//           <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
//               <h3 className="text-lg font-extrabold text-slate-900">Your Order &amp; Checkout</h3>
//               <button
//                 type="button"
//                 onClick={() => setCartOpen(false)}
//                 className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handlePlaceOrder} className="flex-1 space-y-5 overflow-y-auto p-5">
//               <div className="space-y-2.5">
//                 {cart.map((line) => (
//                   <div
//                     key={line.cartKey}
//                     className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
//                   >
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {line.name} {line.variant_name ? `(${line.variant_name})` : ''}
//                       </div>
//                       {line.addons.length > 0 && (
//                         <div className="text-[11px] text-slate-500">
//                           + {line.addons.map((a) => a.name).join(', ')}
//                         </div>
//                       )}
//                       <div className="mt-0.5 font-semibold text-slate-700">
//                         ₹{(line.unit_price * line.quantity).toFixed(0)}
//                       </div>
//                     </div>

//                     <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, -1)}
//                         className="p-0.5 text-slate-700"
//                       >
//                         <Minus className="h-3.5 w-3.5" />
//                       </button>
//                       <span className="font-extrabold">{line.quantity}</span>
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, 1)}
//                         className="p-0.5 text-orange-600"
//                       >
//                         <Plus className="h-3.5 w-3.5" />
//                       </button>
//                     </div>
//                   </div>
//                 ))}
//               </div>

//               <div>
//                 <label className="block text-xs font-bold uppercase text-slate-500">
//                   Order Type
//                 </label>
//                 <div className="mt-2 grid grid-cols-3 gap-2">
//                   {allowedOrderTypes.includes('delivery') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('delivery')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'delivery'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Truck className="h-3.5 w-3.5" />
//                       Delivery
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('takeaway') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('takeaway')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'takeaway'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <ShoppingBag className="h-3.5 w-3.5" />
//                       Takeaway
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('dine_in') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('dine_in')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'dine_in'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Utensils className="h-3.5 w-3.5" />
//                       Dine-In
//                     </button>
//                   )}
//                 </div>
//               </div>

//               <div className="grid gap-3 sm:grid-cols-2">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Your Name *</label>
//                   <input
//                     type="text"
//                     required
//                     value={customerName}
//                     onChange={(e) => setCustomerName(e.target.value)}
//                     placeholder="Full Name"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     10-Digit Mobile *
//                   </label>
//                   <input
//                     type="tel"
//                     required
//                     maxLength={10}
//                     value={customerPhone}
//                     onChange={(e) => {
//                       const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
//                       setCustomerPhone(digits);
//                       if (digits.length === 10) {
//                         checkCustomerWalletByPhone(digits);
//                       }
//                     }}
//                     placeholder="98XXXXXXXX"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
//                   />
//                 </div>
//               </div>

//               {orderType === 'dine_in' && (
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     Table Number *
//                   </label>
//                   <input
//                     type="text"
//                     required
//                     value={tableNumber}
//                     onChange={(e) => setTableNumber(e.target.value)}
//                     placeholder="e.g., 4"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
//                   />
//                 </div>
//               )}

//               {orderType === 'delivery' && (
//                 <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                   <div className="flex items-center justify-between">
//                     <span className="text-xs font-bold text-slate-800">
//                       Delivery Location &amp; Distance Check (Max {maxRadiusKm} km)
//                     </span>
//                     <button
//                       type="button"
//                       onClick={handleCaptureCustomerGps}
//                       disabled={locatingGps}
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white"
//                     >
//                       <Navigation className="h-3 w-3 text-orange-400" />
//                       {locatingGps ? 'Locating...' : 'Verify My GPS'}
//                     </button>
//                   </div>

//                   {deliveryDistanceKm !== null && (
//                     <div
//                       className={`rounded-xl px-3 py-2 text-xs font-semibold ${
//                         isOutOfDeliveryRadius
//                           ? 'border border-red-300 bg-red-50 text-red-800'
//                           : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
//                       }`}
//                     >
//                       <div className="flex items-center gap-1.5">
//                         <MapPin className="h-4 w-4 shrink-0" />
//                         <span>
//                           Distance from kitchen: <strong>{deliveryDistanceKm} km</strong> (Limit:{' '}
//                           {maxRadiusKm} km)
//                         </span>
//                       </div>

//                       {isOutOfDeliveryRadius && (
//                         <div className="mt-2">
//                           <p className="text-[11px]">
//                             Sorry, your location is outside our {maxRadiusKm} km delivery radius.
//                           </p>
//                           <button
//                             type="button"
//                             onClick={() => setOrderType('takeaway')}
//                             className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
//                           >
//                             Switch to Takeaway / Pickup
//                           </button>
//                         </div>
//                       )}
//                     </div>
//                   )}

//                   {gpsError && <div className="text-xs text-red-600">{gpsError}</div>}

//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       Complete Delivery Address *
//                     </label>
//                     <textarea
//                       required
//                       rows={2}
//                       value={deliveryAddress}
//                       onChange={(e) => setDeliveryAddress(e.target.value)}
//                       placeholder="Flat/House No., Building, Landmark, Area..."
//                       className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
//                     />
//                   </div>
//                 </div>
//               )}

//               <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5">
//                 <div className="flex items-center gap-2">
//                   <Ticket className="h-4 w-4 text-orange-600" />
//                   <span className="text-xs font-bold text-slate-800">Apply Promo Code</span>
//                 </div>
//                 <div className="flex gap-2">
//                   <input
//                     type="text"
//                     value={couponInput}
//                     onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
//                     placeholder="Enter coupon code"
//                     className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-bold uppercase"
//                   />
//                   <button
//                     type="button"
//                     onClick={handleApplyCoupon}
//                     className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
//                   >
//                     Apply
//                   </button>
//                 </div>
//                 {couponMsg && (
//                   <div
//                     className={`text-xs font-semibold ${
//                       appliedCoupon ? 'text-emerald-700' : 'text-red-600'
//                     }`}
//                   >
//                     {couponMsg}
//                   </div>
//                 )}
//               </div>

//               {customerWalletBalance > 0 && (
//                 <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs">
//                   <div>
//                     <div className="font-extrabold text-orange-950">
//                       Use {org.brand_name} Wallet (₹{customerWalletBalance.toFixed(0)} available)
//                     </div>
//                     <div className="text-[11px] text-orange-800">
//                       Redeem up to {maxWalletRedeemPct}% of order value on this checkout
//                     </div>
//                   </div>
//                   <input
//                     type="checkbox"
//                     checked={useWalletBalance}
//                     onChange={(e) => setUseWalletBalance(e.target.checked)}
//                     className="h-4 w-4 accent-orange-600"
//                   />
//                 </label>
//               )}

//               <div className="grid grid-cols-2 gap-2">
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('cod')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'cod'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   Pay on Delivery / Counter
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('online')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'online'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   UPI / Online Payment
//                 </button>
//               </div>

//               <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-xs">
//                 <div className="flex justify-between text-slate-600">
//                   <span>Item Subtotal</span>
//                   <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
//                 </div>
//                 {couponDiscount > 0 && (
//                   <div className="flex justify-between text-emerald-700">
//                     <span>Promo Discount ({appliedCoupon?.code})</span>
//                     <span className="font-bold">-₹{couponDiscount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {maxWalletUsable > 0 && (
//                   <div className="flex justify-between text-orange-700">
//                     <span>Wallet Cash Redeemed</span>
//                     <span className="font-bold">-₹{maxWalletUsable.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {orderType === 'delivery' && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>Delivery Fee</span>
//                     <span className="font-semibold">
//                       {deliveryFee === 0 ? 'FREE' : `₹${deliveryFee.toFixed(2)}`}
//                     </span>
//                   </div>
//                 )}
//                 {taxAmount > 0 && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>GST / Taxes ({taxPct}%)</span>
//                     <span className="font-semibold">₹{taxAmount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
//                   <span>Grand Total</span>
//                   <span>₹{grandTotal.toFixed(2)}</span>
//                 </div>
//               </div>

//               {belowMinOrder && (
//                 <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
//                   <AlertTriangle className="h-4 w-4 shrink-0" />
//                   Add ₹{(minOrderRequired - subtotal).toFixed(0)} more to reach the ₹
//                   {minOrderRequired} minimum delivery order.
//                 </div>
//               )}

//               {checkoutError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
//                   {checkoutError}
//                 </div>
//               )}

//               <button
//                 type="submit"
//                 disabled={submittingOrder || isOutOfDeliveryRadius || belowMinOrder}
//                 className="w-full rounded-2xl bg-orange-600 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-orange-700 disabled:opacity-50"
//               >
//                 {submittingOrder
//                   ? 'Placing Direct Order...'
//                   : `Place Order • ₹${grandTotal.toFixed(2)}`}
//               </button>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* Customer Messenger-Style In-App Voice Call Modal */}
//       {placedOrder && (
//         <InAppVoiceCallModal
//           isOpen={customerCallOpen}
//           onClose={() => setCustomerCallOpen(false)}
//           orderId={placedOrder.order_id}
//           orderNumber={placedOrder.order_number}
//           orderStatus={placedOrder.status}
//           localRole="customer"
//           localDisplayName={customerName || 'Customer'}
//           remoteDisplayName={
//             placedOrder.assigned_rider_name
//               ? `Rider: ${placedOrder.assigned_rider_name}`
//               : org.brand_name
//           }
//           autoStartOutgoing={customerCallOutgoing}
//         />
//       )}

//       <CustomerWalletModal
//         isOpen={walletModalOpen}
//         onClose={() => setWalletModalOpen(false)}
//         organizationId={org.id}
//         brandName={org.brand_name}
//         outletSlug={outlet.slug}
//         initialPhone={customerPhone}
//         onWalletLoaded={(w) => {
//           if (w.found) {
//             setCustomerPhone(w.phone);
//             setCustomerWalletBalance(Number(w.wallet_balance ?? 0));
//           }
//         }}
//       />
//     </div>
//   );
// };


// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import { useParams, useSearchParams } from 'react-router-dom';
// import {
//   Leaf,
//   MapPin,
//   Search,
//   ShoppingBag,
//   Plus,
//   Minus,
//   X,
//   Wallet,
//   Gift,
//   Navigation,
//   AlertTriangle,
//   CheckCircle2,
//   Ticket,
//   Copy,
//   Check,
//   Share2,
//   Clock,
//   Utensils,
//   Store,
//   Truck,
// } from 'lucide-react';
// import { supabase } from '@/lib/supabase';
// import { evaluateOrganizationPlan } from '@/hooks/usePlanFeatures';
// import {
//   CustomerWalletModal,
//   type CustomerWalletHubData,
// } from '@/components/CustomerWalletModal';
// import type {
//   Organization,
//   Outlet,
//   OutletSettings,
//   SubscriptionPlan,
// } from '@/types/database';

// interface OperatingSessionConfig {
//   enabled: boolean;
//   open: string;
//   close: string;
// }

// interface OperatingHoursConfig {
//   morning?: OperatingSessionConfig;
//   evening?: OperatingSessionConfig;
// }

// interface StorefrontOutletSettings extends OutletSettings {
//   enable_dine_in?: boolean;
//   enable_takeaway?: boolean;
//   enable_delivery?: boolean;
//   operating_hours?: OperatingHoursConfig | null;
// }

// interface StorefrontCategory {
//   id: string;
//   name: string;
//   sort_order: number;
// }

// interface VariantOption {
//   name: string;
//   price: number;
// }

// interface AddonOption {
//   name: string;
//   price: number;
// }

// interface StorefrontItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   description: string | null;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
//   image_url: string | null;
//   variants: VariantOption[];
//   addons: AddonOption[];
// }

// interface DeliveryZoneInfo {
//   id: string;
//   zone_name: string;
//   radius_km: number;
//   min_order_amount: number;
//   delivery_fee: number;
//   free_delivery_above: number | null;
// }

// interface LoyaltyConfig {
//   is_enabled: boolean;
//   reward_type: 'percentage' | 'flat';
//   reward_value: number;
//   is_recurring: boolean;
//   max_wallet_redeem_pct: number;
// }

// interface CartLineItem {
//   cartKey: string;
//   menu_item_id: string;
//   name: string;
//   is_veg: boolean;
//   variant_name: string | null;
//   addons: AddonOption[];
//   unit_price: number;
//   quantity: number;
// }

// interface PlacedOrderSummary {
//   order_id: string;
//   order_number: string;
//   total_amount: number;
//   referral_code: string;
//   wallet_balance: number;
//   status: string;
// }

// function parseMinutes(hhmm: string): number {
//   const [h, m] = hhmm.split(':').map((v) => Number(v) || 0);
//   return h * 60 + m;
// }

// function format12Hour(hhmm: string): string {
//   const [hRaw, mRaw] = hhmm.split(':').map((v) => Number(v) || 0);
//   const period = hRaw >= 12 ? 'PM' : 'AM';
//   const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
//   return `${h12}:${String(mRaw).padStart(2, '0')} ${period}`;
// }

// function isWithinSession(nowMinutes: number, session?: OperatingSessionConfig): boolean {
//   if (!session || !session.enabled || !session.open || !session.close) return false;
//   const openMin = parseMinutes(session.open);
//   const closeMin = parseMinutes(session.close);
//   if (closeMin >= openMin) {
//     return nowMinutes >= openMin && nowMinutes <= closeMin;
//   }
//   // Overnight session (e.g., 19:00 to 01:30)
//   return nowMinutes >= openMin || nowMinutes <= closeMin;
// }

// function evaluateOperatingStatus(hours?: OperatingHoursConfig | null): {
//   isOpenNow: boolean;
//   statusLabel: string;
//   scheduleSummary: string;
// } {
//   const morning = hours?.morning ?? { enabled: true, open: '11:00', close: '15:30' };
//   const evening = hours?.evening ?? { enabled: true, open: '19:00', close: '23:00' };

//   const parts: string[] = [];
//   if (morning.enabled) {
//     parts.push(`Morning: ${format12Hour(morning.open)} – ${format12Hour(morning.close)}`);
//   }
//   if (evening.enabled) {
//     parts.push(`Evening: ${format12Hour(evening.open)} – ${format12Hour(evening.close)}`);
//   }
//   const scheduleSummary = parts.length > 0 ? parts.join('  |  ') : 'Closed Today';

//   const now = new Date();
//   const nowMinutes = now.getHours() * 60 + now.getMinutes();

//   if (isWithinSession(nowMinutes, morning)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(morning.close)}`,
//       scheduleSummary,
//     };
//   }

//   if (isWithinSession(nowMinutes, evening)) {
//     return {
//       isOpenNow: true,
//       statusLabel: `Open Now • Closes at ${format12Hour(evening.close)}`,
//       scheduleSummary,
//     };
//   }

//   // Determine next opening session today or tomorrow
//   const candidates: { openMin: number; label: string }[] = [];
//   if (morning.enabled) {
//     candidates.push({
//       openMin: parseMinutes(morning.open),
//       label: `Morning (${format12Hour(morning.open)})`,
//     });
//   }
//   if (evening.enabled) {
//     candidates.push({
//       openMin: parseMinutes(evening.open),
//       label: `Evening (${format12Hour(evening.open)})`,
//     });
//   }

//   const upcomingToday = candidates
//     .filter((c) => c.openMin > nowMinutes)
//     .sort((a, b) => a.openMin - b.openMin)[0];

//   if (upcomingToday) {
//     return {
//       isOpenNow: false,
//       statusLabel: `Closed Now • Opens ${upcomingToday.label}`,
//       scheduleSummary,
//     };
//   }

//   const firstTomorrow = candidates.sort((a, b) => a.openMin - b.openMin)[0];
//   return {
//     isOpenNow: false,
//     statusLabel: firstTomorrow
//       ? `Closed Now • Opens Tomorrow ${firstTomorrow.label}`
//       : 'Closed Today',
//     scheduleSummary,
//   };
// }

// function calculateHaversineKm(
//   lat1: number,
//   lon1: number,
//   lat2: number,
//   lon2: number
// ): number {
//   const toRad = (deg: number) => (deg * Math.PI) / 180;
//   const R = 6371;
//   const dLat = toRad(lat2 - lat1);
//   const dLon = toRad(lon2 - lon1);
//   const a =
//     Math.sin(dLat / 2) * Math.sin(dLat / 2) +
//     Math.cos(toRad(lat1)) *
//       Math.cos(toRad(lat2)) *
//       Math.sin(dLon / 2) *
//       Math.sin(dLon / 2);
//   const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
//   return Number((R * c).toFixed(2));
// }

// export const PublicStorefrontPage: React.FC = () => {
//   const { slug } = useParams<{ slug: string }>();
//   const [searchParams] = useSearchParams();

//   const [loading, setLoading] = useState(true);
//   const [notFound, setNotFound] = useState(false);

//   const [org, setOrg] = useState<Organization | null>(null);
//   const [outlet, setOutlet] = useState<Outlet | null>(null);
//   const [settings, setSettings] = useState<StorefrontOutletSettings | null>(null);
//   const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
//   const [categories, setCategories] = useState<StorefrontCategory[]>([]);
//   const [items, setItems] = useState<StorefrontItem[]>([]);
//   const [zones, setZones] = useState<DeliveryZoneInfo[]>([]);
//   const [loyalty, setLoyalty] = useState<LoyaltyConfig | null>(null);

//   const [selectedCatId, setSelectedCatId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');
//   const [vegOnly, setVegOnly] = useState(false);
//   const [customizingItem, setCustomizingItem] = useState<StorefrontItem | null>(null);
//   const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
//   const [selectedAddonIndices, setSelectedAddonIndices] = useState<number[]>([]);

//   const [cart, setCart] = useState<CartLineItem[]>([]);
//   const [cartOpen, setCartOpen] = useState(false);
//   const [walletModalOpen, setWalletModalOpen] = useState(false);

//   const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);

//   const tableParam = searchParams.get('table');
//   const sourceParam = searchParams.get('source');
//   const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
//     tableParam ? 'dine_in' : 'delivery'
//   );
//   const [tableNumber, setTableNumber] = useState<string>(tableParam ?? '');
//   const [customerName, setCustomerName] = useState('');
//   const [customerPhone, setCustomerPhone] = useState('');
//   const [deliveryAddress, setDeliveryAddress] = useState('');
//   const [customerLat, setCustomerLat] = useState<number | null>(null);
//   const [customerLng, setCustomerLng] = useState<number | null>(null);
//   const [locatingGps, setLocatingGps] = useState(false);
//   const [gpsError, setGpsError] = useState<string | null>(null);

//   const [couponInput, setCouponInput] = useState('');
//   const [appliedCoupon, setAppliedCoupon] = useState<{
//     code: string;
//     discount_type: 'percentage' | 'flat';
//     discount_value: number;
//     min_order_amount: number;
//     max_discount_amount: number | null;
//   } | null>(null);
//   const [couponMsg, setCouponMsg] = useState<string | null>(null);

//   const [customerWalletBalance, setCustomerWalletBalance] = useState<number>(0);
//   const [useWalletBalance, setUseWalletBalance] = useState<boolean>(false);
//   const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>('cod');

//   const [submittingOrder, setSubmittingOrder] = useState(false);
//   const [checkoutError, setCheckoutError] = useState<string | null>(null);
//   const [placedOrder, setPlacedOrder] = useState<PlacedOrderSummary | null>(null);
//   const [copiedOrderRef, setCopiedOrderRef] = useState(false);

//   useEffect(() => {
//     let active = true;

//     const fetchStorefront = async () => {
//       if (!slug) return;
//       setLoading(true);
//       setNotFound(false);

//       const { data: outletData, error: outletErr } = await supabase
//         .from('outlets')
//         .select('*')
//         .eq('slug', slug)
//         .maybeSingle();

//       if (outletErr || !outletData) {
//         if (active) {
//           setNotFound(true);
//           setLoading(false);
//         }
//         return;
//       }

//       const typedOutlet = outletData as Outlet;

//       const [orgRes, settingsRes, catRes, itemRes, zoneRes, loyaltyRes] = await Promise.all([
//         supabase
//           .from('organizations')
//           .select('*')
//           .eq('id', typedOutlet.organization_id)
//           .single(),
//         supabase
//           .from('outlet_settings')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .maybeSingle(),
//         supabase
//           .from('menu_categories')
//           .select('id, name, sort_order')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('sort_order', { ascending: true }),
//         supabase
//           .from('menu_items')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .order('created_at', { ascending: true }),
//         supabase
//           .from('delivery_zones')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('radius_km', { ascending: true }),
//         supabase
//           .from('loyalty_programs')
//           .select('*')
//           .eq('organization_id', typedOutlet.organization_id)
//           .maybeSingle(),
//       ]);

//       if (!active) return;

//       const typedOrg = (orgRes.data as Organization) ?? null;
//       setOutlet(typedOutlet);
//       setOrg(typedOrg);
//       setSettings((settingsRes.data as StorefrontOutletSettings) ?? null);
//       setCategories((catRes.data as StorefrontCategory[]) ?? []);
//       setItems(
//         ((itemRes.data as StorefrontItem[]) ?? []).map((it) => ({
//           ...it,
//           variants: Array.isArray(it.variants) ? it.variants : [],
//           addons: Array.isArray(it.addons) ? it.addons : [],
//         }))
//       );
//       setZones((zoneRes.data as DeliveryZoneInfo[]) ?? []);
//       setLoyalty((loyaltyRes.data as LoyaltyConfig) ?? null);

//       if (typedOrg) {
//         const { data: planData } = await supabase
//           .from('subscription_plans')
//           .select('*')
//           .eq('code', typedOrg.plan_code)
//           .maybeSingle();
//         if (active && planData) {
//           setPlan(planData as SubscriptionPlan);
//         }

//         const storageKey = `menuorbit_ref_${typedOrg.id}`;
//         const urlRef = searchParams.get('ref');
//         if (urlRef && urlRef.trim()) {
//           const cleanRef = urlRef.trim().toUpperCase();
//           localStorage.setItem(storageKey, cleanRef);
//           setCapturedRefCode(cleanRef);
//         } else {
//           const existingRef = localStorage.getItem(storageKey);
//           if (existingRef) setCapturedRefCode(existingRef);
//         }
//       }

//       setLoading(false);
//     };

//     fetchStorefront();
//     return () => {
//       active = false;
//     };
//   }, [slug, searchParams]);

//   const planEval = useMemo(() => evaluateOrganizationPlan(org, plan, 3), [org, plan]);

//   const allowedOrderTypes = useMemo(() => {
//     const types: ('dine_in' | 'takeaway' | 'delivery')[] = [];
//     if ((settings?.enable_dine_in ?? true) && planEval.features.table_ordering !== 'none') {
//       types.push('dine_in');
//     }
//     if ((settings?.enable_takeaway ?? true) && planEval.features.takeaway) {
//       types.push('takeaway');
//     }
//     if ((settings?.enable_delivery ?? true) && planEval.features.delivery_management) {
//       types.push('delivery');
//     }
//     return types.length > 0 ? types : (['takeaway'] as ('dine_in' | 'takeaway' | 'delivery')[]);
//   }, [settings, planEval.features]);

//   useEffect(() => {
//     if (allowedOrderTypes.length > 0 && !allowedOrderTypes.includes(orderType)) {
//       setOrderType(
//         tableParam && allowedOrderTypes.includes('dine_in') ? 'dine_in' : allowedOrderTypes[0]
//       );
//     }
//   }, [allowedOrderTypes, orderType, tableParam]);

//   const checkCustomerWalletByPhone = useCallback(
//     async (phoneDigits: string) => {
//       if (!org?.id || phoneDigits.length !== 10) {
//         setCustomerWalletBalance(0);
//         return;
//       }
//       const { data } = await supabase.rpc('get_customer_wallet_hub', {
//         p_organization_id: org.id,
//         p_phone: phoneDigits,
//       });
//       const parsed = data as CustomerWalletHubData | null;
//       if (parsed?.found) {
//         setCustomerWalletBalance(Number(parsed.wallet_balance ?? 0));
//         if (parsed.full_name && !customerName) {
//           setCustomerName(parsed.full_name);
//         }
//       } else {
//         setCustomerWalletBalance(0);
//       }
//     },
//     [org?.id, customerName]
//   );

//   useEffect(() => {
//     if (!placedOrder?.order_id) return;
//     const interval = setInterval(async () => {
//       const { data } = await supabase
//         .from('orders')
//         .select('status')
//         .eq('id', placedOrder.order_id)
//         .maybeSingle();
//       if (data?.status) {
//         setPlacedOrder((prev) => (prev ? { ...prev, status: data.status } : null));
//       }
//     }, 8000);
//     return () => clearInterval(interval);
//   }, [placedOrder?.order_id]);

//   const addToCart = (
//     item: StorefrontItem,
//     variant: VariantOption | null,
//     addons: AddonOption[]
//   ) => {
//     const basePrice = variant ? Number(variant.price) : Number(item.price);
//     const addonsTotal = addons.reduce((acc, a) => acc + Number(a.price), 0);
//     const unitPrice = basePrice + addonsTotal;

//     const addonNames = addons
//       .map((a) => a.name)
//       .sort()
//       .join('+');
//     const cartKey = `${item.id}::${variant?.name ?? 'std'}::${addonNames}`;

//     setCart((prev) => {
//       const existing = prev.find((line) => line.cartKey === cartKey);
//       if (existing) {
//         return prev.map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + 1 } : line
//         );
//       }
//       return [
//         ...prev,
//         {
//           cartKey,
//           menu_item_id: item.id,
//           name: item.name,
//           is_veg: item.is_veg,
//           variant_name: variant?.name ?? null,
//           addons,
//           unit_price: unitPrice,
//           quantity: 1,
//         },
//       ];
//     });
//   };

//   const handleItemAddClick = (item: StorefrontItem) => {
//     if ((item.variants && item.variants.length > 0) || (item.addons && item.addons.length > 0)) {
//       setCustomizingItem(item);
//       setSelectedVariantIdx(0);
//       setSelectedAddonIndices([]);
//     } else {
//       addToCart(item, null, []);
//     }
//   };

//   const updateLineQuantity = (cartKey: string, delta: number) => {
//     setCart((prev) =>
//       prev
//         .map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + delta } : line
//         )
//         .filter((line) => line.quantity > 0)
//     );
//   };

//   const maxRadiusKm = useMemo(() => {
//     if (zones.length > 0) {
//       return Math.max(...zones.map((z) => Number(z.radius_km) || 0));
//     }
//     return Number(settings?.max_delivery_radius_km ?? 8);
//   }, [zones, settings?.max_delivery_radius_km]);

//   const deliveryDistanceKm = useMemo(() => {
//     if (
//       orderType !== 'delivery' ||
//       outlet?.latitude === null ||
//       outlet?.latitude === undefined ||
//       outlet?.longitude === null ||
//       outlet?.longitude === undefined ||
//       customerLat === null ||
//       customerLng === null
//     ) {
//       return null;
//     }
//     return calculateHaversineKm(
//       Number(outlet.latitude),
//       Number(outlet.longitude),
//       customerLat,
//       customerLng
//     );
//   }, [orderType, outlet?.latitude, outlet?.longitude, customerLat, customerLng]);

//   const isOutOfDeliveryRadius =
//     orderType === 'delivery' &&
//     deliveryDistanceKm !== null &&
//     deliveryDistanceKm > maxRadiusKm;

//   const matchingDeliveryZone = useMemo(() => {
//     if (orderType !== 'delivery' || zones.length === 0) return null;
//     if (deliveryDistanceKm === null) return zones[0];
//     return zones.find((z) => Number(z.radius_km) >= deliveryDistanceKm) ?? null;
//   }, [orderType, zones, deliveryDistanceKm]);

//   const handleCaptureCustomerGps = () => {
//     setGpsError(null);
//     if (!navigator.geolocation) {
//       setGpsError('Geolocation is not supported by this browser.');
//       return;
//     }
//     setLocatingGps(true);
//     navigator.geolocation.getCurrentPosition(
//       (pos) => {
//         setCustomerLat(Number(pos.coords.latitude.toFixed(6)));
//         setCustomerLng(Number(pos.coords.longitude.toFixed(6)));
//         setLocatingGps(false);
//       },
//       (err) => {
//         setGpsError(`Location access denied: ${err.message}`);
//         setLocatingGps(false);
//       },
//       { enableHighAccuracy: true, timeout: 10000 }
//     );
//   };

//   const handleApplyCoupon = async () => {
//     if (!org?.id || !couponInput.trim()) return;
//     setCouponMsg(null);

//     const cleanCode = couponInput.trim().toUpperCase();
//     const { data, error } = await supabase
//       .from('coupons')
//       .select('*')
//       .eq('organization_id', org.id)
//       .eq('code', cleanCode)
//       .eq('is_active', true)
//       .maybeSingle();

//     if (error || !data) {
//       setAppliedCoupon(null);
//       setCouponMsg('Invalid or expired promo code.');
//       return;
//     }

//     if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has expired.');
//       return;
//     }

//     if (data.usage_limit !== null && data.used_count >= data.usage_limit) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has reached its redemption limit.');
//       return;
//     }

//     if (subtotal < Number(data.min_order_amount || 0)) {
//       setAppliedCoupon(null);
//       setCouponMsg(`Minimum order of ₹${data.min_order_amount} required for ${cleanCode}.`);
//       return;
//     }

//     setAppliedCoupon({
//       code: data.code,
//       discount_type: data.discount_type,
//       discount_value: Number(data.discount_value),
//       min_order_amount: Number(data.min_order_amount || 0),
//       max_discount_amount:
//         data.max_discount_amount !== null ? Number(data.max_discount_amount) : null,
//     });
//     setCouponMsg(`Promo ${data.code} applied!`);
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
//     [cart]
//   );

//   const couponDiscount = useMemo(() => {
//     if (!appliedCoupon || subtotal < appliedCoupon.min_order_amount) return 0;
//     if (appliedCoupon.discount_type === 'flat') {
//       return Math.min(subtotal, appliedCoupon.discount_value);
//     }
//     const rawPct = Math.round(((subtotal * appliedCoupon.discount_value) / 100) * 100) / 100;
//     return appliedCoupon.max_discount_amount
//       ? Math.min(rawPct, appliedCoupon.max_discount_amount)
//       : rawPct;
//   }, [appliedCoupon, subtotal]);

//   const maxWalletRedeemPct = Number(loyalty?.max_wallet_redeem_pct ?? 20);
//   const maxWalletUsable = useMemo(() => {
//     if (!useWalletBalance || customerWalletBalance <= 0) return 0;
//     const capByPct =
//       Math.round(((Math.max(0, subtotal - couponDiscount) * maxWalletRedeemPct) / 100) * 100) /
//       100;
//     return Math.min(customerWalletBalance, capByPct);
//   }, [useWalletBalance, customerWalletBalance, subtotal, couponDiscount, maxWalletRedeemPct]);

//   const deliveryFee = useMemo(() => {
//     if (orderType !== 'delivery' || !matchingDeliveryZone) return 0;
//     if (
//       matchingDeliveryZone.free_delivery_above !== null &&
//       subtotal >= Number(matchingDeliveryZone.free_delivery_above)
//     ) {
//       return 0;
//     }
//     return Number(matchingDeliveryZone.delivery_fee || 0);
//   }, [orderType, matchingDeliveryZone, subtotal]);

//   const taxPct = Number(settings?.tax_percent ?? 0);
//   const taxAmount = useMemo(() => {
//     const taxable = Math.max(0, subtotal - couponDiscount - maxWalletUsable);
//     return Math.round(((taxable * taxPct) / 100) * 100) / 100;
//   }, [subtotal, couponDiscount, maxWalletUsable, taxPct]);

//   const grandTotal = Math.max(
//     0,
//     subtotal - couponDiscount - maxWalletUsable + deliveryFee + taxAmount
//   );

//   const minOrderRequired =
//     orderType === 'delivery' && matchingDeliveryZone
//       ? Number(matchingDeliveryZone.min_order_amount || 0)
//       : 0;
//   const belowMinOrder = orderType === 'delivery' && subtotal < minOrderRequired;

//   const handlePlaceOrder = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!org || !outlet || cart.length === 0) return;

//     if (isOutOfDeliveryRadius) {
//       setCheckoutError(
//         `Your location is ${deliveryDistanceKm} km away, outside our ${maxRadiusKm} km delivery radius.`
//       );
//       return;
//     }

//     if (belowMinOrder) {
//       setCheckoutError(`Minimum order for delivery is ₹${minOrderRequired}.`);
//       return;
//     }

//     setSubmittingOrder(true);
//     setCheckoutError(null);

//     const itemsPayload = cart.map((line) => ({
//       menu_item_id: line.menu_item_id,
//       name: line.name,
//       variant_name: line.variant_name,
//       addons: line.addons,
//       unit_price: line.unit_price,
//       quantity: line.quantity,
//     }));

//     const { data, error } = await supabase.rpc('submit_public_storefront_order', {
//       p_organization_id: org.id,
//       p_outlet_id: outlet.id,
//       p_order_type: orderType,
//       p_customer_name: customerName.trim(),
//       p_customer_phone: customerPhone.trim(),
//       p_delivery_address: orderType === 'delivery' ? deliveryAddress.trim() : null,
//       p_delivery_lat: orderType === 'delivery' ? customerLat : null,
//       p_delivery_lng: orderType === 'delivery' ? customerLng : null,
//       p_delivery_distance_km: orderType === 'delivery' ? deliveryDistanceKm : null,
//       p_table_number: orderType === 'dine_in' ? tableNumber.trim() : null,
//       p_coupon_code: appliedCoupon?.code ?? null,
//       p_wallet_redeem_requested: maxWalletUsable,
//       p_ref_code: capturedRefCode,
//       p_payment_method: paymentMethod,
//       p_source_channel: sourceParam || (tableParam ? 'qr_table' : 'direct_link'),
//       p_items: itemsPayload,
//     });

//     if (error) {
//       setCheckoutError(error.message);
//       setSubmittingOrder(false);
//       return;
//     }

//     const result = data as {
//       order_id: string;
//       order_number: string;
//       total_amount: number;
//       referral_code: string;
//       wallet_balance: number;
//     };

//     setPlacedOrder({
//       order_id: result.order_id,
//       order_number: result.order_number,
//       total_amount: result.total_amount,
//       referral_code: result.referral_code,
//       wallet_balance: result.wallet_balance,
//       status: 'pending',
//     });
//     setCart([]);
//     setCartOpen(false);
//     setSubmittingOrder(false);
//   };

//   if (loading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Loading Restaurant Menu...
//       </div>
//     );
//   }

//   if (notFound || !org || !outlet) {
//     return (
//       <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
//         <Store className="h-12 w-12 text-slate-300" />
//         <h1 className="mt-3 text-xl font-bold text-slate-900">Storefront Not Found</h1>
//         <p className="mt-1 text-sm text-slate-500">
//           Please check the restaurant QR code or ordering URL and try again.
//         </p>
//       </div>
//     );
//   }

//   const isPausedByTimer = Boolean(
//     outlet.paused_until && new Date(outlet.paused_until).getTime() > Date.now()
//   );
//   const operatingStatus = evaluateOperatingStatus(settings?.operating_hours);

//   const isAcceptingOrders =
//     Boolean(outlet.is_accepting_orders) &&
//     !isPausedByTimer &&
//     !planEval.isExpiredOrSuspended &&
//     operatingStatus.isOpenNow;

//   const filteredMenu = items.filter((item) => {
//     if (vegOnly && !item.is_veg) return false;
//     if (selectedCatId !== 'all' && item.category_id !== selectedCatId) return false;
//     if (!searchQuery.trim()) return true;
//     const q = searchQuery.toLowerCase();
//     return (
//       item.name.toLowerCase().includes(q) ||
//       (item.description ?? '').toLowerCase().includes(q)
//     );
//   });

//   const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
//   const customerOwnShareLink = placedOrder?.referral_code
//     ? `${originUrl}/r/${outlet.slug}?ref=${placedOrder.referral_code}`
//     : '';

//   return (
//     <div className="min-h-screen bg-slate-50 pb-28 text-slate-900">
//       {capturedRefCode && (
//         <div className="bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white">
//           <span className="inline-flex items-center gap-1.5">
//             <Gift className="h-3.5 w-3.5" />
//             VIP Invite Code <strong>{capturedRefCode}</strong> applied! Order directly from{' '}
//             {org.brand_name} to unlock rewards.
//           </span>
//         </div>
//       )}

//       <header className="border-b border-slate-200 bg-white">
//         <div className="relative h-40 w-full bg-slate-900 sm:h-52">
//           {outlet.cover_url ? (
//             <img
//               src={outlet.cover_url}
//               alt={org.brand_name}
//               className="h-full w-full object-cover opacity-90"
//             />
//           ) : (
//             <div className="flex h-full w-full items-center justify-center bg-gradient-to-r from-orange-600 to-amber-600 text-white/20">
//               <Utensils className="h-16 w-16" />
//             </div>
//           )}

//           <button
//             type="button"
//             onClick={() => setWalletModalOpen(true)}
//             className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-md backdrop-blur-xs hover:bg-white"
//           >
//             <Wallet className="h-3.5 w-3.5 text-orange-600" />
//             My Wallet &amp; Refer
//           </button>
//         </div>

//         <div className="mx-auto max-w-3xl px-4 pb-5">
//           <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
//             <div className="flex items-end gap-3.5">
//               {org.logo_url ? (
//                 <img
//                   src={org.logo_url}
//                   alt={org.brand_name}
//                   className="h-20 w-20 rounded-2xl border-4 border-white bg-white object-cover shadow-md"
//                 />
//               ) : (
//                 <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-white bg-orange-600 text-2xl font-extrabold text-white shadow-md">
//                   {org.brand_name.slice(0, 2).toUpperCase()}
//                 </div>
//               )}

//               <div className="pb-1">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
//                     {org.brand_name}
//                   </h1>
//                   {outlet.is_pure_veg && (
//                     <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold text-green-800">
//                       <Leaf className="h-3 w-3" />
//                       100% Pure Veg
//                     </span>
//                   )}
//                 </div>
//                 <p className="text-xs font-medium text-slate-500">
//                   {outlet.name}
//                   {outlet.city ? ` • ${outlet.city}` : ''}
//                   {outlet.description ? ` — ${outlet.description}` : ''}
//                 </p>
//               </div>
//             </div>

//             <div className="text-right">
//               {isAcceptingOrders ? (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
//                   <span className="h-2 w-2 rounded-full bg-emerald-500" />
//                   {operatingStatus.statusLabel}
//                 </span>
//               ) : (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
//                   <Clock className="h-3.5 w-3.5" />
//                   {!outlet.is_accepting_orders || isPausedByTimer
//                     ? 'Temporarily Paused'
//                     : operatingStatus.statusLabel}
//                 </span>
//               )}
//               <div className="mt-1 text-[11px] font-medium text-slate-500">
//                 {operatingStatus.scheduleSummary}
//               </div>
//             </div>
//           </div>

//           {tableParam && (
//             <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800">
//               <Utensils className="h-3.5 w-3.5" />
//               Ordering for Table #{tableParam}
//             </div>
//           )}
//         </div>
//       </header>

//       <main className="mx-auto max-w-3xl space-y-6 px-4 pt-5">
//         {placedOrder && (
//           <div className="space-y-4 rounded-3xl border-2 border-emerald-500 bg-white p-6 shadow-md">
//             <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
//               <div className="flex items-center gap-2.5">
//                 <CheckCircle2 className="h-7 w-7 text-emerald-600" />
//                 <div>
//                   <div className="text-xs font-bold uppercase text-emerald-700">
//                     Order Confirmed • {placedOrder.order_number}
//                   </div>
//                   <h2 className="text-lg font-extrabold text-slate-900">
//                     Status: <span className="uppercase text-orange-600">{placedOrder.status}</span>
//                   </h2>
//                 </div>
//               </div>
//               <div className="text-right">
//                 <div className="text-xs text-slate-500">Total Payable</div>
//                 <div className="text-xl font-extrabold text-slate-900">
//                   ₹{Number(placedOrder.total_amount).toFixed(2)}
//                 </div>
//               </div>
//             </div>

//             {placedOrder.referral_code && (
//               <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4">
//                 <div className="text-xs font-extrabold text-orange-950">
//                   🎁 Share your personal link — earn wallet cash every time your friends order from{' '}
//                   {org.brand_name}!
//                 </div>
//                 <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">
//                   {customerOwnShareLink}
//                 </div>
//                 <div className="mt-3 grid grid-cols-2 gap-2">
//                   <button
//                     type="button"
//                     onClick={async () => {
//                       await navigator.clipboard.writeText(customerOwnShareLink);
//                       setCopiedOrderRef(true);
//                       setTimeout(() => setCopiedOrderRef(false), 2500);
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800"
//                   >
//                     {copiedOrderRef ? (
//                       <>
//                         <Check className="h-3.5 w-3.5 text-emerald-600" />
//                         Copied!
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3.5 w-3.5" />
//                         Copy My Link
//                       </>
//                     )}
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => {
//                       const text = encodeURIComponent(
//                         `Order directly from ${org.brand_name} using my VIP link & get exclusive rewards! 🍽️👉 ${customerOwnShareLink}`
//                       );
//                       window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white"
//                   >
//                     <Share2 className="h-3.5 w-3.5" />
//                     Share on WhatsApp
//                   </button>
//                 </div>
//               </div>
//             )}
//           </div>
//         )}

//         <div className="flex flex-wrap items-center gap-2.5">
//           <div className="relative min-w-[200px] flex-1">
//             <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
//             <input
//               type="text"
//               value={searchQuery}
//               onChange={(e) => setSearchQuery(e.target.value)}
//               placeholder="Search dishes, biryani, thali..."
//               className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm shadow-2xs focus:border-orange-500 focus:outline-none"
//             />
//           </div>
//           {!outlet.is_pure_veg && (
//             <button
//               type="button"
//               onClick={() => setVegOnly((v) => !v)}
//               className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
//                 vegOnly
//                   ? 'border-green-600 bg-green-600 text-white'
//                   : 'border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               <Leaf className="h-3.5 w-3.5" />
//               Veg Only
//             </button>
//           )}
//         </div>

//         <div className="flex gap-2 overflow-x-auto pb-1">
//           <button
//             type="button"
//             onClick={() => setSelectedCatId('all')}
//             className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//               selectedCatId === 'all'
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700'
//             }`}
//           >
//             All ({items.length})
//           </button>
//           {categories.map((cat) => (
//             <button
//               key={cat.id}
//               type="button"
//               onClick={() => setSelectedCatId(cat.id)}
//               className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//                 selectedCatId === cat.id
//                   ? 'bg-orange-600 text-white'
//                   : 'border border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               {cat.name}
//             </button>
//           ))}
//         </div>

//         <div className="space-y-3">
//           {filteredMenu.map((item) => {
//             const totalQtyInCart = cart
//               .filter((c) => c.menu_item_id === item.id)
//               .reduce((sum, c) => sum + c.quantity, 0);

//             return (
//               <div
//                 key={item.id}
//                 className={`flex items-start justify-between gap-4 rounded-2xl border bg-white p-4 shadow-2xs ${
//                   item.is_available ? 'border-slate-200' : 'border-slate-200 opacity-60'
//                 }`}
//               >
//                 <div className="flex-1">
//                   <div className="flex items-center gap-2">
//                     <span
//                       className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
//                         item.is_veg ? 'border-green-600' : 'border-red-600'
//                       }`}
//                     >
//                       <span
//                         className={`h-2 w-2 rounded-full ${
//                           item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                         }`}
//                       />
//                     </span>
//                     <h3 className="font-bold text-slate-900">{item.name}</h3>
//                   </div>

//                   <div className="mt-1 text-sm font-extrabold text-slate-900">
//                     ₹{Number(item.price).toFixed(0)}
//                     {item.variants?.length > 0 && (
//                       <span className="ml-2 text-xs font-medium text-slate-500">
//                         ({item.variants.map((v) => v.name).join(' / ')})
//                       </span>
//                     )}
//                   </div>

//                   {item.description && (
//                     <p className="mt-1 text-xs leading-relaxed text-slate-500">
//                       {item.description}
//                     </p>
//                   )}
//                 </div>

//                 <div className="flex flex-col items-center gap-2">
//                   {item.image_url && (
//                     <img
//                       src={item.image_url}
//                       alt={item.name}
//                       className="h-20 w-24 rounded-xl border border-slate-100 object-cover"
//                     />
//                   )}

//                   {!item.is_available ? (
//                     <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
//                       Sold Out
//                     </span>
//                   ) : (
//                     <button
//                       type="button"
//                       disabled={!isAcceptingOrders}
//                       onClick={() => handleItemAddClick(item)}
//                       className="inline-flex items-center gap-1 rounded-xl border border-orange-600 bg-orange-50 px-4 py-1.5 text-xs font-extrabold text-orange-700 hover:bg-orange-600 hover:text-white disabled:opacity-50"
//                     >
//                       <Plus className="h-3.5 w-3.5" />
//                       {totalQtyInCart > 0 ? `Add (${totalQtyInCart})` : 'ADD'}
//                     </button>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>

//         <footer className="border-t border-slate-200 pt-6 text-center text-xs leading-relaxed text-slate-500">
//           Powered by <strong>MenuOrbit Software</strong>. Food preparation, quality, quantity, and
//           delivery are fulfilled directly by <strong>{org.brand_name}</strong>.
//         </footer>
//       </main>

//       {cart.length > 0 && isAcceptingOrders && (
//         <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
//           <button
//             type="button"
//             onClick={() => setCartOpen(true)}
//             className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-white shadow-xl hover:bg-orange-700"
//           >
//             <div className="flex items-center gap-3">
//               <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 font-extrabold">
//                 {cart.reduce((sum, l) => sum + l.quantity, 0)}
//               </div>
//               <div className="text-left">
//                 <div className="text-xs font-semibold opacity-90">
//                   {cart.length} item(s) selected
//                 </div>
//                 <div className="text-base font-extrabold">₹{subtotal.toFixed(0)} + taxes/fees</div>
//               </div>
//             </div>
//             <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
//               View Cart &amp; Checkout
//               <ShoppingBag className="h-4 w-4" />
//             </div>
//           </button>
//         </div>
//       )}

//       {customizingItem && (
//         <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
//           <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-lg font-extrabold text-slate-900">{customizingItem.name}</h3>
//               <button
//                 type="button"
//                 onClick={() => setCustomizingItem(null)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <div className="mt-4 space-y-4">
//               {customizingItem.variants.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Select Portion</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.variants.map((v, idx) => (
//                       <label
//                         key={idx}
//                         className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-sm font-semibold ${
//                           selectedVariantIdx === idx
//                             ? 'border-orange-600 bg-orange-50'
//                             : 'border-slate-200'
//                         }`}
//                       >
//                         <div className="flex items-center gap-2">
//                           <input
//                             type="radio"
//                             name="variant"
//                             checked={selectedVariantIdx === idx}
//                             onChange={() => setSelectedVariantIdx(idx)}
//                             className="accent-orange-600"
//                           />
//                           <span>{v.name}</span>
//                         </div>
//                         <span>₹{v.price}</span>
//                       </label>
//                     ))}
//                   </div>
//                 </div>
//               )}

//               {customizingItem.addons.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Extra Add-ons</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.addons.map((a, idx) => {
//                       const checked = selectedAddonIndices.includes(idx);
//                       return (
//                         <label
//                           key={idx}
//                           className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"
//                         >
//                           <div className="flex items-center gap-2">
//                             <input
//                               type="checkbox"
//                               checked={checked}
//                               onChange={(e) => {
//                                 if (e.target.checked) {
//                                   setSelectedAddonIndices((prev) => [...prev, idx]);
//                                 } else {
//                                   setSelectedAddonIndices((prev) =>
//                                     prev.filter((i) => i !== idx)
//                                   );
//                                 }
//                               }}
//                               className="accent-orange-600"
//                             />
//                             <span>{a.name}</span>
//                           </div>
//                           <span className="font-semibold">+₹{a.price}</span>
//                         </label>
//                       );
//                     })}
//                   </div>
//                 </div>
//               )}

//               <button
//                 type="button"
//                 onClick={() => {
//                   const chosenVar =
//                     customizingItem.variants.length > 0
//                       ? customizingItem.variants[selectedVariantIdx] ?? null
//                       : null;
//                   const chosenAddons = selectedAddonIndices
//                     .map((i) => customizingItem.addons[i])
//                     .filter(Boolean);
//                   addToCart(customizingItem, chosenVar, chosenAddons);
//                   setCustomizingItem(null);
//                 }}
//                 className="w-full rounded-2xl bg-orange-600 py-3 text-sm font-extrabold text-white hover:bg-orange-700"
//               >
//                 Add Item to Cart
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {cartOpen && (
//         <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60">
//           <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
//               <h3 className="text-lg font-extrabold text-slate-900">Your Order &amp; Checkout</h3>
//               <button
//                 type="button"
//                 onClick={() => setCartOpen(false)}
//                 className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handlePlaceOrder} className="flex-1 space-y-5 overflow-y-auto p-5">
//               <div className="space-y-2.5">
//                 {cart.map((line) => (
//                   <div
//                     key={line.cartKey}
//                     className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
//                   >
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {line.name} {line.variant_name ? `(${line.variant_name})` : ''}
//                       </div>
//                       {line.addons.length > 0 && (
//                         <div className="text-[11px] text-slate-500">
//                           + {line.addons.map((a) => a.name).join(', ')}
//                         </div>
//                       )}
//                       <div className="mt-0.5 font-semibold text-slate-700">
//                         ₹{(line.unit_price * line.quantity).toFixed(0)}
//                       </div>
//                     </div>

//                     <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, -1)}
//                         className="p-0.5 text-slate-700"
//                       >
//                         <Minus className="h-3.5 w-3.5" />
//                       </button>
//                       <span className="font-extrabold">{line.quantity}</span>
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, 1)}
//                         className="p-0.5 text-orange-600"
//                       >
//                         <Plus className="h-3.5 w-3.5" />
//                       </button>
//                     </div>
//                   </div>
//                 ))}
//               </div>

//               <div>
//                 <label className="block text-xs font-bold uppercase text-slate-500">
//                   Order Type
//                 </label>
//                 <div className="mt-2 grid grid-cols-3 gap-2">
//                   {allowedOrderTypes.includes('delivery') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('delivery')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'delivery'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Truck className="h-3.5 w-3.5" />
//                       Delivery
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('takeaway') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('takeaway')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'takeaway'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <ShoppingBag className="h-3.5 w-3.5" />
//                       Takeaway
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('dine_in') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('dine_in')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'dine_in'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Utensils className="h-3.5 w-3.5" />
//                       Dine-In
//                     </button>
//                   )}
//                 </div>
//               </div>

//               <div className="grid gap-3 sm:grid-cols-2">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Your Name *</label>
//                   <input
//                     type="text"
//                     required
//                     value={customerName}
//                     onChange={(e) => setCustomerName(e.target.value)}
//                     placeholder="Full Name"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     10-Digit Mobile *
//                   </label>
//                   <input
//                     type="tel"
//                     required
//                     maxLength={10}
//                     value={customerPhone}
//                     onChange={(e) => {
//                       const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
//                       setCustomerPhone(digits);
//                       if (digits.length === 10) {
//                         checkCustomerWalletByPhone(digits);
//                       }
//                     }}
//                     placeholder="98XXXXXXXX"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
//                   />
//                 </div>
//               </div>

//               {orderType === 'dine_in' && (
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     Table Number *
//                   </label>
//                   <input
//                     type="text"
//                     required
//                     value={tableNumber}
//                     onChange={(e) => setTableNumber(e.target.value)}
//                     placeholder="e.g., 4"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
//                   />
//                 </div>
//               )}

//               {orderType === 'delivery' && (
//                 <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                   <div className="flex items-center justify-between">
//                     <span className="text-xs font-bold text-slate-800">
//                       Delivery Location &amp; Distance Check (Max {maxRadiusKm} km)
//                     </span>
//                     <button
//                       type="button"
//                       onClick={handleCaptureCustomerGps}
//                       disabled={locatingGps}
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white"
//                     >
//                       <Navigation className="h-3 w-3 text-orange-400" />
//                       {locatingGps ? 'Locating...' : 'Verify My GPS'}
//                     </button>
//                   </div>

//                   {deliveryDistanceKm !== null && (
//                     <div
//                       className={`rounded-xl px-3 py-2 text-xs font-semibold ${
//                         isOutOfDeliveryRadius
//                           ? 'border border-red-300 bg-red-50 text-red-800'
//                           : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
//                       }`}
//                     >
//                       <div className="flex items-center gap-1.5">
//                         <MapPin className="h-4 w-4 shrink-0" />
//                         <span>
//                           Distance from kitchen: <strong>{deliveryDistanceKm} km</strong> (Limit:{' '}
//                           {maxRadiusKm} km)
//                         </span>
//                       </div>

//                       {isOutOfDeliveryRadius && (
//                         <div className="mt-2">
//                           <p className="text-[11px]">
//                             Sorry, your location is outside our {maxRadiusKm} km delivery radius.
//                           </p>
//                           <button
//                             type="button"
//                             onClick={() => setOrderType('takeaway')}
//                             className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
//                           >
//                             Switch to Takeaway / Pickup
//                           </button>
//                         </div>
//                       )}
//                     </div>
//                   )}

//                   {gpsError && <div className="text-xs text-red-600">{gpsError}</div>}

//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       Complete Delivery Address *
//                     </label>
//                     <textarea
//                       required
//                       rows={2}
//                       value={deliveryAddress}
//                       onChange={(e) => setDeliveryAddress(e.target.value)}
//                       placeholder="Flat/House No., Building, Landmark, Area..."
//                       className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
//                     />
//                   </div>
//                 </div>
//               )}

//               <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5">
//                 <div className="flex items-center gap-2">
//                   <Ticket className="h-4 w-4 text-orange-600" />
//                   <span className="text-xs font-bold text-slate-800">Apply Promo Code</span>
//                 </div>
//                 <div className="flex gap-2">
//                   <input
//                     type="text"
//                     value={couponInput}
//                     onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
//                     placeholder="Enter coupon code"
//                     className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-bold uppercase"
//                   />
//                   <button
//                     type="button"
//                     onClick={handleApplyCoupon}
//                     className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
//                   >
//                     Apply
//                   </button>
//                 </div>
//                 {couponMsg && (
//                   <div
//                     className={`text-xs font-semibold ${
//                       appliedCoupon ? 'text-emerald-700' : 'text-red-600'
//                     }`}
//                   >
//                     {couponMsg}
//                   </div>
//                 )}
//               </div>

//               {customerWalletBalance > 0 && (
//                 <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs">
//                   <div>
//                     <div className="font-extrabold text-orange-950">
//                       Use {org.brand_name} Wallet (₹{customerWalletBalance.toFixed(0)} available)
//                     </div>
//                     <div className="text-[11px] text-orange-800">
//                       Redeem up to {maxWalletRedeemPct}% of order value on this checkout
//                     </div>
//                   </div>
//                   <input
//                     type="checkbox"
//                     checked={useWalletBalance}
//                     onChange={(e) => setUseWalletBalance(e.target.checked)}
//                     className="h-4 w-4 accent-orange-600"
//                   />
//                 </label>
//               )}

//               <div className="grid grid-cols-2 gap-2">
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('cod')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'cod'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   Pay on Delivery / Counter
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('online')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'online'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   UPI / Online Payment
//                 </button>
//               </div>

//               <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-xs">
//                 <div className="flex justify-between text-slate-600">
//                   <span>Item Subtotal</span>
//                   <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
//                 </div>
//                 {couponDiscount > 0 && (
//                   <div className="flex justify-between text-emerald-700">
//                     <span>Promo Discount ({appliedCoupon?.code})</span>
//                     <span className="font-bold">-₹{couponDiscount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {maxWalletUsable > 0 && (
//                   <div className="flex justify-between text-orange-700">
//                     <span>Wallet Cash Redeemed</span>
//                     <span className="font-bold">-₹{maxWalletUsable.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {orderType === 'delivery' && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>Delivery Fee</span>
//                     <span className="font-semibold">
//                       {deliveryFee === 0 ? 'FREE' : `₹${deliveryFee.toFixed(2)}`}
//                     </span>
//                   </div>
//                 )}
//                 {taxAmount > 0 && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>GST / Taxes ({taxPct}%)</span>
//                     <span className="font-semibold">₹{taxAmount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
//                   <span>Grand Total</span>
//                   <span>₹{grandTotal.toFixed(2)}</span>
//                 </div>
//               </div>

//               {belowMinOrder && (
//                 <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
//                   <AlertTriangle className="h-4 w-4 shrink-0" />
//                   Add ₹{(minOrderRequired - subtotal).toFixed(0)} more to reach the ₹
//                   {minOrderRequired} minimum delivery order.
//                 </div>
//               )}

//               {checkoutError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
//                   {checkoutError}
//                 </div>
//               )}

//               <button
//                 type="submit"
//                 disabled={submittingOrder || isOutOfDeliveryRadius || belowMinOrder}
//                 className="w-full rounded-2xl bg-orange-600 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-orange-700 disabled:opacity-50"
//               >
//                 {submittingOrder
//                   ? 'Placing Direct Order...'
//                   : `Place Order • ₹${grandTotal.toFixed(2)}`}
//               </button>
//             </form>
//           </div>
//         </div>
//       )}

//       <CustomerWalletModal
//         isOpen={walletModalOpen}
//         onClose={() => setWalletModalOpen(false)}
//         organizationId={org.id}
//         brandName={org.brand_name}
//         outletSlug={outlet.slug}
//         initialPhone={customerPhone}
//         onWalletLoaded={(w) => {
//           if (w.found) {
//             setCustomerPhone(w.phone);
//             setCustomerWalletBalance(Number(w.wallet_balance ?? 0));
//           }
//         }}
//       />
//     </div>
//   );
// };

////////////////////////////////////////
// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import { useParams, useSearchParams } from 'react-router-dom';
// import {
//   Leaf,
//   MapPin,
//   Search,
//   ShoppingBag,
//   Plus,
//   Minus,
//   X,
//   Wallet,
//   Gift,
//   Navigation,
//   AlertTriangle,
//   CheckCircle2,
//   Ticket,
//   Copy,
//   Check,
//   Share2,
//   Clock,
//   Utensils,
//   Store,
//   Truck,
// } from 'lucide-react';
// import { supabase } from '@/lib/supabase';
// import { evaluateOrganizationPlan } from '@/hooks/usePlanFeatures';
// import {
//   CustomerWalletModal,
//   type CustomerWalletHubData,
// } from '@/components/CustomerWalletModal';
// import type {
//   Organization,
//   Outlet,
//   OutletSettings,
//   SubscriptionPlan,
// } from '@/types/database';

// interface StorefrontOutletSettings extends OutletSettings {
//   enable_dine_in?: boolean;
//   enable_takeaway?: boolean;
//   enable_delivery?: boolean;
// }

// interface StorefrontCategory {
//   id: string;
//   name: string;
//   sort_order: number;
// }

// interface VariantOption {
//   name: string;
//   price: number;
// }

// interface AddonOption {
//   name: string;
//   price: number;
// }

// interface StorefrontItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   description: string | null;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
//   image_url: string | null;
//   variants: VariantOption[];
//   addons: AddonOption[];
// }

// interface DeliveryZoneInfo {
//   id: string;
//   zone_name: string;
//   radius_km: number;
//   min_order_amount: number;
//   delivery_fee: number;
//   free_delivery_above: number | null;
// }

// interface LoyaltyConfig {
//   is_enabled: boolean;
//   reward_type: 'percentage' | 'flat';
//   reward_value: number;
//   is_recurring: boolean;
//   max_wallet_redeem_pct: number;
// }

// interface CartLineItem {
//   cartKey: string;
//   menu_item_id: string;
//   name: string;
//   is_veg: boolean;
//   variant_name: string | null;
//   addons: AddonOption[];
//   unit_price: number;
//   quantity: number;
// }

// interface PlacedOrderSummary {
//   order_id: string;
//   order_number: string;
//   total_amount: number;
//   referral_code: string;
//   wallet_balance: number;
//   status: string;
// }

// function calculateHaversineKm(
//   lat1: number,
//   lon1: number,
//   lat2: number,
//   lon2: number
// ): number {
//   const toRad = (deg: number) => (deg * Math.PI) / 180;
//   const R = 6371;
//   const dLat = toRad(lat2 - lat1);
//   const dLon = toRad(lon2 - lon1);
//   const a =
//     Math.sin(dLat / 2) * Math.sin(dLat / 2) +
//     Math.cos(toRad(lat1)) *
//       Math.cos(toRad(lat2)) *
//       Math.sin(dLon / 2) *
//       Math.sin(dLon / 2);
//   const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
//   return Number((R * c).toFixed(2));
// }

// export const PublicStorefrontPage: React.FC = () => {
//   const { slug } = useParams<{ slug: string }>();
//   const [searchParams] = useSearchParams();

//   const [loading, setLoading] = useState(true);
//   const [notFound, setNotFound] = useState(false);

//   const [org, setOrg] = useState<Organization | null>(null);
//   const [outlet, setOutlet] = useState<Outlet | null>(null);
//   const [settings, setSettings] = useState<StorefrontOutletSettings | null>(null);
//   const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
//   const [categories, setCategories] = useState<StorefrontCategory[]>([]);
//   const [items, setItems] = useState<StorefrontItem[]>([]);
//   const [zones, setZones] = useState<DeliveryZoneInfo[]>([]);
//   const [loyalty, setLoyalty] = useState<LoyaltyConfig | null>(null);

//   const [selectedCatId, setSelectedCatId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');
//   const [vegOnly, setVegOnly] = useState(false);
//   const [customizingItem, setCustomizingItem] = useState<StorefrontItem | null>(null);
//   const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
//   const [selectedAddonIndices, setSelectedAddonIndices] = useState<number[]>([]);

//   const [cart, setCart] = useState<CartLineItem[]>([]);
//   const [cartOpen, setCartOpen] = useState(false);
//   const [walletModalOpen, setWalletModalOpen] = useState(false);

//   const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);

//   const tableParam = searchParams.get('table');
//   const sourceParam = searchParams.get('source');
//   const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
//     tableParam ? 'dine_in' : 'delivery'
//   );
//   const [tableNumber, setTableNumber] = useState<string>(tableParam ?? '');
//   const [customerName, setCustomerName] = useState('');
//   const [customerPhone, setCustomerPhone] = useState('');
//   const [deliveryAddress, setDeliveryAddress] = useState('');
//   const [customerLat, setCustomerLat] = useState<number | null>(null);
//   const [customerLng, setCustomerLng] = useState<number | null>(null);
//   const [locatingGps, setLocatingGps] = useState(false);
//   const [gpsError, setGpsError] = useState<string | null>(null);

//   const [couponInput, setCouponInput] = useState('');
//   const [appliedCoupon, setAppliedCoupon] = useState<{
//     code: string;
//     discount_type: 'percentage' | 'flat';
//     discount_value: number;
//     min_order_amount: number;
//     max_discount_amount: number | null;
//   } | null>(null);
//   const [couponMsg, setCouponMsg] = useState<string | null>(null);

//   const [customerWalletBalance, setCustomerWalletBalance] = useState<number>(0);
//   const [useWalletBalance, setUseWalletBalance] = useState<boolean>(false);
//   const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>('cod');

//   const [submittingOrder, setSubmittingOrder] = useState(false);
//   const [checkoutError, setCheckoutError] = useState<string | null>(null);
//   const [placedOrder, setPlacedOrder] = useState<PlacedOrderSummary | null>(null);
//   const [copiedOrderRef, setCopiedOrderRef] = useState(false);

//   useEffect(() => {
//     let active = true;

//     const fetchStorefront = async () => {
//       if (!slug) return;
//       setLoading(true);
//       setNotFound(false);

//       const { data: outletData, error: outletErr } = await supabase
//         .from('outlets')
//         .select('*')
//         .eq('slug', slug)
//         .maybeSingle();

//       if (outletErr || !outletData) {
//         if (active) {
//           setNotFound(true);
//           setLoading(false);
//         }
//         return;
//       }

//       const typedOutlet = outletData as Outlet;

//       const [orgRes, settingsRes, catRes, itemRes, zoneRes, loyaltyRes] = await Promise.all([
//         supabase
//           .from('organizations')
//           .select('*')
//           .eq('id', typedOutlet.organization_id)
//           .single(),
//         supabase
//           .from('outlet_settings')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .maybeSingle(),
//         supabase
//           .from('menu_categories')
//           .select('id, name, sort_order')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('sort_order', { ascending: true }),
//         supabase
//           .from('menu_items')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .order('created_at', { ascending: true }),
//         supabase
//           .from('delivery_zones')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('radius_km', { ascending: true }),
//         supabase
//           .from('loyalty_programs')
//           .select('*')
//           .eq('organization_id', typedOutlet.organization_id)
//           .maybeSingle(),
//       ]);

//       if (!active) return;

//       const typedOrg = (orgRes.data as Organization) ?? null;
//       setOutlet(typedOutlet);
//       setOrg(typedOrg);
//       setSettings((settingsRes.data as StorefrontOutletSettings) ?? null);
//       setCategories((catRes.data as StorefrontCategory[]) ?? []);
//       setItems(
//         ((itemRes.data as StorefrontItem[]) ?? []).map((it) => ({
//           ...it,
//           variants: Array.isArray(it.variants) ? it.variants : [],
//           addons: Array.isArray(it.addons) ? it.addons : [],
//         }))
//       );
//       setZones((zoneRes.data as DeliveryZoneInfo[]) ?? []);
//       setLoyalty((loyaltyRes.data as LoyaltyConfig) ?? null);

//       if (typedOrg) {
//         const { data: planData } = await supabase
//           .from('subscription_plans')
//           .select('*')
//           .eq('code', typedOrg.plan_code)
//           .maybeSingle();
//         if (active && planData) {
//           setPlan(planData as SubscriptionPlan);
//         }

//         const storageKey = `menuorbit_ref_${typedOrg.id}`;
//         const urlRef = searchParams.get('ref');
//         if (urlRef && urlRef.trim()) {
//           const cleanRef = urlRef.trim().toUpperCase();
//           localStorage.setItem(storageKey, cleanRef);
//           setCapturedRefCode(cleanRef);
//         } else {
//           const existingRef = localStorage.getItem(storageKey);
//           if (existingRef) setCapturedRefCode(existingRef);
//         }
//       }

//       setLoading(false);
//     };

//     fetchStorefront();
//     return () => {
//       active = false;
//     };
//   }, [slug, searchParams]);

//   const planEval = useMemo(() => evaluateOrganizationPlan(org, plan, 3), [org, plan]);

//   const allowedOrderTypes = useMemo(() => {
//     const types: ('dine_in' | 'takeaway' | 'delivery')[] = [];
//     if ((settings?.enable_dine_in ?? true) && planEval.features.table_ordering !== 'none') {
//       types.push('dine_in');
//     }
//     if ((settings?.enable_takeaway ?? true) && planEval.features.takeaway) {
//       types.push('takeaway');
//     }
//     if ((settings?.enable_delivery ?? true) && planEval.features.delivery_management) {
//       types.push('delivery');
//     }
//     return types.length > 0 ? types : (['takeaway'] as ('dine_in' | 'takeaway' | 'delivery')[]);
//   }, [settings, planEval.features]);

//   useEffect(() => {
//     if (allowedOrderTypes.length > 0 && !allowedOrderTypes.includes(orderType)) {
//       setOrderType(
//         tableParam && allowedOrderTypes.includes('dine_in') ? 'dine_in' : allowedOrderTypes[0]
//       );
//     }
//   }, [allowedOrderTypes, orderType, tableParam]);

//   const checkCustomerWalletByPhone = useCallback(
//     async (phoneDigits: string) => {
//       if (!org?.id || phoneDigits.length !== 10) {
//         setCustomerWalletBalance(0);
//         return;
//       }
//       const { data } = await supabase.rpc('get_customer_wallet_hub', {
//         p_organization_id: org.id,
//         p_phone: phoneDigits,
//       });
//       const parsed = data as CustomerWalletHubData | null;
//       if (parsed?.found) {
//         setCustomerWalletBalance(Number(parsed.wallet_balance ?? 0));
//         if (parsed.full_name && !customerName) {
//           setCustomerName(parsed.full_name);
//         }
//       } else {
//         setCustomerWalletBalance(0);
//       }
//     },
//     [org?.id, customerName]
//   );

//   useEffect(() => {
//     if (!placedOrder?.order_id) return;
//     const interval = setInterval(async () => {
//       const { data } = await supabase
//         .from('orders')
//         .select('status')
//         .eq('id', placedOrder.order_id)
//         .maybeSingle();
//       if (data?.status) {
//         setPlacedOrder((prev) => (prev ? { ...prev, status: data.status } : null));
//       }
//     }, 8000);
//     return () => clearInterval(interval);
//   }, [placedOrder?.order_id]);

//   const addToCart = (
//     item: StorefrontItem,
//     variant: VariantOption | null,
//     addons: AddonOption[]
//   ) => {
//     const basePrice = variant ? Number(variant.price) : Number(item.price);
//     const addonsTotal = addons.reduce((acc, a) => acc + Number(a.price), 0);
//     const unitPrice = basePrice + addonsTotal;

//     const addonNames = addons
//       .map((a) => a.name)
//       .sort()
//       .join('+');
//     const cartKey = `${item.id}::${variant?.name ?? 'std'}::${addonNames}`;

//     setCart((prev) => {
//       const existing = prev.find((line) => line.cartKey === cartKey);
//       if (existing) {
//         return prev.map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + 1 } : line
//         );
//       }
//       return [
//         ...prev,
//         {
//           cartKey,
//           menu_item_id: item.id,
//           name: item.name,
//           is_veg: item.is_veg,
//           variant_name: variant?.name ?? null,
//           addons,
//           unit_price: unitPrice,
//           quantity: 1,
//         },
//       ];
//     });
//   };

//   const handleItemAddClick = (item: StorefrontItem) => {
//     if ((item.variants && item.variants.length > 0) || (item.addons && item.addons.length > 0)) {
//       setCustomizingItem(item);
//       setSelectedVariantIdx(0);
//       setSelectedAddonIndices([]);
//     } else {
//       addToCart(item, null, []);
//     }
//   };

//   const updateLineQuantity = (cartKey: string, delta: number) => {
//     setCart((prev) =>
//       prev
//         .map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + delta } : line
//         )
//         .filter((line) => line.quantity > 0)
//     );
//   };

//   const maxRadiusKm = useMemo(() => {
//     if (zones.length > 0) {
//       return Math.max(...zones.map((z) => Number(z.radius_km) || 0));
//     }
//     return Number(settings?.max_delivery_radius_km ?? 8);
//   }, [zones, settings?.max_delivery_radius_km]);

//   const deliveryDistanceKm = useMemo(() => {
//     if (
//       orderType !== 'delivery' ||
//       outlet?.latitude === null ||
//       outlet?.latitude === undefined ||
//       outlet?.longitude === null ||
//       outlet?.longitude === undefined ||
//       customerLat === null ||
//       customerLng === null
//     ) {
//       return null;
//     }
//     return calculateHaversineKm(
//       Number(outlet.latitude),
//       Number(outlet.longitude),
//       customerLat,
//       customerLng
//     );
//   }, [orderType, outlet?.latitude, outlet?.longitude, customerLat, customerLng]);

//   const isOutOfDeliveryRadius =
//     orderType === 'delivery' &&
//     deliveryDistanceKm !== null &&
//     deliveryDistanceKm > maxRadiusKm;

//   const matchingDeliveryZone = useMemo(() => {
//     if (orderType !== 'delivery' || zones.length === 0) return null;
//     if (deliveryDistanceKm === null) return zones[0];
//     return zones.find((z) => Number(z.radius_km) >= deliveryDistanceKm) ?? null;
//   }, [orderType, zones, deliveryDistanceKm]);

//   const handleCaptureCustomerGps = () => {
//     setGpsError(null);
//     if (!navigator.geolocation) {
//       setGpsError('Geolocation is not supported by this browser.');
//       return;
//     }
//     setLocatingGps(true);
//     navigator.geolocation.getCurrentPosition(
//       (pos) => {
//         setCustomerLat(Number(pos.coords.latitude.toFixed(6)));
//         setCustomerLng(Number(pos.coords.longitude.toFixed(6)));
//         setLocatingGps(false);
//       },
//       (err) => {
//         setGpsError(`Location access denied: ${err.message}`);
//         setLocatingGps(false);
//       },
//       { enableHighAccuracy: true, timeout: 10000 }
//     );
//   };

//   const handleApplyCoupon = async () => {
//     if (!org?.id || !couponInput.trim()) return;
//     setCouponMsg(null);

//     const cleanCode = couponInput.trim().toUpperCase();
//     const { data, error } = await supabase
//       .from('coupons')
//       .select('*')
//       .eq('organization_id', org.id)
//       .eq('code', cleanCode)
//       .eq('is_active', true)
//       .maybeSingle();

//     if (error || !data) {
//       setAppliedCoupon(null);
//       setCouponMsg('Invalid or expired promo code.');
//       return;
//     }

//     if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has expired.');
//       return;
//     }

//     if (data.usage_limit !== null && data.used_count >= data.usage_limit) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has reached its redemption limit.');
//       return;
//     }

//     if (subtotal < Number(data.min_order_amount || 0)) {
//       setAppliedCoupon(null);
//       setCouponMsg(`Minimum order of ₹${data.min_order_amount} required for ${cleanCode}.`);
//       return;
//     }

//     setAppliedCoupon({
//       code: data.code,
//       discount_type: data.discount_type,
//       discount_value: Number(data.discount_value),
//       min_order_amount: Number(data.min_order_amount || 0),
//       max_discount_amount:
//         data.max_discount_amount !== null ? Number(data.max_discount_amount) : null,
//     });
//     setCouponMsg(`Promo ${data.code} applied!`);
//   };

//   const subtotal = useMemo(
//     () => cart.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
//     [cart]
//   );

//   const couponDiscount = useMemo(() => {
//     if (!appliedCoupon || subtotal < appliedCoupon.min_order_amount) return 0;
//     if (appliedCoupon.discount_type === 'flat') {
//       return Math.min(subtotal, appliedCoupon.discount_value);
//     }
//     const rawPct = Math.round(((subtotal * appliedCoupon.discount_value) / 100) * 100) / 100;
//     return appliedCoupon.max_discount_amount
//       ? Math.min(rawPct, appliedCoupon.max_discount_amount)
//       : rawPct;
//   }, [appliedCoupon, subtotal]);

//   const maxWalletRedeemPct = Number(loyalty?.max_wallet_redeem_pct ?? 20);
//   const maxWalletUsable = useMemo(() => {
//     if (!useWalletBalance || customerWalletBalance <= 0) return 0;
//     const capByPct =
//       Math.round(((Math.max(0, subtotal - couponDiscount) * maxWalletRedeemPct) / 100) * 100) /
//       100;
//     return Math.min(customerWalletBalance, capByPct);
//   }, [useWalletBalance, customerWalletBalance, subtotal, couponDiscount, maxWalletRedeemPct]);

//   const deliveryFee = useMemo(() => {
//     if (orderType !== 'delivery' || !matchingDeliveryZone) return 0;
//     if (
//       matchingDeliveryZone.free_delivery_above !== null &&
//       subtotal >= Number(matchingDeliveryZone.free_delivery_above)
//     ) {
//       return 0;
//     }
//     return Number(matchingDeliveryZone.delivery_fee || 0);
//   }, [orderType, matchingDeliveryZone, subtotal]);

//   const taxPct = Number(settings?.tax_percent ?? 0);
//   const taxAmount = useMemo(() => {
//     const taxable = Math.max(0, subtotal - couponDiscount - maxWalletUsable);
//     return Math.round(((taxable * taxPct) / 100) * 100) / 100;
//   }, [subtotal, couponDiscount, maxWalletUsable, taxPct]);

//   const grandTotal = Math.max(
//     0,
//     subtotal - couponDiscount - maxWalletUsable + deliveryFee + taxAmount
//   );

//   const minOrderRequired =
//     orderType === 'delivery' && matchingDeliveryZone
//       ? Number(matchingDeliveryZone.min_order_amount || 0)
//       : 0;
//   const belowMinOrder = orderType === 'delivery' && subtotal < minOrderRequired;

//   const handlePlaceOrder = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!org || !outlet || cart.length === 0) return;

//     if (isOutOfDeliveryRadius) {
//       setCheckoutError(
//         `Your location is ${deliveryDistanceKm} km away, outside our ${maxRadiusKm} km delivery radius.`
//       );
//       return;
//     }

//     if (belowMinOrder) {
//       setCheckoutError(`Minimum order for delivery is ₹${minOrderRequired}.`);
//       return;
//     }

//     setSubmittingOrder(true);
//     setCheckoutError(null);

//     const itemsPayload = cart.map((line) => ({
//       menu_item_id: line.menu_item_id,
//       name: line.name,
//       variant_name: line.variant_name,
//       addons: line.addons,
//       unit_price: line.unit_price,
//       quantity: line.quantity,
//     }));

//     const { data, error } = await supabase.rpc('submit_public_storefront_order', {
//       p_organization_id: org.id,
//       p_outlet_id: outlet.id,
//       p_order_type: orderType,
//       p_customer_name: customerName.trim(),
//       p_customer_phone: customerPhone.trim(),
//       p_delivery_address: orderType === 'delivery' ? deliveryAddress.trim() : null,
//       p_delivery_lat: orderType === 'delivery' ? customerLat : null,
//       p_delivery_lng: orderType === 'delivery' ? customerLng : null,
//       p_delivery_distance_km: orderType === 'delivery' ? deliveryDistanceKm : null,
//       p_table_number: orderType === 'dine_in' ? tableNumber.trim() : null,
//       p_coupon_code: appliedCoupon?.code ?? null,
//       p_wallet_redeem_requested: maxWalletUsable,
//       p_ref_code: capturedRefCode,
//       p_payment_method: paymentMethod,
//       p_source_channel: sourceParam || (tableParam ? 'qr_table' : 'direct_link'),
//       p_items: itemsPayload,
//     });

//     if (error) {
//       setCheckoutError(error.message);
//       setSubmittingOrder(false);
//       return;
//     }

//     const result = data as {
//       order_id: string;
//       order_number: string;
//       total_amount: number;
//       referral_code: string;
//       wallet_balance: number;
//     };

//     setPlacedOrder({
//       order_id: result.order_id,
//       order_number: result.order_number,
//       total_amount: result.total_amount,
//       referral_code: result.referral_code,
//       wallet_balance: result.wallet_balance,
//       status: 'pending',
//     });
//     setCart([]);
//     setCartOpen(false);
//     setSubmittingOrder(false);
//   };

//   if (loading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Loading Restaurant Menu...
//       </div>
//     );
//   }

//   if (notFound || !org || !outlet) {
//     return (
//       <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
//         <Store className="h-12 w-12 text-slate-300" />
//         <h1 className="mt-3 text-xl font-bold text-slate-900">Storefront Not Found</h1>
//         <p className="mt-1 text-sm text-slate-500">
//           Please check the restaurant QR code or ordering URL and try again.
//         </p>
//       </div>
//     );
//   }

//   const isPausedByTimer = Boolean(
//     outlet.paused_until && new Date(outlet.paused_until).getTime() > Date.now()
//   );
//   const isAcceptingOrders =
//     Boolean(outlet.is_accepting_orders) &&
//     !isPausedByTimer &&
//     !planEval.isExpiredOrSuspended;

//   const filteredMenu = items.filter((item) => {
//     if (vegOnly && !item.is_veg) return false;
//     if (selectedCatId !== 'all' && item.category_id !== selectedCatId) return false;
//     if (!searchQuery.trim()) return true;
//     const q = searchQuery.toLowerCase();
//     return (
//       item.name.toLowerCase().includes(q) ||
//       (item.description ?? '').toLowerCase().includes(q)
//     );
//   });

//   const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
//   const customerOwnShareLink = placedOrder?.referral_code
//     ? `${originUrl}/r/${outlet.slug}?ref=${placedOrder.referral_code}`
//     : '';

//   return (
//     <div className="min-h-screen bg-slate-50 pb-28 text-slate-900">
//       {capturedRefCode && (
//         <div className="bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white">
//           <span className="inline-flex items-center gap-1.5">
//             <Gift className="h-3.5 w-3.5" />
//             VIP Invite Code <strong>{capturedRefCode}</strong> applied! Order directly from{' '}
//             {org.brand_name} to unlock rewards.
//           </span>
//         </div>
//       )}

//       <header className="border-b border-slate-200 bg-white">
//         <div className="relative h-40 w-full bg-slate-900 sm:h-52">
//           {outlet.cover_url ? (
//             <img
//               src={outlet.cover_url}
//               alt={org.brand_name}
//               className="h-full w-full object-cover opacity-90"
//             />
//           ) : (
//             <div className="flex h-full w-full items-center justify-center bg-gradient-to-r from-orange-600 to-amber-600 text-white/20">
//               <Utensils className="h-16 w-16" />
//             </div>
//           )}

//           <button
//             type="button"
//             onClick={() => setWalletModalOpen(true)}
//             className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-md backdrop-blur-xs hover:bg-white"
//           >
//             <Wallet className="h-3.5 w-3.5 text-orange-600" />
//             My Wallet &amp; Refer
//           </button>
//         </div>

//         <div className="mx-auto max-w-3xl px-4 pb-5">
//           <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
//             <div className="flex items-end gap-3.5">
//               {org.logo_url ? (
//                 <img
//                   src={org.logo_url}
//                   alt={org.brand_name}
//                   className="h-20 w-20 rounded-2xl border-4 border-white bg-white object-cover shadow-md"
//                 />
//               ) : (
//                 <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-white bg-orange-600 text-2xl font-extrabold text-white shadow-md">
//                   {org.brand_name.slice(0, 2).toUpperCase()}
//                 </div>
//               )}

//               <div className="pb-1">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
//                     {org.brand_name}
//                   </h1>
//                   {outlet.is_pure_veg && (
//                     <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold text-green-800">
//                       <Leaf className="h-3 w-3" />
//                       100% Pure Veg
//                     </span>
//                   )}
//                 </div>
//                 <p className="text-xs font-medium text-slate-500">
//                   {outlet.name}
//                   {outlet.city ? ` • ${outlet.city}` : ''}
//                   {outlet.description ? ` — ${outlet.description}` : ''}
//                 </p>
//               </div>
//             </div>

//             <div>
//               {isAcceptingOrders ? (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
//                   <span className="h-2 w-2 rounded-full bg-emerald-500" />
//                   Open &amp; Accepting Orders
//                 </span>
//               ) : (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
//                   <Clock className="h-3.5 w-3.5" />
//                   Temporarily Paused
//                 </span>
//               )}
//             </div>
//           </div>

//           {tableParam && (
//             <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800">
//               <Utensils className="h-3.5 w-3.5" />
//               Ordering for Table #{tableParam}
//             </div>
//           )}
//         </div>
//       </header>

//       <main className="mx-auto max-w-3xl space-y-6 px-4 pt-5">
//         {placedOrder && (
//           <div className="space-y-4 rounded-3xl border-2 border-emerald-500 bg-white p-6 shadow-md">
//             <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
//               <div className="flex items-center gap-2.5">
//                 <CheckCircle2 className="h-7 w-7 text-emerald-600" />
//                 <div>
//                   <div className="text-xs font-bold uppercase text-emerald-700">
//                     Order Confirmed • {placedOrder.order_number}
//                   </div>
//                   <h2 className="text-lg font-extrabold text-slate-900">
//                     Status: <span className="uppercase text-orange-600">{placedOrder.status}</span>
//                   </h2>
//                 </div>
//               </div>
//               <div className="text-right">
//                 <div className="text-xs text-slate-500">Total Payable</div>
//                 <div className="text-xl font-extrabold text-slate-900">
//                   ₹{Number(placedOrder.total_amount).toFixed(2)}
//                 </div>
//               </div>
//             </div>

//             {placedOrder.referral_code && (
//               <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4">
//                 <div className="text-xs font-extrabold text-orange-950">
//                   🎁 Share your personal link — earn wallet cash every time your friends order from{' '}
//                   {org.brand_name}!
//                 </div>
//                 <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">
//                   {customerOwnShareLink}
//                 </div>
//                 <div className="mt-3 grid grid-cols-2 gap-2">
//                   <button
//                     type="button"
//                     onClick={async () => {
//                       await navigator.clipboard.writeText(customerOwnShareLink);
//                       setCopiedOrderRef(true);
//                       setTimeout(() => setCopiedOrderRef(false), 2500);
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800"
//                   >
//                     {copiedOrderRef ? (
//                       <>
//                         <Check className="h-3.5 w-3.5 text-emerald-600" />
//                         Copied!
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3.5 w-3.5" />
//                         Copy My Link
//                       </>
//                     )}
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => {
//                       const text = encodeURIComponent(
//                         `Order directly from ${org.brand_name} using my VIP link & get exclusive rewards! 🍽️👉 ${customerOwnShareLink}`
//                       );
//                       window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white"
//                   >
//                     <Share2 className="h-3.5 w-3.5" />
//                     Share on WhatsApp
//                   </button>
//                 </div>
//               </div>
//             )}
//           </div>
//         )}

//         <div className="flex flex-wrap items-center gap-2.5">
//           <div className="relative min-w-[200px] flex-1">
//             <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
//             <input
//               type="text"
//               value={searchQuery}
//               onChange={(e) => setSearchQuery(e.target.value)}
//               placeholder="Search dishes, biryani, thali..."
//               className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm shadow-2xs focus:border-orange-500 focus:outline-none"
//             />
//           </div>
//           {!outlet.is_pure_veg && (
//             <button
//               type="button"
//               onClick={() => setVegOnly((v) => !v)}
//               className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
//                 vegOnly
//                   ? 'border-green-600 bg-green-600 text-white'
//                   : 'border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               <Leaf className="h-3.5 w-3.5" />
//               Veg Only
//             </button>
//           )}
//         </div>

//         <div className="flex gap-2 overflow-x-auto pb-1">
//           <button
//             type="button"
//             onClick={() => setSelectedCatId('all')}
//             className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//               selectedCatId === 'all'
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700'
//             }`}
//           >
//             All ({items.length})
//           </button>
//           {categories.map((cat) => (
//             <button
//               key={cat.id}
//               type="button"
//               onClick={() => setSelectedCatId(cat.id)}
//               className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//                 selectedCatId === cat.id
//                   ? 'bg-orange-600 text-white'
//                   : 'border border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               {cat.name}
//             </button>
//           ))}
//         </div>

//         <div className="space-y-3">
//           {filteredMenu.map((item) => {
//             const totalQtyInCart = cart
//               .filter((c) => c.menu_item_id === item.id)
//               .reduce((sum, c) => sum + c.quantity, 0);

//             return (
//               <div
//                 key={item.id}
//                 className={`flex items-start justify-between gap-4 rounded-2xl border bg-white p-4 shadow-2xs ${
//                   item.is_available ? 'border-slate-200' : 'border-slate-200 opacity-60'
//                 }`}
//               >
//                 <div className="flex-1">
//                   <div className="flex items-center gap-2">
//                     <span
//                       className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
//                         item.is_veg ? 'border-green-600' : 'border-red-600'
//                       }`}
//                     >
//                       <span
//                         className={`h-2 w-2 rounded-full ${
//                           item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                         }`}
//                       />
//                     </span>
//                     <h3 className="font-bold text-slate-900">{item.name}</h3>
//                   </div>

//                   <div className="mt-1 text-sm font-extrabold text-slate-900">
//                     ₹{Number(item.price).toFixed(0)}
//                     {item.variants?.length > 0 && (
//                       <span className="ml-2 text-xs font-medium text-slate-500">
//                         ({item.variants.map((v) => v.name).join(' / ')})
//                       </span>
//                     )}
//                   </div>

//                   {item.description && (
//                     <p className="mt-1 text-xs leading-relaxed text-slate-500">
//                       {item.description}
//                     </p>
//                   )}
//                 </div>

//                 <div className="flex flex-col items-center gap-2">
//                   {item.image_url && (
//                     <img
//                       src={item.image_url}
//                       alt={item.name}
//                       className="h-20 w-24 rounded-xl border border-slate-100 object-cover"
//                     />
//                   )}

//                   {!item.is_available ? (
//                     <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
//                       Sold Out
//                     </span>
//                   ) : (
//                     <button
//                       type="button"
//                       disabled={!isAcceptingOrders}
//                       onClick={() => handleItemAddClick(item)}
//                       className="inline-flex items-center gap-1 rounded-xl border border-orange-600 bg-orange-50 px-4 py-1.5 text-xs font-extrabold text-orange-700 hover:bg-orange-600 hover:text-white disabled:opacity-50"
//                     >
//                       <Plus className="h-3.5 w-3.5" />
//                       {totalQtyInCart > 0 ? `Add (${totalQtyInCart})` : 'ADD'}
//                     </button>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>

//         <footer className="border-t border-slate-200 pt-6 text-center text-xs leading-relaxed text-slate-500">
//           Powered by <strong>MenuOrbit Software</strong>. Food preparation, quality, quantity, and
//           delivery are fulfilled directly by <strong>{org.brand_name}</strong>.
//         </footer>
//       </main>

//       {cart.length > 0 && (
//         <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
//           <button
//             type="button"
//             onClick={() => setCartOpen(true)}
//             className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-white shadow-xl hover:bg-orange-700"
//           >
//             <div className="flex items-center gap-3">
//               <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 font-extrabold">
//                 {cart.reduce((sum, l) => sum + l.quantity, 0)}
//               </div>
//               <div className="text-left">
//                 <div className="text-xs font-semibold opacity-90">
//                   {cart.length} item(s) selected
//                 </div>
//                 <div className="text-base font-extrabold">₹{subtotal.toFixed(0)} + taxes/fees</div>
//               </div>
//             </div>
//             <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
//               View Cart &amp; Checkout
//               <ShoppingBag className="h-4 w-4" />
//             </div>
//           </button>
//         </div>
//       )}

//       {customizingItem && (
//         <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
//           <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-lg font-extrabold text-slate-900">{customizingItem.name}</h3>
//               <button
//                 type="button"
//                 onClick={() => setCustomizingItem(null)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <div className="mt-4 space-y-4">
//               {customizingItem.variants.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Select Portion</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.variants.map((v, idx) => (
//                       <label
//                         key={idx}
//                         className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-sm font-semibold ${
//                           selectedVariantIdx === idx
//                             ? 'border-orange-600 bg-orange-50'
//                             : 'border-slate-200'
//                         }`}
//                       >
//                         <div className="flex items-center gap-2">
//                           <input
//                             type="radio"
//                             name="variant"
//                             checked={selectedVariantIdx === idx}
//                             onChange={() => setSelectedVariantIdx(idx)}
//                             className="accent-orange-600"
//                           />
//                           <span>{v.name}</span>
//                         </div>
//                         <span>₹{v.price}</span>
//                       </label>
//                     ))}
//                   </div>
//                 </div>
//               )}

//               {customizingItem.addons.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Extra Add-ons</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.addons.map((a, idx) => {
//                       const checked = selectedAddonIndices.includes(idx);
//                       return (
//                         <label
//                           key={idx}
//                           className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"
//                         >
//                           <div className="flex items-center gap-2">
//                             <input
//                               type="checkbox"
//                               checked={checked}
//                               onChange={(e) => {
//                                 if (e.target.checked) {
//                                   setSelectedAddonIndices((prev) => [...prev, idx]);
//                                 } else {
//                                   setSelectedAddonIndices((prev) =>
//                                     prev.filter((i) => i !== idx)
//                                   );
//                                 }
//                               }}
//                               className="accent-orange-600"
//                             />
//                             <span>{a.name}</span>
//                           </div>
//                           <span className="font-semibold">+₹{a.price}</span>
//                         </label>
//                       );
//                     })}
//                   </div>
//                 </div>
//               )}

//               <button
//                 type="button"
//                 onClick={() => {
//                   const chosenVar =
//                     customizingItem.variants.length > 0
//                       ? customizingItem.variants[selectedVariantIdx] ?? null
//                       : null;
//                   const chosenAddons = selectedAddonIndices
//                     .map((i) => customizingItem.addons[i])
//                     .filter(Boolean);
//                   addToCart(customizingItem, chosenVar, chosenAddons);
//                   setCustomizingItem(null);
//                 }}
//                 className="w-full rounded-2xl bg-orange-600 py-3 text-sm font-extrabold text-white hover:bg-orange-700"
//               >
//                 Add Item to Cart
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {cartOpen && (
//         <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60">
//           <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
//               <h3 className="text-lg font-extrabold text-slate-900">Your Order &amp; Checkout</h3>
//               <button
//                 type="button"
//                 onClick={() => setCartOpen(false)}
//                 className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handlePlaceOrder} className="flex-1 space-y-5 overflow-y-auto p-5">
//               <div className="space-y-2.5">
//                 {cart.map((line) => (
//                   <div
//                     key={line.cartKey}
//                     className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
//                   >
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {line.name} {line.variant_name ? `(${line.variant_name})` : ''}
//                       </div>
//                       {line.addons.length > 0 && (
//                         <div className="text-[11px] text-slate-500">
//                           + {line.addons.map((a) => a.name).join(', ')}
//                         </div>
//                       )}
//                       <div className="mt-0.5 font-semibold text-slate-700">
//                         ₹{(line.unit_price * line.quantity).toFixed(0)}
//                       </div>
//                     </div>

//                     <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, -1)}
//                         className="p-0.5 text-slate-700"
//                       >
//                         <Minus className="h-3.5 w-3.5" />
//                       </button>
//                       <span className="font-extrabold">{line.quantity}</span>
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, 1)}
//                         className="p-0.5 text-orange-600"
//                       >
//                         <Plus className="h-3.5 w-3.5" />
//                       </button>
//                     </div>
//                   </div>
//                 ))}
//               </div>

//               <div>
//                 <label className="block text-xs font-bold uppercase text-slate-500">
//                   Order Type
//                 </label>
//                 <div className="mt-2 grid grid-cols-3 gap-2">
//                   {allowedOrderTypes.includes('delivery') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('delivery')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'delivery'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Truck className="h-3.5 w-3.5" />
//                       Delivery
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('takeaway') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('takeaway')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'takeaway'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <ShoppingBag className="h-3.5 w-3.5" />
//                       Takeaway
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('dine_in') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('dine_in')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'dine_in'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Utensils className="h-3.5 w-3.5" />
//                       Dine-In
//                     </button>
//                   )}
//                 </div>
//               </div>

//               <div className="grid gap-3 sm:grid-cols-2">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Your Name *</label>
//                   <input
//                     type="text"
//                     required
//                     value={customerName}
//                     onChange={(e) => setCustomerName(e.target.value)}
//                     placeholder="Full Name"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     10-Digit Mobile *
//                   </label>
//                   <input
//                     type="tel"
//                     required
//                     maxLength={10}
//                     value={customerPhone}
//                     onChange={(e) => {
//                       const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
//                       setCustomerPhone(digits);
//                       if (digits.length === 10) {
//                         checkCustomerWalletByPhone(digits);
//                       }
//                     }}
//                     placeholder="98XXXXXXXX"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
//                   />
//                 </div>
//               </div>

//               {orderType === 'dine_in' && (
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     Table Number *
//                   </label>
//                   <input
//                     type="text"
//                     required
//                     value={tableNumber}
//                     onChange={(e) => setTableNumber(e.target.value)}
//                     placeholder="e.g., 4"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
//                   />
//                 </div>
//               )}

//               {orderType === 'delivery' && (
//                 <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                   <div className="flex items-center justify-between">
//                     <span className="text-xs font-bold text-slate-800">
//                       Delivery Location &amp; Distance Check (Max {maxRadiusKm} km)
//                     </span>
//                     <button
//                       type="button"
//                       onClick={handleCaptureCustomerGps}
//                       disabled={locatingGps}
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white"
//                     >
//                       <Navigation className="h-3 w-3 text-orange-400" />
//                       {locatingGps ? 'Locating...' : 'Verify My GPS'}
//                     </button>
//                   </div>

//                   {deliveryDistanceKm !== null && (
//                     <div
//                       className={`rounded-xl px-3 py-2 text-xs font-semibold ${
//                         isOutOfDeliveryRadius
//                           ? 'border border-red-300 bg-red-50 text-red-800'
//                           : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
//                       }`}
//                     >
//                       <div className="flex items-center gap-1.5">
//                         <MapPin className="h-4 w-4 shrink-0" />
//                         <span>
//                           Distance from kitchen: <strong>{deliveryDistanceKm} km</strong> (Limit:{' '}
//                           {maxRadiusKm} km)
//                         </span>
//                       </div>

//                       {isOutOfDeliveryRadius && (
//                         <div className="mt-2">
//                           <p className="text-[11px]">
//                             Sorry, your location is outside our {maxRadiusKm} km delivery radius.
//                           </p>
//                           <button
//                             type="button"
//                             onClick={() => setOrderType('takeaway')}
//                             className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
//                           >
//                             Switch to Takeaway / Pickup
//                           </button>
//                         </div>
//                       )}
//                     </div>
//                   )}

//                   {gpsError && <div className="text-xs text-red-600">{gpsError}</div>}

//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       Complete Delivery Address *
//                     </label>
//                     <textarea
//                       required
//                       rows={2}
//                       value={deliveryAddress}
//                       onChange={(e) => setDeliveryAddress(e.target.value)}
//                       placeholder="Flat/House No., Building, Landmark, Area..."
//                       className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
//                     />
//                   </div>
//                 </div>
//               )}

//               <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5">
//                 <div className="flex items-center gap-2">
//                   <Ticket className="h-4 w-4 text-orange-600" />
//                   <span className="text-xs font-bold text-slate-800">Apply Promo Code</span>
//                 </div>
//                 <div className="flex gap-2">
//                   <input
//                     type="text"
//                     value={couponInput}
//                     onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
//                     placeholder="Enter coupon code"
//                     className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-bold uppercase"
//                   />
//                   <button
//                     type="button"
//                     onClick={handleApplyCoupon}
//                     className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
//                   >
//                     Apply
//                   </button>
//                 </div>
//                 {couponMsg && (
//                   <div
//                     className={`text-xs font-semibold ${
//                       appliedCoupon ? 'text-emerald-700' : 'text-red-600'
//                     }`}
//                   >
//                     {couponMsg}
//                   </div>
//                 )}
//               </div>

//               {customerWalletBalance > 0 && (
//                 <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs">
//                   <div>
//                     <div className="font-extrabold text-orange-950">
//                       Use {org.brand_name} Wallet (₹{customerWalletBalance.toFixed(0)} available)
//                     </div>
//                     <div className="text-[11px] text-orange-800">
//                       Redeem up to {maxWalletRedeemPct}% of order value on this checkout
//                     </div>
//                   </div>
//                   <input
//                     type="checkbox"
//                     checked={useWalletBalance}
//                     onChange={(e) => setUseWalletBalance(e.target.checked)}
//                     className="h-4 w-4 accent-orange-600"
//                   />
//                 </label>
//               )}

//               <div className="grid grid-cols-2 gap-2">
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('cod')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'cod'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   Pay on Delivery / Counter
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('online')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'online'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   UPI / Online Payment
//                 </button>
//               </div>

//               <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-xs">
//                 <div className="flex justify-between text-slate-600">
//                   <span>Item Subtotal</span>
//                   <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
//                 </div>
//                 {couponDiscount > 0 && (
//                   <div className="flex justify-between text-emerald-700">
//                     <span>Promo Discount ({appliedCoupon?.code})</span>
//                     <span className="font-bold">-₹{couponDiscount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {maxWalletUsable > 0 && (
//                   <div className="flex justify-between text-orange-700">
//                     <span>Wallet Cash Redeemed</span>
//                     <span className="font-bold">-₹{maxWalletUsable.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {orderType === 'delivery' && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>Delivery Fee</span>
//                     <span className="font-semibold">
//                       {deliveryFee === 0 ? 'FREE' : `₹${deliveryFee.toFixed(2)}`}
//                     </span>
//                   </div>
//                 )}
//                 {taxAmount > 0 && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>GST / Taxes ({taxPct}%)</span>
//                     <span className="font-semibold">₹{taxAmount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
//                   <span>Grand Total</span>
//                   <span>₹{grandTotal.toFixed(2)}</span>
//                 </div>
//               </div>

//               {belowMinOrder && (
//                 <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
//                   <AlertTriangle className="h-4 w-4 shrink-0" />
//                   Add ₹{(minOrderRequired - subtotal).toFixed(0)} more to reach the ₹
//                   {minOrderRequired} minimum delivery order.
//                 </div>
//               )}

//               {checkoutError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
//                   {checkoutError}
//                 </div>
//               )}

//               <button
//                 type="submit"
//                 disabled={submittingOrder || isOutOfDeliveryRadius || belowMinOrder}
//                 className="w-full rounded-2xl bg-orange-600 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-orange-700 disabled:opacity-50"
//               >
//                 {submittingOrder
//                   ? 'Placing Direct Order...'
//                   : `Place Order • ₹${grandTotal.toFixed(2)}`}
//               </button>
//             </form>
//           </div>
//         </div>
//       )}

//       <CustomerWalletModal
//         isOpen={walletModalOpen}
//         onClose={() => setWalletModalOpen(false)}
//         organizationId={org.id}
//         brandName={org.brand_name}
//         outletSlug={outlet.slug}
//         initialPhone={customerPhone}
//         onWalletLoaded={(w) => {
//           if (w.found) {
//             setCustomerPhone(w.phone);
//             setCustomerWalletBalance(Number(w.wallet_balance ?? 0));
//           }
//         }}
//       />
//     </div>
//   );
// };

////////////////
// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import { useParams, useSearchParams } from 'react-router-dom';
// import {
//   Leaf,
//   MapPin,
//   Search,
//   ShoppingBag,
//   Plus,
//   Minus,
//   X,
//   Wallet,
//   Gift,
//   Navigation,
//   AlertTriangle,
//   CheckCircle2,
//   Ticket,
//   Copy,
//   Check,
//   Share2,
//   Clock,
//   Utensils,
//   Store,
//   Truck,
// } from 'lucide-react';
// import { supabase } from '@/lib/supabase';
// import { evaluateOrganizationPlan } from '@/hooks/usePlanFeatures';
// import {
//   CustomerWalletModal,
//   type CustomerWalletHubData,
// } from '@/components/CustomerWalletModal';
// import type {
//   Organization,
//   Outlet,
//   OutletSettings,
//   SubscriptionPlan,
// } from '@/types/database';

// interface StorefrontCategory {
//   id: string;
//   name: string;
//   sort_order: number;
// }

// interface VariantOption {
//   name: string;
//   price: number;
// }

// interface AddonOption {
//   name: string;
//   price: number;
// }

// interface StorefrontItem {
//   id: string;
//   category_id: string | null;
//   name: string;
//   description: string | null;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
//   image_url: string | null;
//   variants: VariantOption[];
//   addons: AddonOption[];
// }

// interface DeliveryZoneInfo {
//   id: string;
//   zone_name: string;
//   radius_km: number;
//   min_order_amount: number;
//   delivery_fee: number;
//   free_delivery_above: number | null;
// }

// interface LoyaltyConfig {
//   is_enabled: boolean;
//   reward_type: 'percentage' | 'flat';
//   reward_value: number;
//   is_recurring: boolean;
//   max_wallet_redeem_pct: number;
// }

// interface CartLineItem {
//   cartKey: string;
//   menu_item_id: string;
//   name: string;
//   is_veg: boolean;
//   variant_name: string | null;
//   addons: AddonOption[];
//   unit_price: number;
//   quantity: number;
// }

// interface PlacedOrderSummary {
//   order_id: string;
//   order_number: string;
//   total_amount: number;
//   referral_code: string;
//   wallet_balance: number;
//   status: string;
// }

// function calculateHaversineKm(
//   lat1: number,
//   lon1: number,
//   lat2: number,
//   lon2: number
// ): number {
//   const toRad = (deg: number) => (deg * Math.PI) / 180;
//   const R = 6371; // Earth radius in km
//   const dLat = toRad(lat2 - lat1);
//   const dLon = toRad(lon2 - lon1);
//   const a =
//     Math.sin(dLat / 2) * Math.sin(dLat / 2) +
//     Math.cos(toRad(lat1)) *
//       Math.cos(toRad(lat2)) *
//       Math.sin(dLon / 2) *
//       Math.sin(dLon / 2);
//   const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
//   return Number((R * c).toFixed(2));
// }

// export const PublicStorefrontPage: React.FC = () => {
//   const { slug } = useParams<{ slug: string }>();
//   const [searchParams] = useSearchParams();

//   const [loading, setLoading] = useState(true);
//   const [notFound, setNotFound] = useState(false);

//   const [org, setOrg] = useState<Organization | null>(null);
//   const [outlet, setOutlet] = useState<Outlet | null>(null);
//   const [settings, setSettings] = useState<OutletSettings | null>(null);
//   const [plan, setPlan] = useState<SubscriptionPlan | null>(null);
//   const [categories, setCategories] = useState<StorefrontCategory[]>([]);
//   const [items, setItems] = useState<StorefrontItem[]>([]);
//   const [zones, setZones] = useState<DeliveryZoneInfo[]>([]);
//   const [loyalty, setLoyalty] = useState<LoyaltyConfig | null>(null);

//   // Filters & Variant Selector Modal
//   const [selectedCatId, setSelectedCatId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');
//   const [vegOnly, setVegOnly] = useState(false);
//   const [customizingItem, setCustomizingItem] = useState<StorefrontItem | null>(null);
//   const [selectedVariantIdx, setSelectedVariantIdx] = useState<number>(0);
//   const [selectedAddonIndices, setSelectedAddonIndices] = useState<number[]>([]);

//   // Cart & Checkout Drawer
//   const [cart, setCart] = useState<CartLineItem[]>([]);
//   const [cartOpen, setCartOpen] = useState(false);
//   const [walletModalOpen, setWalletModalOpen] = useState(false);

//   // Referral Tracking (`menuorbit_ref_<orgId>`)
//   const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);

//   // Checkout Form State
//   const tableParam = searchParams.get('table');
//   const sourceParam = searchParams.get('source');
//   const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
//     tableParam ? 'dine_in' : 'delivery'
//   );
//   const [tableNumber, setTableNumber] = useState<string>(tableParam ?? '');
//   const [customerName, setCustomerName] = useState('');
//   const [customerPhone, setCustomerPhone] = useState('');
//   const [deliveryAddress, setDeliveryAddress] = useState('');
//   const [customerLat, setCustomerLat] = useState<number | null>(null);
//   const [customerLng, setCustomerLng] = useState<number | null>(null);
//   const [locatingGps, setLocatingGps] = useState(false);
//   const [gpsError, setGpsError] = useState<string | null>(null);

//   // Promo Code & Customer Wallet Balance
//   const [couponInput, setCouponInput] = useState('');
//   const [appliedCoupon, setAppliedCoupon] = useState<{
//     code: string;
//     discount_type: 'percentage' | 'flat';
//     discount_value: number;
//     min_order_amount: number;
//     max_discount_amount: number | null;
//   } | null>(null);
//   const [couponMsg, setCouponMsg] = useState<string | null>(null);

//   const [customerWalletBalance, setCustomerWalletBalance] = useState<number>(0);
//   const [useWalletBalance, setUseWalletBalance] = useState<boolean>(false);
//   const [paymentMethod, setPaymentMethod] = useState<'cod' | 'online'>('cod');

//   const [submittingOrder, setSubmittingOrder] = useState(false);
//   const [checkoutError, setCheckoutError] = useState<string | null>(null);
//   const [placedOrder, setPlacedOrder] = useState<PlacedOrderSummary | null>(null);
//   const [copiedOrderRef, setCopiedOrderRef] = useState(false);

//   // Load Storefront Data by Slug
//   useEffect(() => {
//     let active = true;

//     const fetchStorefront = async () => {
//       if (!slug) return;
//       setLoading(true);
//       setNotFound(false);

//       const { data: outletData, error: outletErr } = await supabase
//         .from('outlets')
//         .select('*')
//         .eq('slug', slug)
//         .maybeSingle();

//       if (outletErr || !outletData) {
//         if (active) {
//           setNotFound(true);
//           setLoading(false);
//         }
//         return;
//       }

//       const typedOutlet = outletData as Outlet;

//       const [orgRes, settingsRes, catRes, itemRes, zoneRes, loyaltyRes] = await Promise.all([
//         supabase
//           .from('organizations')
//           .select('*')
//           .eq('id', typedOutlet.organization_id)
//           .single(),
//         supabase
//           .from('outlet_settings')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .maybeSingle(),
//         supabase
//           .from('menu_categories')
//           .select('id, name, sort_order')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('sort_order', { ascending: true }),
//         supabase
//           .from('menu_items')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .order('created_at', { ascending: true }),
//         supabase
//           .from('delivery_zones')
//           .select('*')
//           .eq('outlet_id', typedOutlet.id)
//           .eq('is_active', true)
//           .order('radius_km', { ascending: true }),
//         supabase
//           .from('loyalty_programs')
//           .select('*')
//           .eq('organization_id', typedOutlet.organization_id)
//           .maybeSingle(),
//       ]);

//       if (!active) return;

//       const typedOrg = (orgRes.data as Organization) ?? null;
//       setOutlet(typedOutlet);
//       setOrg(typedOrg);
//       setSettings((settingsRes.data as OutletSettings) ?? null);
//       setCategories((catRes.data as StorefrontCategory[]) ?? []);
//       setItems(
//         ((itemRes.data as StorefrontItem[]) ?? []).map((it) => ({
//           ...it,
//           variants: Array.isArray(it.variants) ? it.variants : [],
//           addons: Array.isArray(it.addons) ? it.addons : [],
//         }))
//       );
//       setZones((zoneRes.data as DeliveryZoneInfo[]) ?? []);
//       setLoyalty((loyaltyRes.data as LoyaltyConfig) ?? null);

//       if (typedOrg) {
//         const { data: planData } = await supabase
//           .from('subscription_plans')
//           .select('*')
//           .eq('code', typedOrg.plan_code)
//           .maybeSingle();
//         if (active && planData) {
//           setPlan(planData as SubscriptionPlan);
//         }

//         // Capture ?ref=CODE into localStorage (`menuorbit_ref_<orgId>`)
//         const storageKey = `menuorbit_ref_${typedOrg.id}`;
//         const urlRef = searchParams.get('ref');
//         if (urlRef && urlRef.trim()) {
//           const cleanRef = urlRef.trim().toUpperCase();
//           localStorage.setItem(storageKey, cleanRef);
//           setCapturedRefCode(cleanRef);
//         } else {
//           const existingRef = localStorage.getItem(storageKey);
//           if (existingRef) setCapturedRefCode(existingRef);
//         }
//       }

//       setLoading(false);
//     };

//     fetchStorefront();
//     return () => {
//       active = false;
//     };
//   }, [slug, searchParams]);

//   // Evaluate plan permissions & allowed order types
//   const planEval = useMemo(() => evaluateOrganizationPlan(org, plan, 3), [org, plan]);

//   const allowedOrderTypes = useMemo(() => {
//     const types: ('dine_in' | 'takeaway' | 'delivery')[] = [];
//     if (
//       (settings?.enable_dine_in ?? true) &&
//       planEval.features.table_ordering !== 'none'
//     ) {
//       types.push('dine_in');
//     }
//     if ((settings?.enable_takeaway ?? true) && planEval.features.takeaway) {
//       types.push('takeaway');
//     }
//     if ((settings?.enable_delivery ?? true) && planEval.features.delivery_management) {
//       types.push('delivery');
//     }
//     return types.length > 0 ? types : (['takeaway'] as ('dine_in' | 'takeaway' | 'delivery')[]);
//   }, [settings, planEval.features]);

//   useEffect(() => {
//     if (allowedOrderTypes.length > 0 && !allowedOrderTypes.includes(orderType)) {
//       setOrderType(tableParam && allowedOrderTypes.includes('dine_in') ? 'dine_in' : allowedOrderTypes[0]);
//     }
//   }, [allowedOrderTypes, orderType, tableParam]);

//   // Lookup customer wallet automatically when 10-digit phone is entered
//   const checkCustomerWalletByPhone = useCallback(
//     async (phoneDigits: string) => {
//       if (!org?.id || phoneDigits.length !== 10) {
//         setCustomerWalletBalance(0);
//         return;
//       }
//       const { data } = await supabase.rpc('get_customer_wallet_hub', {
//         p_organization_id: org.id,
//         p_phone: phoneDigits,
//       });
//       const parsed = data as CustomerWalletHubData | null;
//       if (parsed?.found) {
//         setCustomerWalletBalance(Number(parsed.wallet_balance ?? 0));
//         if (parsed.full_name && !customerName) {
//           setCustomerName(parsed.full_name);
//         }
//       } else {
//         setCustomerWalletBalance(0);
//       }
//     },
//     [org?.id, customerName]
//   );

//   // Poll live order status once placed
//   useEffect(() => {
//     if (!placedOrder?.order_id) return;
//     const interval = setInterval(async () => {
//       const { data } = await supabase
//         .from('orders')
//         .select('status')
//         .eq('id', placedOrder.order_id)
//         .maybeSingle();
//       if (data?.status) {
//         setPlacedOrder((prev) => (prev ? { ...prev, status: data.status } : null));
//       }
//     }, 8000);
//     return () => clearInterval(interval);
//   }, [placedOrder?.order_id]);

//   // Cart manipulation
//   const addToCart = (
//     item: StorefrontItem,
//     variant: VariantOption | null,
//     addons: AddonOption[]
//   ) => {
//     const basePrice = variant ? Number(variant.price) : Number(item.price);
//     const addonsTotal = addons.reduce((acc, a) => acc + Number(a.price), 0);
//     const unitPrice = basePrice + addonsTotal;

//     const addonNames = addons
//       .map((a) => a.name)
//       .sort()
//       .join('+');
//     const cartKey = `${item.id}::${variant?.name ?? 'std'}::${addonNames}`;

//     setCart((prev) => {
//       const existing = prev.find((line) => line.cartKey === cartKey);
//       if (existing) {
//         return prev.map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + 1 } : line
//         );
//       }
//       return [
//         ...prev,
//         {
//           cartKey,
//           menu_item_id: item.id,
//           name: item.name,
//           is_veg: item.is_veg,
//           variant_name: variant?.name ?? null,
//           addons,
//           unit_price: unitPrice,
//           quantity: 1,
//         },
//       ];
//     });
//   };

//   const handleItemAddClick = (item: StorefrontItem) => {
//     if ((item.variants && item.variants.length > 0) || (item.addons && item.addons.length > 0)) {
//       setCustomizingItem(item);
//       setSelectedVariantIdx(0);
//       setSelectedAddonIndices([]);
//     } else {
//       addToCart(item, null, []);
//     }
//   };

//   const updateLineQuantity = (cartKey: string, delta: number) => {
//     setCart((prev) =>
//       prev
//         .map((line) =>
//           line.cartKey === cartKey ? { ...line, quantity: line.quantity + delta } : line
//         )
//         .filter((line) => line.quantity > 0)
//     );
//   };

//   // Delivery Radius & Distance Computation
//   const maxRadiusKm = useMemo(() => {
//     if (zones.length > 0) {
//       return Math.max(...zones.map((z) => Number(z.radius_km) || 0));
//     }
//     return Number(settings?.max_delivery_radius_km ?? 8);
//   }, [zones, settings?.max_delivery_radius_km]);

//   const deliveryDistanceKm = useMemo(() => {
//     if (
//       orderType !== 'delivery' ||
//       outlet?.latitude === null ||
//       outlet?.latitude === undefined ||
//       outlet?.longitude === null ||
//       outlet?.longitude === undefined ||
//       customerLat === null ||
//       customerLng === null
//     ) {
//       return null;
//     }
//     return calculateHaversineKm(
//       Number(outlet.latitude),
//       Number(outlet.longitude),
//       customerLat,
//       customerLng
//     );
//   }, [orderType, outlet?.latitude, outlet?.longitude, customerLat, customerLng]);

//   const isOutOfDeliveryRadius =
//     orderType === 'delivery' &&
//     deliveryDistanceKm !== null &&
//     deliveryDistanceKm > maxRadiusKm;

//   const matchingDeliveryZone = useMemo(() => {
//     if (orderType !== 'delivery' || zones.length === 0) return null;
//     if (deliveryDistanceKm === null) return zones[0];
//     return (
//       zones.find((z) => Number(z.radius_km) >= deliveryDistanceKm) ?? null
//     );
//   }, [orderType, zones, deliveryDistanceKm]);

//   const handleCaptureCustomerGps = () => {
//     setGpsError(null);
//     if (!navigator.geolocation) {
//       setGpsError('Geolocation is not supported by this browser.');
//       return;
//     }
//     setLocatingGps(true);
//     navigator.geolocation.getCurrentPosition(
//       (pos) => {
//         setCustomerLat(Number(pos.coords.latitude.toFixed(6)));
//         setCustomerLng(Number(pos.coords.longitude.toFixed(6)));
//         setLocatingGps(false);
//       },
//       (err) => {
//         setGpsError(`Location access denied: ${err.message}`);
//         setLocatingGps(false);
//       },
//       { enableHighAccuracy: true, timeout: 10000 }
//     );
//   };

//   // Apply Coupon Handler
//   const handleApplyCoupon = async () => {
//     if (!org?.id || !couponInput.trim()) return;
//     setCouponMsg(null);

//     const cleanCode = couponInput.trim().toUpperCase();
//     const { data, error } = await supabase
//       .from('coupons')
//       .select('*')
//       .eq('organization_id', org.id)
//       .eq('code', cleanCode)
//       .eq('is_active', true)
//       .maybeSingle();

//     if (error || !data) {
//       setAppliedCoupon(null);
//       setCouponMsg('Invalid or expired promo code.');
//       return;
//     }

//     if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has expired.');
//       return;
//     }

//     if (data.usage_limit !== null && data.used_count >= data.usage_limit) {
//       setAppliedCoupon(null);
//       setCouponMsg('This promo code has reached its redemption limit.');
//       return;
//     }

//     if (subtotal < Number(data.min_order_amount || 0)) {
//       setAppliedCoupon(null);
//       setCouponMsg(`Minimum order of ₹${data.min_order_amount} required for ${cleanCode}.`);
//       return;
//     }

//     setAppliedCoupon({
//       code: data.code,
//       discount_type: data.discount_type,
//       discount_value: Number(data.discount_value),
//       min_order_amount: Number(data.min_order_amount || 0),
//       max_discount_amount:
//         data.max_discount_amount !== null ? Number(data.max_discount_amount) : null,
//     });
//     setCouponMsg(`Promo ${data.code} applied!`);
//   };

//   // Financial Totals Breakdown
//   const subtotal = useMemo(
//     () => cart.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
//     [cart]
//   );

//   const couponDiscount = useMemo(() => {
//     if (!appliedCoupon || subtotal < appliedCoupon.min_order_amount) return 0;
//     if (appliedCoupon.discount_type === 'flat') {
//       return Math.min(subtotal, appliedCoupon.discount_value);
//     }
//     const rawPct = Math.round(((subtotal * appliedCoupon.discount_value) / 100) * 100) / 100;
//     return appliedCoupon.max_discount_amount
//       ? Math.min(rawPct, appliedCoupon.max_discount_amount)
//       : rawPct;
//   }, [appliedCoupon, subtotal]);

//   const maxWalletRedeemPct = Number(loyalty?.max_wallet_redeem_pct ?? 20);
//   const maxWalletUsable = useMemo(() => {
//     if (!useWalletBalance || customerWalletBalance <= 0) return 0;
//     const capByPct =
//       Math.round((Math.max(0, subtotal - couponDiscount) * maxWalletRedeemPct) / 100 * 100) / 100;
//     return Math.min(customerWalletBalance, capByPct);
//   }, [useWalletBalance, customerWalletBalance, subtotal, couponDiscount, maxWalletRedeemPct]);

//   const deliveryFee = useMemo(() => {
//     if (orderType !== 'delivery' || !matchingDeliveryZone) return 0;
//     if (
//       matchingDeliveryZone.free_delivery_above !== null &&
//       subtotal >= Number(matchingDeliveryZone.free_delivery_above)
//     ) {
//       return 0;
//     }
//     return Number(matchingDeliveryZone.delivery_fee || 0);
//   }, [orderType, matchingDeliveryZone, subtotal]);

//   const taxPct = Number(settings?.tax_percentage ?? 0);
//   const taxAmount = useMemo(() => {
//     const taxable = Math.max(0, subtotal - couponDiscount - maxWalletUsable);
//     return Math.round(((taxable * taxPct) / 100) * 100) / 100;
//   }, [subtotal, couponDiscount, maxWalletUsable, taxPct]);

//   const grandTotal = Math.max(
//     0,
//     subtotal - couponDiscount - maxWalletUsable + deliveryFee + taxAmount
//   );

//   const minOrderRequired =
//     orderType === 'delivery' && matchingDeliveryZone
//       ? Number(matchingDeliveryZone.min_order_amount || 0)
//       : 0;
//   const belowMinOrder = orderType === 'delivery' && subtotal < minOrderRequired;

//   // Submit Order via Atomic RPC
//   const handlePlaceOrder = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!org || !outlet || cart.length === 0) return;

//     if (isOutOfDeliveryRadius) {
//       setCheckoutError(
//         `Your location is ${deliveryDistanceKm} km away, outside our ${maxRadiusKm} km delivery radius.`
//       );
//       return;
//     }

//     if (belowMinOrder) {
//       setCheckoutError(`Minimum order for delivery is ₹${minOrderRequired}.`);
//       return;
//     }

//     setSubmittingOrder(true);
//     setCheckoutError(null);

//     const itemsPayload = cart.map((line) => ({
//       menu_item_id: line.menu_item_id,
//       name: line.name,
//       variant_name: line.variant_name,
//       addons: line.addons,
//       unit_price: line.unit_price,
//       quantity: line.quantity,
//     }));

//     const { data, error } = await supabase.rpc('submit_public_storefront_order', {
//       p_organization_id: org.id,
//       p_outlet_id: outlet.id,
//       p_order_type: orderType,
//       p_customer_name: customerName.trim(),
//       p_customer_phone: customerPhone.trim(),
//       p_delivery_address: orderType === 'delivery' ? deliveryAddress.trim() : null,
//       p_delivery_lat: orderType === 'delivery' ? customerLat : null,
//       p_delivery_lng: orderType === 'delivery' ? customerLng : null,
//       p_delivery_distance_km: orderType === 'delivery' ? deliveryDistanceKm : null,
//       p_table_number: orderType === 'dine_in' ? tableNumber.trim() : null,
//       p_coupon_code: appliedCoupon?.code ?? null,
//       p_wallet_redeem_requested: maxWalletUsable,
//       p_ref_code: capturedRefCode,
//       p_payment_method: paymentMethod,
//       p_source_channel: sourceParam || (tableParam ? 'qr_table' : 'direct_link'),
//       p_items: itemsPayload,
//     });

//     if (error) {
//       setCheckoutError(error.message);
//       setSubmittingOrder(false);
//       return;
//     }

//     const result = data as {
//       order_id: string;
//       order_number: string;
//       total_amount: number;
//       referral_code: string;
//       wallet_balance: number;
//     };

//     setPlacedOrder({
//       order_id: result.order_id,
//       order_number: result.order_number,
//       total_amount: result.total_amount,
//       referral_code: result.referral_code,
//       wallet_balance: result.wallet_balance,
//       status: 'pending',
//     });
//     setCart([]);
//     setCartOpen(false);
//     setSubmittingOrder(false);
//   };

//   if (loading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Loading Restaurant Menu...
//       </div>
//     );
//   }

//   if (notFound || !org || !outlet) {
//     return (
//       <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
//         <Store className="h-12 w-12 text-slate-300" />
//         <h1 className="mt-3 text-xl font-bold text-slate-900">Storefront Not Found</h1>
//         <p className="mt-1 text-sm text-slate-500">
//           Please check the restaurant QR code or ordering URL and try again.
//         </p>
//       </div>
//     );
//   }

//   const isPausedByTimer = Boolean(
//     outlet.paused_until && new Date(outlet.paused_until).getTime() > Date.now()
//   );
//   const isAcceptingOrders =
//     Boolean(outlet.is_accepting_orders) &&
//     !isPausedByTimer &&
//     !planEval.isExpiredOrSuspended;

//   const filteredMenu = items.filter((item) => {
//     if (vegOnly && !item.is_veg) return false;
//     if (selectedCatId !== 'all' && item.category_id !== selectedCatId) return false;
//     if (!searchQuery.trim()) return true;
//     const q = searchQuery.toLowerCase();
//     return (
//       item.name.toLowerCase().includes(q) ||
//       (item.description ?? '').toLowerCase().includes(q)
//     );
//   });

//   const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
//   const customerOwnShareLink = placedOrder?.referral_code
//     ? `${originUrl}/r/${outlet.slug}?ref=${placedOrder.referral_code}`
//     : '';

//   return (
//     <div className="min-h-screen bg-slate-50 pb-28 text-slate-900">
//       {/* Top Referral Welcome Banner */}
//       {capturedRefCode && (
//         <div className="bg-emerald-600 px-4 py-2 text-center text-xs font-semibold text-white">
//           <span className="inline-flex items-center gap-1.5">
//             <Gift className="h-3.5 w-3.5" />
//             VIP Invite Code <strong>{capturedRefCode}</strong> applied! Order directly from{' '}
//             {org.brand_name} to unlock rewards.
//           </span>
//         </div>
//       )}

//       {/* Storefront Cover Banner & Brand Header */}
//       <header className="border-b border-slate-200 bg-white">
//         <div className="relative h-40 w-full bg-slate-900 sm:h-52">
//           {outlet.cover_url ? (
//             <img
//               src={outlet.cover_url}
//               alt={org.brand_name}
//               className="h-full w-full object-cover opacity-90"
//             />
//           ) : (
//             <div className="flex h-full w-full items-center justify-center bg-gradient-to-r from-orange-600 to-amber-600 text-white/20">
//               <Utensils className="h-16 w-16" />
//             </div>
//           )}

//           {/* Top-Right My Wallet & Refer Pill */}
//           <button
//             type="button"
//             onClick={() => setWalletModalOpen(true)}
//             className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-2 text-xs font-extrabold text-slate-900 shadow-md backdrop-blur-xs hover:bg-white"
//           >
//             <Wallet className="h-3.5 w-3.5 text-orange-600" />
//             My Wallet &amp; Refer
//           </button>
//         </div>

//         <div className="mx-auto max-w-3xl px-4 pb-5">
//           <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
//             <div className="flex items-end gap-3.5">
//               {org.logo_url ? (
//                 <img
//                   src={org.logo_url}
//                   alt={org.brand_name}
//                   className="h-20 w-20 rounded-2xl border-4 border-white bg-white object-cover shadow-md"
//                 />
//               ) : (
//                 <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-white bg-orange-600 text-2xl font-extrabold text-white shadow-md">
//                   {org.brand_name.slice(0, 2).toUpperCase()}
//                 </div>
//               )}

//               <div className="pb-1">
//                 <div className="flex flex-wrap items-center gap-2">
//                   <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
//                     {org.brand_name}
//                   </h1>
//                   {outlet.is_pure_veg && (
//                     <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold text-green-800">
//                       <Leaf className="h-3 w-3" />
//                       100% Pure Veg
//                     </span>
//                   )}
//                 </div>
//                 <p className="text-xs font-medium text-slate-500">
//                   {outlet.name}
//                   {outlet.city ? ` • ${outlet.city}` : ''}
//                   {outlet.description ? ` — ${outlet.description}` : ''}
//                 </p>
//               </div>
//             </div>

//             <div>
//               {isAcceptingOrders ? (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
//                   <span className="h-2 w-2 rounded-full bg-emerald-500" />
//                   Open &amp; Accepting Orders
//                 </span>
//               ) : (
//                 <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-700">
//                   <Clock className="h-3.5 w-3.5" />
//                   Temporarily Paused
//                 </span>
//               )}
//             </div>
//           </div>

//           {tableParam && (
//             <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-800">
//               <Utensils className="h-3.5 w-3.5" />
//               Ordering for Table #{tableParam}
//             </div>
//           )}
//         </div>
//       </header>

//       <main className="mx-auto max-w-3xl px-4 pt-5 space-y-6">
//         {/* =================================================================== */}
//         {/* LIVE ORDER TRACKING CARD (SHOWN IMMEDIATELY AFTER PLACING ORDER)    */}
//         {/* =================================================================== */}
//         {placedOrder && (
//           <div className="space-y-4 rounded-3xl border-2 border-emerald-500 bg-white p-6 shadow-md">
//             <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
//               <div className="flex items-center gap-2.5">
//                 <CheckCircle2 className="h-7 w-7 text-emerald-600" />
//                 <div>
//                   <div className="text-xs font-bold uppercase text-emerald-700">
//                     Order Confirmed • {placedOrder.order_number}
//                   </div>
//                   <h2 className="text-lg font-extrabold text-slate-900">
//                     Status: <span className="uppercase text-orange-600">{placedOrder.status}</span>
//                   </h2>
//                 </div>
//               </div>
//               <div className="text-right">
//                 <div className="text-xs text-slate-500">Total Payable</div>
//                 <div className="text-xl font-extrabold text-slate-900">
//                   ₹{Number(placedOrder.total_amount).toFixed(2)}
//                 </div>
//               </div>
//             </div>

//             {/* Prominent Personal Affiliate Share Card */}
//             {placedOrder.referral_code && (
//               <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4">
//                 <div className="text-xs font-extrabold text-orange-950">
//                   🎁 Share your personal link — earn wallet cash every time your friends order from {org.brand_name}!
//                 </div>
//                 <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">
//                   {customerOwnShareLink}
//                 </div>
//                 <div className="mt-3 grid grid-cols-2 gap-2">
//                   <button
//                     type="button"
//                     onClick={async () => {
//                       await navigator.clipboard.writeText(customerOwnShareLink);
//                       setCopiedOrderRef(true);
//                       setTimeout(() => setCopiedOrderRef(false), 2500);
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800"
//                   >
//                     {copiedOrderRef ? (
//                       <>
//                         <Check className="h-3.5 w-3.5 text-emerald-600" />
//                         Copied!
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3.5 w-3.5" />
//                         Copy My Link
//                       </>
//                     )}
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => {
//                       const text = encodeURIComponent(
//                         `Order directly from ${org.brand_name} using my VIP link & get exclusive rewards! 🍽️👉 ${customerOwnShareLink}`
//                       );
//                       window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
//                     }}
//                     className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white"
//                   >
//                     <Share2 className="h-3.5 w-3.5" />
//                     Share on WhatsApp
//                   </button>
//                 </div>
//               </div>
//             )}
//           </div>
//         )}

//         {/* Search & Pure Veg Filter Bar */}
//         <div className="flex flex-wrap items-center gap-2.5">
//           <div className="relative flex-1 min-w-[200px]">
//             <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
//             <input
//               type="text"
//               value={searchQuery}
//               onChange={(e) => setSearchQuery(e.target.value)}
//               placeholder="Search dishes, biryani, thali..."
//               className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm shadow-2xs focus:border-orange-500 focus:outline-none"
//             />
//           </div>
//           {!outlet.is_pure_veg && (
//             <button
//               type="button"
//               onClick={() => setVegOnly((v) => !v)}
//               className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
//                 vegOnly
//                   ? 'border-green-600 bg-green-600 text-white'
//                   : 'border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               <Leaf className="h-3.5 w-3.5" />
//               Veg Only
//             </button>
//           )}
//         </div>

//         {/* Category Pills */}
//         <div className="flex gap-2 overflow-x-auto pb-1">
//           <button
//             type="button"
//             onClick={() => setSelectedCatId('all')}
//             className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//               selectedCatId === 'all'
//                 ? 'bg-slate-900 text-white'
//                 : 'border border-slate-200 bg-white text-slate-700'
//             }`}
//           >
//             All ({items.length})
//           </button>
//           {categories.map((cat) => (
//             <button
//               key={cat.id}
//               type="button"
//               onClick={() => setSelectedCatId(cat.id)}
//               className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold transition ${
//                 selectedCatId === cat.id
//                   ? 'bg-orange-600 text-white'
//                   : 'border border-slate-200 bg-white text-slate-700'
//               }`}
//             >
//               {cat.name}
//             </button>
//           ))}
//         </div>

//         {/* Menu Dish Cards */}
//         <div className="space-y-3">
//           {filteredMenu.map((item) => {
//             const totalQtyInCart = cart
//               .filter((c) => c.menu_item_id === item.id)
//               .reduce((sum, c) => sum + c.quantity, 0);

//             return (
//               <div
//                 key={item.id}
//                 className={`flex items-start justify-between gap-4 rounded-2xl border bg-white p-4 shadow-2xs ${
//                   item.is_available ? 'border-slate-200' : 'border-slate-200 opacity-60'
//                 }`}
//               >
//                 <div className="flex-1">
//                   <div className="flex items-center gap-2">
//                     <span
//                       className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
//                         item.is_veg ? 'border-green-600' : 'border-red-600'
//                       }`}
//                     >
//                       <span
//                         className={`h-2 w-2 rounded-full ${
//                           item.is_veg ? 'bg-green-600' : 'bg-red-600'
//                         }`}
//                       />
//                     </span>
//                     <h3 className="font-bold text-slate-900">{item.name}</h3>
//                   </div>

//                   <div className="mt-1 text-sm font-extrabold text-slate-900">
//                     ₹{Number(item.price).toFixed(0)}
//                     {item.variants?.length > 0 && (
//                       <span className="ml-2 text-xs font-medium text-slate-500">
//                         ({item.variants.map((v) => v.name).join(' / ')})
//                       </span>
//                     )}
//                   </div>

//                   {item.description && (
//                     <p className="mt-1 text-xs leading-relaxed text-slate-500">
//                       {item.description}
//                     </p>
//                   )}
//                 </div>

//                 <div className="flex flex-col items-center gap-2">
//                   {item.image_url && (
//                     <img
//                       src={item.image_url}
//                       alt={item.name}
//                       className="h-20 w-24 rounded-xl border border-slate-100 object-cover"
//                     />
//                   )}

//                   {!item.is_available ? (
//                     <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-500">
//                       Sold Out
//                     </span>
//                   ) : (
//                     <button
//                       type="button"
//                       disabled={!isAcceptingOrders}
//                       onClick={() => handleItemAddClick(item)}
//                       className="inline-flex items-center gap-1 rounded-xl border border-orange-600 bg-orange-50 px-4 py-1.5 text-xs font-extrabold text-orange-700 hover:bg-orange-600 hover:text-white disabled:opacity-50"
//                     >
//                       <Plus className="h-3.5 w-3.5" />
//                       {totalQtyInCart > 0 ? `Add (${totalQtyInCart})` : 'ADD'}
//                     </button>
//                   )}
//                 </div>
//               </div>
//             );
//           })}
//         </div>

//         {/* Mandatory MenuOrbit Liability Disclaimer Footer */}
//         <footer className="border-t border-slate-200 pt-6 text-center text-xs leading-relaxed text-slate-500">
//           Powered by <strong>MenuOrbit Software</strong>. Food preparation, quality, quantity, and delivery are fulfilled directly by <strong>{org.brand_name}</strong>.
//         </footer>
//       </main>

//       {/* Sticky Bottom Cart Bar */}
//       {cart.length > 0 && (
//         <div className="fixed bottom-4 left-0 right-0 z-40 px-4">
//           <button
//             type="button"
//             onClick={() => setCartOpen(true)}
//             className="mx-auto flex w-full max-w-3xl items-center justify-between rounded-2xl bg-orange-600 px-5 py-4 text-white shadow-xl hover:bg-orange-700"
//           >
//             <div className="flex items-center gap-3">
//               <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-700 font-extrabold">
//                 {cart.reduce((sum, l) => sum + l.quantity, 0)}
//               </div>
//               <div className="text-left">
//                 <div className="text-xs font-semibold opacity-90">
//                   {cart.length} item(s) selected
//                 </div>
//                 <div className="text-base font-extrabold">₹{subtotal.toFixed(0)} + taxes/fees</div>
//               </div>
//             </div>
//             <div className="inline-flex items-center gap-1.5 text-sm font-extrabold">
//               View Cart &amp; Checkout
//               <ShoppingBag className="h-4 w-4" />
//             </div>
//           </button>
//         </div>
//       )}

//       {/* ===================================================================== */}
//       {/* VARIANT & ADD-ON CUSTOMIZATION MODAL                                  */}
//       {/* ===================================================================== */}
//       {customizingItem && (
//         <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
//           <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-lg font-extrabold text-slate-900">{customizingItem.name}</h3>
//               <button
//                 type="button"
//                 onClick={() => setCustomizingItem(null)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <div className="mt-4 space-y-4">
//               {customizingItem.variants.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Select Portion</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.variants.map((v, idx) => (
//                       <label
//                         key={idx}
//                         className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-sm font-semibold ${
//                           selectedVariantIdx === idx
//                             ? 'border-orange-600 bg-orange-50'
//                             : 'border-slate-200'
//                         }`}
//                       >
//                         <div className="flex items-center gap-2">
//                           <input
//                             type="radio"
//                             name="variant"
//                             checked={selectedVariantIdx === idx}
//                             onChange={() => setSelectedVariantIdx(idx)}
//                             className="accent-orange-600"
//                           />
//                           <span>{v.name}</span>
//                         </div>
//                         <span>₹{v.price}</span>
//                       </label>
//                     ))}
//                   </div>
//                 </div>
//               )}

//               {customizingItem.addons.length > 0 && (
//                 <div>
//                   <div className="text-xs font-bold uppercase text-slate-500">Extra Add-ons</div>
//                   <div className="mt-2 space-y-2">
//                     {customizingItem.addons.map((a, idx) => {
//                       const checked = selectedAddonIndices.includes(idx);
//                       return (
//                         <label
//                           key={idx}
//                           className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3 text-sm"
//                         >
//                           <div className="flex items-center gap-2">
//                             <input
//                               type="checkbox"
//                               checked={checked}
//                               onChange={(e) => {
//                                 if (e.target.checked) {
//                                   setSelectedAddonIndices((prev) => [...prev, idx]);
//                                 } else {
//                                   setSelectedAddonIndices((prev) =>
//                                     prev.filter((i) => i !== idx)
//                                   );
//                                 }
//                               }}
//                               className="accent-orange-600"
//                             />
//                             <span>{a.name}</span>
//                           </div>
//                           <span className="font-semibold">+₹{a.price}</span>
//                         </label>
//                       );
//                     })}
//                   </div>
//                 </div>
//               )}

//               <button
//                 type="button"
//                 onClick={() => {
//                   const chosenVar =
//                     customizingItem.variants.length > 0
//                       ? customizingItem.variants[selectedVariantIdx] ?? null
//                       : null;
//                   const chosenAddons = selectedAddonIndices
//                     .map((i) => customizingItem.addons[i])
//                     .filter(Boolean);
//                   addToCart(customizingItem, chosenVar, chosenAddons);
//                   setCustomizingItem(null);
//                 }}
//                 className="w-full rounded-2xl bg-orange-600 py-3 text-sm font-extrabold text-white hover:bg-orange-700"
//               >
//                 Add Item to Cart
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       {/* ===================================================================== */}
//       {/* CART & CHECKOUT DRAWER (DISTANCE CHECK + COUPONS + WALLET REDEMPTION) */}
//       {/* ===================================================================== */}
//       {cartOpen && (
//         <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/60">
//           <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
//               <h3 className="text-lg font-extrabold text-slate-900">Your Order &amp; Checkout</h3>
//               <button
//                 type="button"
//                 onClick={() => setCartOpen(false)}
//                 className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handlePlaceOrder} className="flex-1 space-y-5 overflow-y-auto p-5">
//               {/* Cart Items List */}
//               <div className="space-y-2.5">
//                 {cart.map((line) => (
//                   <div
//                     key={line.cartKey}
//                     className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
//                   >
//                     <div>
//                       <div className="font-bold text-slate-900">
//                         {line.name} {line.variant_name ? `(${line.variant_name})` : ''}
//                       </div>
//                       {line.addons.length > 0 && (
//                         <div className="text-[11px] text-slate-500">
//                           + {line.addons.map((a) => a.name).join(', ')}
//                         </div>
//                       )}
//                       <div className="mt-0.5 font-semibold text-slate-700">
//                         ₹{(line.unit_price * line.quantity).toFixed(0)}
//                       </div>
//                     </div>

//                     <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, -1)}
//                         className="p-0.5 text-slate-700"
//                       >
//                         <Minus className="h-3.5 w-3.5" />
//                       </button>
//                       <span className="font-extrabold">{line.quantity}</span>
//                       <button
//                         type="button"
//                         onClick={() => updateLineQuantity(line.cartKey, 1)}
//                         className="p-0.5 text-orange-600"
//                       >
//                         <Plus className="h-3.5 w-3.5" />
//                       </button>
//                     </div>
//                   </div>
//                 ))}
//               </div>

//               {/* Order Type Tabs */}
//               <div>
//                 <label className="block text-xs font-bold uppercase text-slate-500">
//                   Order Type
//                 </label>
//                 <div className="mt-2 grid grid-cols-3 gap-2">
//                   {allowedOrderTypes.includes('delivery') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('delivery')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'delivery'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Truck className="h-3.5 w-3.5" />
//                       Delivery
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('takeaway') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('takeaway')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'takeaway'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <ShoppingBag className="h-3.5 w-3.5" />
//                       Takeaway
//                     </button>
//                   )}
//                   {allowedOrderTypes.includes('dine_in') && (
//                     <button
//                       type="button"
//                       onClick={() => setOrderType('dine_in')}
//                       className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-extrabold ${
//                         orderType === 'dine_in'
//                           ? 'border-orange-600 bg-orange-600 text-white'
//                           : 'border-slate-200 bg-white text-slate-700'
//                       }`}
//                     >
//                       <Utensils className="h-3.5 w-3.5" />
//                       Dine-In
//                     </button>
//                   )}
//                 </div>
//               </div>

//               {/* Customer Contact Info */}
//               <div className="grid gap-3 sm:grid-cols-2">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Your Name *</label>
//                   <input
//                     type="text"
//                     required
//                     value={customerName}
//                     onChange={(e) => setCustomerName(e.target.value)}
//                     placeholder="Full Name"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     10-Digit Mobile *
//                   </label>
//                   <input
//                     type="tel"
//                     required
//                     maxLength={10}
//                     value={customerPhone}
//                     onChange={(e) => {
//                       const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
//                       setCustomerPhone(digits);
//                       if (digits.length === 10) {
//                         checkCustomerWalletByPhone(digits);
//                       }
//                     }}
//                     placeholder="98XXXXXXXX"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
//                   />
//                 </div>
//               </div>

//               {/* Dine-In Table Number */}
//               {orderType === 'dine_in' && (
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     Table Number *
//                   </label>
//                   <input
//                     type="text"
//                     required
//                     value={tableNumber}
//                     onChange={(e) => setTableNumber(e.target.value)}
//                     placeholder="e.g., 4"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
//                   />
//                 </div>
//               )}

//               {/* Delivery Address + GPS Distance Check */}
//               {orderType === 'delivery' && (
//                 <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
//                   <div className="flex items-center justify-between">
//                     <span className="text-xs font-bold text-slate-800">
//                       Delivery Location &amp; Distance Check (Max {maxRadiusKm} km)
//                     </span>
//                     <button
//                       type="button"
//                       onClick={handleCaptureCustomerGps}
//                       disabled={locatingGps}
//                       className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white"
//                     >
//                       <Navigation className="h-3 w-3 text-orange-400" />
//                       {locatingGps ? 'Locating...' : 'Verify My GPS'}
//                     </button>
//                   </div>

//                   {deliveryDistanceKm !== null && (
//                     <div
//                       className={`rounded-xl px-3 py-2 text-xs font-semibold ${
//                         isOutOfDeliveryRadius
//                           ? 'border border-red-300 bg-red-50 text-red-800'
//                           : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
//                       }`}
//                     >
//                       <div className="flex items-center gap-1.5">
//                         <MapPin className="h-4 w-4 shrink-0" />
//                         <span>
//                           Distance from kitchen: <strong>{deliveryDistanceKm} km</strong> (Limit:{' '}
//                           {maxRadiusKm} km)
//                         </span>
//                       </div>

//                       {isOutOfDeliveryRadius && (
//                         <div className="mt-2">
//                           <p className="text-[11px]">
//                             Sorry, your location is outside our {maxRadiusKm} km delivery radius.
//                           </p>
//                           <button
//                             type="button"
//                             onClick={() => setOrderType('takeaway')}
//                             className="mt-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white"
//                           >
//                             Switch to Takeaway / Pickup
//                           </button>
//                         </div>
//                       )}
//                     </div>
//                   )}

//                   {gpsError && <div className="text-xs text-red-600">{gpsError}</div>}

//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       Complete Delivery Address *
//                     </label>
//                     <textarea
//                       required
//                       rows={2}
//                       value={deliveryAddress}
//                       onChange={(e) => setDeliveryAddress(e.target.value)}
//                       placeholder="Flat/House No., Building, Landmark, Area..."
//                       className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
//                     />
//                   </div>
//                 </div>
//               )}

//               {/* Promo Code Input */}
//               <div className="rounded-2xl border border-slate-200 p-3.5 space-y-2">
//                 <div className="flex items-center gap-2">
//                   <Ticket className="h-4 w-4 text-orange-600" />
//                   <span className="text-xs font-bold text-slate-800">Apply Promo Code</span>
//                 </div>
//                 <div className="flex gap-2">
//                   <input
//                     type="text"
//                     value={couponInput}
//                     onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
//                     placeholder="Enter coupon code"
//                     className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs font-bold uppercase"
//                   />
//                   <button
//                     type="button"
//                     onClick={handleApplyCoupon}
//                     className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
//                   >
//                     Apply
//                   </button>
//                 </div>
//                 {couponMsg && (
//                   <div
//                     className={`text-xs font-semibold ${
//                       appliedCoupon ? 'text-emerald-700' : 'text-red-600'
//                     }`}
//                   >
//                     {couponMsg}
//                   </div>
//                 )}
//               </div>

//               {/* Brand Wallet Redemption Toggle */}
//               {customerWalletBalance > 0 && (
//                 <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-orange-200 bg-orange-50/70 p-3.5 text-xs">
//                   <div>
//                     <div className="font-extrabold text-orange-950">
//                       Use {org.brand_name} Wallet (₹{customerWalletBalance.toFixed(0)} available)
//                     </div>
//                     <div className="text-[11px] text-orange-800">
//                       Redeem up to {maxWalletRedeemPct}% of order value on this checkout
//                     </div>
//                   </div>
//                   <input
//                     type="checkbox"
//                     checked={useWalletBalance}
//                     onChange={(e) => setUseWalletBalance(e.target.checked)}
//                     className="h-4 w-4 accent-orange-600"
//                   />
//                 </label>
//               )}

//               {/* Payment Method */}
//               <div className="grid grid-cols-2 gap-2">
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('cod')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'cod'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   Pay on Delivery / Counter
//                 </button>
//                 <button
//                   type="button"
//                   onClick={() => setPaymentMethod('online')}
//                   className={`rounded-xl border py-2.5 text-xs font-bold ${
//                     paymentMethod === 'online'
//                       ? 'border-slate-900 bg-slate-900 text-white'
//                       : 'border-slate-200 text-slate-700'
//                   }`}
//                 >
//                   UPI / Online Payment
//                 </button>
//               </div>

//               {/* Bill Summary */}
//               <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-xs">
//                 <div className="flex justify-between text-slate-600">
//                   <span>Item Subtotal</span>
//                   <span className="font-semibold">₹{subtotal.toFixed(2)}</span>
//                 </div>
//                 {couponDiscount > 0 && (
//                   <div className="flex justify-between text-emerald-700">
//                     <span>Promo Discount ({appliedCoupon?.code})</span>
//                     <span className="font-bold">-₹{couponDiscount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {maxWalletUsable > 0 && (
//                   <div className="flex justify-between text-orange-700">
//                     <span>Wallet Cash Redeemed</span>
//                     <span className="font-bold">-₹{maxWalletUsable.toFixed(2)}</span>
//                   </div>
//                 )}
//                 {orderType === 'delivery' && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>Delivery Fee</span>
//                     <span className="font-semibold">
//                       {deliveryFee === 0 ? 'FREE' : `₹${deliveryFee.toFixed(2)}`}
//                     </span>
//                   </div>
//                 )}
//                 {taxAmount > 0 && (
//                   <div className="flex justify-between text-slate-600">
//                     <span>GST / Taxes ({taxPct}%)</span>
//                     <span className="font-semibold">₹{taxAmount.toFixed(2)}</span>
//                   </div>
//                 )}
//                 <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
//                   <span>Grand Total</span>
//                   <span>₹{grandTotal.toFixed(2)}</span>
//                 </div>
//               </div>

//               {belowMinOrder && (
//                 <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
//                   <AlertTriangle className="h-4 w-4 shrink-0" />
//                   Add ₹{(minOrderRequired - subtotal).toFixed(0)} more to reach the ₹
//                   {minOrderRequired} minimum delivery order.
//                 </div>
//               )}

//               {checkoutError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
//                   {checkoutError}
//                 </div>
//               )}

//               <button
//                 type="submit"
//                 disabled={submittingOrder || isOutOfDeliveryRadius || belowMinOrder}
//                 className="w-full rounded-2xl bg-orange-600 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-orange-700 disabled:opacity-50"
//               >
//                 {submittingOrder
//                   ? 'Placing Direct Order...'
//                   : `Place Order • ₹${grandTotal.toFixed(2)}`}
//               </button>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* Customer Wallet & Personal Affiliate Hub Modal */}
//       <CustomerWalletModal
//         isOpen={walletModalOpen}
//         onClose={() => setWalletModalOpen(false)}
//         organizationId={org.id}
//         brandName={org.brand_name}
//         outletSlug={outlet.slug}
//         initialPhone={customerPhone}
//         onWalletLoaded={(w) => {
//           if (w.found) {
//             setCustomerPhone(w.phone);
//             setCustomerWalletBalance(Number(w.wallet_balance ?? 0));
//           }
//         }}
//       />
//     </div>
//   );
// };