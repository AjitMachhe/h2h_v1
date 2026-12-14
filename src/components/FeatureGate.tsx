import React from 'react';
import { Lock, AlertTriangle, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { FeatureKey, Organization, SubscriptionPlan } from '@/types/database';
import { usePlanFeatures } from '@/hooks/usePlanFeatures';

interface FeatureGateProps {
  organization: Organization | null | undefined;
  plan: SubscriptionPlan | null | undefined;
  feature: FeatureKey;
  minLevel?: string;
  gracePeriodDays?: number;
  title?: string;
  description?: string;
  upgradePath?: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export const FeatureGate: React.FC<FeatureGateProps> = ({
  organization,
  plan,
  feature,
  minLevel,
  gracePeriodDays = 3,
  title = 'Feature Locked on Current Plan',
  description = 'Upgrade your H2H subscription plan to unlock this capability for your restaurant.',
  upgradePath = '/admin/subscription',
  fallback,
  children,
}) => {
  const evaluation = usePlanFeatures(organization, plan, gracePeriodDays);
  const allowed = evaluation.hasFeature(feature, minLevel);

  if (allowed) {
    return (
      <>
        {evaluation.isInGracePeriod && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                <strong>Grace Period Active:</strong> Your subscription renewal is overdue. You have{' '}
                <strong>{evaluation.graceDaysRemaining} day(s)</strong> remaining before modules pause.
              </span>
            </div>
            <Link
              to={upgradePath}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Renew Now
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}
        {children}
      </>
    );
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-orange-50 text-orange-600">
        <Lock className="h-6 w-6" />
      </div>
      <h3 className="text-lg font-semibold text-slate-900">
        {evaluation.isExpiredOrSuspended
          ? 'Subscription Inactive or Expired'
          : title}
      </h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-600">
        {evaluation.isExpiredOrSuspended
          ? 'Your 3-day grace period has ended or your account is suspended. Please renew your plan to restore access.'
          : description}
      </p>
      <div className="mt-2 text-xs font-medium text-slate-500">
        Current Plan: <span className="uppercase text-slate-800">{evaluation.planName}</span>
      </div>
      <Link
        to={upgradePath}
        className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-700"
      >
        View Plans & Upgrade
        <ArrowUpRight className="h-4 w-4" />
      </Link>
    </div>
  );
};