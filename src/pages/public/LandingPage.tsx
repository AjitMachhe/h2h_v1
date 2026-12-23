import React from 'react';
import { Link } from 'react-router-dom';
import {
  QrCode,
  Receipt,
  ChefHat,
  Wallet,
  Bike,
  BarChart3,
  CheckCircle2,
  ArrowRight,
  LogIn,
  Utensils,
  PhoneCall,
  Printer,
  ShieldCheck,
  Sparkles,
  Store,
  Clock,
} from 'lucide-react';

const FEATURES = [
  {
    icon: QrCode,
    title: 'QR Digital Menu & Running Table Tabs',
    description:
      'Guests scan a table QR code, order Round 1, and keep adding rounds directly to one single unpaid table bill until checkout.',
    color: 'bg-orange-100 text-orange-600',
  },
  {
    icon: Receipt,
    title: 'Live POS Billing & Floor View',
    description:
      'Visual table floor strip showing occupied vs. available tables. Any dish added on the POS updates the customer mobile screen in real time.',
    color: 'bg-blue-100 text-blue-600',
  },
  {
    icon: ChefHat,
    title: 'Kitchen Display (KDS) & KOTs',
    description:
      'Orders hit the kitchen screen immediately with live status tracking from pending to preparing, ready, and served.',
    color: 'bg-emerald-100 text-emerald-600',
  },
  {
    icon: Printer,
    title: '80mm / 58mm Thermal Printing',
    description:
      'Print crisp GST invoices and Kitchen Order Tickets (KOTs) with FSSAI, GSTIN, Cash / UPI / Card breakdown, and one-tap bill reprints.',
    color: 'bg-slate-100 text-slate-700',
  },
  {
    icon: Wallet,
    title: 'Restaurant-Scoped Wallet & Referrals',
    description:
      'Build repeat business with your own digital wallet, shareable WhatsApp referral links, customer order history, and birthday/anniversary tracking.',
    color: 'bg-purple-100 text-purple-600',
  },
  {
    icon: Bike,
    title: 'Delivery Zones & In-App Calling',
    description:
      'GPS radius checks, zone-based delivery fees, minimum order rules, and private in-app voice calling between kitchen, rider, and customer.',
    color: 'bg-amber-100 text-amber-700',
  },
  {
    icon: BarChart3,
    title: 'Reports, Expenses & Inventory BOM',
    description:
      'Track daily sales, payment mode settlements, staff payroll, daily expenses, and ingredient-level recipe consumption.',
    color: 'bg-rose-100 text-rose-600',
  },
  {
    icon: Clock,
    title: 'Smart Storefront Hours & Pause',
    description:
      'Set morning and evening operating hours. When paused or closed, your live menu automatically grays out with a clear notice banner.',
    color: 'bg-teal-100 text-teal-600',
  },
];

const PLANS = [
  {
    name: 'Micro',
    price: '₹0',
    period: 'Free forever',
    highlight: false,
    desc: 'Best for small cafes, stalls & trial pilots.',
    perks: ['Digital QR Menu', 'Basic Table Ordering', 'Storefront Profile & Hours', '1 Outlet'],
  },
  {
    name: 'Starter',
    price: '₹299',
    period: '/ month',
    highlight: true,
    desc: 'Full Counter POS, KOT & GST billing.',
    perks: [
      'Everything in Micro',
      'Counter POS & Table Floor',
      '80mm / 58mm Thermal Print',
      'Bill History & Payment Reports',
    ],
  },
  {
    name: 'Growth',
    price: '₹599',
    period: '/ month',
    highlight: false,
    desc: 'Add direct delivery, CRM & wallet rewards.',
    perks: [
      'Everything in Starter',
      'Delivery Zones & Rider Dispatch',
      'Coupons & Offers Engine',
      'Customer Wallet & Referrals',
    ],
  },
  {
    name: 'Business',
    price: '₹999',
    period: '/ month',
    highlight: false,
    desc: 'Complete restaurant operating system.',
    perks: [
      'Everything in Growth',
      'Inventory & Recipe BOM',
      'Staff Attendance & Payroll',
      'Advanced Sales Reports',
    ],
  },
];

