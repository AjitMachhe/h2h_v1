import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Circle,
  Utensils,
  Store,
  QrCode,
  Receipt,
  ChefHat,
  Sparkles,
  LogIn,
  ArrowRight,
  ArrowLeft,
  Clock,
  Printer,
  Users,
  RotateCcw,
} from 'lucide-react';

type GuideTab = 'setup' | 'menu' | 'pos' | 'kds' | 'tips';

interface StepItem {
  id: string;
  title: string;
  desc: string;
  routeHint?: string;
}

const GUIDE_SECTIONS: Record<
  GuideTab,
  {
    label: string;
    icon: React.ElementType;
    headline: string;
    subtitle: string;
    steps: StepItem[];
  }
> = {
  setup: {
    label: '1. Owner Setup',
    icon: Store,
    headline: 'Set up your restaurant profile in 3 minutes',
    subtitle: 'Complete these basics once before printing your table QR codes.',
    steps: [
      {
        id: 's1',
        title: 'Log in or create your restaurant account',
        desc: 'Sign in with your email and password. New pilot outlets can start free on the Micro plan.',
        routeHint: '/login',
      },
      {
        id: 's2',
        title: 'Upload Logo & Cover Banner',
        desc: 'Go to Brand & Info to add your square logo (256×256) and wide cover banner (1200×400).',
        routeHint: '/admin/profile',
      },
      {
        id: 's3',
        title: 'Add Address, Phone, FSSAI & GSTIN',
        desc: 'These details automatically appear on your printed 80mm / 58mm customer bills.',
        routeHint: '/admin/profile',
      },
      {
        id: 's4',
        title: 'Set Morning & Evening Operating Hours',
        desc: 'Open the Operating Hours tab and configure your Lunch and Dinner timings. Outside these hours, your menu automatically grays out with a Closed banner.',
        routeHint: '/admin/profile',
      },
    ],
  },
  menu: {
    label: '2. Menu & QR',
    icon: QrCode,
    headline: 'Add dishes and print table QR standees',
    subtitle: 'Walk-in guests can scan and order immediately without downloading an app.',
    steps: [
      {
        id: 'm1',
        title: 'Create menu categories & items',
        desc: 'Add categories (Starters, Main Course, Drinks) and dishes with prices and Veg/Non-Veg tags.',
        routeHint: '/admin/menu',
      },
      {
        id: 'm2',
        title: 'Mark unavailable items anytime',
        desc: 'When a dish runs out during rush hour, toggle it off—it updates immediately on every guest phone.',
        routeHint: '/admin/menu',
      },
      {
        id: 'm3',
        title: 'Download & print table QR codes',
        desc: 'Generate a unique QR code for each table (?table=1, ?table=2, etc.) and place them on tables.',
        routeHint: '/admin/qr',
      },
      {
        id: 'm4',
        title: 'Do one quick phone scan test',
        desc: 'Scan Table 1 with your own phone to verify your logo, prices, and categories look right.',
      },
    ],
  },
  pos: {
    label: '3. Cashier POS',
    icon: Receipt,
    headline: 'Manage running table tabs & billing',
    subtitle: 'Multiple rounds on the same table combine into one single unpaid bill.',
    steps: [
      {
        id: 'p1',
        title: 'View occupied vs. free tables',
        desc: 'Open POS Billing to see the live floor strip. Active tables highlight automatically when guests scan and order.',
        routeHint: '/admin/pos',
      },
      {
        id: 'p2',
        title: 'Add items from POS (syncs live to phone)',
        desc: 'If a guest orders verbally, add the dish right inside their table ticket and tap Send KOT—their phone screen updates in real time.',
        routeHint: '/admin/pos',
      },
      {
        id: 'p3',
        title: 'Print KOT & Final GST Bill',
        desc: 'Use the 80mm / 58mm thermal print buttons to send Kitchen Order Tickets and final customer invoices.',
        routeHint: '/admin/pos',
      },
      {
        id: 'p4',
        title: 'Settle by Cash, UPI, or Card',
        desc: 'Select the payment mode and settle the table. The table immediately clears for the next guest and moves to Bill History.',
      },
    ],
  },
  kds: {
    label: '4. Kitchen KDS',
    icon: ChefHat,
    headline: 'Keep the kitchen in sync with the floor',
    subtitle: 'Use a tablet, phone, or monitor in the kitchen—no paper clutter needed.',
    steps: [
      {
        id: 'k1',
        title: 'Open the Kitchen Display screen',
        desc: 'Keep /admin/kds open on a kitchen tablet or phone during service.',
        routeHint: '/admin/kds',
      },
      {
        id: 'k2',
        title: 'Move tickets through statuses',
        desc: 'Tap Pending → Preparing → Ready → Served so cashiers and guests always know the live status.',
        routeHint: '/admin/kds',
      },
    ],
  },
  tips: {
    label: '5. Go-Live Tips',
    icon: Sparkles,
    headline: 'Daily habits for a smooth pilot',
    subtitle: 'A few quick shortcuts to help your staff run comfortably from Day 1.',
    steps: [
      {
        id: 't1',
        title: 'How to pause orders during heavy rush',
        desc: 'Toggle off ordering from your Restaurant Profile. Your live storefront grays out with a red notice banner while still letting guests browse the menu.',
        routeHint: '/admin/profile',
      },
      {
        id: 't2',
        title: 'Manage customers in CRM',
        desc: 'View full +91 customer numbers, call or message on WhatsApp, edit wallet balance, or suspend/revoke accounts anytime.',
        routeHint: '/admin/customers',
      },
      {
        id: 't3',
        title: 'Check daily sales & expenses',
        desc: 'Review Cash / UPI / Card totals at closing time in Reports and log daily galla expenses.',
        routeHint: '/admin/reports',
      },
      {
        id: 't4',
        title: 'Skip Wallet Login OTP for Week 1',
        desc: 'Walk-in QR ordering works without customer login. Automated WhatsApp OTPs will activate automatically once your WhatsApp Business API is connected.',
      },
    ],
  },
};

