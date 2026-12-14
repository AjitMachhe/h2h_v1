import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Search,
  Copy,
  Check,
  Share2,
  Wallet,
  X,
  PlusCircle,
  MinusCircle,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';

interface CustomerRecord {
  id: string;
  organization_id: string;
  full_name: string | null;
  phone: string;
  email: string | null;
  referral_code: string;
  referred_by_customer_id: string | null;
  wallet_balance: number;
  total_earned_wallet: number;
  total_orders: number;
  total_spent: number;
  created_at: string;
}

interface WalletTransactionRecord {
  id: string;
  organization_id: string;
  customer_id: string;
  order_id: string | null;
  type: 'credit' | 'debit';
  amount: number;
  reason: string;
  created_at: string;
}

function maskPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 6) return raw;
  return `${digits.slice(0, 2)}XXXX${digits.slice(-4)}`;
}

export const CustomersCrmPage: React.FC = () => {
  const { activeOrg, activeOutlet } = useTenant();

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Customer Detail & Wallet Drawer
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);

  // Manual +/- Wallet Adjustment Form
  const [adjustType, setAdjustType] = useState<'credit' | 'debit'>('credit');
  const [adjustAmount, setAdjustAmount] = useState<string>('50');
  const [adjustReason, setAdjustReason] = useState<string>('Manual goodwill bonus');
  const [adjusting, setAdjusting] = useState(false);
  const [drawerFeedback, setDrawerFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadCustomers = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .eq('organization_id', activeOrg.id)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setCustomers(data as CustomerRecord[]);
    }
    setLoading(false);
  }, [activeOrg?.id]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const openCustomerDrawer = async (customer: CustomerRecord) => {
    setSelectedCustomer(customer);
    setDrawerFeedback(null);
    setLoadingTx(true);

    const { data, error } = await supabase
      .from('wallet_transactions')
      .select('*')
      .eq('customer_id', customer.id)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setTransactions(data as WalletTransactionRecord[]);
    } else {
      setTransactions([]);
    }
    setLoadingTx(false);
  };

  const handleAdjustWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !selectedCustomer) return;

    const numericAmt = Math.max(0, Number(adjustAmount) || 0);
    if (numericAmt <= 0) {
      setDrawerFeedback({ type: 'error', text: 'Enter an amount greater than ₹0.' });
      return;
    }

    const currentBalance = Number(selectedCustomer.wallet_balance) || 0;
    const currentEarned = Number(selectedCustomer.total_earned_wallet) || 0;

    if (adjustType === 'debit' && numericAmt > currentBalance) {
      setDrawerFeedback({
        type: 'error',
        text: `Cannot debit ₹${numericAmt} — customer balance is ₹${currentBalance.toFixed(2)}.`,
      });
      return;
    }

    setAdjusting(true);
    setDrawerFeedback(null);

    const nextBalance =
      adjustType === 'credit' ? currentBalance + numericAmt : currentBalance - numericAmt;
    const nextEarned =
      adjustType === 'credit' ? currentEarned + numericAmt : currentEarned;

    const { error: txError } = await supabase.from('wallet_transactions').insert({
      organization_id: activeOrg.id,
      customer_id: selectedCustomer.id,
      type: adjustType,
      amount: numericAmt,
      reason: adjustReason.trim() || `Manual ${adjustType} by admin`,
    });

    if (txError) {
      setDrawerFeedback({ type: 'error', text: txError.message });
      setAdjusting(false);
      return;
    }

    const { error: custError } = await supabase
      .from('customers')
      .update({
        wallet_balance: nextBalance,
        total_earned_wallet: nextEarned,
      })
      .eq('id', selectedCustomer.id);

    if (custError) {
      setDrawerFeedback({ type: 'error', text: custError.message });
      setAdjusting(false);
      return;
    }

    const updatedCustomer: CustomerRecord = {
      ...selectedCustomer,
      wallet_balance: nextBalance,
      total_earned_wallet: nextEarned,
    };

    setSelectedCustomer(updatedCustomer);
    setCustomers((prev) =>
      prev.map((c) => (c.id === updatedCustomer.id ? updatedCustomer : c))
    );
    await openCustomerDrawer(updatedCustomer);

    setDrawerFeedback({
      type: 'success',
      text: `${adjustType === 'credit' ? 'Credited' : 'Debited'} ₹${numericAmt} successfully.`,
    });
    setAdjusting(false);
  };

  // Map referral counts & referrer names
  const referralStats = useMemo(() => {
    const countMap = new Map<string, number>();
    const nameMap = new Map<string, string>();

    customers.forEach((c) => {
      nameMap.set(c.id, c.full_name || maskPhone(c.phone));
      if (c.referred_by_customer_id) {
        countMap.set(
          c.referred_by_customer_id,
          (countMap.get(c.referred_by_customer_id) ?? 0) + 1
        );
      }
    });

    return { countMap, nameMap };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    if (!searchQuery.trim()) return customers;
    const q = searchQuery.toLowerCase();
    return customers.filter(
      (c) =>
        (c.full_name ?? '').toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.referral_code.toLowerCase().includes(q)
    );
  }, [customers, searchQuery]);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
  const outletSlug = activeOutlet?.slug ?? activeOrg?.slug ?? 'store';

  const getReferralUrl = (refCode: string) => `${originUrl}/r/${outletSlug}?ref=${refCode}`;

  const handleCopyRefLink = async (customer: CustomerRecord) => {
    const url = getReferralUrl(customer.referral_code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(customer.id);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleWhatsAppShare = (customer: CustomerRecord) => {
    const url = getReferralUrl(customer.referral_code);
    const brand = activeOrg?.brand_name ?? 'our restaurant';
    const text = encodeURIComponent(
      `Order directly from ${brand} using my VIP link & get exclusive rewards! 🍽️👉 ${url}`
    );
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Customer CRM &amp; Affiliate Wallet Directory
          </h1>
          <p className="text-sm text-slate-500">
            Brand-isolated customer database, referral tree, and wallet ledger for{' '}
            <strong>{activeOrg?.brand_name}</strong>.
          </p>
        </div>

        <div className="relative min-w-[260px]">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, phone, or ref code..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-4 text-sm focus:border-orange-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="text-xs font-semibold uppercase text-slate-500">Total Brand Customers</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">{customers.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Active Wallet Liability
          </div>
          <div className="mt-1 text-2xl font-extrabold text-orange-600">
            ₹
            {customers
              .reduce((sum, c) => sum + Number(c.wallet_balance || 0), 0)
              .toLocaleString('en-IN')}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Total Referral Credits Issued
          </div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600">
            ₹
            {customers
              .reduce((sum, c) => sum + Number(c.total_earned_wallet || 0), 0)
              .toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* Customers Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
              <th className="px-4 py-3.5">Customer &amp; Masked Phone</th>
              <th className="px-4 py-3.5">Orders / Spent</th>
              <th className="px-4 py-3.5">Referred By</th>
              <th className="px-4 py-3.5">Referrals</th>
              <th className="px-4 py-3.5">Wallet Balance / Earned</th>
              <th className="px-4 py-3.5">Referral Link</th>
              <th className="px-4 py-3.5 text-right">Ledger</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                  Loading customer directory...
                </td>
              </tr>
            ) : filteredCustomers.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                  <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                  No customers recorded yet. Customers are automatically added when orders are placed via POS or your storefront.
                </td>
              </tr>
            ) : (
              filteredCustomers.map((cust) => {
                const refCount = referralStats.countMap.get(cust.id) ?? 0;
                const referredByLabel = cust.referred_by_customer_id
                  ? (referralStats.nameMap.get(cust.referred_by_customer_id) ?? 'Member')
                  : 'Direct';

                return (
                  <tr key={cust.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-slate-900">
                        {cust.full_name || 'Guest Customer'}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {maskPhone(cust.phone)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-bold text-slate-900">
                        {cust.total_orders} order(s)
                      </div>
                      <div className="text-xs text-slate-500">
                        ₹{Number(cust.total_spent).toLocaleString('en-IN')}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-xs text-slate-600">{referredByLabel}</td>

                    <td className="px-4 py-3.5">
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700">
                        {refCount} friend(s)
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-extrabold text-orange-600">
                        ₹{Number(cust.wallet_balance).toFixed(2)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Earned: ₹{Number(cust.total_earned_wallet).toFixed(2)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                          {cust.referral_code}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyRefLink(cust)}
                          title="Copy Referral Link"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          {copiedId === cust.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWhatsAppShare(cust)}
                          title="Share via WhatsApp"
                          className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openCustomerDrawer(cust)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <Wallet className="h-3.5 w-3.5 text-orange-400" />
                        Wallet &amp; Ledger
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ===================================================================== */}
      {/* CUSTOMER WALLET LEDGER & MANUAL ADJUSTMENT DRAWER                     */}
      {/* ===================================================================== */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-2xs">
          <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {selectedCustomer.full_name || 'Guest Customer'}
                </h3>
                <p className="font-mono text-xs text-slate-500">
                  {maskPhone(selectedCustomer.phone)} • Ref: {selectedCustomer.referral_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-6">
              {/* Wallet Balance Banner */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-900 p-4 text-white">
                <div>
                  <div className="text-[11px] uppercase text-slate-400">Available Wallet</div>
                  <div className="mt-1 text-2xl font-extrabold text-orange-400">
                    ₹{Number(selectedCustomer.wallet_balance).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase text-slate-400">Lifetime Earned</div>
                  <div className="mt-1 text-2xl font-extrabold text-emerald-400">
                    ₹{Number(selectedCustomer.total_earned_wallet).toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Manual +/- Adjust Wallet Balance Form */}
              <form
                onSubmit={handleAdjustWallet}
                className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="text-xs font-bold uppercase text-slate-700">
                  Manual Wallet Adjustment
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustType('credit')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${
                      adjustType === 'credit'
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    + Add Credit
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustType('debit')}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${
                      adjustType === 'debit'
                        ? 'border-red-600 bg-red-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <MinusCircle className="h-3.5 w-3.5" />
                    - Deduct Balance
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Amount (₹)
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      step="0.5"
                      value={adjustAmount}
                      onChange={(e) => setAdjustAmount(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Reason / Note
                    </label>
                    <input
                      type="text"
                      required
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="e.g., Referral bonus or order refund"
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {drawerFeedback && (
                  <div
                    className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                      drawerFeedback.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {drawerFeedback.type === 'success' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {drawerFeedback.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={adjusting}
                  className="w-full rounded-xl bg-orange-600 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                >
                  {adjusting ? 'Updating Balance...' : 'Apply Wallet Adjustment'}
                </button>
              </form>

              {/* Wallet Transactions Ledger */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Wallet Transactions Ledger ({transactions.length})
                </h4>

                {loadingTx ? (
                  <p className="mt-3 text-xs text-slate-500">Loading ledger...</p>
                ) : transactions.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                    No wallet transactions recorded for this customer yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
                      >
                        <div className="flex items-start gap-2.5">
                          <div
                            className={`mt-0.5 rounded-lg p-1.5 ${
                              tx.type === 'credit'
                                ? 'bg-emerald-50 text-emerald-600'
                                : 'bg-red-50 text-red-600'
                            }`}
                          >
                            {tx.type === 'credit' ? (
                              <ArrowDownLeft className="h-4 w-4" />
                            ) : (
                              <ArrowUpRight className="h-4 w-4" />
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900">{tx.reason}</div>
                            <div className="text-[11px] text-slate-400">
                              {new Date(tx.created_at).toLocaleString('en-IN')}
                            </div>
                          </div>
                        </div>
                        <div
                          className={`font-extrabold ${
                            tx.type === 'credit' ? 'text-emerald-600' : 'text-red-600'
                          }`}
                        >
                          {tx.type === 'credit' ? '+' : '-'}₹{Number(tx.amount).toFixed(2)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};