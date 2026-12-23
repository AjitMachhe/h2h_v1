import React, { useMemo, useState } from 'react';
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
  Plus,
  Minus,
  ChevronDown,
  Smartphone,
  Monitor,
  Calculator,
  Zap,
  Gift,
  Star,
} from 'lucide-react';

type FeatureCategory = 'all' | 'dinein' | 'pos' | 'delivery' | 'growth';

const FEATURES = [
  {
    icon: QrCode,
    category: 'dinein' as FeatureCategory,
    title: 'QR Digital Menu & Running Table Tabs',
    description:
      'Guests scan a table QR code, order Round 1, and keep adding rounds directly to one single unpaid table bill until checkout.',
    color: 'bg-orange-100 text-orange-600',
  },
  {
    icon: Receipt,
    category: 'pos' as FeatureCategory,
    title: 'Live POS Billing & Floor View',
    description:
      'Visual table floor strip showing occupied vs. available tables. Any dish added on the POS updates the customer mobile screen in real time.',
    color: 'bg-blue-100 text-blue-600',
  },
  {
    icon: ChefHat,
    category: 'dinein' as FeatureCategory,
    title: 'Kitchen Display (KDS) & KOTs',
    description:
      'Orders hit the kitchen screen immediately with live status tracking from pending to preparing, ready, and served.',
    color: 'bg-emerald-100 text-emerald-600',
  },
  {
    icon: Printer,
    category: 'pos' as FeatureCategory,
    title: '80mm / 58mm Thermal Printing',
    description:
      'Print crisp GST invoices and Kitchen Order Tickets (KOTs) with FSSAI, GSTIN, Cash / UPI / Card breakdown, and one-tap bill reprints.',
    color: 'bg-slate-100 text-slate-700',
  },
  {
    icon: Wallet,
    category: 'growth' as FeatureCategory,
    title: 'Restaurant-Scoped Wallet & Referrals',
    description:
      'Build repeat business with your own digital wallet, shareable WhatsApp referral links, customer order history, and birthday/anniversary tracking.',
    color: 'bg-purple-100 text-purple-600',
  },
  {
    icon: Bike,
    category: 'delivery' as FeatureCategory,
    title: 'Delivery Zones & In-App Calling',
    description:
      'GPS radius checks, zone-based delivery fees, minimum order rules, and private in-app voice calling between kitchen, rider, and customer.',
    color: 'bg-amber-100 text-amber-700',
  },
  {
    icon: BarChart3,
    category: 'pos' as FeatureCategory,
    title: 'Reports, Expenses & Inventory BOM',
    description:
      'Track daily sales, payment mode settlements, staff payroll, daily expenses, and ingredient-level recipe consumption.',
    color: 'bg-rose-100 text-rose-600',
  },
  {
    icon: Clock,
    category: 'growth' as FeatureCategory,
    title: 'Smart Storefront Hours & Pause',
    description:
      'Set morning and evening operating hours. When paused or closed, your live menu automatically grays out with a clear notice banner.',
    color: 'bg-teal-100 text-teal-600',
  },
];

const DEMO_MENU = [
  { id: 'd1', name: 'Paneer Tikka Masala', price: 260, veg: true },
  { id: 'd2', name: 'Garlic Butter Naan', price: 55, veg: true },
  { id: 'd3', name: 'Hyderabadi Veg Biryani', price: 220, veg: true },
  { id: 'd4', name: 'Fresh Lime Soda', price: 70, veg: true },
];

