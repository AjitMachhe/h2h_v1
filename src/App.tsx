import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom';
import {
  UtensilsCrossed,
  ShieldCheck,
  Store,
  CheckCircle2,
  LogOut,
  Building2,
  Sparkles,
} from 'lucide-react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { TenantProvider, useTenant } from '@/context/TenantContext';
import { SUPABASE_PROJECT_REF } from '@/lib/supabase';

const LandingAndAuthView: React.FC = () => {
  const { user, signInWithPassword, signUpRestaurantOwner, signOut, isSuperAdmin } = useAuth();
  const { activeOrg, activeOutlet, plans, planEvaluation, loading } = useTenant();

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [brandName, setBrandName] = useState('');
  const [outletName, setOutletName] = useState('');
  const [city, setCity] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);

    if (mode === 'login') {
      const res = await signInWithPassword(email, password);
      if (res.error) {
        setMessage({ type: 'error', text: res.error });
      }
    } else {
      const res = await signUpRestaurantOwner({
        email,
        password,
        brandName,
        outletName,
        city,
      });
      if (res.error) {
        setMessage({ type: 'error', text: res.error });
      } else {
        setMessage({
          type: 'success',
          text: 'Restaurant workspace created on Micro (Free) plan!',
        });
      }
    }

    setSubmitting(false);
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 text-white shadow-sm">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">
                H2H <span className="text-orange-600">Hotel to Home</span>
              </span>
              <p className="text-xs text-slate-500">
                Restaurant Operating System &amp; Direct Ordering SaaS
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              DB: {SUPABASE_PROJECT_REF}
            </span>
            {user && (
              <button
                onClick={signOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10">
        {user ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  Phase 1 Core Connected
                </span>
                <h1 className="mt-2 text-2xl font-bold text-slate-900">
                  Welcome, {user.email}
                </h1>
                <p className="text-sm text-slate-600">
                  {isSuperAdmin
                    ? 'Platform Super Admin Access Active'
                    : activeOrg
                      ? `Brand: ${activeOrg.brand_name} • Outlet: ${activeOutlet?.name ?? 'Setting up...'}`
                      : 'No restaurant brand linked yet.'}
                </p>
              </div>

              {activeOrg && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-right">
                  <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Active Subscription Tier
                  </div>
                  <div className="text-lg font-bold text-orange-600">
                    {planEvaluation.planName} ({planEvaluation.effectiveStatus})
                  </div>
                  <div className="text-xs text-slate-500">
                    Max Items: {planEvaluation.maxMenuItems ?? 'Unlimited'} • Monthly Orders:{' '}
                    {planEvaluation.maxMonthlyOrders ?? 'Unlimited'}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Building2 className="h-4 w-4 text-orange-600" />
                  Organization &amp; Outlet
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {loading
                    ? 'Loading tenant context...'
                    : activeOrg
                      ? `Slug: /${activeOutlet?.slug ?? activeOrg.slug}`
                      : 'Sign up as a restaurant owner to auto-provision brand & outlet.'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Store className="h-4 w-4 text-orange-600" />
                  Live SaaS Plans Loaded
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {plans.length} tiers verified from Supabase (`micro` to `enterprise`).
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Next Module Ready
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Phase 2 will build the Admin Sidebar Shell, Restaurant Profile, Delivery Zones, and Menu Builder.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            {/* Left Column: Live Plans Verification */}
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">
                Zero Commission Direct Ordering + Full Restaurant OS
              </span>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
                From Hotel Kitchen to Customer Home — All in One System.
              </h1>
              <p className="mt-3 text-base text-slate-600">
                Direct QR table ordering, commission-free delivery website, Petpooja-grade POS &amp; KDS, inventory BOM, staff kharchi &amp; payroll, brand-isolated affiliate wallets, and privacy-masked WebRTC calling.
              </p>

              <div className="mt-8">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                  Live Subscription Tiers (Loaded from PostgreSQL)
                </h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {plans.map((plan) => (
                    <div
                      key={plan.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{plan.name}</span>
                        <span className="rounded-md bg-orange-50 px-2 py-0.5 text-xs font-bold text-orange-700">
                          {plan.monthly_price_inr === null
                            ? 'Custom'
                            : plan.monthly_price_inr === 0
                              ? 'Free'
                              : `₹${plan.monthly_price_inr}/mo`}
                        </span>
                      </div>
                      <ul className="mt-2.5 space-y-1 text-xs text-slate-600">
                        <li>• Outlets: {plan.max_outlets >= 999 ? 'Multi-Branch' : plan.max_outlets}</li>
                        <li>• Menu Items: {plan.max_menu_items ?? 'Unlimited'}</li>
                        <li>• Orders/mo: {plan.max_monthly_orders ?? 'Unlimited'}</li>
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: Owner Sign Up / Login Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
              <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setMessage(null);
                  }}
                  className={`rounded-lg py-2 transition ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setMessage(null);
                  }}
                  className={`rounded-lg py-2 transition ${
                    mode === 'signup'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Register Restaurant
                </button>
              </div>

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                {mode === 'signup' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Restaurant Brand Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={brandName}
                        onChange={(e) => setBrandName(e.target.value)}
                        placeholder="e.g., Hotel Royal Spice"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Primary Branch Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={outletName}
                          onChange={(e) => setOutletName(e.target.value)}
                          placeholder="e.g., Main Branch"
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          City
                        </label>
                        <input
                          type="text"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="e.g., Kolhapur"
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@restaurant.com"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>

                {message && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                      message.type === 'error'
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {message.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-60"
                >
                  {submitting
                    ? 'Please wait...'
                    : mode === 'login'
                      ? 'Sign In to Dashboard'
                      : 'Create Free Micro Account'}
                </button>
              </form>

              <p className="mt-4 text-center text-xs text-slate-500">
                Includes 50 free orders/month &amp; 20 menu items on the Micro plan.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <TenantProvider>
          <Routes>
            <Route path="/" element={<LandingAndAuthView />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </TenantProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;