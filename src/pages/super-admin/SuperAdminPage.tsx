import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldAlert,
  TrendingUp,
  Building2,
  Store,
  AlertTriangle,
  Ban,
  Search,
  CheckCircle2,
  Sliders,
  CreditCard,
  Eye,
  Save,
  X,
  RefreshCw,
  Crown,
  Settings,
  Megaphone,
  ArrowLeft,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/context/TenantContext';
import { evaluateOrganizationPlan } from '@/hooks/usePlanFeatures';
import type {
  CustomLimitsOverride,
  Organization,
  Outlet,
  PlanCode,
  PlanFeatures,
  PlatformSettings,
  SubscriptionPayment,
  SubscriptionPlan,
} from '@/types/database';

type SuperTab = 'overview' | 'tenants' | 'billing' | 'gateway';

interface EnrichedPlatformSettings extends PlatformSettings {
  super_admin_email?: string | null;
}

const FEATURE_LABELS: { key: keyof PlanFeatures; label: string; type: 'boolean' | 'select'; options?: string[] }[] = [
  { key: 'qr_menu', label: 'QR Digital Menu', type: 'boolean' },
  { key: 'table_ordering', label: 'Table Ordering', type: 'select', options: ['none', 'basic', 'full'] },
  { key: 'takeaway', label: 'Takeaway / Pickup', type: 'boolean' },
  { key: 'online_website', label: 'Online Website', type: 'select', options: ['none', 'basic', 'full'] },
  { key: 'delivery_management', label: 'Delivery Zones & Riders', type: 'boolean' },
  { key: 'customer_db', label: 'Customer CRM', type: 'select', options: ['basic', 'advanced', 'centralised'] },
  { key: 'coupons_offers', label: 'Coupons & Offers', type: 'boolean' },
  { key: 'loyalty_referral', label: 'Affiliate Referral Wallet', type: 'boolean' },
  { key: 'kitchen_display', label: 'Kitchen Display (KDS)', type: 'select', options: ['none', 'basic', 'advanced'] },
  { key: 'billing_pos', label: 'Billing POS', type: 'select', options: ['none', 'basic', 'advanced'] },
  { key: 'inventory', label: 'Inventory & Recipe BOM', type: 'boolean' },
  { key: 'staff_permissions', label: 'Staff & Payroll RBAC', type: 'select', options: ['owner', 'basic', 'advanced'] },
  { key: 'sales_reports', label: 'Sales Reports', type: 'select', options: ['basic', 'advanced', 'consolidated'] },
  { key: 'multi_branch_reports', label: 'Multi-Branch Reports', type: 'boolean' },
  { key: 'api_integrations', label: 'API / Webhooks', type: 'select', options: ['none', 'limited', 'custom'] },
];

