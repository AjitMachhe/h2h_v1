import { useMemo } from 'react';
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

export interface PlanEvaluation {
  planCode: PlanCode;
  planName: string;
  effectiveStatus: SubscriptionStatus;
  isAllowedToOperate: boolean;
  isInGracePeriod: boolean;
  graceDaysRemaining: number;
  isExpiredOrSuspended: boolean;
  maxOutlets: number;
  maxMenuItems: number | null;
  maxMonthlyOrders: number | null;
  features: PlanFeatures;
  hasFeature: (feature: FeatureKey, minLevel?: string) => boolean;
  getFeatureLevel: <K extends FeatureKey>(feature: K) => PlanFeatures[K];
}

export function evaluateOrganizationPlan(
  organization: Organization | null | undefined,
  plan: SubscriptionPlan | null | undefined,
  gracePeriodDays: number = DEFAULT_GRACE_PERIOD_DAYS
): PlanEvaluation {
  const planCode: PlanCode = organization?.plan_code ?? 'micro';
  const planName = plan?.name ?? planCode.toUpperCase();

  const mergedFeatures: PlanFeatures = {
    ...FALLBACK_MICRO_FEATURES,
    ...(plan?.features ?? {}),
    ...(organization?.custom_limits_override?.features ?? {}),
  };

  const maxOutlets =
    organization?.custom_limits_override?.max_outlets !== undefined &&
    organization?.custom_limits_override?.max_outlets !== null
      ? organization.custom_limits_override.max_outlets
      : (plan?.max_outlets ?? 1);

  const maxMenuItems =
    organization?.custom_limits_override?.max_menu_items !== undefined
      ? organization.custom_limits_override.max_menu_items
      : (plan?.max_menu_items ?? (planCode === 'micro' ? 20 : null));

  const maxMonthlyOrders =
    organization?.custom_limits_override?.max_monthly_orders !== undefined
      ? organization.custom_limits_override.max_monthly_orders
      : (plan?.max_monthly_orders ?? (planCode === 'micro' ? 50 : null));

  let effectiveStatus: SubscriptionStatus = organization?.subscription_status ?? 'active';
  let graceDaysRemaining = 0;

  if (organization?.is_suspended || effectiveStatus === 'suspended') {
    effectiveStatus = 'suspended';
  } else if (planCode !== 'micro' && organization?.current_period_end) {
    const nowMs = Date.now();
    const periodEndMs = new Date(organization.current_period_end).getTime();

    if (!Number.isNaN(periodEndMs) && nowMs > periodEndMs) {
      const msPerDay = 1000 * 60 * 60 * 24;
      const daysPastDue = (nowMs - periodEndMs) / msPerDay;

      if (daysPastDue <= gracePeriodDays) {
        effectiveStatus = 'grace_period';
        graceDaysRemaining = Math.max(1, Math.ceil(gracePeriodDays - daysPastDue));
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
      if (val === 'none') return false;
      if (!minLevel) return true;
      const currentRank = TIER_RANK[val] ?? 0;
      const requiredRank = TIER_RANK[minLevel] ?? 1;
      return currentRank >= requiredRank;
    }

    return false;
  };

  return {
    planCode,
    planName,
    effectiveStatus,
    isAllowedToOperate,
    isInGracePeriod,
    graceDaysRemaining,
    isExpiredOrSuspended,
    maxOutlets,
    maxMenuItems,
    maxMonthlyOrders,
    features: mergedFeatures,
    hasFeature,
    getFeatureLevel,
  };
}

export function usePlanFeatures(
  organization: Organization | null | undefined,
  plan: SubscriptionPlan | null | undefined,
  gracePeriodDays: number = DEFAULT_GRACE_PERIOD_DAYS
): PlanEvaluation {
  return useMemo(
    () => evaluateOrganizationPlan(organization, plan, gracePeriodDays),
    [organization, plan, gracePeriodDays]
  );
}