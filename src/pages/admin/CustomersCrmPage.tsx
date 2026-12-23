import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  Search,
  Phone,
  MessageCircle,
  Edit3,
  Trash2,
  Ban,
  CheckCircle2,
  AlertCircle,
  X,
  Wallet,
  Calendar,
  RefreshCw,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';

interface CustomerRecord {
  id: string;
  organization_id: string;
  full_name: string | null;
  phone: string;
  email?: string | null;
  referral_code?: string | null;
  wallet_balance?: number | null;
  total_earned_wallet?: number | null;
  total_orders?: number | null;
  date_of_birth?: string | null;
  anniversary_date?: string | null;
  is_suspended?: boolean | null;
  suspension_reason?: string | null;
  created_at: string;
}

type StatusFilter = 'all' | 'active' | 'suspended';

export const CustomersCrmPage: React.FC = () => {
  const { activeOrg } = useTenant();

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Edit Modal State
  const [editingCustomer, setEditingCustomer] = useState<CustomerRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWallet, setEditWallet] = useState<string>('0');
  const [editDob, setEditDob] = useState('');
  const [editAnniversary, setEditAnniversary] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Suspend Modal State
  const [suspendingCustomer, setSuspendingCustomer] = useState<CustomerRecord | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [savingSuspend, setSavingSuspend] = useState(false);

  // Delete State
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchCustomers = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    setFeedback(null);

    const { data, error } = await supabase
      .from('customers')
      .select('*')
      .eq('organization_id', activeOrg.id)
      .order('created_at', { ascending: false });

    if (error) {
      setFeedback({ type: 'error', text: `Failed to load customers: ${error.message}` });
      setLoading(false);
      return;
    }

    setCustomers((data as CustomerRecord[]) ?? []);
    setLoading(false);
  }, [activeOrg?.id]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (statusFilter === 'active' && c.is_suspended) return false;
      if (statusFilter === 'suspended' && !c.is_suspended) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        (c.full_name ?? '').toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q) ||
        (c.referral_code ?? '').toLowerCase().includes(q)
      );
    });
  }, [customers, statusFilter, searchQuery]);

  const openEditModal = (c: CustomerRecord) => {
    setEditingCustomer(c);
    setEditName(c.full_name ?? '');
    setEditPhone(c.phone ?? '');
    setEditWallet(String(Number(c.wallet_balance ?? 0)));
    setEditDob(c.date_of_birth ?? '');
    setEditAnniversary(c.anniversary_date ?? '');
    setFeedback(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;

    const cleanPhone = editPhone.replace(/\D/g, '').slice(-10);
    if (cleanPhone.length !== 10) {
      setFeedback({ type: 'error', text: 'Please enter a valid 10-digit mobile number.' });
      return;
    }

    setSavingEdit(true);
    setFeedback(null);

    const { error } = await supabase
      .from('customers')
      .update({
        full_name: editName.trim() || null,
        phone: cleanPhone,
        wallet_balance: Math.max(0, Number(editWallet) || 0),
        date_of_birth: editDob || null,
        anniversary_date: editAnniversary || null,
      })
      .eq('id', editingCustomer.id);

    setSavingEdit(false);

    if (error) {
      setFeedback({ type: 'error', text: `Update failed: ${error.message}` });
      return;
    }

    setEditingCustomer(null);
    setFeedback({ type: 'success', text: 'Customer details updated.' });
    await fetchCustomers();
  };

  const openSuspendModal = (c: CustomerRecord) => {
    setSuspendingCustomer(c);
    setSuspendReason(c.suspension_reason ?? '');
    setFeedback(null);
  };

  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendingCustomer) return;

    setSavingSuspend(true);
    setFeedback(null);

    const nextSuspended = !suspendingCustomer.is_suspended;

    const { error } = await supabase
      .from('customers')
      .update({
        is_suspended: nextSuspended,
        suspension_reason: nextSuspended ? suspendReason.trim() || null : null,
      })
      .eq('id', suspendingCustomer.id);

    setSavingSuspend(false);

    if (error) {
      setFeedback({ type: 'error', text: `Action failed: ${error.message}` });
      return;
    }

    setSuspendingCustomer(null);
    setSuspendReason('');
    setFeedback({
      type: 'success',
      text: nextSuspended
        ? 'Customer suspended successfully.'
        : 'Customer access restored (revoked suspension).',
    });
    await fetchCustomers();
  };

  const handleDeleteCustomer = async (c: CustomerRecord) => {
    const confirmed = window.confirm(
      `Permanently delete customer "${c.full_name || c.phone}" (+91 ${c.phone})? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingId(c.id);
    setFeedback(null);

    const { error } = await supabase.from('customers').delete().eq('id', c.id);

    setDeletingId(null);

    if (error) {
      setFeedback({ type: 'error', text: `Delete failed: ${error.message}` });
      return;
    }

    setFeedback({ type: 'success', text: `Deleted customer ${c.full_name || c.phone}.` });
    setCustomers((prev) => prev.filter((item) => item.id !== c.id));
  };

  const totalSuspended = customers.filter((c) => c.is_suspended).length;
  const totalWalletBalance = customers.reduce(
    (sum, c) => sum + Number(c.wallet_balance ?? 0),
    0
  );

  if (!activeOrg) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        No active organization selected.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Customers CRM
          </h1>
          <p className="text-xs text-slate-500">
            View customer numbers, manage wallets, edit profiles, suspend, or delete records for{' '}
            <strong>{activeOrg.brand_name}</strong>.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchCustomers}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Minimalist Summary Row */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Total Customers</div>
          <div className="mt-1 text-xl font-bold text-slate-900">{customers.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Total Wallet Liability</div>
          <div className="mt-1 text-xl font-bold text-emerald-600">
            ₹{totalWalletBalance.toFixed(0)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] font-medium text-slate-500">Suspended</div>
          <div className="mt-1 text-xl font-bold text-red-600">{totalSuspended}</div>
        </div>
      </div>

      {/* Search & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, mobile number, or referral code..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-4 text-xs focus:border-orange-500 focus:outline-none"
          />
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
          {(['all', 'active', 'suspended'] as StatusFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                statusFilter === f
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Customer Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading customers...</div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-xs font-semibold text-slate-600">No customers found.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Mobile Number</th>
                  <th className="px-4 py-3">Wallet</th>
                  <th className="px-4 py-3">Orders</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCustomers.map((c) => {
                  const cleanDigits = (c.phone || '').replace(/\D/g, '').slice(-10);
                  const waHref = `https://wa.me/91${cleanDigits}`;

                  return (
                    <tr
                      key={c.id}
                      className={`transition hover:bg-slate-50/70 ${
                        c.is_suspended ? 'bg-red-50/30' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {c.full_name || 'Guest Customer'}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                          {c.referral_code && <span>Ref: {c.referral_code}</span>}
                          {(c.date_of_birth || c.anniversary_date) && (
                            <span className="inline-flex items-center gap-0.5 text-amber-600">
                              <Calendar className="h-3 w-3" />
                              Dates saved
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 font-mono font-semibold text-slate-800">
                          <span>+91 {c.phone}</span>
                          <a
                            href={`tel:+91${cleanDigits}`}
                            title="Call customer"
                            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Phone className="h-3 w-3" />
                          </a>
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noreferrer"
                            title="Chat on WhatsApp"
                            className="rounded-md p-1 text-emerald-600 hover:bg-emerald-50"
                          >
                            <MessageCircle className="h-3 w-3" />
                          </a>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                          <Wallet className="h-3 w-3" />₹{Number(c.wallet_balance ?? 0).toFixed(0)}
                        </span>
                      </td>

                      <td className="px-4 py-3 font-semibold text-slate-700">
                        {c.total_orders ?? 0}
                      </td>

                      <td className="px-4 py-3">
                        {c.is_suspended ? (
                          <div>
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                              <Ban className="h-3 w-3" />
                              Suspended
                            </span>
                            {c.suspension_reason && (
                              <div className="mt-0.5 max-w-[140px] truncate text-[10px] text-red-600">
                                {c.suspension_reason}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            Active
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            title="Edit customer"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => openSuspendModal(c)}
                            title={c.is_suspended ? 'Revoke suspension' : 'Suspend customer'}
                            className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                              c.is_suspended
                                ? 'text-emerald-700 hover:bg-emerald-50'
                                : 'text-amber-700 hover:bg-amber-50'
                            }`}
                          >
                            {c.is_suspended ? 'Revoke' : 'Suspend'}
                          </button>

                          <button
                            type="button"
                            disabled={deletingId === c.id}
                            onClick={() => handleDeleteCustomer(c)}
                            title="Delete customer"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Customer Modal */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Edit Customer</h3>
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-600">Full Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600">10-Digit Phone *</label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={editPhone}
                    onChange={(e) =>
                      setEditPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600">Wallet Balance (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={editWallet}
                    onChange={(e) => setEditWallet(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600">Birthday</label>
                  <input
                    type="date"
                    value={editDob}
                    onChange={(e) => setEditDob(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600">Anniversary</label>
                  <input
                    type="date"
                    value={editAnniversary}
                    onChange={(e) => setEditAnniversary(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Suspend / Revoke Confirmation Modal */}
      {suspendingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {suspendingCustomer.is_suspended
                  ? 'Revoke Suspension'
                  : 'Suspend Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setSuspendingCustomer(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSuspend} className="mt-4 space-y-3.5 text-xs">
              <p className="text-slate-600">
                {suspendingCustomer.is_suspended ? (
                  <>
                    Restore access for{' '}
                    <strong>
                      {suspendingCustomer.full_name || suspendingCustomer.phone}
                    </strong>{' '}
                    (+91 {suspendingCustomer.phone})?
                  </>
                ) : (
                  <>
                    Suspend{' '}
                    <strong>
                      {suspendingCustomer.full_name || suspendingCustomer.phone}
                    </strong>{' '}
                    (+91 {suspendingCustomer.phone})? You can revoke this anytime.
                  </>
                )}
              </p>

              {!suspendingCustomer.is_suspended && (
                <div>
                  <label className="block font-medium text-slate-600">
                    Reason (optional)
                  </label>
                  <input
                    type="text"
                    value={suspendReason}
                    onChange={(e) => setSuspendReason(e.target.value)}
                    placeholder="e.g., Repeated fake orders / abusive behavior"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSuspendingCustomer(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSuspend}
                  className={`rounded-xl px-4 py-2 font-semibold text-white disabled:opacity-60 ${
                    suspendingCustomer.is_suspended
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {savingSuspend
                    ? 'Saving...'
                    : suspendingCustomer.is_suspended
                      ? 'Yes, Revoke Suspension'
                      : 'Confirm Suspend'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};



// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import {
//   Users,
//   Search,
//   Copy,
//   Check,
//   Share2,
//   Wallet,
//   X,
//   PlusCircle,
//   MinusCircle,
//   ArrowUpRight,
//   ArrowDownLeft,
//   CheckCircle2,
//   AlertCircle,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';

// interface CustomerRecord {
//   id: string;
//   organization_id: string;
//   full_name: string | null;
//   phone: string;
//   email: string | null;
//   referral_code: string;
//   referred_by_customer_id: string | null;
//   wallet_balance: number;
//   total_earned_wallet: number;
//   total_orders: number;
//   total_spent: number;
//   created_at: string;
// }

// interface WalletTransactionRecord {
//   id: string;
//   organization_id: string;
//   customer_id: string;
//   order_id: string | null;
//   type: 'credit' | 'debit';
//   amount: number;
//   reason: string;
//   created_at: string;
// }

// function maskPhone(raw: string): string {
//   const digits = raw.replace(/\D/g, '');
//   if (digits.length < 6) return raw;
//   return `${digits.slice(0, 2)}XXXX${digits.slice(-4)}`;
// }

// export const CustomersCrmPage: React.FC = () => {
//   const { activeOrg, activeOutlet } = useTenant();

//   const [customers, setCustomers] = useState<CustomerRecord[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [searchQuery, setSearchQuery] = useState('');
//   const [copiedId, setCopiedId] = useState<string | null>(null);

//   // Customer Detail & Wallet Drawer
//   const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
//   const [transactions, setTransactions] = useState<WalletTransactionRecord[]>([]);
//   const [loadingTx, setLoadingTx] = useState(false);

//   // Manual +/- Wallet Adjustment Form
//   const [adjustType, setAdjustType] = useState<'credit' | 'debit'>('credit');
//   const [adjustAmount, setAdjustAmount] = useState<string>('50');
//   const [adjustReason, setAdjustReason] = useState<string>('Manual goodwill bonus');
//   const [adjusting, setAdjusting] = useState(false);
//   const [drawerFeedback, setDrawerFeedback] = useState<{
//     type: 'success' | 'error';
//     text: string;
//   } | null>(null);

//   const loadCustomers = useCallback(async () => {
//     if (!activeOrg?.id) return;
//     setLoading(true);
//     const { data, error } = await supabase
//       .from('customers')
//       .select('*')
//       .eq('organization_id', activeOrg.id)
//       .order('created_at', { ascending: false });

//     if (!error && data) {
//       setCustomers(data as CustomerRecord[]);
//     }
//     setLoading(false);
//   }, [activeOrg?.id]);

//   useEffect(() => {
//     loadCustomers();
//   }, [loadCustomers]);

//   const openCustomerDrawer = async (customer: CustomerRecord) => {
//     setSelectedCustomer(customer);
//     setDrawerFeedback(null);
//     setLoadingTx(true);

//     const { data, error } = await supabase
//       .from('wallet_transactions')
//       .select('*')
//       .eq('customer_id', customer.id)
//       .order('created_at', { ascending: false });

//     if (!error && data) {
//       setTransactions(data as WalletTransactionRecord[]);
//     } else {
//       setTransactions([]);
//     }
//     setLoadingTx(false);
//   };

//   const handleAdjustWallet = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!activeOrg || !selectedCustomer) return;

//     const numericAmt = Math.max(0, Number(adjustAmount) || 0);
//     if (numericAmt <= 0) {
//       setDrawerFeedback({ type: 'error', text: 'Enter an amount greater than ₹0.' });
//       return;
//     }

//     const currentBalance = Number(selectedCustomer.wallet_balance) || 0;
//     const currentEarned = Number(selectedCustomer.total_earned_wallet) || 0;

//     if (adjustType === 'debit' && numericAmt > currentBalance) {
//       setDrawerFeedback({
//         type: 'error',
//         text: `Cannot debit ₹${numericAmt} — customer balance is ₹${currentBalance.toFixed(2)}.`,
//       });
//       return;
//     }

//     setAdjusting(true);
//     setDrawerFeedback(null);

//     const nextBalance =
//       adjustType === 'credit' ? currentBalance + numericAmt : currentBalance - numericAmt;
//     const nextEarned =
//       adjustType === 'credit' ? currentEarned + numericAmt : currentEarned;

//     const { error: txError } = await supabase.from('wallet_transactions').insert({
//       organization_id: activeOrg.id,
//       customer_id: selectedCustomer.id,
//       type: adjustType,
//       amount: numericAmt,
//       reason: adjustReason.trim() || `Manual ${adjustType} by admin`,
//     });

//     if (txError) {
//       setDrawerFeedback({ type: 'error', text: txError.message });
//       setAdjusting(false);
//       return;
//     }

//     const { error: custError } = await supabase
//       .from('customers')
//       .update({
//         wallet_balance: nextBalance,
//         total_earned_wallet: nextEarned,
//       })
//       .eq('id', selectedCustomer.id);

//     if (custError) {
//       setDrawerFeedback({ type: 'error', text: custError.message });
//       setAdjusting(false);
//       return;
//     }

//     const updatedCustomer: CustomerRecord = {
//       ...selectedCustomer,
//       wallet_balance: nextBalance,
//       total_earned_wallet: nextEarned,
//     };

//     setSelectedCustomer(updatedCustomer);
//     setCustomers((prev) =>
//       prev.map((c) => (c.id === updatedCustomer.id ? updatedCustomer : c))
//     );
//     await openCustomerDrawer(updatedCustomer);

//     setDrawerFeedback({
//       type: 'success',
//       text: `${adjustType === 'credit' ? 'Credited' : 'Debited'} ₹${numericAmt} successfully.`,
//     });
//     setAdjusting(false);
//   };

//   // Map referral counts & referrer names
//   const referralStats = useMemo(() => {
//     const countMap = new Map<string, number>();
//     const nameMap = new Map<string, string>();

//     customers.forEach((c) => {
//       nameMap.set(c.id, c.full_name || maskPhone(c.phone));
//       if (c.referred_by_customer_id) {
//         countMap.set(
//           c.referred_by_customer_id,
//           (countMap.get(c.referred_by_customer_id) ?? 0) + 1
//         );
//       }
//     });

//     return { countMap, nameMap };
//   }, [customers]);

//   const filteredCustomers = useMemo(() => {
//     if (!searchQuery.trim()) return customers;
//     const q = searchQuery.toLowerCase();
//     return customers.filter(
//       (c) =>
//         (c.full_name ?? '').toLowerCase().includes(q) ||
//         c.phone.toLowerCase().includes(q) ||
//         c.referral_code.toLowerCase().includes(q)
//     );
//   }, [customers, searchQuery]);

//   const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
//   const outletSlug = activeOutlet?.slug ?? activeOrg?.slug ?? 'store';

//   const getReferralUrl = (refCode: string) => `${originUrl}/r/${outletSlug}?ref=${refCode}`;

//   const handleCopyRefLink = async (customer: CustomerRecord) => {
//     const url = getReferralUrl(customer.referral_code);
//     try {
//       await navigator.clipboard.writeText(url);
//       setCopiedId(customer.id);
//       setTimeout(() => setCopiedId(null), 2200);
//     } catch {
//       // Clipboard fallback ignored
//     }
//   };

//   const handleWhatsAppShare = (customer: CustomerRecord) => {
//     const url = getReferralUrl(customer.referral_code);
//     const brand = activeOrg?.brand_name ?? 'our restaurant';
//     const text = encodeURIComponent(
//       `Order directly from ${brand} using my VIP link & get exclusive rewards! 🍽️👉 ${url}`
//     );
//     window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
//   };

//   return (
//     <div className="space-y-6">
//       <div className="flex flex-wrap items-center justify-between gap-4">
//         <div>
//           <h1 className="text-2xl font-bold text-slate-900">
//             Customer CRM &amp; Affiliate Wallet Directory
//           </h1>
//           <p className="text-sm text-slate-500">
//             Brand-isolated customer database, referral tree, and wallet ledger for{' '}
//             <strong>{activeOrg?.brand_name}</strong>.
//           </p>
//         </div>

//         <div className="relative min-w-[260px]">
//           <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
//           <input
//             type="text"
//             value={searchQuery}
//             onChange={(e) => setSearchQuery(e.target.value)}
//             placeholder="Search name, phone, or ref code..."
//             className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-4 text-sm focus:border-orange-500 focus:outline-none"
//           />
//         </div>
//       </div>

//       {/* Summary Strip */}
//       <div className="grid gap-4 sm:grid-cols-3">
//         <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//           <div className="text-xs font-semibold uppercase text-slate-500">Total Brand Customers</div>
//           <div className="mt-1 text-2xl font-extrabold text-slate-900">{customers.length}</div>
//         </div>
//         <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//           <div className="text-xs font-semibold uppercase text-slate-500">
//             Active Wallet Liability
//           </div>
//           <div className="mt-1 text-2xl font-extrabold text-orange-600">
//             ₹
//             {customers
//               .reduce((sum, c) => sum + Number(c.wallet_balance || 0), 0)
//               .toLocaleString('en-IN')}
//           </div>
//         </div>
//         <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//           <div className="text-xs font-semibold uppercase text-slate-500">
//             Total Referral Credits Issued
//           </div>
//           <div className="mt-1 text-2xl font-extrabold text-emerald-600">
//             ₹
//             {customers
//               .reduce((sum, c) => sum + Number(c.total_earned_wallet || 0), 0)
//               .toLocaleString('en-IN')}
//           </div>
//         </div>
//       </div>

//       {/* Customers Table */}
//       <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
//         <table className="w-full border-collapse text-left text-sm">
//           <thead>
//             <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500">
//               <th className="px-4 py-3.5">Customer &amp; Masked Phone</th>
//               <th className="px-4 py-3.5">Orders / Spent</th>
//               <th className="px-4 py-3.5">Referred By</th>
//               <th className="px-4 py-3.5">Referrals</th>
//               <th className="px-4 py-3.5">Wallet Balance / Earned</th>
//               <th className="px-4 py-3.5">Referral Link</th>
//               <th className="px-4 py-3.5 text-right">Ledger</th>
//             </tr>
//           </thead>
//           <tbody className="divide-y divide-slate-100">
//             {loading ? (
//               <tr>
//                 <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
//                   Loading customer directory...
//                 </td>
//               </tr>
//             ) : filteredCustomers.length === 0 ? (
//               <tr>
//                 <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
//                   <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
//                   No customers recorded yet. Customers are automatically added when orders are placed via POS or your storefront.
//                 </td>
//               </tr>
//             ) : (
//               filteredCustomers.map((cust) => {
//                 const refCount = referralStats.countMap.get(cust.id) ?? 0;
//                 const referredByLabel = cust.referred_by_customer_id
//                   ? (referralStats.nameMap.get(cust.referred_by_customer_id) ?? 'Member')
//                   : 'Direct';

//                 return (
//                   <tr key={cust.id} className="hover:bg-slate-50/70">
//                     <td className="px-4 py-3.5">
//                       <div className="font-bold text-slate-900">
//                         {cust.full_name || 'Guest Customer'}
//                       </div>
//                       <div className="font-mono text-xs text-slate-500">
//                         {maskPhone(cust.phone)}
//                       </div>
//                     </td>

//                     <td className="px-4 py-3.5">
//                       <div className="font-bold text-slate-900">
//                         {cust.total_orders} order(s)
//                       </div>
//                       <div className="text-xs text-slate-500">
//                         ₹{Number(cust.total_spent).toLocaleString('en-IN')}
//                       </div>
//                     </td>

//                     <td className="px-4 py-3.5 text-xs text-slate-600">{referredByLabel}</td>

//                     <td className="px-4 py-3.5">
//                       <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700">
//                         {refCount} friend(s)
//                       </span>
//                     </td>

//                     <td className="px-4 py-3.5">
//                       <div className="font-extrabold text-orange-600">
//                         ₹{Number(cust.wallet_balance).toFixed(2)}
//                       </div>
//                       <div className="text-[11px] text-slate-500">
//                         Earned: ₹{Number(cust.total_earned_wallet).toFixed(2)}
//                       </div>
//                     </td>

//                     <td className="px-4 py-3.5">
//                       <div className="flex items-center gap-1.5">
//                         <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
//                           {cust.referral_code}
//                         </span>
//                         <button
//                           type="button"
//                           onClick={() => handleCopyRefLink(cust)}
//                           title="Copy Referral Link"
//                           className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
//                         >
//                           {copiedId === cust.id ? (
//                             <Check className="h-3.5 w-3.5 text-emerald-600" />
//                           ) : (
//                             <Copy className="h-3.5 w-3.5" />
//                           )}
//                         </button>
//                         <button
//                           type="button"
//                           onClick={() => handleWhatsAppShare(cust)}
//                           title="Share via WhatsApp"
//                           className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
//                         >
//                           <Share2 className="h-3.5 w-3.5" />
//                         </button>
//                       </div>
//                     </td>

//                     <td className="px-4 py-3.5 text-right">
//                       <button
//                         type="button"
//                         onClick={() => openCustomerDrawer(cust)}
//                         className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
//                       >
//                         <Wallet className="h-3.5 w-3.5 text-orange-400" />
//                         Wallet &amp; Ledger
//                       </button>
//                     </td>
//                   </tr>
//                 );
//               })
//             )}
//           </tbody>
//         </table>
//       </div>

//       {/* ===================================================================== */}
//       {/* CUSTOMER WALLET LEDGER & MANUAL ADJUSTMENT DRAWER                     */}
//       {/* ===================================================================== */}
//       {selectedCustomer && (
//         <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-2xs">
//           <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
//               <div>
//                 <h3 className="text-lg font-bold text-slate-900">
//                   {selectedCustomer.full_name || 'Guest Customer'}
//                 </h3>
//                 <p className="font-mono text-xs text-slate-500">
//                   {maskPhone(selectedCustomer.phone)} • Ref: {selectedCustomer.referral_code}
//                 </p>
//               </div>
//               <button
//                 type="button"
//                 onClick={() => setSelectedCustomer(null)}
//                 className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <div className="flex-1 space-y-6 overflow-y-auto p-6">
//               {/* Wallet Balance Banner */}
//               <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-900 p-4 text-white">
//                 <div>
//                   <div className="text-[11px] uppercase text-slate-400">Available Wallet</div>
//                   <div className="mt-1 text-2xl font-extrabold text-orange-400">
//                     ₹{Number(selectedCustomer.wallet_balance).toFixed(2)}
//                   </div>
//                 </div>
//                 <div>
//                   <div className="text-[11px] uppercase text-slate-400">Lifetime Earned</div>
//                   <div className="mt-1 text-2xl font-extrabold text-emerald-400">
//                     ₹{Number(selectedCustomer.total_earned_wallet).toFixed(2)}
//                   </div>
//                 </div>
//               </div>

//               {/* Manual +/- Adjust Wallet Balance Form */}
//               <form
//                 onSubmit={handleAdjustWallet}
//                 className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"
//               >
//                 <div className="text-xs font-bold uppercase text-slate-700">
//                   Manual Wallet Adjustment
//                 </div>

//                 <div className="grid grid-cols-2 gap-2">
//                   <button
//                     type="button"
//                     onClick={() => setAdjustType('credit')}
//                     className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${
//                       adjustType === 'credit'
//                         ? 'border-emerald-600 bg-emerald-600 text-white'
//                         : 'border-slate-300 bg-white text-slate-700'
//                     }`}
//                   >
//                     <PlusCircle className="h-3.5 w-3.5" />
//                     + Add Credit
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => setAdjustType('debit')}
//                     className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${
//                       adjustType === 'debit'
//                         ? 'border-red-600 bg-red-600 text-white'
//                         : 'border-slate-300 bg-white text-slate-700'
//                     }`}
//                   >
//                     <MinusCircle className="h-3.5 w-3.5" />
//                     - Deduct Balance
//                   </button>
//                 </div>

//                 <div className="grid grid-cols-3 gap-2">
//                   <div>
//                     <label className="block text-[11px] font-semibold text-slate-600">
//                       Amount (₹)
//                     </label>
//                     <input
//                       type="number"
//                       required
//                       min={1}
//                       step="0.5"
//                       value={adjustAmount}
//                       onChange={(e) => setAdjustAmount(e.target.value)}
//                       className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
//                     />
//                   </div>
//                   <div className="col-span-2">
//                     <label className="block text-[11px] font-semibold text-slate-600">
//                       Reason / Note
//                     </label>
//                     <input
//                       type="text"
//                       required
//                       value={adjustReason}
//                       onChange={(e) => setAdjustReason(e.target.value)}
//                       placeholder="e.g., Referral bonus or order refund"
//                       className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
//                     />
//                   </div>
//                 </div>

//                 {drawerFeedback && (
//                   <div
//                     className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
//                       drawerFeedback.type === 'success'
//                         ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                         : 'border-red-200 bg-red-50 text-red-700'
//                     }`}
//                   >
//                     {drawerFeedback.type === 'success' ? (
//                       <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
//                     ) : (
//                       <AlertCircle className="h-3.5 w-3.5 shrink-0" />
//                     )}
//                     {drawerFeedback.text}
//                   </div>
//                 )}

//                 <button
//                   type="submit"
//                   disabled={adjusting}
//                   className="w-full rounded-xl bg-orange-600 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
//                 >
//                   {adjusting ? 'Updating Balance...' : 'Apply Wallet Adjustment'}
//                 </button>
//               </form>

//               {/* Wallet Transactions Ledger */}
//               <div>
//                 <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
//                   Wallet Transactions Ledger ({transactions.length})
//                 </h4>

//                 {loadingTx ? (
//                   <p className="mt-3 text-xs text-slate-500">Loading ledger...</p>
//                 ) : transactions.length === 0 ? (
//                   <p className="mt-3 rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
//                     No wallet transactions recorded for this customer yet.
//                   </p>
//                 ) : (
//                   <div className="mt-3 space-y-2">
//                     {transactions.map((tx) => (
//                       <div
//                         key={tx.id}
//                         className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs"
//                       >
//                         <div className="flex items-start gap-2.5">
//                           <div
//                             className={`mt-0.5 rounded-lg p-1.5 ${
//                               tx.type === 'credit'
//                                 ? 'bg-emerald-50 text-emerald-600'
//                                 : 'bg-red-50 text-red-600'
//                             }`}
//                           >
//                             {tx.type === 'credit' ? (
//                               <ArrowDownLeft className="h-4 w-4" />
//                             ) : (
//                               <ArrowUpRight className="h-4 w-4" />
//                             )}
//                           </div>
//                           <div>
//                             <div className="font-semibold text-slate-900">{tx.reason}</div>
//                             <div className="text-[11px] text-slate-400">
//                               {new Date(tx.created_at).toLocaleString('en-IN')}
//                             </div>
//                           </div>
//                         </div>
//                         <div
//                           className={`font-extrabold ${
//                             tx.type === 'credit' ? 'text-emerald-600' : 'text-red-600'
//                           }`}
//                         >
//                           {tx.type === 'credit' ? '+' : '-'}₹{Number(tx.amount).toFixed(2)}
//                         </div>
//                       </div>
//                     ))}
//                   </div>
//                 )}
//               </div>
//             </div>
//           </div>
//         </div>
//       )}
//     </div>
//   );
// };