export const SuperAdminPage: React.FC = () => {
  const navigate = useNavigate();
  const { selectOrganization, selectOutlet, refreshTenantData } = useTenant();

  const [activeTab, setActiveTab] = useState<SuperTab>('overview');
  const [loading, setLoading] = useState(true);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [payments, setPayments] = useState<SubscriptionPayment[]>([]);
  const [settings, setSettings] = useState<EnrichedPlatformSettings | null>(null);

  // Tenant Manager filters & modals
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [overrideOrg, setOverrideOrg] = useState<Organization | null>(null);
  const [overrideOutlets, setOverrideOutlets] = useState<string>('');
  const [overrideItems, setOverrideItems] = useState<string>('');
  const [overrideOrders, setOverrideOrders] = useState<string>('');
  const [overrideFeatures, setOverrideFeatures] = useState<Partial<PlanFeatures>>({});
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Plan Matrix Editor state
  const [editingPlans, setEditingPlans] = useState<Record<string, SubscriptionPlan>>({});
  const [savingPlanCode, setSavingPlanCode] = useState<string | null>(null);

  // Platform Settings form state
  const [platformName, setPlatformName] = useState('H2H - Hotel to Home');
  const [superAdminEmail, setSuperAdminEmail] = useState('admin1@gmail.com');
  const [razorpayKeyId, setRazorpayKeyId] = useState('');
  const [razorpayWebhookSecret, setRazorpayWebhookSecret] = useState('');
  const [gracePeriodDays, setGracePeriodDays] = useState<number>(3);
  const [defaultTrialDays, setDefaultTrialDays] = useState<number>(0);
  const [announcementBanner, setAnnouncementBanner] = useState('');
  const [announcementActive, setAnnouncementActive] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const loadAllPlatformData = useCallback(async () => {
    setLoading(true);
    const [orgsRes, outletsRes, plansRes, paymentsRes, settingsRes] = await Promise.all([
      supabase.from('organizations').select('*').order('created_at', { ascending: false }),
      supabase.from('outlets').select('*').order('created_at', { ascending: true }),
      supabase
        .from('subscription_plans')
        .select('*')
        .order('monthly_price_inr', { ascending: true, nullsFirst: false }),
      supabase
        .from('subscription_payments')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase.from('platform_settings').select('*').limit(1).maybeSingle(),
    ]);

    if (orgsRes.data) setOrgs(orgsRes.data as Organization[]);
    if (outletsRes.data) setOutlets(outletsRes.data as Outlet[]);
    if (plansRes.data) {
      const planList = plansRes.data as SubscriptionPlan[];
      setPlans(planList);
      const map: Record<string, SubscriptionPlan> = {};
      planList.forEach((p) => {
        map[p.code] = { ...p, features: { ...p.features } };
      });
      setEditingPlans(map);
    }
    if (paymentsRes.data) setPayments(paymentsRes.data as SubscriptionPayment[]);
    if (settingsRes.data) {
      const s = settingsRes.data as EnrichedPlatformSettings;
      setSettings(s);
      setPlatformName(s.platform_name ?? 'H2H - Hotel to Home');
      setSuperAdminEmail(s.super_admin_email ?? 'admin1@gmail.com');
      setRazorpayKeyId(s.razorpay_key_id ?? '');
      setRazorpayWebhookSecret(s.razorpay_webhook_secret ?? '');
      setGracePeriodDays(s.grace_period_days ?? 3);
      setDefaultTrialDays(s.default_trial_days ?? 0);
      setAnnouncementBanner(s.announcement_banner ?? '');
      setAnnouncementActive(Boolean(s.announcement_active));
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    loadAllPlatformData();
  }, [loadAllPlatformData]);

  // Analytics Calculations
  const analytics = useMemo(() => {
    const planPriceMap = new Map<PlanCode, number>();
    plans.forEach((p) => {
      planPriceMap.set(p.code, Number(p.monthly_price_inr ?? 0));
    });

    const tierCounts: Record<PlanCode, number> = {
      micro: 0,
      starter: 0,
      growth: 0,
      business: 0,
      enterprise: 0,
    };

    let mrr = 0;
    let graceCount = 0;
    let expiredOrSuspendedCount = 0;

    orgs.forEach((org) => {
      const planObj = plans.find((p) => p.code === org.plan_code) ?? null;
      const evalRes = evaluateOrganizationPlan(org, planObj, settings?.grace_period_days ?? 3);

      tierCounts[org.plan_code] = (tierCounts[org.plan_code] ?? 0) + 1;

      if (evalRes.isInGracePeriod) graceCount += 1;
      if (evalRes.isExpiredOrSuspended) expiredOrSuspendedCount += 1;

      if (evalRes.isAllowedToOperate && !org.is_suspended) {
        mrr += planPriceMap.get(org.plan_code) ?? 0;
      }
    });

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    const collectionsThisMonth = payments
      .filter((pay) => pay.status === 'paid' && new Date(pay.created_at).getTime() >= monthStart)
      .reduce((acc, pay) => acc + Number(pay.amount_inr ?? 0), 0);

    return {
      totalBrands: orgs.length,
      activeOutlets: outlets.length,
      mrr,
      collectionsThisMonth,
      graceCount,
      expiredOrSuspendedCount,
      tierCounts,
    };
  }, [orgs, outlets, plans, payments, settings]);

  // Filtered Organizations for Tenant Manager
  const filteredOrgs = useMemo(() => {
    return orgs.filter((org) => {
      const orgOutlets = outlets.filter((o) => o.organization_id === org.id);
      const planObj = plans.find((p) => p.code === org.plan_code) ?? null;
      const evalRes = evaluateOrganizationPlan(org, planObj, settings?.grace_period_days ?? 3);

      if (statusFilter !== 'all' && evalRes.effectiveStatus !== statusFilter) {
        return false;
      }

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const matchesOrg =
        org.brand_name.toLowerCase().includes(q) ||
        org.slug.toLowerCase().includes(q) ||
        org.plan_code.toLowerCase().includes(q);
      const matchesOutlet = orgOutlets.some(
        (out) =>
          out.name.toLowerCase().includes(q) ||
          (out.city ?? '').toLowerCase().includes(q) ||
          (out.phone ?? '').toLowerCase().includes(q)
      );
      return matchesOrg || matchesOutlet;
    });
  }, [orgs, outlets, plans, settings, searchQuery, statusFilter]);

  // Tenant Actions
  const handleManualPlanChange = async (org: Organization, newPlanCode: PlanCode) => {
    setBusyActionId(org.id);
    const nextPeriodEnd =
      newPlanCode === 'micro'
        ? null
        : org.current_period_end ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const { error } = await supabase
      .from('organizations')
      .update({
        plan_code: newPlanCode,
        subscription_status: 'active',
        current_period_end: nextPeriodEnd,
      })
      .eq('id', org.id);

    if (error) {
      notify('error', error.message);
    } else {
      notify('success', `Updated ${org.brand_name} to ${newPlanCode.toUpperCase()} plan.`);
      await loadAllPlatformData();
    }
    setBusyActionId(null);
  };

  const handleMarkPaidExtend30Days = async (org: Organization) => {
    setBusyActionId(org.id);
    const planObj = plans.find((p) => p.code === org.plan_code);
    const amountInr = Number(planObj?.monthly_price_inr ?? 0);

    const baseDateMs =
      org.current_period_end && new Date(org.current_period_end).getTime() > Date.now()
        ? new Date(org.current_period_end).getTime()
        : Date.now();

    const periodStart = new Date(baseDateMs).toISOString();
    const periodEnd = new Date(baseDateMs + 30 * 24 * 60 * 60 * 1000).toISOString();

    const { error: orgError } = await supabase
      .from('organizations')
      .update({
        subscription_status: 'active',
        is_suspended: false,
        current_period_end: periodEnd,
      })
      .eq('id', org.id);

    if (orgError) {
      notify('error', orgError.message);
      setBusyActionId(null);
      return;
    }

    const { error: payError } = await supabase.from('subscription_payments').insert({
      organization_id: org.id,
      plan_code: org.plan_code,
      amount_inr: amountInr,
      payment_gateway: 'manual_super_admin',
      razorpay_payment_id: `MANUAL_${Date.now()}`,
      status: 'paid',
      period_start: periodStart,
      period_end: periodEnd,
    });

    if (payError) {
      notify('error', `Extended 30 days, but ledger insert failed: ${payError.message}`);
    } else {
      notify('success', `Extended ${org.brand_name} by 30 days & logged ₹${amountInr} payment.`);
    }

    await loadAllPlatformData();
    setBusyActionId(null);
  };

  const handleToggleSuspend = async (org: Organization) => {
    setBusyActionId(org.id);
    const nextSuspended = !org.is_suspended;
    const { error } = await supabase
      .from('organizations')
      .update({
        is_suspended: nextSuspended,
        subscription_status: nextSuspended ? 'suspended' : 'active',
      })
      .eq('id', org.id);

    if (error) {
      notify('error', error.message);
    } else {
      notify(
        'success',
        nextSuspended
          ? `${org.brand_name} has been suspended.`
          : `${org.brand_name} has been reactivated.`
      );
      await loadAllPlatformData();
    }
    setBusyActionId(null);
  };

  const handleInspectOutlet = async (orgId: string, outletId?: string) => {
    selectOrganization(orgId);
    if (outletId) {
      selectOutlet(outletId);
    }
    await refreshTenantData();
    navigate('/admin/profile');
  };

  const openCustomOverrideModal = (org: Organization) => {
    setOverrideOrg(org);
    const ov = org.custom_limits_override ?? {};
    setOverrideOutlets(ov.max_outlets !== undefined && ov.max_outlets !== null ? String(ov.max_outlets) : '');
    setOverrideItems(ov.max_menu_items !== undefined && ov.max_menu_items !== null ? String(ov.max_menu_items) : '');
    setOverrideOrders(ov.max_monthly_orders !== undefined && ov.max_monthly_orders !== null ? String(ov.max_monthly_orders) : '');
    setOverrideFeatures({ ...(ov.features ?? {}) });
  };

  const handleSaveCustomOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideOrg) return;
    setBusyActionId(overrideOrg.id);

    const payload: CustomLimitsOverride = {
      ...(overrideOutlets.trim() !== '' ? { max_outlets: Number(overrideOutlets) } : {}),
      ...(overrideItems.trim() !== '' ? { max_menu_items: Number(overrideItems) } : {}),
      ...(overrideOrders.trim() !== '' ? { max_monthly_orders: Number(overrideOrders) } : {}),
      ...(Object.keys(overrideFeatures).length > 0 ? { features: overrideFeatures } : {}),
    };

    const { error } = await supabase
      .from('organizations')
      .update({ custom_limits_override: payload })
      .eq('id', overrideOrg.id);

    if (error) {
      notify('error', error.message);
    } else {
      notify('success', `Saved custom limit overrides for ${overrideOrg.brand_name}.`);
      setOverrideOrg(null);
      await loadAllPlatformData();
    }
    setBusyActionId(null);
  };

  // Plan Matrix Editor Handlers
  const updateEditingPlanField = <K extends keyof SubscriptionPlan>(
    code: PlanCode,
    field: K,
    value: SubscriptionPlan[K]
  ) => {
    setEditingPlans((prev) => ({
      ...prev,
      [code]: {
        ...prev[code],
        [field]: value,
      },
    }));
  };

  const updateEditingPlanFeature = <K extends keyof PlanFeatures>(
    code: PlanCode,
    featureKey: K,
    value: PlanFeatures[K]
  ) => {
    setEditingPlans((prev) => ({
      ...prev,
      [code]: {
        ...prev[code],
        features: {
          ...prev[code].features,
          [featureKey]: value,
        },
      },
    }));
  };

  const handleSavePlanRow = async (code: PlanCode) => {
    const draft = editingPlans[code];
    if (!draft) return;
    setSavingPlanCode(code);

    const { error } = await supabase
      .from('subscription_plans')
      .update({
        name: draft.name,
        monthly_price_inr: draft.monthly_price_inr,
        razorpay_plan_id: draft.razorpay_plan_id || null,
        max_outlets: draft.max_outlets,
        max_menu_items: draft.max_menu_items,
        max_monthly_orders: draft.max_monthly_orders,
        features: draft.features,
        is_active: draft.is_active,
      })
      .eq('code', code);

    if (error) {
      notify('error', error.message);
    } else {
      notify('success', `Saved ${draft.name} plan configuration.`);
      await loadAllPlatformData();
      await refreshTenantData();
    }
    setSavingPlanCode(null);
  };

  // Save Platform Settings
  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);

    const { error } = await supabase
      .from('platform_settings')
      .update({
        platform_name: platformName.trim() || 'H2H - Hotel to Home',
        super_admin_email: superAdminEmail.trim().toLowerCase() || null,
        razorpay_key_id: razorpayKeyId.trim() || null,
        razorpay_webhook_secret: razorpayWebhookSecret.trim() || null,
        grace_period_days: Math.max(0, Number(gracePeriodDays) || 3),
        default_trial_days: Math.max(0, Number(defaultTrialDays) || 0),
        announcement_banner: announcementBanner.trim() || null,
        announcement_active: announcementActive,
        updated_at: new Date().toISOString(),
      })
      .eq('singleton_key', true);

    if (error) {
      notify('error', error.message);
    } else {
      notify('success', 'Platform gateway & grace period settings saved.');
      await loadAllPlatformData();
      await refreshTenantData();
    }
    setSavingSettings(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Header */}
      <header className="border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 text-white">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">
                H2H Super Admin Master Control Panel
              </h1>
              <p className="text-xs text-slate-300">
                SaaS Revenue, Tenant Overrides, Razorpay Billing &amp; Grace Period Governance
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={loadAllPlatformData}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/profile')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Restaurant Admin
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-8">
          {(
            [
              { id: 'overview', label: '1. Platform Overview & MRR' },
              { id: 'tenants', label: '2. Restaurant & Tenant Manager' },
              { id: 'billing', label: '3. Payments Ledger & Plan Matrix' },
              { id: 'gateway', label: '4. Razorpay & Grace Period Config' },
            ] as { id: SuperTab; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap border-b-2 px-4 py-3 text-xs font-bold transition sm:text-sm ${
                activeTab === tab.id
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
        {toast && (
          <div
            className={`mb-6 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {toast.text}
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 1: PLATFORM OVERVIEW & INCOMING REVENUE ANALYTICS                 */}
        {/* ===================================================================== */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Monthly Recurring Revenue (MRR)</span>
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold text-slate-900">
                  ₹{analytics.mrr.toLocaleString('en-IN')}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Active paid subscriptions excluding suspended/expired
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Collections This Month</span>
                  <CreditCard className="h-4 w-4 text-orange-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold text-orange-600">
                  ₹{analytics.collectionsThisMonth.toLocaleString('en-IN')}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Verified Razorpay &amp; manual renewals this calendar month
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Brands &amp; Active Outlets</span>
                  <Building2 className="h-4 w-4 text-blue-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold text-slate-900">
                  {analytics.totalBrands}{' '}
                  <span className="text-base font-semibold text-slate-500">
                    Brands / {analytics.activeOutlets} Outlets
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Across single-outlet and multi-branch Enterprise tenants
                </p>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-amber-800">
                  <span>In {gracePeriodDays}-Day Grace Period</span>
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold text-amber-900">
                  {analytics.graceCount}
                </div>
                <p className="mt-1 text-xs text-amber-700">
                  Overdue renewals still operating inside grace window
                </p>
              </div>

              <div className="rounded-2xl border border-red-200 bg-red-50/60 p-5">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-red-800">
                  <span>Expired / Suspended Accounts</span>
                  <Ban className="h-4 w-4 text-red-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold text-red-900">
                  {analytics.expiredOrSuspendedCount}
                </div>
                <p className="mt-1 text-xs text-red-700">
                  Locked from paid modules until renewal or activation
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
                  <span>Total Ledger Transactions</span>
                  <Store className="h-4 w-4 text-slate-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold text-slate-900">
                  {payments.length}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Recorded SaaS billing &amp; manual extension events
                </p>
              </div>
            </div>

            {/* Active Subscriptions by Tier */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <h2 className="text-base font-bold text-slate-900">
                Active Subscriptions by Tier
              </h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-5">
                {(['micro', 'starter', 'growth', 'business', 'enterprise'] as PlanCode[]).map(
                  (code) => {
                    const p = plans.find((item) => item.code === code);
                    return (
                      <div
                        key={code}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center"
                      >
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          {p?.name ?? code}
                        </div>
                        <div className="mt-1 text-2xl font-extrabold text-slate-900">
                          {analytics.tierCounts[code] ?? 0}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-orange-600">
                          {p?.monthly_price_inr === null
                            ? 'Custom'
                            : p?.monthly_price_inr === 0
                              ? '₹0 Free'
                              : `₹${p?.monthly_price_inr}/mo`}
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 2: RESTAURANT & TENANT MANAGER                                    */}
        {/* ===================================================================== */}
        {activeTab === 'tenants' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="relative min-w-[260px] flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search brand, outlet, city, phone, or slug..."
                  className="w-full rounded-xl border border-slate-300 py-2 pl-10 pr-4 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 focus:border-orange-500 focus:outline-none"
              >
                <option value="all">All Statuses ({orgs.length})</option>
                <option value="active">Active</option>
                <option value="grace_period">Grace Period</option>
                <option value="expired">Expired</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                    <th className="px-4 py-3.5">Brand &amp; Outlets</th>
                    <th className="px-4 py-3.5">Plan Tier</th>
                    <th className="px-4 py-3.5">Subscription Status</th>
                    <th className="px-4 py-3.5">Period End</th>
                    <th className="px-4 py-3.5 text-right">Super Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrgs.map((org) => {
                    const orgOutlets = outlets.filter((o) => o.organization_id === org.id);
                    const planObj = plans.find((p) => p.code === org.plan_code) ?? null;
                    const evalRes = evaluateOrganizationPlan(
                      org,
                      planObj,
                      settings?.grace_period_days ?? 3
                    );
                    const hasOverrides =
                      org.custom_limits_override &&
                      Object.keys(org.custom_limits_override).length > 0;

                    return (
                      <tr key={org.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-4 align-top">
                          <div className="font-bold text-slate-900">{org.brand_name}</div>
                          <div className="text-xs text-slate-500">/{org.slug}</div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {orgOutlets.map((out) => (
                              <span
                                key={out.id}
                                className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                              >
                                <Store className="h-3 w-3 text-orange-600" />
                                {out.name} {out.city ? `• ${out.city}` : ''}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="px-4 py-4 align-top">
                          <select
                            disabled={busyActionId === org.id}
                            value={org.plan_code}
                            onChange={(e) =>
                              handleManualPlanChange(org, e.target.value as PlanCode)
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold uppercase text-slate-800 focus:border-orange-500 focus:outline-none"
                          >
                            <option value="micro">Micro (₹0)</option>
                            <option value="starter">Starter (₹299)</option>
                            <option value="growth">Growth (₹599)</option>
                            <option value="business">Business (₹999)</option>
                            <option value="enterprise">Enterprise</option>
                          </select>
                          {hasOverrides && (
                            <div className="mt-1 inline-block rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">
                              Custom Override Active
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-4 align-top">
                          {evalRes.effectiveStatus === 'active' && (
                            <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                              Active
                            </span>
                          )}
                          {evalRes.effectiveStatus === 'grace_period' && (
                            <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                              Grace Period (Day {evalRes.daysPastDue}/{gracePeriodDays})
                            </span>
                          )}
                          {evalRes.effectiveStatus === 'expired' && (
                            <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">
                              Expired
                            </span>
                          )}
                          {evalRes.effectiveStatus === 'suspended' && (
                            <span className="inline-flex items-center rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-bold text-white">
                              Suspended
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-4 align-top text-xs text-slate-600">
                          {org.current_period_end
                            ? new Date(org.current_period_end).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : 'Lifetime Free'}
                        </td>

                        <td className="px-4 py-4 align-top text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyActionId === org.id}
                              onClick={() => handleMarkPaidExtend30Days(org)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              Mark Paid / +30d
                            </button>

                            <button
                              type="button"
                              onClick={() => openCustomOverrideModal(org)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <Sliders className="h-3.5 w-3.5 text-purple-600" />
                              Overrides
                            </button>

                            <button
                              type="button"
                              disabled={busyActionId === org.id}
                              onClick={() => handleToggleSuspend(org)}
                              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                                org.is_suspended
                                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                                  : 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                              }`}
                            >
                              {org.is_suspended ? 'Activate' : 'Suspend'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleInspectOutlet(org.id, orgOutlets[0]?.id)
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Inspect Outlet
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredOrgs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                        No matching restaurant organizations found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 3: PAYMENTS LEDGER + INTERACTIVE PRICING PLANS MATRIX EDITOR      */}
        {/* ===================================================================== */}
        {activeTab === 'billing' && (
          <div className="space-y-8">
            {/* Pricing Plans Matrix Editor */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
                <Crown className="h-5 w-5 text-orange-600" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Live Subscription Plans Matrix Editor
                  </h2>
                  <p className="text-xs text-slate-500">
                    Update monthly INR pricing, order/item quotas, Razorpay Plan IDs, and feature flags without redeploying code.
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-5 lg:grid-cols-5">
                {(['micro', 'starter', 'growth', 'business', 'enterprise'] as PlanCode[]).map(
                  (code) => {
                    const draft = editingPlans[code];
                    if (!draft) return null;

                    return (
                      <div
                        key={code}
                        className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                            <span className="text-sm font-extrabold uppercase text-slate-900">
                              {draft.name}
                            </span>
                            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                              <input
                                type="checkbox"
                                checked={draft.is_active}
                                onChange={(e) =>
                                  updateEditingPlanField(code, 'is_active', e.target.checked)
                                }
                                className="accent-orange-600"
                              />
                              Active
                            </label>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Monthly Price (₹ INR)
                            </label>
                            <input
                              type="number"
                              value={draft.monthly_price_inr ?? ''}
                              placeholder="Custom (blank)"
                              onChange={(e) =>
                                updateEditingPlanField(
                                  code,
                                  'monthly_price_inr',
                                  e.target.value === '' ? null : Number(e.target.value)
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Razorpay Plan ID
                            </label>
                            <input
                              type="text"
                              value={draft.razorpay_plan_id ?? ''}
                              placeholder="plan_XXXXXXXX"
                              onChange={(e) =>
                                updateEditingPlanField(
                                  code,
                                  'razorpay_plan_id',
                                  e.target.value || null
                                )
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">
                                Outlets
                              </label>
                              <input
                                type="number"
                                value={draft.max_outlets}
                                onChange={(e) =>
                                  updateEditingPlanField(
                                    code,
                                    'max_outlets',
                                    Number(e.target.value) || 1
                                  )
                                }
                                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">
                                Items
                              </label>
                              <input
                                type="number"
                                value={draft.max_menu_items ?? ''}
                                placeholder="∞"
                                onChange={(e) =>
                                  updateEditingPlanField(
                                    code,
                                    'max_menu_items',
                                    e.target.value === '' ? null : Number(e.target.value)
                                  )
                                }
                                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500">
                                Orders/mo
                              </label>
                              <input
                                type="number"
                                value={draft.max_monthly_orders ?? ''}
                                placeholder="∞"
                                onChange={(e) =>
                                  updateEditingPlanField(
                                    code,
                                    'max_monthly_orders',
                                    e.target.value === '' ? null : Number(e.target.value)
                                  )
                                }
                                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                              />
                            </div>
                          </div>

                          {/* Feature Toggles */}
                          <div className="space-y-1.5 border-t border-slate-200 pt-2">
                            <div className="text-[10px] font-bold uppercase text-slate-400">
                              Feature Matrix
                            </div>
                            {FEATURE_LABELS.map((f) => {
                              const currentVal = draft.features[f.key];
                              return (
                                <div
                                  key={f.key}
                                  className="flex items-center justify-between gap-1 text-[11px]"
                                >
                                  <span className="truncate text-slate-700" title={f.label}>
                                    {f.label}
                                  </span>
                                  {f.type === 'boolean' ? (
                                    <input
                                      type="checkbox"
                                      checked={Boolean(currentVal)}
                                      onChange={(e) =>
                                        updateEditingPlanFeature(
                                          code,
                                          f.key,
                                          e.target.checked as PlanFeatures[typeof f.key]
                                        )
                                      }
                                      className="accent-orange-600"
                                    />
                                  ) : (
                                    <select
                                      value={String(currentVal)}
                                      onChange={(e) =>
                                        updateEditingPlanFeature(
                                          code,
                                          f.key,
                                          e.target.value as PlanFeatures[typeof f.key]
                                        )
                                      }
                                      className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold"
                                    >
                                      {f.options?.map((opt) => (
                                        <option key={opt} value={opt}>
                                          {opt}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={savingPlanCode === code}
                          onClick={() => handleSavePlanRow(code)}
                          className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingPlanCode === code ? 'Saving...' : `Save ${draft.name}`}
                        </button>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            {/* Payments & Renewals Ledger */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <h2 className="text-lg font-bold text-slate-900">
                Payments &amp; Renewals Ledger ({payments.length})
              </h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Restaurant</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Amount (₹)</th>
                      <th className="px-4 py-3">Razorpay / Ref ID</th>
                      <th className="px-4 py-3">Billing Period</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.map((pay) => {
                      const org = orgs.find((o) => o.id === pay.organization_id);
                      return (
                        <tr key={pay.id}>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {new Date(pay.created_at).toLocaleDateString('en-IN')}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {org?.brand_name ?? pay.organization_id.slice(0, 8)}
                          </td>
                          <td className="px-4 py-3 text-xs font-bold uppercase text-orange-700">
                            {pay.plan_code}
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-900">
                            ₹{Number(pay.amount_inr).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">
                            {pay.razorpay_payment_id ?? '—'}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {pay.period_start && pay.period_end
                              ? `${new Date(pay.period_start).toLocaleDateString('en-IN')} → ${new Date(
                                  pay.period_end
                                ).toLocaleDateString('en-IN')}`
                              : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                                pay.status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : pay.status === 'refunded'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {pay.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {payments.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                          No subscription payments recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 4: PAYMENT GATEWAY & GRACE PERIOD CONFIG                          */}
        {/* ===================================================================== */}
        {activeTab === 'gateway' && (
          <form
            onSubmit={handleSavePlatformSettings}
            className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
              <Settings className="h-5 w-5 text-orange-600" />
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Razorpay SaaS Gateway &amp; Grace Period Governance
                </h2>
                <p className="text-xs text-slate-500">
                  Configure Razorpay keys, overdue grace window (default 3 days), Super Admin email, and global announcements.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Platform Brand Name
                </label>
                <input
                  type="text"
                  value={platformName}
                  onChange={(e) => setPlatformName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Super Admin Email (RLS Master Access)
                </label>
                <input
                  type="email"
                  value={superAdminEmail}
                  onChange={(e) => setSuperAdminEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Razorpay Key ID (Live / Test)
                </label>
                <input
                  type="text"
                  value={razorpayKeyId}
                  onChange={(e) => setRazorpayKeyId(e.target.value)}
                  placeholder="rzp_live_XXXXXXXXXXXXXX"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Razorpay Webhook Secret
                </label>
                <input
                  type="password"
                  value={razorpayWebhookSecret}
                  onChange={(e) => setRazorpayWebhookSecret(e.target.value)}
                  placeholder="whsec_XXXXXXXXXXXXXX"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Grace Period Days After Expiry (Default: 3)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={gracePeriodDays}
                  onChange={(e) => setGracePeriodDays(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Default Paid Trial Days (Optional)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={defaultTrialDays}
                  onChange={(e) => setDefaultTrialDays(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Megaphone className="h-4 w-4 text-orange-600" />
                  Global Platform Announcement Banner
                </div>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={announcementActive}
                    onChange={(e) => setAnnouncementActive(e.target.checked)}
                    className="h-4 w-4 accent-orange-600"
                  />
                  Show Banner
                </label>
              </div>
              <input
                type="text"
                value={announcementBanner}
                onChange={(e) => setAnnouncementBanner(e.target.value)}
                placeholder="e.g., Scheduled maintenance on Sunday 2:00 AM IST."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-6 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-orange-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {savingSettings ? 'Saving Settings...' : 'Save Platform Config'}
              </button>
            </div>
          </form>
        )}
      </main>

      {/* ======================================================================= */}
      {/* CUSTOM LIMITS OVERRIDE MODAL                                            */}
      {/* ======================================================================= */}
      {overrideOrg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Custom Limits Override — {overrideOrg.brand_name}
                </h3>
                <p className="text-xs text-slate-500">
                  Leave numeric fields blank to inherit default limits from the{' '}
                  <span className="font-bold uppercase">{overrideOrg.plan_code}</span> plan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOverrideOrg(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomOverride} className="mt-4 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Max Outlets
                  </label>
                  <input
                    type="number"
                    value={overrideOutlets}
                    onChange={(e) => setOverrideOutlets(e.target.value)}
                    placeholder="Plan default"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Max Menu Items
                  </label>
                  <input
                    type="number"
                    value={overrideItems}
                    onChange={(e) => setOverrideItems(e.target.value)}
                    placeholder="Plan default"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Max Orders/mo
                  </label>
                  <input
                    type="number"
                    value={overrideOrders}
                    onChange={(e) => setOverrideOrders(e.target.value)}
                    placeholder="Plan default"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="text-xs font-bold uppercase text-slate-500">
                  Per-Tenant Feature Overrides
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {FEATURE_LABELS.filter((f) => f.type === 'boolean').map((f) => (
                    <label
                      key={f.key}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                    >
                      <span>{f.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(overrideFeatures[f.key])}
                        onChange={(e) =>
                          setOverrideFeatures((prev) => ({
                            ...prev,
                            [f.key]: e.target.checked,
                          }))
                        }
                        className="accent-orange-600"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setOverrideOrg(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
                >
                  Save Custom Overrides
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};