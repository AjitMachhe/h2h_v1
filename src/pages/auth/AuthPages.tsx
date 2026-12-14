import React, { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  UtensilsCrossed,
  CheckCircle2,
  ArrowRight,
  Store,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTenant } from '@/context/TenantContext';
import { SUPABASE_PROJECT_REF } from '@/lib/supabase';

interface AuthPageProps {
  initialMode: 'login' | 'register';
}

export const AuthPage: React.FC<AuthPageProps> = ({ initialMode }) => {
  const { user, loading, signInWithPassword, signUpRestaurantOwner } = useAuth();
  const { plans } = useTenant();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [brandName, setBrandName] = useState('');
  const [outletName, setOutletName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  if (!loading && user) {
    return <Navigate to="/admin/profile" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    if (initialMode === 'login') {
      const res = await signInWithPassword(email, password);
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
      }
    } else {
      const res = await signUpRestaurantOwner({
        email,
        password,
        brandName,
        outletName,
        phone,
        city,
      });
      if (res.error) {
        setFeedback({ type: 'error', text: res.error });
      } else {
        setFeedback({
          type: 'success',
          text: 'Your restaurant workspace is ready on the Micro (Free) plan!',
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
          <Link to="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900">
                H2H <span className="text-orange-600">Hotel to Home</span>
              </span>
              <p className="text-xs text-slate-500">
                Restaurant Operating System &amp; Zero-Commission Ordering
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              {SUPABASE_PROJECT_REF}
            </span>
            {initialMode === 'login' ? (
              <Link
                to="/register"
                className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
              >
                Start Free
              </Link>
            ) : (
              <Link
                to="/login"
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
          {/* Left Value Proposition & Plan Matrix */}
          <div className="lg:col-span-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">
              <Store className="h-3.5 w-3.5" />
              Setup Your Direct Ordering System in 60 Seconds
            </span>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              {initialMode === 'register'
                ? 'Launch Your Restaurant Website, QR Menu & POS Today.'
                : 'Welcome Back to Your H2H Command Center.'}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              Accept direct delivery, takeaway, and QR table orders with zero aggregator commissions. Includes 8 km default delivery zone, brand-isolated referral wallet, KDS, inventory BOM, and staff payroll.
            </p>

            <div className="mt-6 space-y-2.5 text-sm text-slate-700">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Instant Micro (Free) plan: 20 menu items &amp; 50 orders/month</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Auto-configured 8 km delivery zone &amp; QR table ordering</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Upgrade anytime to Starter (₹299), Growth (₹599), or Business (₹999)</span>
              </div>
            </div>

            {plans.length > 0 && (
              <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {plans.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs"
                  >
                    <div className="text-xs font-bold text-slate-900">{p.name}</div>
                    <div className="mt-0.5 text-sm font-extrabold text-orange-600">
                      {p.monthly_price_inr === null
                        ? 'Custom'
                        : p.monthly_price_inr === 0
                          ? 'Free'
                          : `₹${p.monthly_price_inr}/mo`}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {p.max_monthly_orders === null
                        ? 'Unlimited orders'
                        : `${p.max_monthly_orders} orders/mo`}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Form Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {initialMode === 'register'
                    ? 'Create Restaurant Account'
                    : 'Sign In to Dashboard'}
                </h2>
                <p className="text-xs text-slate-500">
                  {initialMode === 'register'
                    ? 'Step 1 of 1 — Instant Brand & Outlet Provisioning'
                    : 'Enter your registered owner or staff credentials'}
                </p>
              </div>
              <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                <Link
                  to="/login"
                  className={`rounded-md px-3 py-1.5 ${
                    initialMode === 'login'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className={`rounded-md px-3 py-1.5 ${
                    initialMode === 'register'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Register
                </Link>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {initialMode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Restaurant / Brand Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                      placeholder="e.g., Hotel Kolhapuri Tadka"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Primary Outlet / Branch Name *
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
                        City *
                      </label>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g., Kolhapur"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Owner Mobile Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                    />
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
                <label className="block text-xs font-semibold text-slate-700">Password *</label>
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

              {feedback && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    feedback.type === 'error'
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-60"
              >
                {submitting
                  ? 'Setting up workspace...'
                  : initialMode === 'register'
                    ? 'Launch Free Restaurant Account'
                    : 'Sign In to Dashboard'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};