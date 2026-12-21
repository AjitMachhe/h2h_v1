import React, { useCallback, useEffect, useState } from 'react';
import {
  Wallet,
  X,
  Copy,
  Check,
  Share2,
  ArrowDownLeft,
  ArrowUpRight,
  AlertCircle,
  MessageCircle,
  User,
  Calendar,
  Clock,
  Utensils,
  History,
  LogOut,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface WalletTxItem {
  id: string;
  type: 'credit' | 'debit';
  amount: number;
  reason: string;
  created_at: string;
}

export interface CustomerWalletHubData {
  found: boolean;
  customer_id?: string;
  full_name?: string | null;
  phone: string;
  referral_code?: string;
  wallet_balance?: number;
  total_earned_wallet?: number;
  total_orders?: number;
  referrals_count?: number;
  transactions?: WalletTxItem[];
}

interface CustomerOrderSummary {
  id: string;
  order_number: string;
  order_type: string;
  table_number: string | null;
  status: string;
  payment_status: string;
  total_amount: number;
  created_at: string;
  rejection_reason?: string | null;
  order_items?: {
    id: string;
    item_name: string;
    quantity: number;
    total_price: number;
  }[];
}

interface CustomerWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  organizationId: string;
  brandName: string;
  outletSlug: string;
  restaurantPhone?: string;
  initialPhone?: string;
  onWalletLoaded?: (walletData: CustomerWalletHubData) => void;
}

type HubTab = 'wallet' | 'active' | 'history' | 'profile';

function normalizeIndianPhone(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits.length >= 10 ? `91${digits.slice(-10)}` : '917262944998';
}

