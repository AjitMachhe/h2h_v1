import React, { useState } from 'react';
import { Crown, Check, AlertTriangle, ShieldCheck, PhoneCall } from 'lucide-react';
import { useTenant } from '@/context/TenantContext';

interface PlanCard {
  code: string;
  name: string;
  priceLabel: string;
  subtitle: string;
  features: string[];
  highlighted?: boolean;
}

const PLAN_TIERS: PlanCard[] = [
  {
    code: 'micro',
    name: 'Micro',
    priceLabel: '₹0 / mo',
    subtitle: 'For small cafes & trials getting started',
    features: ['1 Outlet', 'Digital QR Menu', 'Up to 30 Menu Items', 'Storefront Ordering Link'],
  },
  {
    code: 'starter',
    name: 'Starter',
    priceLabel: '₹299 / mo',
    subtitle: 'For growing takeaway & local dine-in outlets',
    features: ['1 Outlet', 'Live Orders & Alerts', 'POS Billing & KOT', 'Coupons & Basic CRM'],
  },
  {
    code: 'growth',
    name: 'Growth',
    priceLabel: '₹599 / mo',
    subtitle: 'Full kitchen automation & inventory tracking',
    features: ['Up to 2 Outlets', 'Kitchen Display System (KDS)', 'Inventory & Recipe BOM', 'Per-Restaurant Referral Wallets'],
    highlighted: true,
  },
  {
    code: 'business',
    name: 'Business',
    priceLabel: '₹999 / mo',
    subtitle: 'High-volume restaurants with full staff ops',
    features: ['Up to 5 Outlets', 'Staff & Payroll Management', 'Daily Galla Expense Ledger', 'In-App Privacy-Masked Calling'],
  },
  {
    code: 'enterprise',
    name: 'Enterprise',
    priceLabel: 'Custom',
    subtitle: 'Multi-branch chains & franchise brands',
    features: ['Unlimited Outlets', 'Consolidated Multi-Branch Reports', 'Dedicated Onboarding', 'Priority Support'],
  },
];

export const SubscriptionPage: React.FC = () => {
  const { activeOrg, planEvaluation, outlets } = useTenant();
  const [requestedPlan, setRequestedPlan] = useState<string | null>(null);

  const currentPlanCode = (activeOrg?.plan_code ?? 'micro').toLowerCase();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Plan &amp; Billing</h1>
        <p className="text-sm text-slate-500">
          Manage your MenuOrbit subscription, view live usage quotas, and upgrade your restaurant plan.
        </p>
      </div>

      {/* Grace Period or Expired Alert */}
      {(planEvaluation.isInGracePeriod || planEvaluation.isExpiredOrSuspended) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            {planEvaluation.isExpiredOrSuspended
              ? 'Your subscription is expired or suspended. Renew now to restore full access.'
              : `Subscription overdue — ${planEvaluation.graceDaysRemaining} day(s) remaining in your grace period.`}
          </div>
        </div>
      )}

      {/* Current Plan & Usage Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Current Plan</span>
            <Crown className="h-4 w-4 text-orange-600" />
          </div>
          <div className="mt-1 text-2xl font-black uppercase text-slate-900">
            {planEvaluation.planName}
          </div>
          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Active Workspace
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500">Outlets Used</div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            {outlets.length} / {planEvaluation.maxOutlets >= 999 ? '∞' : planEvaluation.maxOutlets}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500">Monthly Orders</div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            {planEvaluation.currentMonthOrders} / {planEvaluation.maxMonthlyOrders ?? '∞'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500">Menu Items</div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            {planEvaluation.currentMenuItems} / {planEvaluation.maxMenuItems ?? '∞'}
          </div>
        </div>
      </div>

      {requestedPlan && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">
          Upgrade request noted for the <strong>{requestedPlan.toUpperCase()}</strong> plan. Our team / Super Admin can activate it immediately in the Super Admin Console.
        </div>
      )}

      {/* Tiered Pricing Grid */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {PLAN_TIERS.map((plan) => {
          const isCurrent = currentPlanCode === plan.code;
          return (
            <div
              key={plan.code}
              className={`flex flex-col justify-between rounded-2xl border-2 p-5 shadow-2xs ${
                isCurrent
                  ? 'border-emerald-500 bg-emerald-50/40'
                  : plan.highlighted
                    ? 'border-orange-500 bg-white'
                    : 'border-slate-200 bg-white'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-slate-900">{plan.name}</h3>
                  {isCurrent && (
                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      Current
                    </span>
                  )}
                </div>
                <div className="mt-2 text-2xl font-black text-slate-900">{plan.priceLabel}</div>
                <p className="mt-1 text-[11px] text-slate-500">{plan.subtitle}</p>

                <ul className="mt-4 space-y-2 text-xs text-slate-700">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent}
                onClick={() => setRequestedPlan(plan.name)}
                className={`mt-5 w-full rounded-xl py-2.5 text-xs font-extrabold transition ${
                  isCurrent
                    ? 'cursor-default bg-slate-200 text-slate-500'
                    : plan.highlighted
                      ? 'bg-orange-600 text-white hover:bg-orange-700'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {isCurrent ? 'Active Plan' : plan.code === 'enterprise' ? 'Contact Sales' : `Request ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-orange-600" />
          Need immediate activation or GST invoice for your subscription? Contact your MenuOrbit account admin.
        </div>
      </div>
    </div>
  );
};