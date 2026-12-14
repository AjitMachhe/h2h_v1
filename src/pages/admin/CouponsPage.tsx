import React, { useCallback, useEffect, useState } from 'react';
import {
  Ticket,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Percent,
  IndianRupee,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';
import { FeatureGate } from '@/components/FeatureGate';

interface CouponRow {
  id: string;
  organization_id: string;
  outlet_id: string | null;
  code: string;
  discount_type: 'percentage' | 'flat';
  discount_value: number;
  min_order_amount: number;
  max_discount_amount: number | null;
  usage_limit: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

export const CouponsPage: React.FC = () => {
  const { activeOrg, activeOutlet } = useTenant();

  const [coupons, setCoupons] = useState<CouponRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'flat'>('flat');
  const [discountValue, setDiscountValue] = useState<string>('100');
  const [minOrderAmount, setMinOrderAmount] = useState<string>('399');
  const [maxDiscountAmount, setMaxDiscountAmount] = useState<string>('');
  const [usageLimit, setUsageLimit] = useState<string>('100');
  const [expiresAt, setExpiresAt] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadCoupons = useCallback(async () => {
    if (!activeOrg?.id) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('coupons')
      .select('*')
      .eq('organization_id', activeOrg.id)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setCoupons(data as CouponRow[]);
    }
    setLoading(false);
  }, [activeOrg?.id]);

  useEffect(() => {
    loadCoupons();
  }, [loadCoupons]);

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !code.trim()) return;
    setSaving(true);
    setFeedback(null);

    const normalizedCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');

    const { error } = await supabase.from('coupons').insert({
      organization_id: activeOrg.id,
      outlet_id: activeOutlet?.id ?? null,
      code: normalizedCode,
      discount_type: discountType,
      discount_value: Math.max(1, Number(discountValue) || 0),
      min_order_amount: Math.max(0, Number(minOrderAmount) || 0),
      max_discount_amount:
        maxDiscountAmount.trim() !== '' ? Math.max(0, Number(maxDiscountAmount)) : null,
      usage_limit: usageLimit.trim() !== '' ? Math.max(1, Number(usageLimit)) : null,
      expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      is_active: true,
    });

    if (error) {
      setFeedback({ type: 'error', text: error.message });
      setSaving(false);
      return;
    }

    setCode('');
    setFeedback({ type: 'success', text: `Promo code ${normalizedCode} created!` });
    setSaving(false);
    await loadCoupons();
  };

  const handleToggleActive = async (coupon: CouponRow) => {
    const nextState = !coupon.is_active;
    await supabase.from('coupons').update({ is_active: nextState }).eq('id', coupon.id);
    await loadCoupons();
  };

  const handleDeleteCoupon = async (id: string) => {
    await supabase.from('coupons').delete().eq('id', id);
    await loadCoupons();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Coupons &amp; Promotions Engine</h1>
        <p className="text-sm text-slate-500">
          Create promo codes like <code className="font-mono font-bold">WELCOME100</code> or{' '}
          <code className="font-mono font-bold">WEEKEND20</code> to boost repeat direct orders.
        </p>
      </div>

      <FeatureGate
        feature="coupons_offers"
        title="Coupons & Promotions Require Growth Plan (₹599/mo) or Above"
        description="Upgrade to Growth to run custom discount codes, minimum cart promos, and limited-time festival offers."
      >
        {/* Create Coupon Form */}
        <form
          onSubmit={handleCreateCoupon}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
            <Ticket className="h-5 w-5 text-orange-600" />
            Create New Promo Code
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Coupon Code *
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g., WELCOME100"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm font-bold uppercase focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Discount Type</label>
              <select
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as 'percentage' | 'flat')}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium focus:border-orange-500 focus:outline-none"
              >
                <option value="flat">Flat Discount (₹)</option>
                <option value="percentage">Percentage Off (%)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Discount Value ({discountType === 'flat' ? '₹' : '%'}) *
              </label>
              <input
                type="number"
                required
                min={1}
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Minimum Order Value (₹)
              </label>
              <input
                type="number"
                min={0}
                value={minOrderAmount}
                onChange={(e) => setMinOrderAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Total Usage Limit (Optional)
              </label>
              <input
                type="number"
                min={1}
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                placeholder="Unlimited if blank"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>
          </div>

          {discountType === 'percentage' && (
            <div className="max-w-xs">
              <label className="block text-xs font-semibold text-slate-700">
                Max Discount Cap (₹ Optional)
              </label>
              <input
                type="number"
                min={0}
                value={maxDiscountAmount}
                onChange={(e) => setMaxDiscountAmount(e.target.value)}
                placeholder="e.g., 150"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
              />
            </div>
          )}

          {feedback && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                feedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              {feedback.text}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {saving ? 'Creating...' : 'Create Coupon'}
            </button>
          </div>
        </form>

        {/* Active Coupons List */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {!loading &&
            coupons.map((c) => (
              <div
                key={c.id}
                className={`flex flex-col justify-between rounded-2xl border p-4 shadow-2xs ${
                  c.is_active ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-100/70 opacity-75'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="rounded-lg border border-dashed border-orange-400 bg-orange-50 px-3 py-1 font-mono text-sm font-extrabold text-orange-700">
                      {c.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(c)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        c.is_active
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {c.is_active ? 'Active' : 'Paused'}
                    </button>
                  </div>

                  <div className="mt-3 flex items-center gap-1.5 text-lg font-extrabold text-slate-900">
                    {c.discount_type === 'flat' ? (
                      <>
                        <IndianRupee className="h-4 w-4 text-orange-600" />
                        <span>{c.discount_value} OFF</span>
                      </>
                    ) : (
                      <>
                        <Percent className="h-4 w-4 text-orange-600" />
                        <span>{c.discount_value}% OFF</span>
                      </>
                    )}
                  </div>

                  <div className="mt-1 space-y-1 text-xs text-slate-500">
                    <div>Min Order: ₹{c.min_order_amount}</div>
                    <div>
                      Used: {c.used_count} / {c.usage_limit ?? '∞'}
                    </div>
                    {c.expires_at && (
                      <div className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        Expires: {new Date(c.expires_at).toLocaleDateString('en-IN')}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex justify-end border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => handleDeleteCoupon(c.id)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
        </div>
      </FeatureGate>
    </div>
  );
};