const PLANS = [
  {
    name: 'Micro',
    monthly: 0,
    highlight: false,
    desc: 'Best for small cafes, stalls & trial pilots.',
    perks: ['Digital QR Menu', 'Basic Table Ordering', 'Storefront Profile & Hours', '1 Outlet'],
  },
  {
    name: 'Starter',
    monthly: 299,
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
    monthly: 599,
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
    monthly: 999,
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

const FAQS = [
  {
    q: 'Do my customers need to download an app to order?',
    a: 'No. Guests simply scan the QR code on their table (or click your WhatsApp link) and the full live menu opens right in their mobile browser.',
  },
  {
    q: 'Can I add items from the POS to an order a guest started on their phone?',
    a: 'Yes. Every table keeps one running tab. Adding a dish from the POS immediately syncs to the guest’s mobile screen in real time.',
  },
  {
    q: 'Do you charge any commission per order?',
    a: 'None. You pay only your flat monthly subscription (or stay free on the Micro plan). 100% of your food sales stay with you.',
  },
  {
    q: 'Does it work with my existing 80mm or 58mm thermal printer?',
    a: 'Yes. Print views are pre-formatted for standard 80mm and 58mm thermal KOTs and GST bills directly from any laptop, tablet, or desktop browser.',
  },
];

export const LandingPage: React.FC = () => {
  // Interactive Feature Sandbox state
  const [demoTab, setDemoTab] = useState<'sync' | 'kds' | 'savings'>('sync');
  const [demoCart, setDemoCart] = useState<Record<string, number>>({ d1: 1, d2: 2 });
  const [kdsStage, setKdsStage] = useState<'pending' | 'preparing' | 'ready' | 'served'>('pending');
  const [monthlyOrdersValue, setMonthlyOrdersValue] = useState(150000);

  // Feature filter state
  const [featureFilter, setFeatureFilter] = useState<FeatureCategory>('all');

  // Pricing toggle state
  const [annualBilling, setAnnualBilling] = useState(false);

  // FAQ accordion state
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const updateDemoQty = (id: string, delta: number) => {
    setDemoCart((prev) => {
      const next = Math.max(0, (prev[id] ?? 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  const demoSubtotal = useMemo(
    () =>
      DEMO_MENU.reduce((sum, item) => sum + (demoCart[item.id] ?? 0) * item.price, 0),
    [demoCart]
  );

  const demoItemCount = useMemo(
    () => Object.values(demoCart).reduce((sum, q) => sum + q, 0),
    [demoCart]
  );

  const filteredFeatures = useMemo(
    () =>
      featureFilter === 'all'
        ? FEATURES
        : FEATURES.filter((f) => f.category === featureFilter),
    [featureFilter]
  );

  const aggregatorFee = Math.round(monthlyOrdersValue * 0.25);
  const h2hCost = 599;
  const netSaved = Math.max(0, aggregatorFee - h2hCost);

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 text-slate-900">
      {/* Lightweight inline animations */}
      <style>{`
        @keyframes floatSlow {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-10px); }
        }
        @keyframes pulseGlow {
          0%, 100% { opacity: 0.45; transform: scale(1); }
          50% { opacity: 0.75; transform: scale(1.06); }
        }
        .animate-float-slow { animation: floatSlow 5s ease-in-out infinite; }
        .animate-pulse-glow { animation: pulseGlow 7s ease-in-out infinite; }
      `}</style>

      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-lg">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-sm">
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
            <a href="#live-demo" className="transition hover:text-orange-600">
              Live Demo
            </a>
            <a href="#features" className="transition hover:text-orange-600">
              Features
            </a>
            <a href="#pricing" className="transition hover:text-orange-600">
              Pricing
            </a>
            <a href="#faq" className="transition hover:text-orange-600">
              FAQ
            </a>
            <Link to="/walkthrough" className="transition hover:text-orange-600">
              Setup Guide
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-extrabold text-slate-800 transition hover:border-slate-400 hover:bg-slate-50"
            >
              <LogIn className="h-3.5 w-3.5" />
              Login
            </Link>
            <Link
              to="/register"
              className="hidden items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-orange-700 sm:inline-flex"
            >
              Start Free
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Animated Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-white via-orange-50/40 to-slate-50">
        {/* Background Glow Orbs */}
        <div className="animate-pulse-glow pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-orange-300/35 blur-3xl" />
        <div className="animate-pulse-glow pointer-events-none absolute -right-24 top-16 h-80 w-80 rounded-full bg-amber-300/30 blur-3xl" />

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:py-20">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white px-3.5 py-1.5 text-xs font-bold text-orange-700 shadow-2xs">
              <span className="h-2 w-2 animate-ping rounded-full bg-emerald-500" />
              <Sparkles className="h-3.5 w-3.5" />
              Zero-Commission Ordering &amp; POS for Indian Restaurants
            </div>

            <h1 className="mt-5 text-3xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-5xl">
              Dine-In, POS, Kitchen &amp; Delivery on{' '}
              <span className="bg-gradient-to-r from-orange-600 to-amber-500 bg-clip-text text-transparent">
                One Live Screen
              </span>
            </h1>

            <p className="mt-4 text-base leading-relaxed text-slate-600">
              Give every table a live running QR tab, sync cashier POS edits to guest phones in
              real time, print 80mm/58mm KOTs &amp; GST bills, and retain regulars with your own
              restaurant wallet—without paying 25%–30% aggregator commissions.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-6 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-slate-800"
              >
                <LogIn className="h-4 w-4 text-orange-400" />
                Login to Dashboard
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-2xl bg-orange-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-orange-700"
              >
                Create Free Account
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/walkthrough"
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-extrabold text-slate-800 shadow-2xs transition hover:-translate-y-0.5 hover:border-orange-300"
              >
                Setup Walkthrough
              </Link>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                0% order commission
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Phone, tablet &amp; PC ready
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Micro plan free forever
              </span>
            </div>
          </div>

          {/* Floating Hero Visual Card */}
          <div className="relative flex justify-center">
            <div className="animate-float-slow w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-600 text-xs font-extrabold text-white">
                    T4
                  </span>
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      Table #4 • Running Tab
                    </div>
                    <div className="text-[10px] font-semibold text-emerald-600">
                      ● Synced live between Guest &amp; POS
                    </div>
                  </div>
                </div>
                <span className="rounded-full bg-orange-100 px-2.5 py-1 text-[10px] font-extrabold text-orange-700">
                  {demoItemCount} items
                </span>
              </div>

              <div className="mt-3 space-y-2">
                {DEMO_MENU.slice(0, 3).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-800">{item.name}</span>
                    <span className="font-extrabold text-slate-900">₹{item.price}</span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between rounded-2xl bg-slate-900 px-4 py-3 text-white">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Current Table Total
                  </div>
                  <div className="text-lg font-extrabold text-orange-400">
                    ₹{demoSubtotal.toFixed(0)}
                  </div>
                </div>
                <a
                  href="#live-demo"
                  className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-orange-500"
                >
                  Try Live Demo
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Live Feature Sandbox */}
      <section id="live-demo" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600">
            <Zap className="h-3.5 w-3.5" />
            Interactive Sandbox
          </div>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Test Core Features Right Here
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600">
            Click around below—add dishes, move a kitchen ticket, or calculate your monthly
            commission savings.
          </p>

          {/* Sandbox Tab Switcher */}
          <div className="mt-6 inline-flex flex-wrap justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs">
            {[
              { id: 'sync', label: 'QR ↔ POS Live Sync', icon: Smartphone },
              { id: 'kds', label: 'Kitchen KDS Flow', icon: ChefHat },
              { id: 'savings', label: 'Commission Calculator', icon: Calculator },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDemoTab(t.id as 'sync' | 'kds' | 'savings')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                    demoTab === t.id
                      ? 'bg-orange-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-lg sm:p-8">
          {/* DEMO 1: QR <-> POS SYNC */}
          {demoTab === 'sync' && (
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Guest Phone */}
              <div className="rounded-2xl border-2 border-orange-200 bg-orange-50/40 p-5">
                <div className="flex items-center gap-2 text-xs font-extrabold text-orange-800">
                  <Smartphone className="h-4 w-4" />
                  Guest Phone (Scanned ?table=4)
                </div>
                <div className="mt-4 space-y-2.5">
                  {DEMO_MENU.map((item) => {
                    const qty = demoCart[item.id] ?? 0;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900">{item.name}</div>
                          <div className="text-xs font-extrabold text-slate-600">
                            ₹{item.price}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateDemoQty(item.id, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-4 text-center text-xs font-extrabold">{qty}</span>
                          <button
                            type="button"
                            onClick={() => updateDemoQty(item.id, 1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-600 text-white hover:bg-orange-700"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cashier POS */}
              <div className="flex flex-col justify-between rounded-2xl border-2 border-slate-900 bg-slate-900 p-5 text-white">
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-400">
                      <Monitor className="h-4 w-4" />
                      Cashier POS • Table T-4 (Live)
                    </div>
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                      Synced
                    </span>
                  </div>

                  <div className="mt-4 space-y-2 border-t border-slate-700 pt-3">
                    {DEMO_MENU.filter((i) => (demoCart[i.id] ?? 0) > 0).length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-400">
                        Tap + on the left to watch items appear live here.
                      </p>
                    ) : (
                      DEMO_MENU.filter((i) => (demoCart[i.id] ?? 0) > 0).map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between rounded-xl bg-slate-800 px-3 py-2 text-xs"
                        >
                          <span>
                            {demoCart[item.id]}× {item.name}
                          </span>
                          <span className="font-extrabold text-orange-400">
                            ₹{(demoCart[item.id] ?? 0) * item.price}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-700 pt-4">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Running Bill Total
                    </div>
                    <div className="text-2xl font-extrabold text-white">
                      ₹{demoSubtotal.toFixed(2)}
                    </div>
                  </div>
                  <Link
                    to="/register"
                    className="rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-orange-500"
                  >
                    Use This Live
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* DEMO 2: KDS FLOW */}
          {demoTab === 'kds' && (
            <div className="mx-auto max-w-2xl space-y-5 text-center">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(['pending', 'preparing', 'ready', 'served'] as const).map((stage) => (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => setKdsStage(stage)}
                    className={`rounded-xl border py-2.5 text-xs font-extrabold uppercase transition ${
                      kdsStage === stage
                        ? 'border-orange-600 bg-orange-600 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-orange-300'
                    }`}
                  >
                    {stage}
                  </button>
                ))}
              </div>

              <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-6 text-left">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-mono text-sm font-extrabold text-slate-900">
                      KOT #H2H-402 • Table 4
                    </span>
                    <p className="text-xs text-slate-500">
                      1× Paneer Tikka Masala, 2× Garlic Butter Naan
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-extrabold uppercase ${
                      kdsStage === 'pending'
                        ? 'bg-amber-100 text-amber-800'
                        : kdsStage === 'preparing'
                        ? 'bg-blue-100 text-blue-800'
                        : kdsStage === 'ready'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {kdsStage}
                  </span>
                </div>
                <p className="mt-4 text-xs text-slate-600">
                  {kdsStage === 'pending' && 'Order just arrived on the kitchen display screen.'}
                  {kdsStage === 'preparing' && 'Chef tapped Start Cooking. Guest sees "Preparing" live.'}
                  {kdsStage === 'ready' && 'Dish is ready at the pass for pickup or table service.'}
                  {kdsStage === 'served' && 'Order delivered to table. Ready for final bill settlement.'}
                </p>
              </div>
            </div>
          )}

          {/* DEMO 3: COMMISSION SAVINGS CALCULATOR */}
          {demoTab === 'savings' && (
            <div className="mx-auto max-w-2xl space-y-6">
              <div>
                <div className="flex items-center justify-between text-sm font-extrabold">
                  <span>Your Monthly Direct &amp; Delivery Orders</span>
                  <span className="text-orange-600">
                    ₹{monthlyOrdersValue.toLocaleString('en-IN')}
                  </span>
                </div>
                <input
                  type="range"
                  min={25000}
                  max={500000}
                  step={25000}
                  value={monthlyOrdersValue}
                  onChange={(e) => setMonthlyOrdersValue(Number(e.target.value))}
                  className="mt-3 w-full accent-orange-600"
                />
                <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                  <span>₹25,000</span>
                  <span>₹2,50,000</span>
                  <span>₹5,00,000</span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-center">
                  <div className="text-xs font-semibold text-red-700">Typical 25% Commission</div>
                  <div className="mt-1 text-xl font-extrabold text-red-600">
                    ₹{aggregatorFee.toLocaleString('en-IN')}/mo
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
                  <div className="text-xs font-semibold text-slate-600">H2H Growth Plan</div>
                  <div className="mt-1 text-xl font-extrabold text-slate-900">
                    ₹{h2hCost}/mo
                  </div>
                </div>
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-center">
                  <div className="text-xs font-semibold text-emerald-700">You Keep Every Month</div>
                  <div className="mt-1 text-xl font-extrabold text-emerald-700">
                    ₹{netSaved.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Filterable Feature Grid */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
              All-In-One Platform
            </div>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Everything Your Restaurant Needs Daily
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'All'],
                ['dinein', 'Dine-In'],
                ['pos', 'POS & Print'],
                ['delivery', 'Delivery'],
                ['growth', 'Growth'],
              ] as [FeatureCategory, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFeatureFilter(id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  featureFilter === id
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-orange-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {filteredFeatures.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:-translate-y-1 hover:border-orange-300 hover:shadow-md"
              >
                <div
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition group-hover:scale-110 ${feat.color}`}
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
      <section className="my-8 border-y border-slate-200 bg-white py-16">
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
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 transition hover:border-orange-300"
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

      {/* Pricing Section with Monthly / Annual Toggle */}
      <section id="pricing" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="text-center">
          <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
            Transparent Pricing
          </div>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Simple Plans in INR
          </h2>

          <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setAnnualBilling(false)}
              className={`rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
                !annualBilling ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setAnnualBilling(true)}
              className={`inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
                annualBilling ? 'bg-orange-600 text-white' : 'text-slate-600'
              }`}
            >
              <Gift className="h-3.5 w-3.5" />
              Annual (2 Months Free)
            </button>
          </div>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((plan) => {
            const price = annualBilling ? plan.monthly * 10 : plan.monthly;
            return (
              <div
                key={plan.name}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition hover:-translate-y-1 ${
                  plan.highlight
                    ? 'border-orange-500 bg-white shadow-lg ring-1 ring-orange-500/20'
                    : 'border-slate-200 bg-white shadow-2xs hover:shadow-md'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
                      {plan.name}
                    </span>
                    {plan.highlight && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-[10px] font-extrabold text-orange-700">
                        <Star className="h-3 w-3" />
                        Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold text-slate-900">
                      ₹{price.toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {plan.monthly === 0
                        ? 'Free forever'
                        : annualBilling
                        ? '/ year'
                        : '/ month'}
                    </span>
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
            );
          })}
        </div>
      </section>

      {/* Interactive FAQ Accordion */}
      <section id="faq" className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="text-center">
          <div className="text-xs font-bold uppercase tracking-wider text-orange-600">FAQ</div>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
            Common Questions
          </h2>
        </div>

        <div className="mt-6 space-y-3">
          {FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={faq.q}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-bold text-slate-900 hover:bg-slate-50"
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition ${
                      isOpen ? 'rotate-180 text-orange-600' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-slate-100 px-5 py-3.5 text-xs leading-relaxed text-slate-600">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 px-6 py-10 text-white shadow-xl sm:px-10">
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
            <Link to="/walkthrough" className="hover:text-slate-900">
              Setup Guide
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


// import React, { useMemo, useState } from 'react';
// import { Link } from 'react-router-dom';
// import {
//   QrCode,
//   Receipt,
//   ChefHat,
//   Wallet,
//   Bike,
//   BarChart3,
//   CheckCircle2,
//   ArrowRight,
//   LogIn,
//   Utensils,
//   PhoneCall,
//   Printer,
//   ShieldCheck,
//   Sparkles,
//   Store,
//   Clock,
//   Plus,
//   Minus,
//   ChevronDown,
//   Smartphone,
//   Monitor,
//   Calculator,
//   Zap,
//   Gift,
//   Star,
// } from 'lucide-react';

// type FeatureCategory = 'all' | 'dinein' | 'pos' | 'delivery' | 'growth';

// const FEATURES = [
//   {
//     icon: QrCode,
//     category: 'dinein' as FeatureCategory,
//     title: 'QR Digital Menu & Running Table Tabs',
//     description:
//       'Guests scan a table QR code, order Round 1, and keep adding rounds directly to one single unpaid table bill until checkout.',
//     color: 'bg-orange-100 text-orange-600',
//   },
//   {
//     icon: Receipt,
//     category: 'pos' as FeatureCategory,
//     title: 'Live POS Billing & Floor View',
//     description:
//       'Visual table floor strip showing occupied vs. available tables. Any dish added on the POS updates the customer mobile screen in real time.',
//     color: 'bg-blue-100 text-blue-600',
//   },
//   {
//     icon: ChefHat,
//     category: 'dinein' as FeatureCategory,
//     title: 'Kitchen Display (KDS) & KOTs',
//     description:
//       'Orders hit the kitchen screen immediately with live status tracking from pending to preparing, ready, and served.',
//     color: 'bg-emerald-100 text-emerald-600',
//   },
//   {
//     icon: Printer,
//     category: 'pos' as FeatureCategory,
//     title: '80mm / 58mm Thermal Printing',
//     description:
//       'Print crisp GST invoices and Kitchen Order Tickets (KOTs) with FSSAI, GSTIN, Cash / UPI / Card breakdown, and one-tap bill reprints.',
//     color: 'bg-slate-100 text-slate-700',
//   },
//   {
//     icon: Wallet,
//     category: 'growth' as FeatureCategory,
//     title: 'Restaurant-Scoped Wallet & Referrals',
//     description:
//       'Build repeat business with your own digital wallet, shareable WhatsApp referral links, customer order history, and birthday/anniversary tracking.',
//     color: 'bg-purple-100 text-purple-600',
//   },
//   {
//     icon: Bike,
//     category: 'delivery' as FeatureCategory,
//     title: 'Delivery Zones & In-App Calling',
//     description:
//       'GPS radius checks, zone-based delivery fees, minimum order rules, and private in-app voice calling between kitchen, rider, and customer.',
//     color: 'bg-amber-100 text-amber-700',
//   },
//   {
//     icon: BarChart3,
//     category: 'pos' as FeatureCategory,
//     title: 'Reports, Expenses & Inventory BOM',
//     description:
//       'Track daily sales, payment mode settlements, staff payroll, daily expenses, and ingredient-level recipe consumption.',
//     color: 'bg-rose-100 text-rose-600',
//   },
//   {
//     icon: Clock,
//     category: 'growth' as FeatureCategory,
//     title: 'Smart Storefront Hours & Pause',
//     description:
//       'Set morning and evening operating hours. When paused or closed, your live menu automatically grays out with a clear notice banner.',
//     color: 'bg-teal-100 text-teal-600',
//   },
// ];

// const DEMO_MENU = [
//   { id: 'd1', name: 'Paneer Tikka Masala', price: 260, veg: true },
//   { id: 'd2', name: 'Garlic Butter Naan', price: 55, veg: true },
//   { id: 'd3', name: 'Hyderabadi Veg Biryani', price: 220, veg: true },
//   { id: 'd4', name: 'Fresh Lime Soda', price: 70, veg: true },
// ];

// const PLANS = [
//   {
//     name: 'Micro',
//     monthly: 0,
//     highlight: false,
//     desc: 'Best for small cafes, stalls & trial pilots.',
//     perks: ['Digital QR Menu', 'Basic Table Ordering', 'Storefront Profile & Hours', '1 Outlet'],
//   },
//   {
//     name: 'Starter',
//     monthly: 299,
//     highlight: true,
//     desc: 'Full Counter POS, KOT & GST billing.',
//     perks: [
//       'Everything in Micro',
//       'Counter POS & Table Floor',
//       '80mm / 58mm Thermal Print',
//       'Bill History & Payment Reports',
//     ],
//   },
//   {
//     name: 'Growth',
//     monthly: 599,
//     highlight: false,
//     desc: 'Add direct delivery, CRM & wallet rewards.',
//     perks: [
//       'Everything in Starter',
//       'Delivery Zones & Rider Dispatch',
//       'Coupons & Offers Engine',
//       'Customer Wallet & Referrals',
//     ],
//   },
//   {
//     name: 'Business',
//     monthly: 999,
//     highlight: false,
//     desc: 'Complete restaurant operating system.',
//     perks: [
//       'Everything in Growth',
//       'Inventory & Recipe BOM',
//       'Staff Attendance & Payroll',
//       'Advanced Sales Reports',
//     ],
//   },
// ];

// const FAQS = [
//   {
//     q: 'Do my customers need to download an app to order?',
//     a: 'No. Guests simply scan the QR code on their table (or click your WhatsApp link) and the full live menu opens right in their mobile browser.',
//   },
//   {
//     q: 'Can I add items from the POS to an order a guest started on their phone?',
//     a: 'Yes. Every table keeps one running tab. Adding a dish from the POS immediately syncs to the guest’s mobile screen in real time.',
//   },
//   {
//     q: 'Do you charge any commission per order?',
//     a: 'None. You pay only your flat monthly subscription (or stay free on the Micro plan). 100% of your food sales stay with you.',
//   },
//   {
//     q: 'Does it work with my existing 80mm or 58mm thermal printer?',
//     a: 'Yes. Print views are pre-formatted for standard 80mm and 58mm thermal KOTs and GST bills directly from any laptop, tablet, or desktop browser.',
//   },
// ];

// export const LandingPage: React.FC = () => {
//   // Interactive Feature Sandbox state
//   const [demoTab, setDemoTab] = useState<'sync' | 'kds' | 'savings'>('sync');
//   const [demoCart, setDemoCart] = useState<Record<string, number>>({ d1: 1, d2: 2 });
//   const [kdsStage, setKdsStage] = useState<'pending' | 'preparing' | 'ready' | 'served'>('pending');
//   const [monthlyOrdersValue, setMonthlyOrdersValue] = useState(150000);

//   // Feature filter state
//   const [featureFilter, setFeatureFilter] = useState<FeatureCategory>('all');

//   // Pricing toggle state
//   const [annualBilling, setAnnualBilling] = useState(false);

//   // FAQ accordion state
//   const [openFaq, setOpenFaq] = useState<number | null>(0);

//   const updateDemoQty = (id: string, delta: number) => {
//     setDemoCart((prev) => {
//       const next = Math.max(0, (prev[id] ?? 0) + delta);
//       if (next === 0) {
//         const copy = { ...prev };
//         delete copy[id];
//         return copy;
//       }
//       return { ...prev, [id]: next };
//     });
//   };

//   const demoSubtotal = useMemo(
//     () =>
//       DEMO_MENU.reduce((sum, item) => sum + (demoCart[item.id] ?? 0) * item.price, 0),
//     [demoCart]
//   );

//   const demoItemCount = useMemo(
//     () => Object.values(demoCart).reduce((sum, q) => sum + q, 0),
//     [demoCart]
//   );

//   const filteredFeatures = useMemo(
//     () =>
//       featureFilter === 'all'
//         ? FEATURES
//         : FEATURES.filter((f) => f.category === featureFilter),
//     [featureFilter]
//   );

//   const aggregatorFee = Math.round(monthlyOrdersValue * 0.25);
//   const h2hCost = 599;
//   const netSaved = Math.max(0, aggregatorFee - h2hCost);

//   return (
//     <div className="min-h-screen overflow-x-clip bg-slate-50 text-slate-900">
//       {/* Lightweight inline animations */}
//       <style>{`
//         @keyframes floatSlow {
//           0%, 100% { transform: translateY(0px); }
//           50% { transform: translateY(-10px); }
//         }
//         @keyframes pulseGlow {
//           0%, 100% { opacity: 0.45; transform: scale(1); }
//           50% { opacity: 0.75; transform: scale(1.06); }
//         }
//         .animate-float-slow { animation: floatSlow 5s ease-in-out infinite; }
//         .animate-pulse-glow { animation: pulseGlow 7s ease-in-out infinite; }
//       `}</style>

//       {/* Sticky Top Navbar */}
//       <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-lg">
//         <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
//           <div className="flex items-center gap-2.5">
//             <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow-sm">
//               <Utensils className="h-5 w-5" />
//             </div>
//             <div>
//               <div className="text-base font-extrabold leading-tight tracking-tight text-slate-900">
//                 H2H <span className="text-orange-600">Hotel to Home</span>
//               </div>
//               <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
//                 Restaurant Operating System
//               </div>
//             </div>
//           </div>

//           <nav className="hidden items-center gap-6 text-xs font-bold text-slate-600 md:flex">
//             <a href="#live-demo" className="transition hover:text-orange-600">
//               Live Demo
//             </a>
//             <a href="#features" className="transition hover:text-orange-600">
//               Features
//             </a>
//             <a href="#pricing" className="transition hover:text-orange-600">
//               Pricing
//             </a>
//             <a href="#faq" className="transition hover:text-orange-600">
//               FAQ
//             </a>
//           </nav>

//           <div className="flex items-center gap-2">
//             <Link
//               to="/login"
//               className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-extrabold text-slate-800 transition hover:border-slate-400 hover:bg-slate-50"
//             >
//               <LogIn className="h-3.5 w-3.5" />
//               Login
//             </Link>
//             <Link
//               to="/register"
//               className="hidden items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-orange-700 sm:inline-flex"
//             >
//               Start Free
//               <ArrowRight className="h-3.5 w-3.5" />
//             </Link>
//           </div>
//         </div>
//       </header>

//       {/* Animated Hero Section */}
//       <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-white via-orange-50/40 to-slate-50">
//         {/* Background Glow Orbs */}
//         <div className="animate-pulse-glow pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-orange-300/35 blur-3xl" />
//         <div className="animate-pulse-glow pointer-events-none absolute -right-24 top-16 h-80 w-80 rounded-full bg-amber-300/30 blur-3xl" />

//         <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:py-20">
//           <div>
//             <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white px-3.5 py-1.5 text-xs font-bold text-orange-700 shadow-2xs">
//               <span className="h-2 w-2 animate-ping rounded-full bg-emerald-500" />
//               <Sparkles className="h-3.5 w-3.5" />
//               Zero-Commission Ordering &amp; POS for Indian Restaurants
//             </div>

//             <h1 className="mt-5 text-3xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-5xl">
//               Dine-In, POS, Kitchen &amp; Delivery on{' '}
//               <span className="bg-gradient-to-r from-orange-600 to-amber-500 bg-clip-text text-transparent">
//                 One Live Screen
//               </span>
//             </h1>

//             <p className="mt-4 text-base leading-relaxed text-slate-600">
//               Give every table a live running QR tab, sync cashier POS edits to guest phones in
//               real time, print 80mm/58mm KOTs &amp; GST bills, and retain regulars with your own
//               restaurant wallet—without paying 25%–30% aggregator commissions.
//             </p>

//             <div className="mt-7 flex flex-wrap items-center gap-3">
//               <Link
//                 to="/login"
//                 className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-6 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-slate-800"
//               >
//                 <LogIn className="h-4 w-4 text-orange-400" />
//                 Login to Dashboard
//               </Link>
//               <Link
//                 to="/register"
//                 className="inline-flex items-center gap-2 rounded-2xl bg-orange-600 px-6 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-orange-700"
//               >
//                 Create Free Account
//                 <ArrowRight className="h-4 w-4" />
//               </Link>
//             </div>

//             <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-600">
//               <span className="inline-flex items-center gap-1.5">
//                 <CheckCircle2 className="h-4 w-4 text-emerald-600" />
//                 0% order commission
//               </span>
//               <span className="inline-flex items-center gap-1.5">
//                 <CheckCircle2 className="h-4 w-4 text-emerald-600" />
//                 Phone, tablet &amp; PC ready
//               </span>
//               <span className="inline-flex items-center gap-1.5">
//                 <CheckCircle2 className="h-4 w-4 text-emerald-600" />
//                 Micro plan free forever
//               </span>
//             </div>
//           </div>

//           {/* Floating Hero Visual Card */}
//           <div className="relative flex justify-center">
//             <div className="animate-float-slow w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl">
//               <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//                 <div className="flex items-center gap-2">
//                   <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-600 text-xs font-extrabold text-white">
//                     T4
//                   </span>
//                   <div>
//                     <div className="text-xs font-extrabold text-slate-900">
//                       Table #4 • Running Tab
//                     </div>
//                     <div className="text-[10px] font-semibold text-emerald-600">
//                       ● Synced live between Guest &amp; POS
//                     </div>
//                   </div>
//                 </div>
//                 <span className="rounded-full bg-orange-100 px-2.5 py-1 text-[10px] font-extrabold text-orange-700">
//                   {demoItemCount} items
//                 </span>
//               </div>

//               <div className="mt-3 space-y-2">
//                 {DEMO_MENU.slice(0, 3).map((item) => (
//                   <div
//                     key={item.id}
//                     className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
//                   >
//                     <span className="font-semibold text-slate-800">{item.name}</span>
//                     <span className="font-extrabold text-slate-900">₹{item.price}</span>
//                   </div>
//                 ))}
//               </div>

//               <div className="mt-4 flex items-center justify-between rounded-2xl bg-slate-900 px-4 py-3 text-white">
//                 <div>
//                   <div className="text-[10px] uppercase tracking-wider text-slate-400">
//                     Current Table Total
//                   </div>
//                   <div className="text-lg font-extrabold text-orange-400">
//                     ₹{demoSubtotal.toFixed(0)}
//                   </div>
//                 </div>
//                 <a
//                   href="#live-demo"
//                   className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-orange-500"
//                 >
//                   Try Live Demo
//                   <ArrowRight className="h-3.5 w-3.5" />
//                 </a>
//               </div>
//             </div>
//           </div>
//         </div>
//       </section>

//       {/* Interactive Live Feature Sandbox */}
//       <section id="live-demo" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
//         <div className="text-center">
//           <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600">
//             <Zap className="h-3.5 w-3.5" />
//             Interactive Sandbox
//           </div>
//           <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
//             Test Core Features Right Here
//           </h2>
//           <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600">
//             Click around below—add dishes, move a kitchen ticket, or calculate your monthly
//             commission savings.
//           </p>

//           {/* Sandbox Tab Switcher */}
//           <div className="mt-6 inline-flex flex-wrap justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs">
//             {[
//               { id: 'sync', label: 'QR ↔ POS Live Sync', icon: Smartphone },
//               { id: 'kds', label: 'Kitchen KDS Flow', icon: ChefHat },
//               { id: 'savings', label: 'Commission Calculator', icon: Calculator },
//             ].map((t) => {
//               const Icon = t.icon;
//               return (
//                 <button
//                   key={t.id}
//                   type="button"
//                   onClick={() => setDemoTab(t.id as 'sync' | 'kds' | 'savings')}
//                   className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
//                     demoTab === t.id
//                       ? 'bg-orange-600 text-white shadow-xs'
//                       : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
//                   }`}
//                 >
//                   <Icon className="h-3.5 w-3.5" />
//                   {t.label}
//                 </button>
//               );
//             })}
//           </div>
//         </div>

//         <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-lg sm:p-8">
//           {/* DEMO 1: QR <-> POS SYNC */}
//           {demoTab === 'sync' && (
//             <div className="grid gap-6 lg:grid-cols-2">
//               {/* Guest Phone */}
//               <div className="rounded-2xl border-2 border-orange-200 bg-orange-50/40 p-5">
//                 <div className="flex items-center gap-2 text-xs font-extrabold text-orange-800">
//                   <Smartphone className="h-4 w-4" />
//                   Guest Phone (Scanned ?table=4)
//                 </div>
//                 <div className="mt-4 space-y-2.5">
//                   {DEMO_MENU.map((item) => {
//                     const qty = demoCart[item.id] ?? 0;
//                     return (
//                       <div
//                         key={item.id}
//                         className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3"
//                       >
//                         <div>
//                           <div className="text-xs font-bold text-slate-900">{item.name}</div>
//                           <div className="text-xs font-extrabold text-slate-600">
//                             ₹{item.price}
//                           </div>
//                         </div>
//                         <div className="flex items-center gap-2">
//                           <button
//                             type="button"
//                             onClick={() => updateDemoQty(item.id, -1)}
//                             className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
//                           >
//                             <Minus className="h-3.5 w-3.5" />
//                           </button>
//                           <span className="w-4 text-center text-xs font-extrabold">{qty}</span>
//                           <button
//                             type="button"
//                             onClick={() => updateDemoQty(item.id, 1)}
//                             className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-600 text-white hover:bg-orange-700"
//                           >
//                             <Plus className="h-3.5 w-3.5" />
//                           </button>
//                         </div>
//                       </div>
//                     );
//                   })}
//                 </div>
//               </div>

//               {/* Cashier POS */}
//               <div className="flex flex-col justify-between rounded-2xl border-2 border-slate-900 bg-slate-900 p-5 text-white">
//                 <div>
//                   <div className="flex items-center justify-between">
//                     <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-400">
//                       <Monitor className="h-4 w-4" />
//                       Cashier POS • Table T-4 (Live)
//                     </div>
//                     <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
//                       Synced
//                     </span>
//                   </div>

//                   <div className="mt-4 space-y-2 border-t border-slate-700 pt-3">
//                     {DEMO_MENU.filter((i) => (demoCart[i.id] ?? 0) > 0).length === 0 ? (
//                       <p className="py-6 text-center text-xs text-slate-400">
//                         Tap + on the left to watch items appear live here.
//                       </p>
//                     ) : (
//                       DEMO_MENU.filter((i) => (demoCart[i.id] ?? 0) > 0).map((item) => (
//                         <div
//                           key={item.id}
//                           className="flex items-center justify-between rounded-xl bg-slate-800 px-3 py-2 text-xs"
//                         >
//                           <span>
//                             {demoCart[item.id]}× {item.name}
//                           </span>
//                           <span className="font-extrabold text-orange-400">
//                             ₹{(demoCart[item.id] ?? 0) * item.price}
//                           </span>
//                         </div>
//                       ))
//                     )}
//                   </div>
//                 </div>

//                 <div className="mt-5 flex items-center justify-between border-t border-slate-700 pt-4">
//                   <div>
//                     <div className="text-[10px] uppercase tracking-wider text-slate-400">
//                       Running Bill Total
//                     </div>
//                     <div className="text-2xl font-extrabold text-white">
//                       ₹{demoSubtotal.toFixed(2)}
//                     </div>
//                   </div>
//                   <Link
//                     to="/register"
//                     className="rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-orange-500"
//                   >
//                     Use This Live
//                   </Link>
//                 </div>
//               </div>
//             </div>
//           )}

//           {/* DEMO 2: KDS FLOW */}
//           {demoTab === 'kds' && (
//             <div className="mx-auto max-w-2xl space-y-5 text-center">
//               <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
//                 {(['pending', 'preparing', 'ready', 'served'] as const).map((stage) => (
//                   <button
//                     key={stage}
//                     type="button"
//                     onClick={() => setKdsStage(stage)}
//                     className={`rounded-xl border py-2.5 text-xs font-extrabold uppercase transition ${
//                       kdsStage === stage
//                         ? 'border-orange-600 bg-orange-600 text-white shadow-sm'
//                         : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-orange-300'
//                     }`}
//                   >
//                     {stage}
//                   </button>
//                 ))}
//               </div>

//               <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-6 text-left">
//                 <div className="flex items-center justify-between">
//                   <div>
//                     <span className="font-mono text-sm font-extrabold text-slate-900">
//                       KOT #H2H-402 • Table 4
//                     </span>
//                     <p className="text-xs text-slate-500">
//                       1× Paneer Tikka Masala, 2× Garlic Butter Naan
//                     </p>
//                   </div>
//                   <span
//                     className={`rounded-full px-3 py-1 text-xs font-extrabold uppercase ${
//                       kdsStage === 'pending'
//                         ? 'bg-amber-100 text-amber-800'
//                         : kdsStage === 'preparing'
//                         ? 'bg-blue-100 text-blue-800'
//                         : kdsStage === 'ready'
//                         ? 'bg-emerald-100 text-emerald-800'
//                         : 'bg-slate-200 text-slate-700'
//                     }`}
//                   >
//                     {kdsStage}
//                   </span>
//                 </div>
//                 <p className="mt-4 text-xs text-slate-600">
//                   {kdsStage === 'pending' && 'Order just arrived on the kitchen display screen.'}
//                   {kdsStage === 'preparing' && 'Chef tapped Start Cooking. Guest sees "Preparing" live.'}
//                   {kdsStage === 'ready' && 'Dish is ready at the pass for pickup or table service.'}
//                   {kdsStage === 'served' && 'Order delivered to table. Ready for final bill settlement.'}
//                 </p>
//               </div>
//             </div>
//           )}

//           {/* DEMO 3: COMMISSION SAVINGS CALCULATOR */}
//           {demoTab === 'savings' && (
//             <div className="mx-auto max-w-2xl space-y-6">
//               <div>
//                 <div className="flex items-center justify-between text-sm font-extrabold">
//                   <span>Your Monthly Direct &amp; Delivery Orders</span>
//                   <span className="text-orange-600">
//                     ₹{monthlyOrdersValue.toLocaleString('en-IN')}
//                   </span>
//                 </div>
//                 <input
//                   type="range"
//                   min={25000}
//                   max={500000}
//                   step={25000}
//                   value={monthlyOrdersValue}
//                   onChange={(e) => setMonthlyOrdersValue(Number(e.target.value))}
//                   className="mt-3 w-full accent-orange-600"
//                 />
//                 <div className="mt-1 flex justify-between text-[11px] text-slate-400">
//                   <span>₹25,000</span>
//                   <span>₹2,50,000</span>
//                   <span>₹5,00,000</span>
//                 </div>
//               </div>

//               <div className="grid gap-4 sm:grid-cols-3">
//                 <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-center">
//                   <div className="text-xs font-semibold text-red-700">Typical 25% Commission</div>
//                   <div className="mt-1 text-xl font-extrabold text-red-600">
//                     ₹{aggregatorFee.toLocaleString('en-IN')}/mo
//                   </div>
//                 </div>
//                 <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
//                   <div className="text-xs font-semibold text-slate-600">H2H Growth Plan</div>
//                   <div className="mt-1 text-xl font-extrabold text-slate-900">
//                     ₹{h2hCost}/mo
//                   </div>
//                 </div>
//                 <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-center">
//                   <div className="text-xs font-semibold text-emerald-700">You Keep Every Month</div>
//                   <div className="mt-1 text-xl font-extrabold text-emerald-700">
//                     ₹{netSaved.toLocaleString('en-IN')}
//                   </div>
//                 </div>
//               </div>
//             </div>
//           )}
//         </div>
//       </section>

//       {/* Filterable Feature Grid */}
//       <section id="features" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
//         <div className="flex flex-wrap items-end justify-between gap-4">
//           <div>
//             <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
//               All-In-One Platform
//             </div>
//             <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
//               Everything Your Restaurant Needs Daily
//             </h2>
//           </div>

//           <div className="flex flex-wrap gap-1.5">
//             {(
//               [
//                 ['all', 'All'],
//                 ['dinein', 'Dine-In'],
//                 ['pos', 'POS & Print'],
//                 ['delivery', 'Delivery'],
//                 ['growth', 'Growth'],
//               ] as [FeatureCategory, string][]
//             ).map(([id, label]) => (
//               <button
//                 key={id}
//                 type="button"
//                 onClick={() => setFeatureFilter(id)}
//                 className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
//                   featureFilter === id
//                     ? 'bg-slate-900 text-white'
//                     : 'border border-slate-200 bg-white text-slate-600 hover:border-orange-300'
//                 }`}
//               >
//                 {label}
//               </button>
//             ))}
//           </div>
//         </div>

//         <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
//           {filteredFeatures.map((feat) => {
//             const Icon = feat.icon;
//             return (
//               <div
//                 key={feat.title}
//                 className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:-translate-y-1 hover:border-orange-300 hover:shadow-md"
//               >
//                 <div
//                   className={`flex h-11 w-11 items-center justify-center rounded-xl transition group-hover:scale-110 ${feat.color}`}
//                 >
//                   <Icon className="h-5 w-5" />
//                 </div>
//                 <h3 className="mt-4 text-sm font-extrabold text-slate-900">{feat.title}</h3>
//                 <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
//                   {feat.description}
//                 </p>
//               </div>
//             );
//           })}
//         </div>
//       </section>

//       {/* How It Works */}
//       <section className="my-8 border-y border-slate-200 bg-white py-16">
//         <div className="mx-auto max-w-6xl px-4 sm:px-6">
//           <div className="text-center">
//             <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
//               Simple Workflow
//             </div>
//             <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
//               Go Live in Under 10 Minutes
//             </h2>
//           </div>

//           <div className="mt-10 grid gap-6 md:grid-cols-3">
//             {[
//               {
//                 step: '01',
//                 icon: Store,
//                 title: 'Set Up Menu & QR Standees',
//                 text: 'Add your restaurant profile, timings, GST %, and menu items (or bulk import CSV). Download printable table QR codes immediately.',
//               },
//               {
//                 step: '02',
//                 icon: PhoneCall,
//                 title: 'Take QR & POS Orders Live',
//                 text: 'Guests order from their table phone while staff punch counter or table orders. Every edit syncs live between POS and mobile.',
//               },
//               {
//                 step: '03',
//                 icon: ShieldCheck,
//                 title: 'Settle, Print & Retain Guests',
//                 text: 'Print 80mm/58mm GST bills, track Cash/UPI/Card totals, and keep diners coming back with wallet cash and referral links.',
//               },
//             ].map((item) => {
//               const Icon = item.icon;
//               return (
//                 <div
//                   key={item.step}
//                   className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 transition hover:border-orange-300"
//                 >
//                   <div className="flex items-center justify-between">
//                     <span className="font-mono text-2xl font-extrabold text-orange-600">
//                       {item.step}
//                     </span>
//                     <Icon className="h-5 w-5 text-slate-500" />
//                   </div>
//                   <h3 className="mt-3 text-base font-extrabold text-slate-900">{item.title}</h3>
//                   <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.text}</p>
//                 </div>
//               );
//             })}
//           </div>
//         </div>
//       </section>

//       {/* Pricing Section with Monthly / Annual Toggle */}
//       <section id="pricing" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
//         <div className="text-center">
//           <div className="text-xs font-bold uppercase tracking-wider text-orange-600">
//             Transparent Pricing
//           </div>
//           <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
//             Simple Plans in INR
//           </h2>

//           <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white p-1 shadow-2xs">
//             <button
//               type="button"
//               onClick={() => setAnnualBilling(false)}
//               className={`rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
//                 !annualBilling ? 'bg-slate-900 text-white' : 'text-slate-600'
//               }`}
//             >
//               Monthly
//             </button>
//             <button
//               type="button"
//               onClick={() => setAnnualBilling(true)}
//               className={`inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
//                 annualBilling ? 'bg-orange-600 text-white' : 'text-slate-600'
//               }`}
//             >
//               <Gift className="h-3.5 w-3.5" />
//               Annual (2 Months Free)
//             </button>
//           </div>
//         </div>

//         <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
//           {PLANS.map((plan) => {
//             const price = annualBilling ? plan.monthly * 10 : plan.monthly;
//             return (
//               <div
//                 key={plan.name}
//                 className={`flex flex-col justify-between rounded-2xl border p-5 transition hover:-translate-y-1 ${
//                   plan.highlight
//                     ? 'border-orange-500 bg-white shadow-lg ring-1 ring-orange-500/20'
//                     : 'border-slate-200 bg-white shadow-2xs hover:shadow-md'
//                 }`}
//               >
//                 <div>
//                   <div className="flex items-center justify-between">
//                     <span className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
//                       {plan.name}
//                     </span>
//                     {plan.highlight && (
//                       <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-[10px] font-extrabold text-orange-700">
//                         <Star className="h-3 w-3" />
//                         Popular
//                       </span>
//                     )}
//                   </div>
//                   <div className="mt-3 flex items-baseline gap-1">
//                     <span className="text-3xl font-extrabold text-slate-900">
//                       ₹{price.toLocaleString('en-IN')}
//                     </span>
//                     <span className="text-xs font-semibold text-slate-500">
//                       {plan.monthly === 0
//                         ? 'Free forever'
//                         : annualBilling
//                         ? '/ year'
//                         : '/ month'}
//                     </span>
//                   </div>
//                   <p className="mt-1.5 text-xs text-slate-600">{plan.desc}</p>

//                   <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-700">
//                     {plan.perks.map((perk) => (
//                       <li key={perk} className="flex items-start gap-2">
//                         <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
//                         <span>{perk}</span>
//                       </li>
//                     ))}
//                   </ul>
//                 </div>

//                 <Link
//                   to="/register"
//                   className={`mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition ${
//                     plan.highlight
//                       ? 'bg-orange-600 text-white hover:bg-orange-700'
//                       : 'bg-slate-900 text-white hover:bg-slate-800'
//                   }`}
//                 >
//                   Get Started
//                   <ArrowRight className="h-3.5 w-3.5" />
//                 </Link>
//               </div>
//             );
//           })}
//         </div>
//       </section>

//       {/* Interactive FAQ Accordion */}
//       <section id="faq" className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
//         <div className="text-center">
//           <div className="text-xs font-bold uppercase tracking-wider text-orange-600">FAQ</div>
//           <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
//             Common Questions
//           </h2>
//         </div>

//         <div className="mt-6 space-y-3">
//           {FAQS.map((faq, idx) => {
//             const isOpen = openFaq === idx;
//             return (
//               <div
//                 key={faq.q}
//                 className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
//               >
//                 <button
//                   type="button"
//                   onClick={() => setOpenFaq(isOpen ? null : idx)}
//                   className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-bold text-slate-900 hover:bg-slate-50"
//                 >
//                   <span>{faq.q}</span>
//                   <ChevronDown
//                     className={`h-4 w-4 shrink-0 text-slate-500 transition ${
//                       isOpen ? 'rotate-180 text-orange-600' : ''
//                     }`}
//                   />
//                 </button>
//                 {isOpen && (
//                   <div className="border-t border-slate-100 px-5 py-3.5 text-xs leading-relaxed text-slate-600">
//                     {faq.a}
//                   </div>
//                 )}
//               </div>
//             );
//           })}
//         </div>
//       </section>

//       {/* Bottom CTA */}
//       <section className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">
//         <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 px-6 py-10 text-white shadow-xl sm:px-10">
//           <div>
//             <h2 className="text-2xl font-extrabold">Ready to launch your direct ordering?</h2>
//             <p className="mt-1 text-sm text-slate-300">
//               Log in to manage your restaurant or create your free Micro outlet in minutes.
//             </p>
//           </div>
//           <div className="flex flex-wrap gap-3">
//             <Link
//               to="/login"
//               className="inline-flex items-center gap-1.5 rounded-xl bg-white px-5 py-3 text-xs font-extrabold text-slate-900 hover:bg-slate-100"
//             >
//               <LogIn className="h-4 w-4 text-orange-600" />
//               Login
//             </Link>
//             <Link
//               to="/register"
//               className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-3 text-xs font-extrabold text-white hover:bg-orange-700"
//             >
//               Create Free Account
//               <ArrowRight className="h-4 w-4" />
//             </Link>
//           </div>
//         </div>
//       </section>

//       {/* Footer */}
//       <footer className="border-t border-slate-200 bg-white">
//         <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-slate-500 sm:px-6">
//           <div>
//             © {new Date().getFullYear()} <strong>H2H - Hotel to Home</strong>. All rights reserved.
//           </div>
//           <div className="flex items-center gap-4 font-semibold">
//             <Link to="/login" className="hover:text-slate-900">
//               Restaurant Login
//             </Link>
//             <Link to="/register" className="hover:text-slate-900">
//               Register
//             </Link>
//             <Link to="/super-admin/login" className="hover:text-slate-900">
//               Super Admin
//             </Link>
//           </div>
//         </div>
//       </footer>
//     </div>
//   );
// };

// export default LandingPage;