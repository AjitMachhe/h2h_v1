import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import type {
  FeatureKey,
  Organization,
  PlanCode,
  PlanFeatures,
  SubscriptionPlan,
  SubscriptionStatus,
} from '@/types/database';

const DEFAULT_GRACE_PERIOD_DAYS = 3;

const FALLBACK_MICRO_FEATURES: PlanFeatures = {
  qr_menu: true,
  table_ordering: 'basic',
  takeaway: true,
  online_website: 'none',
  delivery_management: false,
  customer_db: 'basic',
  coupons_offers: false,
  loyalty_referral: false,
  kitchen_display: 'none',
  billing_pos: 'none',
  inventory: false,
  staff_permissions: 'owner',
  sales_reports: 'basic',
  multi_branch_reports: false,
  api_integrations: 'none',
};

const TIER_RANK: Record<string, number> = {
  none: 0,
  owner: 1,
  basic: 2,
  limited: 2,
  advanced: 3,
  full: 3,
  centralised: 4,
  consolidated: 4,
  custom: 4,
};

export interface UsageCounters {
  currentMonthOrders: number;
  currentMenuItems: number;
  currentOutlets: number;
  loadingUsage: boolean;
}

export interface PlanEvaluation extends UsageCounters {
  planCode: PlanCode;
  planName: string;
  monthlyPriceInr: number | null;
  effectiveStatus: SubscriptionStatus;
  isAllowedToOperate: boolean;
  isInGracePeriod: boolean;
  daysPastDue: number;
  graceDaysRemaining: number;
  isExpiredOrSuspended: boolean;
  maxOutlets: number;
  maxMenuItems: number | null;
  maxMonthlyOrders: number | null;
  hasReachedMenuLimit: boolean;
  hasReachedOrderLimit: boolean;
  hasReachedOutletLimit: boolean;
  features: PlanFeatures;
  hasFeature: (feature: FeatureKey, minLevel?: string) => boolean;
  getFeatureLevel: <K extends FeatureKey>(feature: K) => PlanFeatures[K];
  refreshUsage: () => Promise<void>;
}

