import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  Printer,
  IndianRupee,
  ShoppingBag,
  Receipt,
  Gift,
  Building2,
  TrendingUp,
  Lock,
  UtensilsCrossed,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';

interface ReportOrderItem {
  item_name: string;
  quantity: number;
  total_price: number;
}

interface ReportOrderRow {
  id: string;
  outlet_id: string;
  order_number: string;
  order_type: string;
  status: string;
  subtotal: number;
  coupon_discount: number;
  wallet_discount: number;
  delivery_fee: number;
  tax_amount: number;
  total_amount: number;
  payment_method: string;
  created_at: string;
  order_items?: ReportOrderItem[];
}

type DateRangePreset = 'today' | '7d' | '30d' | 'month' | 'all';
type ChartGrouping = 'daily' | 'weekly' | 'monthly';

export const ReportsPage: React.FC = () => {
  const { activeOrg, outlets, activeOutlet, planEvaluation } = useTenant();

  const [dateRange, setDateRange] = useState<DateRangePreset>('30d');
  const [chartGrouping, setChartGrouping] = useState<ChartGrouping>('daily');
  const [consolidatedAllBranches, setConsolidatedAllBranches] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [orders, setOrders] = useState<ReportOrderRow[]>([]);

  // Check whether Enterprise multi-branch consolidated view is unlocked
  const canViewMultiBranch = Boolean(
    planEvaluation?.features?.multi_branch_reports ||
      activeOrg?.plan_code === 'enterprise'
  );

  const fetchReportOrders = useCallback(async () => {
    if (!activeOrg?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);

    let query = supabase
      .from('orders')
      .select(
        'id, outlet_id, order_number, order_type, status, subtotal, coupon_discount, wallet_discount, delivery_fee, tax_amount, total_amount, payment_method, created_at, order_items(item_name, quantity, total_price)'
      )
      .eq('organization_id', activeOrg.id)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: true })
      .limit(2000);

    if (!consolidatedAllBranches && activeOutlet?.id) {
      query = query.eq('outlet_id', activeOutlet.id);
    }

    const now = new Date();
    if (dateRange === 'today') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      query = query.gte('created_at', start);
    } else if (dateRange === '7d') {
      const start = new Date(now.getTime() - 7 * 86400000).toISOString();
      query = query.gte('created_at', start);
    } else if (dateRange === '30d') {
      const start = new Date(now.getTime() - 30 * 86400000).toISOString();
      query = query.gte('created_at', start);
    } else if (dateRange === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      query = query.gte('created_at', start);
    }

    const { data, error } = await query;
    if (!error && data) {
      setOrders(data as unknown as ReportOrderRow[]);
    }
    setLoading(false);
  }, [activeOrg?.id, activeOutlet?.id, consolidatedAllBranches, dateRange]);

  useEffect(() => {
    fetchReportOrders();
  }, [fetchReportOrders]);

  // Core KPI Metrics
  const kpis = useMemo(() => {
    let grossRevenue = 0;
    let totalSubtotal = 0;
    let totalTax = 0;
    let totalCouponDiscount = 0;
    let totalWalletRedeemed = 0;
    let referralOrderCount = 0;
    let referralDrivenRevenue = 0;

    orders.forEach((o) => {
      const total = Number(o.total_amount || 0);
      const sub = Number(o.subtotal || 0);
      const tax = Number(o.tax_amount || 0);
      const coup = Number(o.coupon_discount || 0);
      const wall = Number(o.wallet_discount || 0);

      grossRevenue += total;
      totalSubtotal += sub;
      totalTax += tax;
      totalCouponDiscount += coup;
      totalWalletRedeemed += wall;

      if (wall > 0) {
        referralOrderCount += 1;
        referralDrivenRevenue += total;
      }
    });

    const count = orders.length;
    const aov = count > 0 ? grossRevenue / count : 0;
    const referralRoiMultiplier =
      totalWalletRedeemed > 0 ? referralDrivenRevenue / totalWalletRedeemed : 0;

    return {
      grossRevenue,
      totalSubtotal,
      totalTax,
      totalCouponDiscount,
      totalWalletRedeemed,
      referralOrderCount,
      referralDrivenRevenue,
      referralRoiMultiplier,
      count,
      aov,
    };
  }, [orders]);

  // Revenue Chart Series (Daily / Weekly / Monthly)
  const chartSeries = useMemo(() => {
    const map = new Map<string, { label: string; revenue: number; count: number }>();

    orders.forEach((o) => {
      const d = new Date(o.created_at);
      let key = '';
      let label = '';

      if (chartGrouping === 'daily') {
        key = d.toISOString().slice(0, 10);
        label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      } else if (chartGrouping === 'weekly') {
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(d.getFullYear(), d.getMonth(), diff);
        key = monday.toISOString().slice(0, 10);
        label = `Wk ${monday.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`;
      } else {
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      }

      const prev = map.get(key) ?? { label, revenue: 0, count: 0 };
      prev.revenue += Number(o.total_amount || 0);
      prev.count += 1;
      map.set(key, prev);
    });

    const arr = Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, val]) => val);

    return arr.slice(-14);
  }, [orders, chartGrouping]);

  const maxChartRevenue = useMemo(
    () => Math.max(1, ...chartSeries.map((c) => c.revenue)),
    [chartSeries]
  );

  // Item-Wise Sales Mix
  const itemMix = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();

    orders.forEach((o) => {
      (o.order_items ?? []).forEach((it) => {
        const key = it.item_name.trim();
        const prev = map.get(key) ?? { name: key, qty: 0, revenue: 0 };
        prev.qty += Number(it.quantity || 0);
        prev.revenue += Number(it.total_price || 0);
        map.set(key, prev);
      });
    });

    const list = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
    const totalItemRev = list.reduce((s, r) => s + r.revenue, 0) || 1;
    return list.slice(0, 15).map((row) => ({
      ...row,
      sharePct: (row.revenue / totalItemRev) * 100,
    }));
  }, [orders]);

  // Multi-Branch Consolidated Comparison
  const branchComparison = useMemo(() => {
    const map = new Map<
      string,
      {
        outletId: string;
        outletName: string;
        city: string;
        orders: number;
        revenue: number;
        tax: number;
        walletRedeemed: number;
      }
    >();

    outlets.forEach((out) => {
      map.set(out.id, {
        outletId: out.id,
        outletName: out.name,
        city: out.city ?? '',
        orders: 0,
        revenue: 0,
        tax: 0,
        walletRedeemed: 0,
      });
    });

    orders.forEach((o) => {
      const existing = map.get(o.outlet_id) ?? {
        outletId: o.outlet_id,
        outletName: 'Branch',
        city: '',
        orders: 0,
        revenue: 0,
        tax: 0,
        walletRedeemed: 0,
      };
      existing.orders += 1;
      existing.revenue += Number(o.total_amount || 0);
      existing.tax += Number(o.tax_amount || 0);
      existing.walletRedeemed += Number(o.wallet_discount || 0);
      map.set(o.outlet_id, existing);
    });

    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [orders, outlets]);

  const handleExportCsv = () => {
    const headers = [
      'Order Number',
      'Date',
      'Branch',
      'Order Type',
      'Status',
      'Payment Mode',
      'Subtotal (INR)',
      'Coupon Discount (INR)',
      'Wallet Redeemed (INR)',
      'GST Tax (INR)',
      'Total Amount (INR)',
    ];

    const outletNameMap = new Map(outlets.map((o) => [o.id, o.name]));

    const rows = orders.map((o) => [
      o.order_number || o.id.slice(0, 8),
      new Date(o.created_at).toISOString(),
      `"${(outletNameMap.get(o.outlet_id) ?? 'Outlet').replace(/"/g, '""')}"`,
      o.order_type,
      o.status,
      o.payment_method,
      Number(o.subtotal || 0).toFixed(2),
      Number(o.coupon_discount || 0).toFixed(2),
      Number(o.wallet_discount || 0).toFixed(2),
      Number(o.tax_amount || 0).toFixed(2),
      Number(o.total_amount || 0).toFixed(2),
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `MenuOrbit_Sales_Report_${dateRange}_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Page Header & Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Sales, GST &amp; Enterprise Multi-Branch Reports
          </h1>
          <p className="text-sm text-slate-500">
            Analyze revenue trends, item-wise sales mix, CGST/SGST tax summary, referral wallet ROI, and branch performance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={orders.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5 text-orange-400" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Filters & Enterprise Multi-Branch Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'today', label: 'Today' },
              { id: '7d', label: 'Last 7 Days' },
              { id: '30d', label: 'Last 30 Days' },
              { id: 'month', label: 'This Month' },
              { id: 'all', label: 'All Time' },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setDateRange(r.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                dateRange === r.id
                  ? 'bg-orange-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {canViewMultiBranch ? (
            <button
              type="button"
              onClick={() => setConsolidatedAllBranches((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                consolidatedAllBranches
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              {consolidatedAllBranches
                ? `All Branches Consolidated (${outlets.length})`
                : `Current Branch: ${activeOutlet?.name ?? 'Main'}`}
            </button>
          ) : (
            <div
              title="Upgrade to Enterprise Plan for multi-branch consolidated reports"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-500"
            >
              <Lock className="h-3.5 w-3.5 text-amber-600" />
              Branch: {activeOutlet?.name ?? 'Main'} (Multi-Branch on Enterprise)
            </div>
          )}
        </div>
      </div>

      {/* Top 4 KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Gross Revenue</span>
            <IndianRupee className="h-4 w-4 text-orange-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">
            ₹{kpis.grossRevenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            Net Sales: ₹{kpis.totalSubtotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Completed &amp; Active Orders</span>
            <ShoppingBag className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">{kpis.count}</div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            Avg. Order Value: ₹{kpis.aov.toFixed(0)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>GST Tax Collected</span>
            <Receipt className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-700">
            ₹{kpis.totalTax.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            CGST: ₹{(kpis.totalTax / 2).toFixed(2)} • SGST: ₹{(kpis.totalTax / 2).toFixed(2)}
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-900">
            <span>Referral &amp; Wallet ROI</span>
            <Gift className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-black text-amber-950">
            {kpis.referralRoiMultiplier > 0
              ? `${kpis.referralRoiMultiplier.toFixed(1)}x ROI`
              : `₹${kpis.referralDrivenRevenue.toFixed(0)}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-amber-800">
            ₹{kpis.totalWalletRedeemed.toFixed(0)} redeemed across {kpis.referralOrderCount} order(s)
          </div>
        </div>
      </div>

      {/* Revenue Trend Bar Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-orange-600" />
            <h2 className="text-sm font-extrabold text-slate-900">Revenue Trend</h2>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
            {(
              [
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setChartGrouping(g.id)}
                className={`rounded-lg px-3 py-1 font-bold ${
                  chartGrouping === g.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">
            Calculating revenue analytics...
          </div>
        ) : chartSeries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-xs text-slate-400">
            No orders found in the selected date range.
          </div>
        ) : (
          <div className="flex h-52 items-end gap-2 border-b border-slate-200 pt-6">
            {chartSeries.map((bar) => {
              const heightPct = Math.max(8, Math.round((bar.revenue / maxChartRevenue) * 100));
              return (
                <div
                  key={bar.label}
                  className="group flex flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <div className="text-[10px] font-extrabold text-slate-700">
                    ₹{bar.revenue >= 1000 ? `${(bar.revenue / 1000).toFixed(1)}k` : bar.revenue.toFixed(0)}
                  </div>
                  <div
                    style={{ height: `${heightPct}%` }}
                    title={`${bar.label}: ₹${bar.revenue.toFixed(0)} (${bar.count} orders)`}
                    className="w-full max-w-[44px] rounded-t-lg bg-orange-600 transition-all group-hover:bg-slate-900"
                  />
                  <div className="truncate text-[10px] font-semibold text-slate-500">
                    {bar.label}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Item-Wise Sales Mix & Tax/GST Summary */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7">
          <div className="mb-3 flex items-center gap-2">
            <UtensilsCrossed className="h-4 w-4 text-orange-600" />
            <h2 className="text-sm font-extrabold text-slate-900">
              Top Selling Dishes (Item-Wise Sales Mix)
            </h2>
          </div>

          {itemMix.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No dish sales data for this period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Dish Name</th>
                    <th className="px-3 py-2.5 text-right">Qty Sold</th>
                    <th className="px-3 py-2.5 text-right">Revenue</th>
                    <th className="px-3 py-2.5 text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {itemMix.map((item) => (
                    <tr key={item.name}>
                      <td className="px-3 py-2.5 font-bold text-slate-900">{item.name}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-700">
                        {item.qty}
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-slate-900">
                        ₹{item.revenue.toFixed(0)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-extrabold text-orange-700">
                          {item.sharePct.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* GST & Discount Accounting Card */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-extrabold text-slate-900">
              GST Filing &amp; Promotion Summary
            </h2>
          </div>

          <div className="space-y-2.5 rounded-xl bg-slate-50 p-4 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-600">Taxable Food &amp; Beverage Value</span>
              <span className="font-bold text-slate-900">₹{kpis.totalSubtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Coupon Discounts Issued</span>
              <span className="font-bold text-red-600">
                -₹{kpis.totalCouponDiscount.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Customer Wallet Credits Redeemed</span>
              <span className="font-bold text-amber-700">
                -₹{kpis.totalWalletRedeemed.toFixed(2)}
              </span>
            </div>
            <div className="border-t border-slate-200 pt-2 flex justify-between">
              <span className="text-slate-600">CGST Liability (50%)</span>
              <span className="font-bold text-slate-900">₹{(kpis.totalTax / 2).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">SGST Liability (50%)</span>
              <span className="font-bold text-slate-900">₹{(kpis.totalTax / 2).toFixed(2)}</span>
            </div>
            <div className="border-t border-slate-200 pt-2 flex justify-between text-sm font-black text-slate-900">
              <span>Net Collected Invoice Total</span>
              <span>₹{kpis.grossRevenue.toFixed(2)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Enterprise Multi-Branch Comparison Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-indigo-600" />
            <h2 className="text-sm font-extrabold text-slate-900">
              Enterprise Multi-Branch Comparison ({outlets.length} Outlet{outlets.length === 1 ? '' : 's'})
            </h2>
          </div>
          {!canViewMultiBranch && (
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-bold text-indigo-700">
              Enterprise Plan Feature
            </span>
          )}
        </div>

        {!canViewMultiBranch ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            Upgrade to the <strong>Enterprise Plan</strong> to compare live sales, GST, and referral ROI across all restaurant branches in one consolidated dashboard.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Branch / Outlet</th>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3 text-right">Orders</th>
                  <th className="px-4 py-3 text-right">Avg. Order Value</th>
                  <th className="px-4 py-3 text-right">GST Collected</th>
                  <th className="px-4 py-3 text-right">Gross Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branchComparison.map((br) => (
                  <tr key={br.outletId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-extrabold text-slate-900">{br.outletName}</td>
                    <td className="px-4 py-3 text-slate-500">{br.city || '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold">{br.orders}</td>
                    <td className="px-4 py-3 text-right text-slate-600">
                      ₹{br.orders > 0 ? (br.revenue / br.orders).toFixed(0) : '0'}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700 font-semibold">
                      ₹{br.tax.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-black text-slate-900">
                      ₹{br.revenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};