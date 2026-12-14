import React, { useState } from 'react';
import {
  Lock,
  ArrowUpRight,
  Crown,
  Check,
  X,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { FeatureKey, PlanCode, SubscriptionPlan } from '@/types/database';
import { useTenant } from '@/context/TenantContext';

interface UpgradePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  reasonTitle?: string;
  reasonDescription?: string;
  plans: SubscriptionPlan[];
  currentPlanCode: PlanCode;
}

export const UpgradePlanModal: React.FC<UpgradePlanModalProps> = ({
  isOpen,
  onClose,
  reasonTitle = 'Upgrade Your H2H Plan',
  reasonDescription = 'Unlock higher monthly order limits, unlimited menu items, POS, KDS, Inventory, and Affiliate Referral Wallets.',
  plans,
  currentPlanCode,
}) => {
  const navigate = useNavigate();

  if (!isOpen) return null;

  const handleSelectUpgrade = (planCode: PlanCode) => {
    onClose();
    navigate(`/admin/subscription?upgrade=${planCode}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-2xs">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <Crown className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-900">{reasonTitle}</h3>
              <p className="text-sm text-slate-600">{reasonDescription}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {plans
            .filter((p) => p.code !== 'micro')
            .map((plan) => {
              const isCurrent = plan.code === currentPlanCode;
              const isPopular = plan.code === 'growth';
              return (
                <div
                  key={plan.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 ${
                    isPopular
                      ? 'border-orange-500 bg-orange-50/30 ring-1 ring-orange-500'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-base font-bold text-slate-900">{plan.name}</span>
                      {isPopular && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                          <Sparkles className="h-2.5 w-2.5" />
                          Popular
                        </span>
                      )}
                    </div>
                    <div className="mt-2 text-2xl font-extrabold text-slate-900">
                      {plan.monthly_price_inr === null
                        ? 'Custom'
                        : `₹${plan.monthly_price_inr}`} {plan.monthly_price_inr !== null && ( <span className="text-xs font-normal text-slate-500">/month</span> )} </div>  <ul className="mt-4 space-y-2 text-xs text-slate-700"> <li className="flex items-center gap-1.5"> <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> {plan.max_outlets >= 999 ? 'Unlimited Outlets (Multi-Branch)' : '1 Restaurant Outlet'} </li> <li className="flex items-center gap-1.5"> <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> Unlimited Menu Items </li> <li className="flex items-center gap-1.5"> <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> {plan.max_monthly_orders === null ? 'Unlimited Monthly Orders' : `Up to ${plan.max_monthly_orders.toLocaleString()} Orders/mo`}
                      </li>
                      {plan.features.loyalty_referral && (
                        <li className="flex items-center gap-1.5">
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          Affiliate Referral Wallet
                        </li>
                      )}
                      {plan.features.inventory && (
                        <li className="flex items-center gap-1.5">
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          Inventory &amp; Recipe BOM
                        </li>
                      )}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={isCurrent}
                    onClick={() => handleSelectUpgrade(plan.code)}
                    className={`mt-5 w-full rounded-xl py-2 text-xs font-semibold transition ${
                      isCurrent
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'bg-orange-600 text-white hover:bg-orange-700'
                    }`}
                  >
                    {isCurrent
                      ? 'Current Plan'
                      : plan.code === 'enterprise'
                        ? 'Request Enterprise'
                        : `Upgrade to ${plan.name}`}
                  </button>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
};

interface FeatureGateProps {
  feature: FeatureKey;
  minLevel?: string;
  title?: string;
  description?: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export const FeatureGate: React.FC<FeatureGateProps> = ({
  feature,
  minLevel,
  title = 'Feature Locked on Current Plan',
  description = 'Upgrade your H2H subscription plan to unlock this module for your restaurant.',
  fallback,
  children,
}) => {
  const { plans, planEvaluation } = useTenant();
  const [modalOpen, setModalOpen] = useState(false);

  const allowed = planEvaluation.hasFeature(feature, minLevel);

  if (allowed) {
    return <>{children}</>;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  const effectiveTitle = planEvaluation.isExpiredOrSuspended
    ? 'Subscription Overdue or Suspended'
    : title;

  const effectiveDesc = planEvaluation.isExpiredOrSuspended
    ? 'Your 3-day grace period has ended. Renew your subscription via Razorpay to restore full access.'
    : description;

  return (
    <>
      <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-2xs">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-orange-50 text-orange-600">
          <Lock className="h-6 w-6" />
        </div>
        <h3 className="text-lg font-bold text-slate-900">{effectiveTitle}</h3>
        <p className="mt-1.5 max-w-md text-sm text-slate-600">{effectiveDesc}</p>
        <div className="mt-2 text-xs font-medium text-slate-500">
          Active Plan:{' '}
          <span className="font-bold uppercase text-slate-800">{planEvaluation.planName}</span>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-orange-700"
        >
          Upgrade Plan
          <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>

      <UpgradePlanModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        reasonTitle={effectiveTitle}
        reasonDescription={effectiveDesc}
        plans={plans}
        currentPlanCode={planEvaluation.planCode}
      />
    </>
  );
};