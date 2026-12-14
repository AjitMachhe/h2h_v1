import React, { useState } from 'react';
import {
  Wallet,
  X,
  Search,
  Copy,
  Check,
  Share2,
  ArrowDownLeft,
  ArrowUpRight,
  Gift,
  AlertCircle,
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

interface CustomerWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  organizationId: string;
  brandName: string;
  outletSlug: string;
  initialPhone?: string;
  onWalletLoaded?: (walletData: CustomerWalletHubData) => void;
}

export const CustomerWalletModal: React.FC<CustomerWalletModalProps> = ({
  isOpen,
  onClose,
  organizationId,
  brandName,
  outletSlug,
  initialPhone = '',
  onWalletLoaded,
}) => {
  const [phoneInput, setPhoneInput] = useState(initialPhone);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hubData, setHubData] = useState<CustomerWalletHubData | null>(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    const { data, error } = await supabase.rpc('get_customer_wallet_hub', {
      p_organization_id: organizationId,
      p_phone: phoneInput,
    });

    if (error) {
      setErrorMsg(error.message);
      setLoading(false);
      return;
    }

    const parsed = data as CustomerWalletHubData;
    setHubData(parsed);
    if (onWalletLoaded) {
      onWalletLoaded(parsed);
    }
    setLoading(false);
  };

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
  const shareableLink = hubData?.referral_code
    ? `${originUrl}/r/${outletSlug}?ref=${hubData.referral_code}`
    : '';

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

  const handleWhatsAppShare = () => {
    if (!shareableLink) return;
    const msg = encodeURIComponent(
      `Order directly from ${brandName} using my VIP link & get exclusive rewards! 🍽️👉 ${shareableLink}`
    );
    window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-100 text-orange-600">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                My Wallet &amp; Refer Friends
              </h3>
              <p className="text-xs text-slate-500">
                Exclusive rewards redeemable at <strong>{brandName}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Phone Lookup Form */}
        <form onSubmit={handleLookup} className="mt-4 flex gap-2">
          <input
            type="tel"
            required
            maxLength={10}
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="Enter 10-digit mobile number"
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:border-orange-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || phoneInput.length < 10}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Search className="h-3.5 w-3.5" />
            {loading ? 'Checking...' : 'Check Wallet'}
          </button>
        </form>

        {errorMsg && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMsg}
          </div>
        )}

        {/* Not Found Yet State */}
        {hubData && !hubData.found && (
          <div className="mt-5 rounded-2xl border border-dashed border-orange-200 bg-orange-50/60 p-5 text-center">
            <Gift className="mx-auto h-8 w-8 text-orange-600" />
            <h4 className="mt-2 text-sm font-bold text-slate-900">
              No Wallet Account Yet for {hubData.phone}
            </h4>
            <p className="mt-1 text-xs text-slate-600">
              Place your first order at <strong>{brandName}</strong> to unlock your personal VIP referral link and start earning wallet cash!
            </p>
          </div>
        )}

        {/* Found Wallet & Affiliate Hub */}
        {hubData && hubData.found && (
          <div className="mt-5 space-y-5">
            {/* Balance Card */}
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-900 p-4 text-center text-white">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Wallet Balance
                </div>
                <div className="mt-1 text-xl font-extrabold text-orange-400">
                  ₹{Number(hubData.wallet_balance ?? 0).toFixed(0)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Total Earned
                </div>
                <div className="mt-1 text-xl font-extrabold text-emerald-400">
                  ₹{Number(hubData.total_earned_wallet ?? 0).toFixed(0)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Friends Referred
                </div>
                <div className="mt-1 text-xl font-extrabold text-white">
                  {hubData.referrals_count ?? 0}
                </div>
              </div>
            </div>

            {/* Shareable Referral Link Box */}
            <div className="rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
              <div className="text-xs font-extrabold text-orange-900">
                Share your link — earn wallet cash every time your friends order from {brandName}!
              </div>
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-orange-200 bg-white px-3 py-2">
                <input
                  type="text"
                  readOnly
                  value={shareableLink}
                  className="w-full bg-transparent font-mono text-[11px] text-slate-700 focus:outline-none"
                />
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
                      Copied Link!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleWhatsAppShare}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share on WhatsApp
                </button>
              </div>
            </div>

            {/* Recent Wallet History */}
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Recent Wallet Activity
              </div>
              {!hubData.transactions || hubData.transactions.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  No wallet credits or redemptions yet. Share your link above to earn!
                </p>
              ) : (
                <div className="mt-2 max-h-48 space-y-2 overflow-y-auto">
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
      </div>
    </div>
  );
};