const STORAGE_KEY = 'h2h_walkthrough_checked_v1';

export const WalkthroughPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<GuideTab>('setup');
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(checked));
    } catch {
      // ignore storage errors
    }
  }, [checked]);

  const allSteps = Object.values(GUIDE_SECTIONS).flatMap((s) => s.steps);
  const completedCount = allSteps.filter((s) => checked[s.id]).length;
  const progressPct = Math.round((completedCount / allSteps.length) * 100);

  const toggleStep = (id: string) => {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const resetProgress = () => {
    setChecked({});
  };

  const currentSection = GUIDE_SECTIONS[activeTab];
  const CurrentIcon = currentSection.icon;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs"
            >
              <Utensils className="h-4 w-4" />
            </Link>
            <div>
              <div className="text-sm font-extrabold leading-tight text-slate-900">
                H2H <span className="text-orange-600">Setup Walkthrough</span>
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Pilot Quick-Start Guide
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="hidden items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
            >
              <LogIn className="h-3.5 w-3.5 text-orange-400" />
              Login
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {/* Progress Banner */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                Go Live in 10 Minutes
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Follow this interactive checklist to set up your restaurant, print QR standees, and take your first live order.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="text-xs font-semibold text-slate-500">Setup Progress</div>
                <div className="text-lg font-extrabold text-orange-600">
                  {completedCount}/{allSteps.length} ({progressPct}%)
                </div>
              </div>
              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={resetProgress}
                  title="Reset checklist"
                  className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:bg-slate-50 hover:text-slate-700"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-orange-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(Object.keys(GUIDE_SECTIONS) as GuideTab[]).map((tabKey) => {
            const sec = GUIDE_SECTIONS[tabKey];
            const Icon = sec.icon;
            const secDone = sec.steps.filter((s) => checked[s.id]).length;
            const isActive = activeTab === tabKey;

            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
                  isActive
                    ? 'border-orange-600 bg-orange-600 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-orange-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{sec.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : secDone === sec.steps.length
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {secDone}/{sec.steps.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Section Checklist */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-2xs">
          <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <CurrentIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                {currentSection.headline}
              </h2>
              <p className="text-xs text-slate-500">{currentSection.subtitle}</p>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {currentSection.steps.map((step) => {
              const isDone = Boolean(checked[step.id]);
              return (
                <div
                  key={step.id}
                  onClick={() => toggleStep(step.id)}
                  className={`flex cursor-pointer items-start justify-between gap-4 rounded-2xl border p-4 transition ${
                    isDone
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : 'border-slate-200 bg-white hover:border-orange-300 hover:bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {isDone ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    ) : (
                      <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />
                    )}
                    <div>
                      <div
                        className={`text-sm font-bold ${
                          isDone ? 'text-emerald-900 line-through' : 'text-slate-900'
                        }`}
                      >
                        {step.title}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        {step.desc}
                      </p>
                    </div>
                  </div>

                  {step.routeHint && (
                    <Link
                      to={step.routeHint}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:border-orange-300 hover:text-orange-600"
                    >
                      Open
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Quick Reference Row */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <Clock className="h-5 w-5 text-orange-600" />
            <div className="mt-2 text-xs font-extrabold text-slate-900">Closed / Pause Banner</div>
            <p className="mt-1 text-[11px] text-slate-500">
              Pause anytime from Profile; your menu automatically grays out for customers.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <Printer className="h-5 w-5 text-blue-600" />
            <div className="mt-2 text-xs font-extrabold text-slate-900">Thermal Printers</div>
            <p className="mt-1 text-[11px] text-slate-500">
              Supports standard 80mm and 58mm KOTs &amp; GST invoices straight from the browser.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <Users className="h-5 w-5 text-emerald-600" />
            <div className="mt-2 text-xs font-extrabold text-slate-900">Customer CRM</div>
            <p className="mt-1 text-[11px] text-slate-500">
              Full phone numbers, Call/WhatsApp links, wallet edits, and suspend/revoke controls.
            </p>
          </div>
        </div>

        {/* Bottom CTA */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-slate-900 px-6 py-8 text-white">
          <div>
            <h3 className="text-lg font-extrabold">Ready to start?</h3>
            <p className="text-xs text-slate-300">
              Log in to your restaurant dashboard and complete Step 1.
            </p>
          </div>
          <div className="flex gap-2.5">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-5 py-2.5 text-xs font-extrabold text-slate-900 hover:bg-slate-100"
            >
              <LogIn className="h-3.5 w-3.5 text-orange-600" />
              Login
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700"
            >
              Create Account
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
};

export default WalkthroughPage;