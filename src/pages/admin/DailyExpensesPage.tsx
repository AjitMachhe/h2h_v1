import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Receipt, IndianRupee, Download } from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';

interface ExpenseRow {
  id: string;
  expense_date: string;
  category: string;
  description: string | null;
  amount: number;
  payment_mode: 'cash' | 'upi' | 'card' | 'bank';
  paid_to: string | null;
  created_at: string;
}

const EXPENSE_CATEGORIES = [
  'Vegetables & Dairy',
  'Meat & Seafood',
  'Groceries & Spices',
  'Gas & Fuel',
  'Packaging Material',
  'Staff Tea / Meals',
  'Maintenance & Repairs',
  'Electricity & Utility',
  'Miscellaneous',
];

export const DailyExpensesPage: React.FC = () => {
  const { activeOrg, activeOutlet } = useTenant();
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [expenseDate, setExpenseDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'upi' | 'card' | 'bank'>('cash');
  const [paidTo, setPaidTo] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadExpenses = useCallback(async () => {
    if (!activeOutlet?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const start = `${selectedMonth}-01`;
    const nextMonth = new Date(`${selectedMonth}-01T00:00:00`);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const end = nextMonth.toISOString().slice(0, 10);

    const { data, error } = await supabase
      .from('daily_expenses')
      .select('*')
      .eq('outlet_id', activeOutlet.id)
      .gte('expense_date', start)
      .lt('expense_date', end)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (!error && data) {
      setExpenses(data as ExpenseRow[]);
    }
    setLoading(false);
  }, [activeOutlet?.id, selectedMonth]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !activeOutlet || Number(amount) <= 0) return;
    setErrorMsg(null);

    const { error } = await supabase.from('daily_expenses').insert({
      organization_id: activeOrg.id,
      outlet_id: activeOutlet.id,
      expense_date: expenseDate,
      category,
      amount: Number(amount),
      payment_mode: paymentMode,
      paid_to: paidTo.trim() || null,
      description: description.trim() || null,
    });

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setAmount('');
    setPaidTo('');
    setDescription('');
    await loadExpenses();
  };

  const handleDelete = async (id: string) => {
    await supabase.from('daily_expenses').delete().eq('id', id);
    await loadExpenses();
  };

  const totals = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    let monthTotal = 0;
    let todayTotal = 0;
    let cashTotal = 0;

    expenses.forEach((e) => {
      const amt = Number(e.amount || 0);
      monthTotal += amt;
      if (e.expense_date === todayStr) todayTotal += amt;
      if (e.payment_mode === 'cash') cashTotal += amt;
    });

    return { monthTotal, todayTotal, cashTotal };
  }, [expenses]);

  const handleExportCsv = () => {
    const headers = ['Date', 'Category', 'Paid To', 'Payment Mode', 'Description', 'Amount (INR)'];
    const rows = expenses.map((e) => [
      e.expense_date,
      `"${e.category}"`,
      `"${(e.paid_to ?? '').replace(/"/g, '""')}"`,
      e.payment_mode,
      `"${(e.description ?? '').replace(/"/g, '""')}"`,
      Number(e.amount || 0).toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Galla_Expenses_${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daily Galla Expenses</h1>
          <p className="text-sm text-slate-500">
            Log cash-drawer payouts, vegetable/dairy purchases, gas cylinders, and petty cash expenses.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
          />
          <button
            type="button"
            disabled={expenses.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="text-xs font-semibold text-slate-500">Today&apos;s Expenses</div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            ₹{totals.todayTotal.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-orange-800">
            <span>Cash Galla Payouts ({selectedMonth})</span>
            <IndianRupee className="h-4 w-4 text-orange-600" />
          </div>
          <div className="mt-1 text-2xl font-black text-orange-900">
            ₹{totals.cashTotal.toLocaleString('en-IN')}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Monthly Expenses</span>
            <Receipt className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            ₹{totals.monthTotal.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Add Expense Form */}
      <form
        onSubmit={handleAddExpense}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
      >
        <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
          Log New Expense Entry
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <input
            type="date"
            required
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="number"
            required
            min="1"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount ₹ *"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
          />
          <select
            value={paymentMode}
            onChange={(e) =>
              setPaymentMode(e.target.value as 'cash' | 'upi' | 'card' | 'bank')
            }
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
          >
            <option value="cash">Cash (Galla)</option>
            <option value="upi">UPI</option>
            <option value="card">Card</option>
            <option value="bank">Bank Transfer</option>
          </select>
          <input
            type="text"
            value={paidTo}
            onChange={(e) => setPaidTo(e.target.value)}
            placeholder="Vendor / Paid To"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-orange-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Expense
          </button>
        </div>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional note (e.g., 2x Commercial LPG cylinders, fresh paneer 5kg)"
          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
        />
        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {errorMsg}
          </div>
        )}
      </form>

      {/* Expense Ledger Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Vendor / Note</th>
              <th className="px-4 py-3">Mode</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-400">
                  Loading expenses...
                </td>
              </tr>
            ) : expenses.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-slate-400">
                  No expenses logged for {selectedMonth}.
                </td>
              </tr>
            ) : (
              expenses.map((ex) => (
                <tr key={ex.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-700">{ex.expense_date}</td>
                  <td className="px-4 py-3 font-bold text-slate-900">{ex.category}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {ex.paid_to ? <span className="font-semibold">{ex.paid_to} — </span> : null}
                    {ex.description || '—'}
                  </td>
                  <td className="px-4 py-3 uppercase text-[10px] font-extrabold text-slate-500">
                    {ex.payment_mode}
                  </td>
                  <td className="px-4 py-3 text-right font-black text-slate-900">
                    ₹{Number(ex.amount).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(ex.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};