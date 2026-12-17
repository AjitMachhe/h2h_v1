import React from 'react';
import { Link } from 'react-router-dom';
import {
  UtensilsCrossed,
  QrCode,
  CreditCard,
  MonitorPlay,
  MapPin,
  Boxes,
  Wallet,
  Check,
  ArrowRight,
  ShieldCheck,
  PhoneCall,
} from 'lucide-react';

const FEATURES = [
  {
    icon: QrCode,
    title: 'Digital QR Menu & Standees',
    desc: 'Generate printable table-wise QR standees and launch your mobile-friendly ordering storefront in minutes.',
    color: 'bg-orange-50 text-orange-600',
  },
  {
    icon: CreditCard,
    title: 'Fast POS Billing & KOT',
    desc: 'Manage dine-in table drafts, takeaway, and delivery bills with GST calculation and thermal KOT/invoice printing.',
    color: 'bg-blue-50 text-blue-600',
  },
  {
    icon: MonitorPlay,
    title: 'Kitchen Display (KDS)',
    desc: 'Color-coded order cards with live SLA timers so chefs see dine-in, takeaway, and delivery priorities instantly.',
    color: 'bg-indigo-50 text-indigo-600',
  },
  {
    icon: MapPin,
    title: 'Delivery Zones & Zero Commission',
    desc: 'Set your own delivery radius, flat delivery fees, and exact menu prices—keep 100% of every direct order.',
    color: 'bg-emerald-50 text-emerald-600',
  },
  {
    icon: Boxes,
    title: 'Inventory & Recipe BOM',
    desc: 'Link raw ingredients to dishes for automatic stock deduction and low-stock alerts on every completed order.',
    color: 'bg-amber-50 text-amber-600',
  },
  {
    icon: Wallet,
    title: 'CRM, Referrals & Loyalty Wallets',
    desc: 'Build repeat customers with per-restaurant referral links, coupons, and privacy-masked in-app calling.',
    color: 'bg-rose-50 text-rose-600',
  },
];

const PRICING_PLANS = [
  {
    name: 'Micro',
    price: '₹0',
    period: '/month',
    tagline: 'For small cafes & new setups',
    features: [
      '1 Outlet',
      'Digital QR Menu',
      'Up to 30 Menu Items',
      'Direct Storefront Link',
    ],
    cta: 'Start Free',
    to: '/register',
    highlight: false,
  },
  {
    name: 'Starter',
    price: '₹299',
    period: '/month',
    tagline: 'For takeaway & local dine-in',
    features: [
      '1 Outlet',
      'Live Orders & Sound Alerts',
      'POS Billing & KOT Print',
      'Coupons & Basic CRM',
    ],
    cta: 'Get Starter',
    to: '/register',
    highlight: false,
  },
  {
    name: 'Growth',
    price: '₹599',
    period: '/month',
    tagline: 'Kitchen automation & inventory',
    features: [
      'Up to 2 Outlets',
      'Kitchen Display System (KDS)',
      'Inventory & Recipe BOM',
      'Per-Restaurant Referral Wallets',
    ],
    cta: 'Start Free Trial',
    to: '/register',
    highlight: true,
  },
  {
    name: 'Business',
    price: '₹999',
    period: '/month',
    tagline: 'High-volume restaurant ops',
    features: [
      'Up to 5 Outlets',
      'Staff & Payroll Management',
      'Daily Galla Expense Ledger',
      'Privacy-Masked Voice Calling',
    ],
    cta: 'Get Business',
    to: '/register',
    highlight: false,
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    tagline: 'Multi-branch chains & franchises',
    features: [
      'Unlimited Outlets',
      'Multi-Branch Sales Reports',
      'Dedicated Onboarding',
      'Priority Support',
    ],
    cta: 'Contact Sales',
    to: '/register',
    highlight: false,
  },
];

export const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-slate-900">
                H2H <span className="text-orange-600">Hotel to Home</span>
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Restaurant Operating System
              </div>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-xs font-bold text-slate-600 md:flex">
            <a href="#features" className="hover:text-orange-600">
              Features
            </a>
            <a href="#pricing" className="hover:text-orange-600">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="rounded-xl px-3.5 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-100"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-orange-700"
            >
              Start Free
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-slate-100 bg-gradient-to-b from-orange-50/70 via-white to-white py-16 sm:py-24">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3.5 py-1 text-[11px] font-extrabold text-orange-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero Commission • Direct Ordering • All-in-One POS
          </div>

          <h1 className="mt-5 text-3xl font-black tracking-tight text-slate-900 sm:text-5xl">
            Run Your Entire Restaurant From{' '}
            <span className="text-orange-600">One Simple Dashboard</span>
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            POS billing, QR dine-in menus, Kitchen KDS, inventory BOM, staff payroll, daily galla
            expenses, and commission-free online delivery—built for Indian restaurants, cafes, and
            multi-branch chains.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 rounded-2xl bg-orange-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-md shadow-orange-600/20 hover:bg-orange-700"
            >
              Launch Your Free Storefront
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-extrabold text-slate-800 hover:bg-slate-50"
            >
              Owner &amp; Staff Login
            </Link>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="text-center">
          <h2 className="text-2xl font-black text-slate-900 sm:text-3xl">
            Everything You Need to Serve Faster &amp; Earn More
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Replace separate billing software, spreadsheets, and high-commission apps.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xs transition hover:border-orange-200 hover:shadow-md"
              >
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-2xl ${feat.color}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-extrabold text-slate-900">{feat.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="border-t border-slate-200 bg-slate-50 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center">
            <h2 className="text-2xl font-black text-slate-900 sm:text-3xl">
              Simple, Transparent Monthly Pricing
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Start free on the Micro plan. Upgrade anytime as your order volume grows.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            {PRICING_PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`flex flex-col justify-between rounded-3xl border-2 bg-white p-5 shadow-2xs ${
                  plan.highlight ? 'border-orange-500 shadow-lg shadow-orange-500/10' : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-slate-900">{plan.name}</h3>
                    {plan.highlight && (
                      <span className="rounded-full bg-orange-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-baseline gap-0.5">
                    <span className="text-2xl font-black text-slate-900">{plan.price}</span>
                    <span className="text-xs font-semibold text-slate-500">{plan.period}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{plan.tagline}</p>

                  <ul className="mt-4 space-y-2 text-xs text-slate-700">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-1.5">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to={plan.to}
                  className={`mt-6 block w-full rounded-xl py-2.5 text-center text-xs font-extrabold transition ${
                    plan.highlight
                      ? 'bg-orange-600 text-white hover:bg-orange-700'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:px-6">
          <div className="font-semibold text-slate-700">
            © {new Date().getFullYear()} H2H — Hotel to Home Restaurant OS
          </div>
          <div className="flex items-center gap-4 font-semibold">
            <Link to="/login" className="hover:text-orange-600">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-orange-600">
              Create Account
            </Link>
            <Link to="/super-admin/login" className="hover:text-orange-600">
              Super Admin
            </Link>
            <span className="inline-flex items-center gap-1 text-slate-400">
              <PhoneCall className="h-3.5 w-3.5" />
              Direct Support
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};