export function evaluateOrganizationPlan(
  organization: Organization | null | undefined,
  plan: SubscriptionPlan | null | undefined,
  gracePeriodDays: number = DEFAULT_GRACE_PERIOD_DAYS,
  usage: UsageCounters = {
    currentMonthOrders: 0,
    currentMenuItems: 0,
    currentOutlets: 1,
    loadingUsage: false,
  },
  refreshUsage: () => Promise<void> = async () => {}
): PlanEvaluation {
  const planCode: PlanCode = organization?.plan_code ?? 'micro';
  const planName = plan?.name ?? planCode.toUpperCase();
  const monthlyPriceInr = plan?.monthly_price_inr ?? (planCode === 'micro' ? 0 : null);

  const mergedFeatures: PlanFeatures = {
    ...FALLBACK_MICRO_FEATURES,
    ...(plan?.features ?? {}),
    ...(organization?.custom_limits_override?.features ?? {}),
  };

  const maxOutlets =
    organization?.custom_limits_override?.max_outlets !== undefined &&
    organization?.custom_limits_override?.max_outlets !== null
      ? organization.custom_limits_override.max_outlets
      : (plan?.max_outlets ?? (planCode === 'enterprise' ? 999 : 1));

  const maxMenuItems =
    organization?.custom_limits_override?.max_menu_items !== undefined
      ? organization.custom_limits_override.max_menu_items
      : (plan?.max_menu_items ?? (planCode === 'micro' ? 20 : null));

  const maxMonthlyOrders =
    organization?.custom_limits_override?.max_monthly_orders !== undefined
      ? organization.custom_limits_override.max_monthly_orders
      : (plan?.max_monthly_orders ??
        (planCode === 'micro'
          ? 50
          : planCode === 'starter'
            ? 300
            : planCode === 'growth'
              ? 1000
              : planCode === 'business'
                ? 3000
                : null));

  let effectiveStatus: SubscriptionStatus = organization?.subscription_status ?? 'active';
  let daysPastDue = 0;
  let graceDaysRemaining = 0;

  if (organization?.is_suspended || effectiveStatus === 'suspended') {
    effectiveStatus = 'suspended';
  } else if (planCode !== 'micro' && organization?.current_period_end) {
    const nowMs = Date.now();
    const periodEndMs = new Date(organization.current_period_end).getTime();

    if (!Number.isNaN(periodEndMs) && nowMs > periodEndMs) {
      const msPerDay = 1000 * 60 * 60 * 24;
      daysPastDue = Math.ceil((nowMs - periodEndMs) / msPerDay);

      if (daysPastDue <= gracePeriodDays) {
        effectiveStatus = 'grace_period';
        graceDaysRemaining = Math.max(1, gracePeriodDays - daysPastDue + 1);
      } else {
        effectiveStatus = 'expired';
      }
    }
  }

  const isInGracePeriod = effectiveStatus === 'grace_period';
  const isExpiredOrSuspended =
    effectiveStatus === 'expired' || effectiveStatus === 'suspended';
  const isAllowedToOperate =
    effectiveStatus === 'active' || effectiveStatus === 'grace_period';

  const hasReachedMenuLimit =
    maxMenuItems !== null && usage.currentMenuItems >= maxMenuItems;
  const hasReachedOrderLimit =
    maxMonthlyOrders !== null && usage.currentMonthOrders >= maxMonthlyOrders;
  const hasReachedOutletLimit = usage.currentOutlets >= maxOutlets;

  const getFeatureLevel = <K extends FeatureKey>(feature: K): PlanFeatures[K] => {
    return mergedFeatures[feature];
  };

  const hasFeature = (feature: FeatureKey, minLevel?: string): boolean => {
    if (!isAllowedToOperate) {
      return false;
    }

    const val = mergedFeatures[feature];

    if (typeof val === 'boolean') {
      return val;
    }

    if (typeof val === 'string') {
      const normalized = val.trim().toLowerCase();
      if (!normalized || normalized === 'none' || normalized === 'false' || normalized === 'disabled') {
        return false;
      }
      if (!minLevel) return true;
      const currentRank = TIER_RANK[normalized] ?? 0;
      const requiredRank = TIER_RANK[minLevel.toLowerCase()] ?? 1;
      return currentRank >= requiredRank;
    }

    return false;
  };

  return {
    ...usage,
    planCode,
    planName,
    monthlyPriceInr,
    effectiveStatus,
    isAllowedToOperate,
    isInGracePeriod,
    daysPastDue,
    graceDaysRemaining,
    isExpiredOrSuspended,
    maxOutlets,
    maxMenuItems,
    maxMonthlyOrders,
    hasReachedMenuLimit,
    hasReachedOrderLimit,
    hasReachedOutletLimit,
    features: mergedFeatures,
    hasFeature,
    getFeatureLevel,
    refreshUsage,
  };
}

export function usePlanFeatures(
  organization: Organization | null | undefined,
  plan: SubscriptionPlan | null | undefined,
  gracePeriodDays: number = DEFAULT_GRACE_PERIOD_DAYS
): PlanEvaluation {
  const [usage, setUsage] = useState<UsageCounters>({
    currentMonthOrders: 0,
    currentMenuItems: 0,
    currentOutlets: 1,
    loadingUsage: false,
  });

  const orgId = organization?.id;

  const refreshUsage = useCallback(async () => {
    if (!orgId || !isSupabaseConfigured) {
      setUsage({
        currentMonthOrders: 0,
        currentMenuItems: 0,
        currentOutlets: 1,
        loadingUsage: false,
      });
      return;
    }

    setUsage((prev) => ({ ...prev, loadingUsage: true }));

    const now = new Date();
    const monthStartIso = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)
    ).toISOString();

    const [ordersCountRes, menuCountRes, outletsCountRes] = await Promise.all([
      supabase
        .from('orders')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', orgId)
        .neq('status', 'cancelled')
        .gte('created_at', monthStartIso),
      supabase
        .from('menu_items')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', orgId),
      supabase
        .from('outlets')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', orgId),
    ]);

    setUsage({
      currentMonthOrders: ordersCountRes.count ?? 0,
      currentMenuItems: menuCountRes.count ?? 0,
      currentOutlets: outletsCountRes.count ?? 1,
      loadingUsage: false,
    });
  }, [orgId]);

  useEffect(() => {
    refreshUsage();
  }, [refreshUsage]);

  return useMemo(
    () =>
      evaluateOrganizationPlan(
        organization,
        plan,
        gracePeriodDays,
        usage,
        refreshUsage
      ),
    [organization, plan, gracePeriodDays, usage, refreshUsage]
  );
}