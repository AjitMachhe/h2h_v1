import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IndianRupee,
  ShoppingBag,
  Utensils,
  MonitorPlay,
  Receipt,
  CreditCard,
  BookOpen,
  QrCode,
  BarChart3,
  AlertTriangle,
  ArrowRight,
  Clock,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';

interface RecentOrder {
  id: string;
  order_number: string;
  order_type: string;
  status: string;
  table_number: string | null;
  customer_name: string | null;
  total_amount: number;
  created_at: string;
}

export const DashboardPage: React.FC = () => {
  const { activeOrg, activeOutlet, activeOutletSettings, planEvaluation } = useTenant();

  const [loading, setLoading] = useState(true);
  const [todayRevenue, setTodayRevenue] = useState(0);
  const [todayOrderCount, setTodayOrderCount] = useState(0);
  const [activeOrdersCount, setActiveOrdersCount] = useState(0);
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);
  const [occupiedTablesCount, setOccupiedTablesCount] = useState(0);
  const [todayExpenses, setTodayExpenses] = useState(0);
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);

  const totalTables = Math.max(0, Number(activeOutletSettings?.table_count ?? 10));

  const loadDashboard = useCallback(async () => {
    if (!activeOutlet?.id) {
      setLoading(false);
      return;
    }

    const now = new Date();
    const todayStartIso = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const todayDateStr = now.toISOString().slice(0, 10);

    const [todayOrdersRes, activeOrdersRes, expensesRes, recentRes] = await Promise.all([
      supabase
        .from('orders')
        .select('total_amount, status')
        .eq('outlet_id', activeOutlet.id)
        .gte('created_at', todayStartIso)
        .neq('status', 'cancelled'),
      supabase
        .from('orders')
        .select('id, status, table_number')
        .eq('outlet_id', activeOutlet.id)
        .not('status', 'in', '("completed","cancelled")'),
      supabase
        .from('daily_expenses')
        .select('amount')
        .eq('outlet_id', activeOutlet.id)
        .eq('expense_date', todayDateStr),
      supabase
        .from('orders')
        .select('id, order_number, order_type, status, table_number, customer_name, total_amount, created_at')
        .eq('outlet_id', activeOutlet.id)
        .order('created_at', { ascending: false })
        .limit(6),
    ]);

    if (todayOrdersRes.data) {
      setTodayOrderCount(todayOrdersRes.data.length);
      setTodayRevenue(
        todayOrdersRes.data.reduce((sum, o) => sum + Number(o.total_amount || 0), 0)
      );
    }

    if (activeOrdersRes.data) {
      setActiveOrdersCount(activeOrdersRes.data.length);
      setPendingOrdersCount(
        activeOrdersRes.data.filter((o) => o.status === 'pending').length
      );
      const uniqueTables = new Set(
        activeOrdersRes.data
          .map((o) => o.table_number)
          .filter((t): t is string => Boolean(t && t.trim()))
      );
      setOccupiedTablesCount(uniqueTables.size);
    }

    if (expensesRes.data) {
      setTodayExpenses(
        expensesRes.data.reduce((sum, e) => sum + Number(e.amount || 0), 0)
      );
    }

    if (recentRes.data) {
      setRecentOrders(recentRes.data as RecentOrder[]);
    }

    setLoading(false);
  }, [activeOutlet?.id]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Live updates when orders change
  useEffect(() => {
    if (!activeOutlet?.id) return;
    const channel = supabase
      .channel(`dashboard-live-${activeOutlet.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `outlet_id=eq.${activeOutlet.id}`,
        },
        () => {
          loadDashboard();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeOutlet?.id, loadDashboard]);

  const netTodayCashflow = todayRevenue - todayExpenses;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Welcome back, {activeOrg?.brand_name ?? 'Restaurant'}
          </h1>
          <p className="text-sm text-slate-500">
            Live snapshot for <strong>{activeOutlet?.name ?? 'Main Outlet'}</strong> •{' '}
            {new Date().toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeOutlet?.slug && (
            <a
              href={`/r/${activeOutlet.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5 text-orange-600" />
              Open Storefront
            </a>
          )}
          <Link
            to="/admin/pos"
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-orange-700"
          >
            <CreditCard className="h-3.5 w-3.5" />
            New POS Bill
          </Link>
        </div>
      </div>

      {/* Pending Order Attention Alert */}
      {pendingOrdersCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="h-4 w-4 animate-pulse text-amber-600" />
            <span>
              You have <strong>{pendingOrdersCount} pending order(s)</strong> waiting to be accepted!
            </span>
          </div>
          <Link
            to="/admin/orders"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-extrabold text-white hover:bg-slate-800"
          >
            Go to Live Orders
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Top 4 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Today&apos;s Revenue</span>
            <IndianRupee className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">
            ₹{todayRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            {todayOrderCount} order(s) today
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Live Kitchen &amp; Active</span>
            <ShoppingBag className="h-4 w-4 text-orange-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">{activeOrdersCount}</div>
          <div className="mt-1 text-[11px] font-semibold text-amber-700">
            {pendingOrdersCount} awaiting acceptance
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Active Dine-In Tables</span>
            <Utensils className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">
            {occupiedTablesCount} / {totalTables}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            {Math.max(0, totalTables - occupiedTablesCount)} table(s) available
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Today&apos;s Galla Expenses</span>
            <Receipt className="h-4 w-4 text-red-500" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">
            ₹{todayExpenses.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-emerald-700">
            Net: ₹{netTodayCashflow.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
        </div>
      </div>

      {/* Quick Actions Grid */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h2 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
          Quick Actions
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: 'POS Billing', to: '/admin/pos', icon: CreditCard, color: 'text-orange-600 bg-orange-50' },
            { label: 'Kitchen KDS', to: '/admin/kds', icon: MonitorPlay, color: 'text-indigo-600 bg-indigo-50' },
            { label: 'Menu Builder', to: '/admin/menu', icon: BookOpen, color: 'text-emerald-600 bg-emerald-50' },
            { label: 'QR Standees', to: '/admin/qr', icon: QrCode, color: 'text-blue-600 bg-blue-50' },
            { label: 'Sales Reports', to: '/admin/reports', icon: BarChart3, color: 'text-slate-700 bg-slate-100' },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.to}
                to={action.to}
                className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-xs font-extrabold text-slate-800 transition hover:border-orange-300 hover:bg-orange-50/30"
              >
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${action.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
                {action.label}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Recent Orders + Plan Status */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-8">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">Recent Orders</h2>
            <Link
              to="/admin/orders"
              className="text-xs font-bold text-orange-600 hover:text-orange-700"
            >
              View All →
            </Link>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-400">Loading orders...</div>
          ) : recentOrders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">
              No orders yet today. Share your QR menu or create a POS bill to get started.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Order #</th>
                    <th className="px-3 py-2.5">Customer / Table</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                        #{ord.order_number || ord.id.slice(0, 6)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-700">
                        {ord.table_number ? `Table #${ord.table_number}` : ord.customer_name || 'Guest'}
                      </td>
                      <td className="px-3 py-2.5 capitalize text-slate-500">{ord.order_type}</td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                            ord.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : ord.status === 'cancelled'
                                ? 'bg-red-50 text-red-700'
                                : ord.status === 'pending'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {ord.status === 'completed' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {ord.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-black text-slate-900">
                        ₹{Number(ord.total_amount).toFixed(0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Plan & Quota Snapshot */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">Subscription Quota</h2>
            <span className="rounded-md bg-orange-50 px-2 py-0.5 text-[10px] font-extrabold uppercase text-orange-700">
              {planEvaluation.planName}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="flex justify-between font-semibold text-slate-600">
                <span>Monthly Orders</span>
                <span className="font-bold text-slate-900">
                  {planEvaluation.currentMonthOrders} / {planEvaluation.maxMonthlyOrders ?? '∞'}
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="flex justify-between font-semibold text-slate-600">
                <span>Menu Items</span>
                <span className="font-bold text-slate-900">
                  {planEvaluation.currentMenuItems} / {planEvaluation.maxMenuItems ?? '∞'}
                </span>
              </div>
            </div>
          </div>

          <Link
            to="/admin/subscription"
            className="block w-full rounded-xl bg-slate-900 py-2.5 text-center text-xs font-extrabold text-white hover:bg-slate-800"
          >
            Manage Plan &amp; Billing
          </Link>
        </div>
      </div>
    </div>
  );
};