export const CustomerWalletModal: React.FC<CustomerWalletModalProps> = ({
  isOpen,
  onClose,
  organizationId,
  brandName,
  outletSlug,
  restaurantPhone = '7262944998',
  initialPhone = '',
  onWalletLoaded,
}) => {
  const storageKey = `h2h_customer_${organizationId}`;

  const [phoneInput, setPhoneInput] = useState(initialPhone);
  const [nameInput, setNameInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<HubTab>('wallet');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [hubData, setHubData] = useState<CustomerWalletHubData | null>(null);
  const [orders, setOrders] = useState<CustomerOrderSummary[]>([]);
  const [copied, setCopied] = useState(false);

  // Profile & Special Dates
  const [profileName, setProfileName] = useState('');
  const [dob, setDob] = useState('');
  const [anniversary, setAnniversary] = useState('');
  const [customEventLabel, setCustomEventLabel] = useState('');
  const [customEventDate, setCustomEventDate] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const loadCustomerAccount = useCallback(
    async (phone: string) => {
      setLoading(true);
      setErrorMsg(null);

      const [walletRes, profileRes, ordersRes] = await Promise.all([
        supabase.rpc('get_customer_wallet_hub', {
          p_organization_id: organizationId,
          p_phone: phone,
        }),
        supabase
          .from('customers')
          .select(
            'full_name, date_of_birth, anniversary_date, custom_event_label, custom_event_date'
          )
          .eq('organization_id', organizationId)
          .eq('phone', phone)
          .maybeSingle(),
        supabase
          .from('orders')
          .select(
            'id, order_number, order_type, table_number, status, payment_status, total_amount, created_at, rejection_reason, order_items(id, item_name, quantity, total_price)'
          )
          .eq('organization_id', organizationId)
          .eq('customer_phone', phone)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

      if (!walletRes.error && walletRes.data) {
        const parsed = walletRes.data as CustomerWalletHubData;
        setHubData(parsed);
        if (onWalletLoaded) onWalletLoaded(parsed);
      }

      if (!profileRes.error && profileRes.data) {
        setProfileName(profileRes.data.full_name ?? '');
        setDob(profileRes.data.date_of_birth ?? '');
        setAnniversary(profileRes.data.anniversary_date ?? '');
        setCustomEventLabel(profileRes.data.custom_event_label ?? '');
        setCustomEventDate(profileRes.data.custom_event_date ?? '');
      }

      if (!ordersRes.error && ordersRes.data) {
        setOrders(ordersRes.data as CustomerOrderSummary[]);
      }

      setLoading(false);
    },
    [organizationId, onWalletLoaded]
  );

  // Auto-restore verified session on modal open
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const saved = localStorage.getItem(storageKey);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as { phone?: string; full_name?: string };
        if (parsed?.phone && parsed.phone.length === 10) {
          setVerifiedPhone(parsed.phone);
          setPhoneInput(parsed.phone);
          loadCustomerAccount(parsed.phone);
          return;
        }
      } catch {
        localStorage.removeItem(storageKey);
      }
    }

    if (initialPhone && initialPhone.length === 10) {
      setPhoneInput(initialPhone);
    }
  }, [isOpen, storageKey, initialPhone, loadCustomerAccount]);

  if (!isOpen) return null;

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setDevOtpHint(null);

    const { data, error } = await supabase.rpc('request_customer_whatsapp_otp', {
      p_organization_id: organizationId,
      p_phone: phoneInput,
    });

    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
      return;
    }

    const res = data as { success?: boolean; dev_otp?: string };
    if (res?.success) {
      setOtpSent(true);
      if (res.dev_otp) setDevOtpHint(res.dev_otp);
    }
    setLoading(false);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    const { data, error } = await supabase.rpc('verify_customer_whatsapp_otp', {
      p_organization_id: organizationId,
      p_phone: phoneInput,
      p_otp: otpInput,
      p_full_name: nameInput.trim() || null,
    });

    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
      return;
    }

    const res = data as {
      success?: boolean;
      message?: string;
      phone?: string;
      full_name?: string;
    };

    if (!res?.success || !res.phone) {
      setErrorMsg(res?.message || 'Invalid or expired OTP.');
      setLoading(false);
      return;
    }

    localStorage.setItem(
      storageKey,
      JSON.stringify({ phone: res.phone, full_name: res.full_name || nameInput.trim() })
    );
    setVerifiedPhone(res.phone);
    setOtpSent(false);
    setOtpInput('');
    setDevOtpHint(null);
    await loadCustomerAccount(res.phone);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedPhone) return;
    setSavingProfile(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const { data, error } = await supabase.rpc('update_customer_profile', {
      p_organization_id: organizationId,
      p_phone: verifiedPhone,
      p_full_name: profileName.trim() || null,
      p_date_of_birth: dob || null,
      p_anniversary_date: anniversary || null,
      p_custom_event_label: customEventLabel.trim() || null,
      p_custom_event_date: customEventDate || null,
    });

    setSavingProfile(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    const res = data as { success?: boolean; message?: string };
    if (!res?.success) {
      setErrorMsg(res?.message || 'Could not save profile.');
      return;
    }

    localStorage.setItem(
      storageKey,
      JSON.stringify({ phone: verifiedPhone, full_name: profileName.trim() })
    );
    setSuccessMsg('Profile & special dates saved!');
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleLogout = () => {
    localStorage.removeItem(storageKey);
    setVerifiedPhone(null);
    setHubData(null);
    setOrders([]);
    setOtpSent(false);
    setOtpInput('');
    setDevOtpHint(null);
  };

  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://h2hv1.vercel.app';
  const shareableLink = hubData?.referral_code
    ? `${originUrl}/r/${outletSlug}?ref=${hubData.referral_code}`
    : '';
  const shareText = `Order directly from ${brandName} using my VIP link & get exclusive rewards! 🍽️👉 ${shareableLink}`;
  const whatsappHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;

  // wa.me click-to-send fallback OTP links (until official WhatsApp Business API is connected)
  const targetWaPhone = normalizeIndianPhone(restaurantPhone);
  const customerWaPhone = normalizeIndianPhone(phoneInput);
  const otpMessageText = devOtpHint
    ? `Your ${brandName} login OTP is: ${devOtpHint}. Valid for 10 minutes.`
    : `Hi ${brandName}, please send my login OTP for +91 ${phoneInput}.`;
  const waSendToCustomerHref = `https://wa.me/${customerWaPhone}?text=${encodeURIComponent(otpMessageText)}`;
  const waMessageRestaurantHref = `https://wa.me/${targetWaPhone}?text=${encodeURIComponent(otpMessageText)}`;

  const handleCopy = async () => {
    if (!shareableLink) return;
    try {
      await navigator.clipboard.writeText(shareableLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const activeOrders = orders.filter((o) => !['completed', 'cancelled'].includes(o.status));
  const pastOrders = orders.filter((o) => ['completed', 'cancelled'].includes(o.status));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-100 text-orange-600">
              <User className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {verifiedPhone ? profileName || 'My Account' : 'Customer Login'}
              </h3>
              <p className="text-xs text-slate-500">
                {verifiedPhone ? `+91 ${verifiedPhone} • ` : ''}
                <strong>{brandName}</strong> Rewards &amp; Orders
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {verifiedPhone && (
              <button
                type="button"
                onClick={handleLogout}
                title="Logout"
                className="rounded-xl p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {errorMsg && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              {successMsg}
            </div>
          )}

          {/* LOGIN SCREEN: WHATSAPP OTP */}
          {!verifiedPhone && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
                <div className="flex items-center gap-2 font-extrabold">
                  <MessageCircle className="h-4 w-4 text-emerald-600" />
                  Quick Login with WhatsApp OTP
                </div>
                <p className="mt-1 text-[11px] text-emerald-800">
                  Access your wallet cash, live dine-in table bill, past orders, and birthday/anniversary discounts.
                </p>
              </div>

              {!otpSent ? (
                <form onSubmit={handleRequestOtp} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      10-Digit WhatsApp Number *
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={phoneInput}
                      onChange={(e) =>
                        setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      placeholder="e.g., 9876543210"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Your Name (optional for returning guests)
                    </label>
                    <input
                      type="text"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="e.g., Rahul Patil"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading || phoneInput.length < 10}
                    className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {loading ? 'Sending OTP...' : 'Send WhatsApp OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-3">
                  {devOtpHint && (
                    <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
                      <div>
                        <strong>Test Mode OTP:</strong>{' '}
                        <span className="font-mono text-sm font-extrabold">{devOtpHint}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={waSendToCustomerHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Send to My WhatsApp
                        </a>
                        <a
                          href={waMessageRestaurantHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-600 bg-white px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp Desk
                        </a>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Enter 6-Digit OTP sent to +91 {phoneInput}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={otpInput}
                      onChange={(e) =>
                        setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="123456"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center font-mono text-lg font-extrabold tracking-widest focus:border-orange-500 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otpInput.length !== 6}
                    className="w-full rounded-xl bg-orange-600 py-3 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50"
                  >
                    {loading ? 'Verifying...' : 'Verify & Open My Account'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtpInput('');
                      setDevOtpHint(null);
                    }}
                    className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Change mobile number
                  </button>
                </form>
              )}
            </div>
          )}

          {/* LOGGED-IN ACCOUNT HUB */}
          {verifiedPhone && (
            <div className="space-y-5">
              {/* Tabs */}
              <div className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-100 p-1">
                {[
                  { id: 'wallet', label: 'Wallet', icon: Wallet },
                  { id: 'active', label: `Live (${activeOrders.length})`, icon: Utensils },
                  { id: 'history', label: 'History', icon: History },
                  { id: 'profile', label: 'Dates', icon: Calendar },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id as HubTab)}
                      className={`inline-flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] font-bold transition ${
                        activeTab === t.id
                          ? 'bg-white text-orange-600 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: WALLET & REFERRALS */}
              {activeTab === 'wallet' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-900 p-4 text-center text-white">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Wallet Balance
                      </div>
                      <div className="mt-1 text-xl font-extrabold text-orange-400">
                        ₹{Number(hubData?.wallet_balance ?? 0).toFixed(0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Total Earned
                      </div>
                      <div className="mt-1 text-xl font-extrabold text-emerald-400">
                        ₹{Number(hubData?.total_earned_wallet ?? 0).toFixed(0)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Referred
                      </div>
                      <div className="mt-1 text-xl font-extrabold text-white">
                        {hubData?.referrals_count ?? 0}
                      </div>
                    </div>
                  </div>

                  {shareableLink && (
                    <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
                      <div className="text-xs font-extrabold text-orange-900">
                        Use your wallet for dine-in or delivery — share to earn more!
                      </div>
                      <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-700">
                        {shareableLink}
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleCopy}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
                        >
                          {copied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Copied!
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy Link
                            </>
                          )}
                        </button>
                        <a
                          href={whatsappHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={handleCopy}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Recent Wallet Activity
                    </div>
                    {!hubData?.transactions || hubData.transactions.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">
                        No wallet credits or redemptions yet.
                      </p>
                    ) : (
                      <div className="mt-2 space-y-2">
                        {hubData.transactions.map((tx) => (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              {tx.type === 'credit' ? (
                                <ArrowDownLeft className="h-4 w-4 shrink-0 text-emerald-600" />
                              ) : (
                                <ArrowUpRight className="h-4 w-4 shrink-0 text-red-600" />
                              )}
                              <div>
                                <div className="font-semibold text-slate-800">{tx.reason}</div>
                                <div className="text-[10px] text-slate-400">
                                  {new Date(tx.created_at).toLocaleDateString('en-IN')}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`font-extrabold ${
                                tx.type === 'credit' ? 'text-emerald-600' : 'text-red-600'
                              }`}
                            >
                              {tx.type === 'credit' ? '+' : '-'}₹{Number(tx.amount).toFixed(0)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: ACTIVE TABLE / LIVE ORDERS */}
              {activeTab === 'active' && (
                <div className="space-y-3">
                  {activeOrders.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                      <Clock className="mx-auto h-7 w-7 text-slate-300" />
                      <p className="mt-2 font-semibold text-slate-700">
                        No active dine-in or delivery order right now.
                      </p>
                    </div>
                  ) : (
                    activeOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="rounded-2xl border-2 border-orange-200 bg-orange-50/40 p-4 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-mono font-extrabold text-slate-900">
                              {ord.order_number}
                            </div>
                            <div className="mt-0.5 text-[11px] font-bold text-orange-700">
                              {ord.order_type === 'dine_in'
                                ? `Dine-In • Table #${ord.table_number || '-'}`
                                : ord.order_type.toUpperCase()}
                            </div>
                          </div>
                          <span className="rounded-full bg-orange-600 px-2.5 py-1 text-[10px] font-extrabold uppercase text-white">
                            {ord.status.replace(/_/g, ' ')}
                          </span>
                        </div>

                        {ord.order_items && ord.order_items.length > 0 && (
                          <div className="mt-3 space-y-1 border-t border-orange-200/70 pt-2">
                            {ord.order_items.map((it) => (
                              <div key={it.id} className="flex justify-between text-slate-700">
                                <span>
                                  {it.quantity}× {it.item_name}
                                </span>
                                <span className="font-semibold">
                                  ₹{Number(it.total_price).toFixed(0)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="mt-2.5 flex items-center justify-between border-t border-orange-200/70 pt-2 font-extrabold text-slate-900">
                          <span>Running Total ({ord.payment_status})</span>
                          <span>₹{Number(ord.total_amount).toFixed(2)}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB 3: ORDER HISTORY */}
              {activeTab === 'history' && (
                <div className="space-y-3">
                  {pastOrders.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                      No past orders found yet.
                    </div>
                  ) : (
                    pastOrders.map((ord) => (
                      <div
                        key={ord.id}
                        className="rounded-2xl border border-slate-200 bg-white p-4 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-mono font-extrabold text-slate-900">
                              {ord.order_number}
                            </span>
                            <span className="ml-2 text-[11px] text-slate-400">
                              {new Date(ord.created_at).toLocaleDateString('en-IN')}
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              ord.status === 'cancelled'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {ord.status}
                          </span>
                        </div>

                        {ord.order_items && ord.order_items.length > 0 && (
                          <div className="mt-2 text-[11px] text-slate-600">
                            {ord.order_items
                              .map((it) => `${it.quantity}× ${it.item_name}`)
                              .join(', ')}
                          </div>
                        )}

                        {ord.status === 'cancelled' && ord.rejection_reason && (
                          <div className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
                            Reason: {ord.rejection_reason}
                          </div>
                        )}

                        <div className="mt-2 flex justify-between border-t border-slate-100 pt-2 font-bold text-slate-900">
                          <span className="uppercase text-slate-500">
                            {ord.order_type.replace('_', '-')}
                          </span>
                          <span>₹{Number(ord.total_amount).toFixed(2)}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB 4: PROFILE & SPECIAL DATES */}
              {activeTab === 'profile' && (
                <form onSubmit={handleSaveProfile} className="space-y-3.5 text-xs">
                  <div className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-amber-900">
                    <Sparkles className="h-4 w-4 shrink-0 text-amber-600" />
                    <span>
                      Save your Birthday or Anniversary to unlock special discount offers from{' '}
                      <strong>{brandName}</strong>!
                    </span>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700">Full Name</label>
                    <input
                      type="text"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      placeholder="Your Name"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700">Birthday</label>
                      <input
                        type="date"
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700">Anniversary</label>
                      <input
                        type="date"
                        value={anniversary}
                        onChange={(e) => setAnniversary(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700">
                        Other Event (optional)
                      </label>
                      <input
                        type="text"
                        value={customEventLabel}
                        onChange={(e) => setCustomEventLabel(e.target.value)}
                        placeholder="e.g., Kid's Birthday"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700">Event Date</label>
                      <input
                        type="date"
                        value={customEventDate}
                        onChange={(e) => setCustomEventDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50"
                  >
                    {savingProfile ? 'Saving...' : 'Save Profile & Special Dates'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

///////////////
///////////////////////
////// import React, { useCallback, useEffect, useState } from 'react';
// import {
//   Wallet,
//   X,
//   Copy,
//   Check,
//   Share2,
//   ArrowDownLeft,
//   ArrowUpRight,
//   AlertCircle,
//   MessageCircle,
//   User,
//   Calendar,
//   Clock,
//   Utensils,
//   History,
//   LogOut,
//   CheckCircle2,
//   Sparkles,
// } from 'lucide-react';
// import { supabase } from '@/lib/supabase';

// interface WalletTxItem {
//   id: string;
//   type: 'credit' | 'debit';
//   amount: number;
//   reason: string;
//   created_at: string;
// }

// export interface CustomerWalletHubData {
//   found: boolean;
//   customer_id?: string;
//   full_name?: string | null;
//   phone: string;
//   referral_code?: string;
//   wallet_balance?: number;
//   total_earned_wallet?: number;
//   total_orders?: number;
//   referrals_count?: number;
//   transactions?: WalletTxItem[];
// }

// interface CustomerOrderSummary {
//   id: string;
//   order_number: string;
//   order_type: string;
//   table_number: string | null;
//   status: string;
//   payment_status: string;
//   total_amount: number;
//   created_at: string;
//   rejection_reason?: string | null;
//   order_items?: {
//     id: string;
//     item_name: string;
//     quantity: number;
//     total_price: number;
//   }[];
// }

// interface CustomerWalletModalProps {
//   isOpen: boolean;
//   onClose: () => void;
//   organizationId: string;
//   brandName: string;
//   outletSlug: string;
//   initialPhone?: string;
//   onWalletLoaded?: (walletData: CustomerWalletHubData) => void;
// }

// type HubTab = 'wallet' | 'active' | 'history' | 'profile';

// export const CustomerWalletModal: React.FC<CustomerWalletModalProps> = ({
//   isOpen,
//   onClose,
//   organizationId,
//   brandName,
//   outletSlug,
//   initialPhone = '',
//   onWalletLoaded,
// }) => {
//   const storageKey = `h2h_customer_${organizationId}`;

//   const [phoneInput, setPhoneInput] = useState(initialPhone);
//   const [nameInput, setNameInput] = useState('');
//   const [otpInput, setOtpInput] = useState('');
//   const [otpSent, setOtpSent] = useState(false);
//   const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
//   const [verifiedPhone, setVerifiedPhone] = useState<string | null>(null);

//   const [activeTab, setActiveTab] = useState<HubTab>('wallet');
//   const [loading, setLoading] = useState(false);
//   const [errorMsg, setErrorMsg] = useState<string | null>(null);
//   const [successMsg, setSuccessMsg] = useState<string | null>(null);

//   const [hubData, setHubData] = useState<CustomerWalletHubData | null>(null);
//   const [orders, setOrders] = useState<CustomerOrderSummary[]>([]);
//   const [copied, setCopied] = useState(false);

//   // Profile & Special Dates
//   const [profileName, setProfileName] = useState('');
//   const [dob, setDob] = useState('');
//   const [anniversary, setAnniversary] = useState('');
//   const [customEventLabel, setCustomEventLabel] = useState('');
//   const [customEventDate, setCustomEventDate] = useState('');
//   const [savingProfile, setSavingProfile] = useState(false);

//   const loadCustomerAccount = useCallback(
//     async (phone: string) => {
//       setLoading(true);
//       setErrorMsg(null);

//       const [walletRes, profileRes, ordersRes] = await Promise.all([
//         supabase.rpc('get_customer_wallet_hub', {
//           p_organization_id: organizationId,
//           p_phone: phone,
//         }),
//         supabase
//           .from('customers')
//           .select(
//             'full_name, date_of_birth, anniversary_date, custom_event_label, custom_event_date'
//           )
//           .eq('organization_id', organizationId)
//           .eq('phone', phone)
//           .maybeSingle(),
//         supabase
//           .from('orders')
//           .select(
//             'id, order_number, order_type, table_number, status, payment_status, total_amount, created_at, rejection_reason, order_items(id, item_name, quantity, total_price)'
//           )
//           .eq('organization_id', organizationId)
//           .eq('customer_phone', phone)
//           .order('created_at', { ascending: false })
//           .limit(20),
//       ]);

//       if (!walletRes.error && walletRes.data) {
//         const parsed = walletRes.data as CustomerWalletHubData;
//         setHubData(parsed);
//         if (onWalletLoaded) onWalletLoaded(parsed);
//       }

//       if (!profileRes.error && profileRes.data) {
//         setProfileName(profileRes.data.full_name ?? '');
//         setDob(profileRes.data.date_of_birth ?? '');
//         setAnniversary(profileRes.data.anniversary_date ?? '');
//         setCustomEventLabel(profileRes.data.custom_event_label ?? '');
//         setCustomEventDate(profileRes.data.custom_event_date ?? '');
//       }

//       if (!ordersRes.error && ordersRes.data) {
//         setOrders(ordersRes.data as CustomerOrderSummary[]);
//       }

//       setLoading(false);
//     },
//     [organizationId, onWalletLoaded]
//   );

//   // Auto-restore verified session on modal open
//   useEffect(() => {
//     if (!isOpen) return;
//     setErrorMsg(null);
//     setSuccessMsg(null);

//     const saved = localStorage.getItem(storageKey);
//     if (saved) {
//       try {
//         const parsed = JSON.parse(saved) as { phone?: string; full_name?: string };
//         if (parsed?.phone && parsed.phone.length === 10) {
//           setVerifiedPhone(parsed.phone);
//           setPhoneInput(parsed.phone);
//           loadCustomerAccount(parsed.phone);
//           return;
//         }
//       } catch {
//         localStorage.removeItem(storageKey);
//       }
//     }

//     if (initialPhone && initialPhone.length === 10) {
//       setPhoneInput(initialPhone);
//     }
//   }, [isOpen, storageKey, initialPhone, loadCustomerAccount]);

//   if (!isOpen) return null;

//   const handleRequestOtp = async (e: React.FormEvent) => {
//     e.preventDefault();
//     setLoading(true);
//     setErrorMsg(null);
//     setDevOtpHint(null);

//     const { data, error } = await supabase.rpc('request_customer_whatsapp_otp', {
//       p_organization_id: organizationId,
//       p_phone: phoneInput,
//     });

//     if (error) {
//       setErrorMsg(error.message);
//       setLoading(false);
//       return;
//     }

//     const res = data as { success?: boolean; dev_otp?: string };
//     if (res?.success) {
//       setOtpSent(true);
//       if (res.dev_otp) setDevOtpHint(res.dev_otp);
//     }
//     setLoading(false);
//   };

//   const handleVerifyOtp = async (e: React.FormEvent) => {
//     e.preventDefault();
//     setLoading(true);
//     setErrorMsg(null);

//     const { data, error } = await supabase.rpc('verify_customer_whatsapp_otp', {
//       p_organization_id: organizationId,
//       p_phone: phoneInput,
//       p_otp: otpInput,
//       p_full_name: nameInput.trim() || null,
//     });

//     if (error) {
//       setErrorMsg(error.message);
//       setLoading(false);
//       return;
//     }

//     const res = data as {
//       success?: boolean;
//       message?: string;
//       phone?: string;
//       full_name?: string;
//     };

//     if (!res?.success || !res.phone) {
//       setErrorMsg(res?.message || 'Invalid or expired OTP.');
//       setLoading(false);
//       return;
//     }

//     localStorage.setItem(
//       storageKey,
//       JSON.stringify({ phone: res.phone, full_name: res.full_name || nameInput.trim() })
//     );
//     setVerifiedPhone(res.phone);
//     setOtpSent(false);
//     setOtpInput('');
//     setDevOtpHint(null);
//     await loadCustomerAccount(res.phone);
//   };

//   const handleSaveProfile = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!verifiedPhone) return;
//     setSavingProfile(true);
//     setErrorMsg(null);
//     setSuccessMsg(null);

//     const { data, error } = await supabase.rpc('update_customer_profile', {
//       p_organization_id: organizationId,
//       p_phone: verifiedPhone,
//       p_full_name: profileName.trim() || null,
//       p_date_of_birth: dob || null,
//       p_anniversary_date: anniversary || null,
//       p_custom_event_label: customEventLabel.trim() || null,
//       p_custom_event_date: customEventDate || null,
//     });

//     setSavingProfile(false);

//     if (error) {
//       setErrorMsg(error.message);
//       return;
//     }

//     const res = data as { success?: boolean; message?: string };
//     if (!res?.success) {
//       setErrorMsg(res?.message || 'Could not save profile.');
//       return;
//     }

//     localStorage.setItem(
//       storageKey,
//       JSON.stringify({ phone: verifiedPhone, full_name: profileName.trim() })
//     );
//     setSuccessMsg('Profile & special dates saved!');
//     setTimeout(() => setSuccessMsg(null), 3000);
//   };

//   const handleLogout = () => {
//     localStorage.removeItem(storageKey);
//     setVerifiedPhone(null);
//     setHubData(null);
//     setOrders([]);
//     setOtpSent(false);
//     setOtpInput('');
//     setDevOtpHint(null);
//   };

//   const originUrl =
//     typeof window !== 'undefined' ? window.location.origin : 'https://h2hv1.vercel.app';
//   const shareableLink = hubData?.referral_code
//     ? `${originUrl}/r/${outletSlug}?ref=${hubData.referral_code}`
//     : '';
//   const shareText = `Order directly from ${brandName} using my VIP link & get exclusive rewards! 🍽️👉 ${shareableLink}`;
//   const whatsappHref = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;

//   const handleCopy = async () => {
//     if (!shareableLink) return;
//     try {
//       await navigator.clipboard.writeText(shareableLink);
//       setCopied(true);
//       setTimeout(() => setCopied(false), 2500);
//     } catch {
//       // Ignore clipboard failure
//     }
//   };

//   const activeOrders = orders.filter((o) => !['completed', 'cancelled'].includes(o.status));
//   const pastOrders = orders.filter((o) => ['completed', 'cancelled'].includes(o.status));

//   return (
//     <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
//       <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
//         {/* Header */}
//         <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
//           <div className="flex items-center gap-2.5">
//             <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-100 text-orange-600">
//               <User className="h-5 w-5" />
//             </div>
//             <div>
//               <h3 className="text-base font-extrabold text-slate-900">
//                 {verifiedPhone ? profileName || 'My Account' : 'Customer Login'}
//               </h3>
//               <p className="text-xs text-slate-500">
//                 {verifiedPhone ? `+91 ${verifiedPhone} • ` : ''}
//                 <strong>{brandName}</strong> Rewards &amp; Orders
//               </p>
//             </div>
//           </div>

//           <div className="flex items-center gap-1">
//             {verifiedPhone && (
//               <button
//                 type="button"
//                 onClick={handleLogout}
//                 title="Logout"
//                 className="rounded-xl p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
//               >
//                 <LogOut className="h-4 w-4" />
//               </button>
//             )}
//             <button
//               type="button"
//               onClick={onClose}
//               className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
//             >
//               <X className="h-5 w-5" />
//             </button>
//           </div>
//         </div>

//         {/* Body */}
//         <div className="flex-1 overflow-y-auto p-6">
//           {errorMsg && (
//             <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
//               <AlertCircle className="h-4 w-4 shrink-0" />
//               {errorMsg}
//             </div>
//           )}

//           {successMsg && (
//             <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
//               <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
//               {successMsg}
//             </div>
//           )}

//           {/* LOGIN SCREEN: WHATSAPP OTP */}
//           {!verifiedPhone && (
//             <div className="space-y-4">
//               <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
//                 <div className="flex items-center gap-2 font-extrabold">
//                   <MessageCircle className="h-4 w-4 text-emerald-600" />
//                   Quick Login with WhatsApp OTP
//                 </div>
//                 <p className="mt-1 text-[11px] text-emerald-800">
//                   Access your wallet cash, live dine-in table bill, past orders, and birthday/anniversary discounts.
//                 </p>
//               </div>

//               {!otpSent ? (
//                 <form onSubmit={handleRequestOtp} className="space-y-3">
//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       10-Digit WhatsApp Number *
//                     </label>
//                     <input
//                       type="tel"
//                       required
//                       maxLength={10}
//                       value={phoneInput}
//                       onChange={(e) =>
//                         setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))
//                       }
//                       placeholder="e.g., 9876543210"
//                       className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-orange-500 focus:outline-none"
//                     />
//                   </div>
//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       Your Name (optional for returning guests)
//                     </label>
//                     <input
//                       type="text"
//                       value={nameInput}
//                       onChange={(e) => setNameInput(e.target.value)}
//                       placeholder="e.g., Rahul Patil"
//                       className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                     />
//                   </div>
//                   <button
//                     type="submit"
//                     disabled={loading || phoneInput.length < 10}
//                     className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
//                   >
//                     {loading ? 'Sending OTP...' : 'Send WhatsApp OTP'}
//                   </button>
//                 </form>
//               ) : (
//                 <form onSubmit={handleVerifyOtp} className="space-y-3">
//                   {devOtpHint && (
//                     <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
//                       <strong>Test Mode OTP:</strong>{' '}
//                       <span className="font-mono text-sm font-extrabold">{devOtpHint}</span>
//                     </div>
//                   )}

//                   <div>
//                     <label className="block text-xs font-semibold text-slate-700">
//                       Enter 6-Digit OTP sent to +91 {phoneInput}
//                     </label>
//                     <input
//                       type="text"
//                       required
//                       maxLength={6}
//                       value={otpInput}
//                       onChange={(e) =>
//                         setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
//                       }
//                       placeholder="123456"
//                       className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center font-mono text-lg font-extrabold tracking-widest focus:border-orange-500 focus:outline-none"
//                     />
//                   </div>

//                   <button
//                     type="submit"
//                     disabled={loading || otpInput.length !== 6}
//                     className="w-full rounded-xl bg-orange-600 py-3 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50"
//                   >
//                     {loading ? 'Verifying...' : 'Verify & Open My Account'}
//                   </button>

//                   <button
//                     type="button"
//                     onClick={() => {
//                       setOtpSent(false);
//                       setOtpInput('');
//                       setDevOtpHint(null);
//                     }}
//                     className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-800"
//                   >
//                     Change mobile number
//                   </button>
//                 </form>
//               )}
//             </div>
//           )}

//           {/* LOGGED-IN ACCOUNT HUB */}
//           {verifiedPhone && (
//             <div className="space-y-5">
//               {/* Tabs */}
//               <div className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-100 p-1">
//                 {[
//                   { id: 'wallet', label: 'Wallet', icon: Wallet },
//                   { id: 'active', label: `Live (${activeOrders.length})`, icon: Utensils },
//                   { id: 'history', label: 'History', icon: History },
//                   { id: 'profile', label: 'Dates', icon: Calendar },
//                 ].map((t) => {
//                   const Icon = t.icon;
//                   return (
//                     <button
//                       key={t.id}
//                       type="button"
//                       onClick={() => setActiveTab(t.id as HubTab)}
//                       className={`inline-flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] font-bold transition ${
//                         activeTab === t.id
//                           ? 'bg-white text-orange-600 shadow-2xs'
//                           : 'text-slate-600 hover:text-slate-900'
//                       }`}
//                     >
//                       <Icon className="h-3.5 w-3.5" />
//                       {t.label}
//                     </button>
//                   );
//                 })}
//               </div>

//               {/* TAB 1: WALLET & REFERRALS */}
//               {activeTab === 'wallet' && (
//                 <div className="space-y-4">
//                   <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-900 p-4 text-center text-white">
//                     <div>
//                       <div className="text-[10px] uppercase tracking-wider text-slate-400">
//                         Wallet Balance
//                       </div>
//                       <div className="mt-1 text-xl font-extrabold text-orange-400">
//                         ₹{Number(hubData?.wallet_balance ?? 0).toFixed(0)}
//                       </div>
//                     </div>
//                     <div>
//                       <div className="text-[10px] uppercase tracking-wider text-slate-400">
//                         Total Earned
//                       </div>
//                       <div className="mt-1 text-xl font-extrabold text-emerald-400">
//                         ₹{Number(hubData?.total_earned_wallet ?? 0).toFixed(0)}
//                       </div>
//                     </div>
//                     <div>
//                       <div className="text-[10px] uppercase tracking-wider text-slate-400">
//                         Referred
//                       </div>
//                       <div className="mt-1 text-xl font-extrabold text-white">
//                         {hubData?.referrals_count ?? 0}
//                       </div>
//                     </div>
//                   </div>

//                   {shareableLink && (
//                     <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
//                       <div className="text-xs font-extrabold text-orange-900">
//                         Use your wallet for dine-in or delivery — share to earn more!
//                       </div>
//                       <div className="mt-2 rounded-xl border border-orange-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-700">
//                         {shareableLink}
//                       </div>
//                       <div className="mt-3 grid grid-cols-2 gap-2">
//                         <button
//                           type="button"
//                           onClick={handleCopy}
//                           className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
//                         >
//                           {copied ? (
//                             <>
//                               <Check className="h-3.5 w-3.5 text-emerald-600" />
//                               Copied!
//                             </>
//                           ) : (
//                             <>
//                               <Copy className="h-3.5 w-3.5" />
//                               Copy Link
//                             </>
//                           )}
//                         </button>
//                         <a
//                           href={whatsappHref}
//                           target="_blank"
//                           rel="noopener noreferrer"
//                           onClick={handleCopy}
//                           className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
//                         >
//                           <Share2 className="h-3.5 w-3.5" />
//                           WhatsApp
//                         </a>
//                       </div>
//                     </div>
//                   )}

//                   <div>
//                     <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
//                       Recent Wallet Activity
//                     </div>
//                     {!hubData?.transactions || hubData.transactions.length === 0 ? (
//                       <p className="mt-2 text-xs text-slate-500">
//                         No wallet credits or redemptions yet.
//                       </p>
//                     ) : (
//                       <div className="mt-2 space-y-2">
//                         {hubData.transactions.map((tx) => (
//                           <div
//                             key={tx.id}
//                             className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs"
//                           >
//                             <div className="flex items-center gap-2">
//                               {tx.type === 'credit' ? (
//                                 <ArrowDownLeft className="h-4 w-4 shrink-0 text-emerald-600" />
//                               ) : (
//                                 <ArrowUpRight className="h-4 w-4 shrink-0 text-red-600" />
//                               )}
//                               <div>
//                                 <div className="font-semibold text-slate-800">{tx.reason}</div>
//                                 <div className="text-[10px] text-slate-400">
//                                   {new Date(tx.created_at).toLocaleDateString('en-IN')}
//                                 </div>
//                               </div>
//                             </div>
//                             <span
//                               className={`font-extrabold ${
//                                 tx.type === 'credit' ? 'text-emerald-600' : 'text-red-600'
//                               }`}
//                             >
//                               {tx.type === 'credit' ? '+' : '-'}₹{Number(tx.amount).toFixed(0)}
//                             </span>
//                           </div>
//                         ))}
//                       </div>
//                     )}
//                   </div>
//                 </div>
//               )}

//               {/* TAB 2: ACTIVE TABLE / LIVE ORDERS */}
//               {activeTab === 'active' && (
//                 <div className="space-y-3">
//                   {activeOrders.length === 0 ? (
//                     <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
//                       <Clock className="mx-auto h-7 w-7 text-slate-300" />
//                       <p className="mt-2 font-semibold text-slate-700">
//                         No active dine-in or delivery order right now.
//                       </p>
//                     </div>
//                   ) : (
//                     activeOrders.map((ord) => (
//                       <div
//                         key={ord.id}
//                         className="rounded-2xl border-2 border-orange-200 bg-orange-50/40 p-4 text-xs"
//                       >
//                         <div className="flex items-center justify-between">
//                           <div>
//                             <div className="font-mono font-extrabold text-slate-900">
//                               {ord.order_number}
//                             </div>
//                             <div className="mt-0.5 text-[11px] font-bold text-orange-700">
//                               {ord.order_type === 'dine_in'
//                                 ? `Dine-In • Table #${ord.table_number || '-'}`
//                                 : ord.order_type.toUpperCase()}
//                             </div>
//                           </div>
//                           <span className="rounded-full bg-orange-600 px-2.5 py-1 text-[10px] font-extrabold uppercase text-white">
//                             {ord.status.replace(/_/g, ' ')}
//                           </span>
//                         </div>

//                         {ord.order_items && ord.order_items.length > 0 && (
//                           <div className="mt-3 space-y-1 border-t border-orange-200/70 pt-2">
//                             {ord.order_items.map((it) => (
//                               <div key={it.id} className="flex justify-between text-slate-700">
//                                 <span>
//                                   {it.quantity}× {it.item_name}
//                                 </span>
//                                 <span className="font-semibold">
//                                   ₹{Number(it.total_price).toFixed(0)}
//                                 </span>
//                               </div>
//                             ))}
//                           </div>
//                         )}

//                         <div className="mt-2.5 flex items-center justify-between border-t border-orange-200/70 pt-2 font-extrabold text-slate-900">
//                           <span>Running Total ({ord.payment_status})</span>
//                           <span>₹{Number(ord.total_amount).toFixed(2)}</span>
//                         </div>
//                       </div>
//                     ))
//                   )}
//                 </div>
//               )}

//               {/* TAB 3: ORDER HISTORY */}
//               {activeTab === 'history' && (
//                 <div className="space-y-3">
//                   {pastOrders.length === 0 ? (
//                     <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
//                       No past orders found yet.
//                     </div>
//                   ) : (
//                     pastOrders.map((ord) => (
//                       <div
//                         key={ord.id}
//                         className="rounded-2xl border border-slate-200 bg-white p-4 text-xs"
//                       >
//                         <div className="flex items-center justify-between">
//                           <div>
//                             <span className="font-mono font-extrabold text-slate-900">
//                               {ord.order_number}
//                             </span>
//                             <span className="ml-2 text-[11px] text-slate-400">
//                               {new Date(ord.created_at).toLocaleDateString('en-IN')}
//                             </span>
//                           </div>
//                           <span
//                             className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
//                               ord.status === 'cancelled'
//                                 ? 'bg-red-100 text-red-700'
//                                 : 'bg-emerald-100 text-emerald-700'
//                             }`}
//                           >
//                             {ord.status}
//                           </span>
//                         </div>

//                         {ord.order_items && ord.order_items.length > 0 && (
//                           <div className="mt-2 text-[11px] text-slate-600">
//                             {ord.order_items
//                               .map((it) => `${it.quantity}× ${it.item_name}`)
//                               .join(', ')}
//                           </div>
//                         )}

//                         {ord.status === 'cancelled' && ord.rejection_reason && (
//                           <div className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
//                             Reason: {ord.rejection_reason}
//                           </div>
//                         )}

//                         <div className="mt-2 flex justify-between border-t border-slate-100 pt-2 font-bold text-slate-900">
//                           <span className="uppercase text-slate-500">
//                             {ord.order_type.replace('_', '-')}
//                           </span>
//                           <span>₹{Number(ord.total_amount).toFixed(2)}</span>
//                         </div>
//                       </div>
//                     ))
//                   )}
//                 </div>
//               )}

//               {/* TAB 4: PROFILE & SPECIAL DATES */}
//               {activeTab === 'profile' && (
//                 <form onSubmit={handleSaveProfile} className="space-y-3.5 text-xs">
//                   <div className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-amber-900">
//                     <Sparkles className="h-4 w-4 shrink-0 text-amber-600" />
//                     <span>
//                       Save your Birthday or Anniversary to unlock special discount offers from{' '}
//                       <strong>{brandName}</strong>!
//                     </span>
//                   </div>

//                   <div>
//                     <label className="block font-semibold text-slate-700">Full Name</label>
//                     <input
//                       type="text"
//                       value={profileName}
//                       onChange={(e) => setProfileName(e.target.value)}
//                       placeholder="Your Name"
//                       className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
//                     />
//                   </div>

//                   <div className="grid grid-cols-2 gap-3">
//                     <div>
//                       <label className="block font-semibold text-slate-700">Birthday</label>
//                       <input
//                         type="date"
//                         value={dob}
//                         onChange={(e) => setDob(e.target.value)}
//                         className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
//                       />
//                     </div>
//                     <div>
//                       <label className="block font-semibold text-slate-700">Anniversary</label>
//                       <input
//                         type="date"
//                         value={anniversary}
//                         onChange={(e) => setAnniversary(e.target.value)}
//                         className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
//                       />
//                     </div>
//                   </div>

//                   <div className="grid grid-cols-2 gap-3">
//                     <div>
//                       <label className="block font-semibold text-slate-700">
//                         Other Event (optional)
//                       </label>
//                       <input
//                         type="text"
//                         value={customEventLabel}
//                         onChange={(e) => setCustomEventLabel(e.target.value)}
//                         placeholder="e.g., Kid's Birthday"
//                         className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
//                       />
//                     </div>
//                     <div>
//                       <label className="block font-semibold text-slate-700">Event Date</label>
//                       <input
//                         type="date"
//                         value={customEventDate}
//                         onChange={(e) => setCustomEventDate(e.target.value)}
//                         className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
//                       />
//                     </div>
//                   </div>

//                   <button
//                     type="submit"
//                     disabled={savingProfile}
//                     className="w-full rounded-xl bg-orange-600 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50"
//                   >
//                     {savingProfile ? 'Saving...' : 'Save Profile & Special Dates'}
//                   </button>
//                 </form>
//               )}
//             </div>
//           )}
//         </div>
//       </div>
//     </div>
//   );
// };