export const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
              <Utensils className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-extrabold leading-tight tracking-tight text-slate-900">
                H2H <span className="text-orange-600">Hotel to Home</span>
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Restaurant Operating System
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-xs font-bold text-slate-600 md:flex">
            <a href="#features" className="hover:text-slate-900">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-slate-900">
              How It Works
            </a>
            <a href="#pricing" className="hover:text-slate-900">
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-50"
            >
              <LogIn className="h-3.5 w-3.5" />
              Login
            </Link>
            <Link
              to="/register"
              className="hidden items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-orange-700 sm:inline-flex"
            >
              Start Free
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3.5 py-1 text-xs font-bold text-orange-700">
              <Sparkles className="h-3.5 w-3.5" />
              Zero-Commission Direct Ordering &amp; POS for Indian Restaurants
            </div>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              Run Your Dine-In, POS, Kitchen &amp; Direct Delivery from{' '}
              <span className="text-orange-600">One Screen</span>
            </h1>

            <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
              Replace separate QR menus, billing software, and high aggregator commissions with
              H2H. Give every table a live running tab, sync POS edits directly to guest phones,
              and grow repeat orders with your own customer wallet.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-6 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-slate-800"
              >
                <LogIn className="h-4 w-4 text-orange-400" />
                Login to Dashboard
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-2xl bg-orange-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-orange-700"
              >
                Create Free Restaurant Account
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                0% commission on orders
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Works on phone, tablet &amp; PC
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Micro plan free forever
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
            All-In-One Platform
          </div>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Everything Your Restaurant Needs Daily
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600">
            Built for quick-service cafes, family restaurants, cloud kitchens, and multi-outlet
            brands across India.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:border-orange-300 hover:shadow-sm"
              >
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${feat.color}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-sm font-extrabold text-slate-900">{feat.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {feat.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-y border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center">
            <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
              Simple Workflow
            </div>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Go Live in Under 10 Minutes
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                step: '01',
                icon: Store,
                title: 'Set Up Menu & QR Standees',
                text: 'Add your restaurant profile, timings, GST %, and menu items (or bulk import CSV). Download printable table QR codes immediately.',
              },
              {
                step: '02',
                icon: PhoneCall,
                title: 'Take QR & POS Orders Live',
                text: 'Guests order from their table phone while staff punch counter or table orders. Every edit syncs live between POS and mobile.',
              },
              {
                step: '03',
                icon: ShieldCheck,
                title: 'Settle, Print & Retain Guests',
                text: 'Print 80mm/58mm GST bills, track Cash/UPI/Card totals, and keep diners coming back with wallet cash and referral links.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-2xl font-extrabold text-orange-600">
                      {item.step}
                    </span>
                    <Icon className="h-5 w-5 text-slate-500" />
                  </div>
                  <h3 className="mt-3 text-base font-extrabold text-slate-900">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.text}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="pricing" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
            Transparent Pricing
          </div>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Simple Monthly Plans in INR
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Start free on Micro and upgrade only when your restaurant needs more modules.
            Custom multi-branch Enterprise plans also available.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`flex flex-col justify-between rounded-2xl border p-5 ${
                plan.highlight
                  ? 'border-orange-500 bg-white shadow-lg ring-1 ring-orange-500/20'
                  : 'border-slate-200 bg-white shadow-2xs'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
                    {plan.name}
                  </span>
                  {plan.highlight && (
                    <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-[10px] font-extrabold text-orange-700">
                      Popular
                    </span>
                  )}
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-900">{plan.price}</span>
                  <span className="text-xs font-semibold text-slate-500">{plan.period}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600">{plan.desc}</p>

                <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-700">
                  {plan.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                to="/register"
                className={`mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition ${
                  plan.highlight
                    ? 'bg-orange-600 text-white hover:bg-orange-700'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                Get Started
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-slate-900 px-6 py-10 text-white sm:px-10">
          <div>
            <h2 className="text-2xl font-extrabold">Ready to launch your direct ordering?</h2>
            <p className="mt-1 text-sm text-slate-300">
              Log in to manage your restaurant or create your free Micro outlet in minutes.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-5 py-3 text-xs font-extrabold text-slate-900 hover:bg-slate-100"
            >
              <LogIn className="h-4 w-4 text-orange-600" />
              Login
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-3 text-xs font-extrabold text-white hover:bg-orange-700"
            >
              Create Free Account
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <div>
            © {new Date().getFullYear()} <strong>H2H - Hotel to Home</strong>. All rights reserved.
          </div>
          <div className="flex items-center gap-4 font-semibold">
            <Link to="/login" className="hover:text-slate-900">
              Restaurant Login
            </Link>
            <Link to="/register" className="hover:text-slate-900">
              Register
            </Link>
            <Link to="/super-admin/login" className="hover:text-slate-900">
              Super Admin
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;