import React, { useEffect, useState } from 'react';
import {
  Save,
  Upload,
  CheckCircle2,
  AlertCircle,
  Building2,
  MapPin,
  Leaf,
  Globe,
  Code2,
  Copy,
  Check,
  Share2,
  Gift,
  Plus,
  X,
  ExternalLink,
  Store,
  Edit3,
  Trash2,
  Clock,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { FeatureGate } from '@/components/FeatureGate';
import { DeliveryZoneMap } from '@/components/DeliveryZoneMap';
import type { Outlet } from '@/types/database';

export interface OperatingSessionConfig {
  enabled: boolean;
  open: string;
  close: string;
}

export interface OperatingHoursConfig {
  morning: OperatingSessionConfig;
  evening: OperatingSessionConfig;
}

type ProfileTab = 'brand' | 'hours' | 'branches' | 'delivery' | 'growth';

const DEFAULT_OPERATING_HOURS: OperatingHoursConfig = {
  morning: { enabled: true, open: '11:00', close: '15:30' },
  evening: { enabled: true, open: '19:00', close: '23:00' },
};

const TABS: { id: ProfileTab; label: string; icon: React.ElementType }[] = [
  { id: 'brand', label: 'Brand & Info', icon: Building2 },
  { id: 'hours', label: 'Operating Hours', icon: Clock },
  { id: 'branches', label: 'Branches', icon: Store },
  { id: 'delivery', label: 'Delivery Map', icon: MapPin },
  { id: 'growth', label: 'Widget & Rewards', icon: Gift },
];

export const RestaurantProfilePage: React.FC = () => {
  const { isSuperAdmin, primaryRole } = useAuth();
  const {
    activeOrg,
    outlets,
    activeOutlet,
    activeOutletSettings,
    planEvaluation,
    selectOutlet,
    refreshTenantData,
    loading,
  } = useTenant();

  const [activeTab, setActiveTab] = useState<ProfileTab>('brand');

  // Brand (Organization) fields
  const [brandName, setBrandName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');

  // Outlet (Branch) fields
  const [outletName, setOutletName] = useState('');
  const [slug, setSlug] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [gstin, setGstin] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [isPureVeg, setIsPureVeg] = useState(false);
  const [isMarketplaceListed, setIsMarketplaceListed] = useState(false);
  const [coverUrl, setCoverUrl] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [defaultRadiusKm, setDefaultRadiusKm] = useState<number>(8);

  // Dual-Session Operating Hours (Morning & Evening)
  const [operatingHours, setOperatingHours] = useState<OperatingHoursConfig>(
    DEFAULT_OPERATING_HOURS
  );

  // Add / Edit Branch Modal
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Outlet | null>(null);
  const [branchNameInput, setBranchNameInput] = useState('');
  const [branchSlugInput, setBranchSlugInput] = useState('');
  const [branchCityInput, setBranchCityInput] = useState('');
  const [branchPhoneInput, setBranchPhoneInput] = useState('');
  const [savingBranch, setSavingBranch] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [deletingBranchId, setDeletingBranchId] = useState<string | null>(null);

  // Embed Widget & Smart-Links copy state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Brand Affiliate & Loyalty Program Configurator (loyalty_programs)
  const [loyaltyProgramId, setLoyaltyProgramId] = useState<string | null>(null);
  const [affiliateEnabled, setAffiliateEnabled] = useState(true);
  const [rewardType, setRewardType] = useState<'percentage' | 'flat'>('percentage');
  const [rewardValue, setRewardValue] = useState<number>(5);
  const [isRecurring, setIsRecurring] = useState<boolean>(true);
  const [maxWalletRedeemPct, setMaxWalletRedeemPct] = useState<number>(20);
  const [savingAffiliate, setSavingAffiliate] = useState(false);
  const [affiliateFeedback, setAffiliateFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const effectiveRole = primaryRole ?? 'hq_owner';
  const canManageBranches =
    isSuperAdmin || effectiveRole === 'hq_owner' || effectiveRole === 'area_manager';
  const canAddMoreOutlets = !planEvaluation.hasReachedOutletLimit && canManageBranches;

  // Support deep links like /admin/profile#delivery-zones
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#delivery-zones') {
      setActiveTab('delivery');
    }
  }, []);

  useEffect(() => {
    if (activeOrg) {
      setBrandName(activeOrg.brand_name ?? '');
      setLogoUrl(activeOrg.logo_url ?? '');
    }
    if (activeOutlet) {
      setOutletName(activeOutlet.name ?? '');
      setSlug(activeOutlet.slug ?? '');
      setEmail(activeOutlet.email ?? '');
      setPhone(activeOutlet.phone ?? '');
      setWhatsappPhone(activeOutlet.whatsapp_phone ?? '');
      setDescription(activeOutlet.description ?? '');
      setAddress(activeOutlet.address ?? '');
      setCity(activeOutlet.city ?? '');
      setStateName(activeOutlet.state ?? '');
      setPincode(activeOutlet.pincode ?? '');
      setGstin(activeOutlet.gstin ?? '');
      setFssaiNumber(activeOutlet.fssai_number ?? '');
      setIsPureVeg(Boolean(activeOutlet.is_pure_veg));
      setIsMarketplaceListed(Boolean(activeOutlet.is_marketplace_listed));
      setCoverUrl(activeOutlet.cover_url ?? '');
      setLatitude(activeOutlet.latitude !== null ? Number(activeOutlet.latitude) : null);
      setLongitude(activeOutlet.longitude !== null ? Number(activeOutlet.longitude) : null);
    }
    if (activeOutletSettings) {
      setDefaultRadiusKm(Number(activeOutletSettings.max_delivery_radius_km) || 8);
      const rawHours = (
        activeOutletSettings as { operating_hours?: Partial<OperatingHoursConfig> | null }
      ).operating_hours;
      setOperatingHours({
        morning: {
          enabled: rawHours?.morning?.enabled ?? true,
          open: rawHours?.morning?.open ?? '11:00',
          close: rawHours?.morning?.close ?? '15:30',
        },
        evening: {
          enabled: rawHours?.evening?.enabled ?? true,
          open: rawHours?.evening?.open ?? '19:00',
          close: rawHours?.evening?.close ?? '23:00',
        },
      });
    }
  }, [activeOrg, activeOutlet, activeOutletSettings]);

  useEffect(() => {
    const loadAffiliateConfig = async () => {
      if (!activeOrg?.id) return;
      const { data } = await supabase
        .from('loyalty_programs')
        .select('*')
        .eq('organization_id', activeOrg.id)
        .maybeSingle();

      if (data) {
        setLoyaltyProgramId(data.id);
        setAffiliateEnabled(Boolean(data.is_enabled));
        setRewardType(data.reward_type === 'flat' ? 'flat' : 'percentage');
        setRewardValue(Number(data.reward_value) || 5);
        setIsRecurring(Boolean(data.is_recurring));
        setMaxWalletRedeemPct(Number(data.max_wallet_redeem_pct) || 20);
      } else {
        setLoyaltyProgramId(null);
      }
    };
    loadAffiliateConfig();
  }, [activeOrg?.id]);

  const uploadAsset = async (file: File, folder: 'logos' | 'covers') => {
    if (!activeOrg) return null;
    const ext = file.name.split('.').pop() || 'png';
    const filePath = `${activeOrg.id}/${folder}/${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('restaurant-assets')
      .upload(filePath, file, { upsert: true });

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    const { data } = supabase.storage.from('restaurant-assets').getPublicUrl(filePath);
    return data.publicUrl;
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setFeedback(null);
    try {
      const publicUrl = await uploadAsset(file, 'logos');
      if (publicUrl) setLogoUrl(publicUrl);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Logo upload failed.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    setFeedback(null);
    try {
      const publicUrl = await uploadAsset(file, 'covers');
      if (publicUrl) setCoverUrl(publicUrl);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Cover upload failed.',
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !activeOutlet) return;

    setSaving(true);
    setFeedback(null);

    const sanitizedSlug = slug
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const { error: orgError } = await supabase
      .from('organizations')
      .update({
        brand_name: brandName.trim(),
        logo_url: logoUrl.trim() || null,
      })
      .eq('id', activeOrg.id);

    if (orgError) {
      setFeedback({ type: 'error', text: `Brand update failed: ${orgError.message}` });
      setSaving(false);
      return;
    }

    const { error: outletError } = await supabase
      .from('outlets')
      .update({
        name: outletName.trim(),
        slug: sanitizedSlug || activeOutlet.slug,
        email: email.trim() || null,
        phone: phone.trim() || null,
        whatsapp_phone: whatsappPhone.trim() || null,
        description: description.trim() || null,
        address: address.trim() || null,
        city: city.trim() || null,
        state: stateName.trim() || null,
        pincode: pincode.trim() || null,
        gstin: gstin.trim().toUpperCase() || null,
        fssai_number: fssaiNumber.trim() || null,
        is_pure_veg: isPureVeg,
        is_marketplace_listed: isMarketplaceListed,
        cover_url: coverUrl.trim() || null,
        latitude,
        longitude,
      })
      .eq('id', activeOutlet.id);

    if (outletError) {
      setFeedback({ type: 'error', text: `Outlet update failed: ${outletError.message}` });
      setSaving(false);
      return;
    }

    const { error: settingsError } = await supabase
      .from('outlet_settings')
      .upsert(
        {
          outlet_id: activeOutlet.id,
          operating_hours: operatingHours,
        },
        { onConflict: 'outlet_id' }
      );

    if (settingsError) {
      setFeedback({
        type: 'error',
        text: `Operating hours update failed: ${settingsError.message}`,
      });
      setSaving(false);
      return;
    }

    await refreshTenantData();
    setSaving(false);
    setFeedback({
      type: 'success',
      text: 'Profile and operating hours saved.',
    });
  };

  const openCreateBranchModal = () => {
    setEditingBranch(null);
    setBranchNameInput('');
    setBranchSlugInput('');
    setBranchCityInput('');
    setBranchPhoneInput('');
    setBranchError(null);
    setShowBranchModal(true);
  };

  const openEditBranchModal = (branch: Outlet) => {
    setEditingBranch(branch);
    setBranchNameInput(branch.name);
    setBranchSlugInput(branch.slug);
    setBranchCityInput(branch.city ?? '');
    setBranchPhoneInput(branch.phone ?? '');
    setBranchError(null);
    setShowBranchModal(true);
  };

  const handleSaveBranchModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !branchNameInput.trim()) return;
    setSavingBranch(true);
    setBranchError(null);

    const cleanSlug = branchSlugInput
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');

    if (editingBranch) {
      const { error } = await supabase
        .from('outlets')
        .update({
          name: branchNameInput.trim(),
          slug: cleanSlug || editingBranch.slug,
          city: branchCityInput.trim() || null,
          phone: branchPhoneInput.trim() || null,
        })
        .eq('id', editingBranch.id);

      if (error) {
        setBranchError(error.message);
        setSavingBranch(false);
        return;
      }

      await refreshTenantData();
      setFeedback({ type: 'success', text: `Updated branch "${branchNameInput.trim()}".` });
    } else {
      const slugBase = branchNameInput
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const generatedSlug =
        cleanSlug || `${slugBase || 'branch'}-${Math.random().toString(36).substring(2, 6)}`;

      const { data, error } = await supabase
        .from('outlets')
        .insert({
          organization_id: activeOrg.id,
          name: branchNameInput.trim(),
          slug: generatedSlug,
          city: branchCityInput.trim() || null,
          phone: branchPhoneInput.trim() || null,
        })
        .select('id')
        .single();

      if (error) {
        setBranchError(error.message);
        setSavingBranch(false);
        return;
      }

      await refreshTenantData();
      await planEvaluation.refreshUsage();
      if (data?.id) {
        selectOutlet(data.id);
      }
      setFeedback({ type: 'success', text: `Created branch "${branchNameInput.trim()}".` });
    }

    setSavingBranch(false);
    setShowBranchModal(false);
    setEditingBranch(null);
  };

  const handleDeleteBranch = async (branch: Outlet) => {
    if (outlets.length <= 1) {
      setFeedback({
        type: 'error',
        text: 'You cannot delete the only remaining branch of your restaurant.',
      });
      return;
    }

    const confirmed = window.confirm(
      `Delete branch "${branch.name}"? This will permanently remove its delivery zones, branch menu items, and branch settings.`
    );
    if (!confirmed) return;

    setDeletingBranchId(branch.id);
    setFeedback(null);

    const { error } = await supabase.from('outlets').delete().eq('id', branch.id);

    if (error) {
      setFeedback({ type: 'error', text: `Failed to delete branch: ${error.message}` });
      setDeletingBranchId(null);
      return;
    }

    const remaining = outlets.filter((o) => o.id !== branch.id);
    if (activeOutlet?.id === branch.id && remaining[0]) {
      selectOutlet(remaining[0].id);
    }

    await refreshTenantData();
    await planEvaluation.refreshUsage();
    setDeletingBranchId(null);
    setFeedback({ type: 'success', text: `Deleted branch "${branch.name}".` });
  };

  const handleSaveAffiliateProgram = async () => {
    if (!activeOrg) return;
    setSavingAffiliate(true);
    setAffiliateFeedback(null);

    const payload = {
      organization_id: activeOrg.id,
      is_enabled: affiliateEnabled,
      reward_type: rewardType,
      reward_value: Math.max(0, Number(rewardValue) || 0),
      is_recurring: isRecurring,
      max_wallet_redeem_pct: Math.max(1, Math.min(100, Number(maxWalletRedeemPct) || 20)),
      updated_at: new Date().toISOString(),
    };

    if (loyaltyProgramId) {
      const { error } = await supabase
        .from('loyalty_programs')
        .update(payload)
        .eq('id', loyaltyProgramId);

      if (error) {
        setAffiliateFeedback({ type: 'error', text: error.message });
        setSavingAffiliate(false);
        return;
      }
    } else {
      const { data, error } = await supabase
        .from('loyalty_programs')
        .insert(payload)
        .select('id')
        .single();

      if (error) {
        setAffiliateFeedback({ type: 'error', text: error.message });
        setSavingAffiliate(false);
        return;
      }
      if (data?.id) setLoyaltyProgramId(data.id);
    }

    setAffiliateFeedback({
      type: 'success',
      text: `Referral wallet rules saved for ${activeOrg.brand_name}.`,
    });
    setSavingAffiliate(false);
  };

  const copyToClipboard = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      // Fallback ignored
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading restaurant profile...
      </div>
    );
  }

  if (!activeOrg || !activeOutlet) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
        No active restaurant organization found for this account.
      </div>
    );
  }

  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
  const baseStorefrontUrl = `${originUrl}/r/${slug || activeOutlet.slug}`;

  const floatingWidgetSnippet = `<!-- H2H Direct Ordering Floating Button (${brandName || activeOrg.brand_name}) -->
<a href="${baseStorefrontUrl}?source=website_widget"
   target="_blank"
   rel="noopener noreferrer"
   style="position:fixed;bottom:24px;right:24px;z-index:9999;background:#ea580c;color:#ffffff;font-family:system-ui,-apple-system,sans-serif;font-weight:700;font-size:15px;padding:14px 22px;border-radius:9999px;text-decoration:none;box-shadow:0 10px 25px rgba(234,88,12,0.35);display:inline-flex;align-items:center;gap:8px;">
  <span>🍽️ See MENU &amp; Order</span>
</a>`;

  const socialSmartLinks = [
    {
      id: 'instagram',
      label: 'Instagram Bio',
      url: `${baseStorefrontUrl}?source=instagram`,
    },
    {
      id: 'facebook',
      label: 'Facebook Button',
      url: `${baseStorefrontUrl}?source=facebook`,
    },
    {
      id: 'google',
      label: 'Google Business',
      url: `${baseStorefrontUrl}?source=google`,
    },
  ];

  const inputClass =
    'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/10';
  const labelClass = 'block text-xs font-medium text-slate-600';

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={brandName || activeOrg.brand_name}
              className="h-12 w-12 rounded-xl border border-slate-200 object-cover"
            />
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white">
              {(brandName || activeOrg.brand_name || 'H2').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              {brandName || activeOrg.brand_name}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{outletName || activeOutlet.name}</span>
              <span>•</span>
              <a
                href={baseStorefrontUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-orange-600 hover:underline"
              >
                /r/{slug || activeOutlet.slug}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>

        {(activeTab === 'brand' || activeTab === 'hours') && (
          <button
            type="submit"
            form="profile-main-form"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        )}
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

      {/* Minimalist Tab Bar */}
      <div className="border-b border-slate-200">
        <div className="-mb-px flex gap-1 overflow-x-auto">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                  isActive
                    ? 'border-orange-600 text-orange-600'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
                {tab.id === 'branches' && (
                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                    {outlets.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Form wrapping Brand & Operating Hours tabs */}
      <form
        id="profile-main-form"
        onSubmit={handleSaveProfile}
        className={activeTab === 'brand' || activeTab === 'hours' ? 'block' : 'hidden'}
      >
        {/* TAB 1: BRAND & INFO */}
        {activeTab === 'brand' && (
          <div className="space-y-5">
            {/* Media Card */}
            <div className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3">
              <div>
                <div className="text-xs font-semibold text-slate-800">Logo</div>
                <p className="text-[11px] text-slate-500">Square 256×256 recommended</p>
                <div className="mt-3 flex items-center gap-3">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Logo"
                      className="h-14 w-14 rounded-xl border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-[10px] text-slate-400">
                      No logo
                    </div>
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingLogo ? 'Uploading...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-slate-800">Cover Banner</div>
                    <p className="text-[11px] text-slate-500">Wide 1200×400 for storefront top</p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingCover ? 'Uploading...' : 'Upload Cover'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCoverUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt="Cover"
                    className="mt-3 h-20 w-full rounded-xl border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="mt-3 flex h-20 w-full items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400">
                    No cover banner uploaded
                  </div>
                )}
              </div>
            </div>

            {/* Identity Card */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Identity &amp; Storefront
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>HQ Brand Name *</label>
                  <input
                    type="text"
                    required
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Outlet / Branch Name *</label>
                  <input
                    type="text"
                    required
                    value={outletName}
                    onChange={(e) => setOutletName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Storefront URL Slug *</label>
                  <div className="mt-1 flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/10">
                    <span className="text-slate-400">/r/</span>
                    <input
                      type="text"
                      required
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      className="w-full bg-transparent py-2 pl-1 text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Tagline / Cuisine</label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g., Authentic Thali, Biryani & Tandoor"
                    className={inputClass}
                  />
                </div>
              </div>
            </div>

            {/* Address, Contact & Compliance */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Location, Contact &amp; Compliance
              </h2>
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className={labelClass}>Street Address</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Shop No. 4, Station Road..."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Pincode</label>
                  <input
                    type="text"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="416001"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className={labelClass}>Manager Phone</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>WhatsApp Alerts</label>
                  <input
                    type="tel"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>FSSAI Number</label>
                  <input
                    type="text"
                    maxLength={14}
                    value={fssaiNumber}
                    onChange={(e) => setFssaiNumber(e.target.value)}
                    placeholder="14 digits"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>GSTIN</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder="27AABCU9603R1ZM"
                    className={`${inputClass} uppercase`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={isPureVeg}
                    onChange={(e) => setIsPureVeg(e.target.checked)}
                    className="h-4 w-4 accent-green-600"
                  />
                  <Leaf className="h-3.5 w-3.5 text-green-600" />
                  100% Pure Veg
                </label>

                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={isMarketplaceListed}
                    onChange={(e) => setIsMarketplaceListed(e.target.checked)}
                    className="h-4 w-4 accent-orange-600"
                  />
                  <Globe className="h-3.5 w-3.5 text-blue-600" />
                  List in Public Marketplace
                </label>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: OPERATING HOURS */}
        {activeTab === 'hours' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-4">
              <h2 className="text-sm font-bold text-slate-900">Operating Sessions</h2>
              <p className="text-xs text-slate-500">
                Outside these hours, your live storefront automatically shows a closed banner.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {(['morning', 'evening'] as const).map((sessionKey) => {
                const session = operatingHours[sessionKey];
                const isMorning = sessionKey === 'morning';
                return (
                  <div
                    key={sessionKey}
                    className={`rounded-xl border p-4 transition ${
                      session.enabled
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-200 bg-slate-50 opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {isMorning ? 'Morning / Lunch' : 'Evening / Dinner'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {isMorning ? 'e.g., 11:00 AM – 3:30 PM' : 'e.g., 7:00 PM – 11:00 PM'}
                        </div>
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={session.enabled}
                          onChange={(e) =>
                            setOperatingHours((prev) => ({
                              ...prev,
                              [sessionKey]: { ...prev[sessionKey], enabled: e.target.checked },
                            }))
                          }
                          className="h-4 w-4 accent-orange-600"
                        />
                        {session.enabled ? 'Open' : 'Closed'}
                      </label>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>Opens At</label>
                        <input
                          type="time"
                          disabled={!session.enabled}
                          value={session.open}
                          onChange={(e) =>
                            setOperatingHours((prev) => ({
                              ...prev,
                              [sessionKey]: { ...prev[sessionKey], open: e.target.value },
                            }))
                          }
                          className={`${inputClass} disabled:bg-slate-100`}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Closes At</label>
                        <input
                          type="time"
                          disabled={!session.enabled}
                          value={session.close}
                          onChange={(e) =>
                            setOperatingHours((prev) => ({
                              ...prev,
                              [sessionKey]: { ...prev[sessionKey], close: e.target.value },
                            }))
                          }
                          className={`${inputClass} disabled:bg-slate-100`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </form>

      {/* TAB 3: BRANCHES */}
      {activeTab === 'branches' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Outlets ({outlets.length} of{' '}
                {planEvaluation.maxOutlets >= 999 ? 'Unlimited' : planEvaluation.maxOutlets})
              </h2>
              <p className="text-xs text-slate-500">
                Manage branches under {activeOrg.brand_name}.
              </p>
            </div>

            {canAddMoreOutlets ? (
              <button
                type="button"
                onClick={openCreateBranchModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Branch
              </button>
            ) : (
              <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
                Upgrade for multi-branch
              </span>
            )}
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {outlets.map((out) => {
              const isSelected = out.id === activeOutlet.id;
              return (
                <div
                  key={out.id}
                  onClick={() => selectOutlet(out.id)}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-3 text-xs transition ${
                    isSelected ? 'bg-orange-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isSelected ? 'bg-orange-600' : 'bg-slate-300'
                      }`}
                    />
                    <div>
                      <div className="font-semibold text-slate-900">
                        {out.name}{' '}
                        {isSelected && (
                          <span className="ml-1.5 rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-700">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        /r/{out.slug}
                        {out.city ? ` • ${out.city}` : ''}
                      </div>
                    </div>
                  </div>

                  {canManageBranches && (
                    <div
                      className="flex shrink-0 items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openEditBranchModal(out)}
                        title="Edit Branch"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {outlets.length > 1 && (
                        <button
                          type="button"
                          disabled={deletingBranchId === out.id}
                          onClick={() => handleDeleteBranch(out)}
                          title="Delete Branch"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: DELIVERY MAP */}
      {activeTab === 'delivery' && (
        <div
          id="delivery-zones"
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
        >
          <div>
            <h2 className="text-sm font-bold text-slate-900">Delivery Zone Map</h2>
            <p className="text-xs text-slate-500">
              Pin your kitchen GPS location and configure delivery radius, fees, and minimum order rules.
            </p>
          </div>

          <FeatureGate
            feature="delivery_management"
            title="Delivery Zone Map Requires Growth Plan (₹599/mo) or Above"
            description="Upgrade to Growth to set interactive GPS kitchen coordinates, multi-radius delivery fees, and minimum order rules."
          >
            <DeliveryZoneMap
              outletId={activeOutlet.id}
              outletName={outletName || activeOutlet.name}
              latitude={latitude}
              longitude={longitude}
              defaultRadiusKm={defaultRadiusKm}
              onCoordinatesChange={(lat, lng) => {
                setLatitude(lat);
                setLongitude(lng);
              }}
              onDefaultRadiusChange={(r) => setDefaultRadiusKm(r)}
            />
          </FeatureGate>
        </div>
      )}

      {/* TAB 5: WIDGET & REWARDS */}
      {activeTab === 'growth' && (
        <div className="space-y-5">
          {/* Referral Wallet Card */}
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Customer Referral Wallet
              </h2>
              <p className="text-xs text-slate-500">
                Wallet credits are redeemable strictly at {activeOrg.brand_name}.
              </p>
            </div>

            <FeatureGate
              feature="loyalty_referral"
              title="Affiliate Referral Wallet Requires Growth Plan (₹599/mo) or Above"
              description="Upgrade to Growth to reward customers when they refer friends and drive repeat direct orders."
            >
              <div className="space-y-4">
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      Enable Referral Links
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Issue personal `?ref=CODE` links after every customer order.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={affiliateEnabled}
                    onChange={(e) => setAffiliateEnabled(e.target.checked)}
                    className="h-4 w-4 accent-orange-600"
                  />
                </label>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className={labelClass}>Reward Type</label>
                    <select
                      value={rewardType}
                      onChange={(e) => setRewardType(e.target.value as 'percentage' | 'flat')}
                      className={inputClass}
                    >
                      <option value="percentage">Percentage (%)</option>
                      <option value="flat">Flat Amount (₹)</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>
                      Value ({rewardType === 'percentage' ? '%' : '₹'})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={rewardValue}
                      onChange={(e) => setRewardValue(Number(e.target.value))}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Max Redeem per Order (%)</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={maxWalletRedeemPct}
                      onChange={(e) => setMaxWalletRedeemPct(Number(e.target.value))}
                      className={inputClass}
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    className="h-4 w-4 accent-orange-600"
                  />
                  Recurring reward on every repeat order from referred friends
                </label>

                {affiliateFeedback && (
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                      affiliateFeedback.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    {affiliateFeedback.text}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={savingAffiliate}
                    onClick={handleSaveAffiliateProgram}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingAffiliate ? 'Saving...' : 'Save Reward Rules'}
                  </button>
                </div>
              </div>
            </FeatureGate>
          </div>

          {/* Website Widget & Smart Links Card */}
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-slate-600" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Website Embed Button</h2>
                  <p className="text-xs text-slate-500">
                    Paste this floating button snippet into your website HTML.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard('widget', floatingWidgetSnippet)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copiedKey === 'widget' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy HTML
                  </>
                )}
              </button>
            </div>

            <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300">
              {floatingWidgetSnippet}
            </pre>

            <div className="pt-2">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Share2 className="h-3.5 w-3.5 text-slate-500" />
                Source-Tracked Links
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {socialSmartLinks.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800">{item.label}</div>
                      <div className="truncate text-[10px] text-slate-400">
                        ?source={item.id}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(item.id, item.url)}
                      className="shrink-0 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      title="Copy link"
                    >
                      {copiedKey === item.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Branch Modal */}
      {showBranchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingBranch ? `Edit ${editingBranch.name}` : 'Add Branch'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowBranchModal(false);
                  setEditingBranch(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBranchModal} className="mt-4 space-y-3.5">
              <div>
                <label className={labelClass}>Branch Name *</label>
                <input
                  type="text"
                  required
                  value={branchNameInput}
                  onChange={(e) => setBranchNameInput(e.target.value)}
                  placeholder="e.g., Rajarampuri Branch"
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>URL Slug (/r/:slug)</label>
                <input
                  type="text"
                  value={branchSlugInput}
                  onChange={(e) => setBranchSlugInput(e.target.value)}
                  placeholder="e.g., royal-park-rajarampuri"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>City</label>
                  <input
                    type="text"
                    value={branchCityInput}
                    onChange={(e) => setBranchCityInput(e.target.value)}
                    placeholder="e.g., Kolhapur"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Phone</label>
                  <input
                    type="tel"
                    value={branchPhoneInput}
                    onChange={(e) => setBranchPhoneInput(e.target.value)}
                    placeholder="+91 98XXXXXXXX"
                    className={inputClass}
                  />
                </div>
              </div>

              {branchError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {branchError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowBranchModal(false);
                    setEditingBranch(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBranch}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingBranch
                    ? 'Saving...'
                    : editingBranch
                      ? 'Save Changes'
                      : 'Create Branch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
////////////////////////////////////////////////
///////////////////////////////////////////////
/////////////////////////////////////////////////
// import React, { useEffect, useState } from 'react';
// import {
//   Save,
//   Upload,
//   CheckCircle2,
//   AlertCircle,
//   Building2,
//   MapPin,
//   Leaf,
//   Globe,
//   Code2,
//   Copy,
//   Check,
//   Share2,
//   Gift,
//   Plus,
//   X,
//   ExternalLink,
//   Store,
//   Edit3,
//   Trash2,
//   Clock,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { useAuth } from '@/context/AuthContext';
// import { supabase } from '@/lib/supabase';
// import { FeatureGate } from '@/components/FeatureGate';
// import { DeliveryZoneMap } from '@/components/DeliveryZoneMap';
// import type { Outlet } from '@/types/database';

// export interface OperatingSessionConfig {
//   enabled: boolean;
//   open: string;
//   close: string;
// }

// export interface OperatingHoursConfig {
//   morning: OperatingSessionConfig;
//   evening: OperatingSessionConfig;
// }

// const DEFAULT_OPERATING_HOURS: OperatingHoursConfig = {
//   morning: { enabled: true, open: '11:00', close: '15:30' },
//   evening: { enabled: true, open: '19:00', close: '23:00' },
// };

// export const RestaurantProfilePage: React.FC = () => {
//   const { isSuperAdmin, primaryRole } = useAuth();
//   const {
//     activeOrg,
//     outlets,
//     activeOutlet,
//     activeOutletSettings,
//     planEvaluation,
//     selectOutlet,
//     refreshTenantData,
//     loading,
//   } = useTenant();

//   // Brand (Organization) fields
//   const [brandName, setBrandName] = useState('');
//   const [logoUrl, setLogoUrl] = useState('');

//   // Outlet (Branch) fields
//   const [outletName, setOutletName] = useState('');
//   const [slug, setSlug] = useState('');
//   const [email, setEmail] = useState('');
//   const [phone, setPhone] = useState('');
//   const [whatsappPhone, setWhatsappPhone] = useState('');
//   const [description, setDescription] = useState('');
//   const [address, setAddress] = useState('');
//   const [city, setCity] = useState('');
//   const [stateName, setStateName] = useState('');
//   const [pincode, setPincode] = useState('');
//   const [gstin, setGstin] = useState('');
//   const [fssaiNumber, setFssaiNumber] = useState('');
//   const [isPureVeg, setIsPureVeg] = useState(false);
//   const [isMarketplaceListed, setIsMarketplaceListed] = useState(false);
//   const [coverUrl, setCoverUrl] = useState('');
//   const [latitude, setLatitude] = useState<number | null>(null);
//   const [longitude, setLongitude] = useState<number | null>(null);
//   const [defaultRadiusKm, setDefaultRadiusKm] = useState<number>(8);

//   // Dual-Session Operating Hours (Morning & Evening)
//   const [operatingHours, setOperatingHours] = useState<OperatingHoursConfig>(
//     DEFAULT_OPERATING_HOURS
//   );

//   // Add / Edit Branch Modal
//   const [showBranchModal, setShowBranchModal] = useState(false);
//   const [editingBranch, setEditingBranch] = useState<Outlet | null>(null);
//   const [branchNameInput, setBranchNameInput] = useState('');
//   const [branchSlugInput, setBranchSlugInput] = useState('');
//   const [branchCityInput, setBranchCityInput] = useState('');
//   const [branchPhoneInput, setBranchPhoneInput] = useState('');
//   const [savingBranch, setSavingBranch] = useState(false);
//   const [branchError, setBranchError] = useState<string | null>(null);
//   const [deletingBranchId, setDeletingBranchId] = useState<string | null>(null);

//   // Embed Widget & Smart-Links copy state
//   const [copiedKey, setCopiedKey] = useState<string | null>(null);

//   // Brand Affiliate & Loyalty Program Configurator (loyalty_programs)
//   const [loyaltyProgramId, setLoyaltyProgramId] = useState<string | null>(null);
//   const [affiliateEnabled, setAffiliateEnabled] = useState(true);
//   const [rewardType, setRewardType] = useState<'percentage' | 'flat'>('percentage');
//   const [rewardValue, setRewardValue] = useState<number>(5);
//   const [isRecurring, setIsRecurring] = useState<boolean>(true);
//   const [maxWalletRedeemPct, setMaxWalletRedeemPct] = useState<number>(20);
//   const [savingAffiliate, setSavingAffiliate] = useState(false);
//   const [affiliateFeedback, setAffiliateFeedback] = useState<{
//     type: 'success' | 'error';
//     text: string;
//   } | null>(null);

//   const [uploadingLogo, setUploadingLogo] = useState(false);
//   const [uploadingCover, setUploadingCover] = useState(false);
//   const [saving, setSaving] = useState(false);
//   const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
//     null
//   );

//   const effectiveRole = primaryRole ?? 'hq_owner';
//   const canManageBranches =
//     isSuperAdmin || effectiveRole === 'hq_owner' || effectiveRole === 'area_manager';
//   const canAddMoreOutlets = !planEvaluation.hasReachedOutletLimit && canManageBranches;

//   useEffect(() => {
//     if (activeOrg) {
//       setBrandName(activeOrg.brand_name ?? '');
//       setLogoUrl(activeOrg.logo_url ?? '');
//     }
//     if (activeOutlet) {
//       setOutletName(activeOutlet.name ?? '');
//       setSlug(activeOutlet.slug ?? '');
//       setEmail(activeOutlet.email ?? '');
//       setPhone(activeOutlet.phone ?? '');
//       setWhatsappPhone(activeOutlet.whatsapp_phone ?? '');
//       setDescription(activeOutlet.description ?? '');
//       setAddress(activeOutlet.address ?? '');
//       setCity(activeOutlet.city ?? '');
//       setStateName(activeOutlet.state ?? '');
//       setPincode(activeOutlet.pincode ?? '');
//       setGstin(activeOutlet.gstin ?? '');
//       setFssaiNumber(activeOutlet.fssai_number ?? '');
//       setIsPureVeg(Boolean(activeOutlet.is_pure_veg));
//       setIsMarketplaceListed(Boolean(activeOutlet.is_marketplace_listed));
//       setCoverUrl(activeOutlet.cover_url ?? '');
//       setLatitude(activeOutlet.latitude !== null ? Number(activeOutlet.latitude) : null);
//       setLongitude(activeOutlet.longitude !== null ? Number(activeOutlet.longitude) : null);
//     }
//     if (activeOutletSettings) {
//       setDefaultRadiusKm(Number(activeOutletSettings.max_delivery_radius_km) || 8);
//       const rawHours = (
//         activeOutletSettings as { operating_hours?: Partial<OperatingHoursConfig> | null }
//       ).operating_hours;
//       setOperatingHours({
//         morning: {
//           enabled: rawHours?.morning?.enabled ?? true,
//           open: rawHours?.morning?.open ?? '11:00',
//           close: rawHours?.morning?.close ?? '15:30',
//         },
//         evening: {
//           enabled: rawHours?.evening?.enabled ?? true,
//           open: rawHours?.evening?.open ?? '19:00',
//           close: rawHours?.evening?.close ?? '23:00',
//         },
//       });
//     }
//   }, [activeOrg, activeOutlet, activeOutletSettings]);

//   useEffect(() => {
//     const loadAffiliateConfig = async () => {
//       if (!activeOrg?.id) return;
//       const { data } = await supabase
//         .from('loyalty_programs')
//         .select('*')
//         .eq('organization_id', activeOrg.id)
//         .maybeSingle();

//       if (data) {
//         setLoyaltyProgramId(data.id);
//         setAffiliateEnabled(Boolean(data.is_enabled));
//         setRewardType(data.reward_type === 'flat' ? 'flat' : 'percentage');
//         setRewardValue(Number(data.reward_value) || 5);
//         setIsRecurring(Boolean(data.is_recurring));
//         setMaxWalletRedeemPct(Number(data.max_wallet_redeem_pct) || 20);
//       } else {
//         setLoyaltyProgramId(null);
//       }
//     };
//     loadAffiliateConfig();
//   }, [activeOrg?.id]);

//   const uploadAsset = async (file: File, folder: 'logos' | 'covers') => {
//     if (!activeOrg) return null;
//     const ext = file.name.split('.').pop() || 'png';
//     const filePath = `${activeOrg.id}/${folder}/${Date.now()}.${ext}`;

//     const { error: uploadError } = await supabase.storage
//       .from('restaurant-assets')
//       .upload(filePath, file, { upsert: true });

//     if (uploadError) {
//       throw new Error(uploadError.message);
//     }

//     const { data } = supabase.storage.from('restaurant-assets').getPublicUrl(filePath);
//     return data.publicUrl;
//   };

//   const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     setUploadingLogo(true);
//     setFeedback(null);
//     try {
//       const publicUrl = await uploadAsset(file, 'logos');
//       if (publicUrl) setLogoUrl(publicUrl);
//     } catch (err) {
//       setFeedback({
//         type: 'error',
//         text: err instanceof Error ? err.message : 'Logo upload failed.',
//       });
//     } finally {
//       setUploadingLogo(false);
//     }
//   };

//   const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     setUploadingCover(true);
//     setFeedback(null);
//     try {
//       const publicUrl = await uploadAsset(file, 'covers');
//       if (publicUrl) setCoverUrl(publicUrl);
//     } catch (err) {
//       setFeedback({
//         type: 'error',
//         text: err instanceof Error ? err.message : 'Cover upload failed.',
//       });
//     } finally {
//       setUploadingCover(false);
//     }
//   };

//   const handleSaveProfile = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!activeOrg || !activeOutlet) return;

//     setSaving(true);
//     setFeedback(null);

//     const sanitizedSlug = slug
//       .toLowerCase()
//       .trim()
//       .replace(/[^a-z0-9-]+/g, '-')
//       .replace(/^-+|-+$/g, '');

//     const { error: orgError } = await supabase
//       .from('organizations')
//       .update({
//         brand_name: brandName.trim(),
//         logo_url: logoUrl.trim() || null,
//       })
//       .eq('id', activeOrg.id);

//     if (orgError) {
//       setFeedback({ type: 'error', text: `Brand update failed: ${orgError.message}` });
//       setSaving(false);
//       return;
//     }

//     const { error: outletError } = await supabase
//       .from('outlets')
//       .update({
//         name: outletName.trim(),
//         slug: sanitizedSlug || activeOutlet.slug,
//         email: email.trim() || null,
//         phone: phone.trim() || null,
//         whatsapp_phone: whatsappPhone.trim() || null,
//         description: description.trim() || null,
//         address: address.trim() || null,
//         city: city.trim() || null,
//         state: stateName.trim() || null,
//         pincode: pincode.trim() || null,
//         gstin: gstin.trim().toUpperCase() || null,
//         fssai_number: fssaiNumber.trim() || null,
//         is_pure_veg: isPureVeg,
//         is_marketplace_listed: isMarketplaceListed,
//         cover_url: coverUrl.trim() || null,
//         latitude,
//         longitude,
//       })
//       .eq('id', activeOutlet.id);

//     if (outletError) {
//       setFeedback({ type: 'error', text: `Outlet update failed: ${outletError.message}` });
//       setSaving(false);
//       return;
//     }

//     const { error: settingsError } = await supabase
//       .from('outlet_settings')
//       .upsert(
//         {
//           outlet_id: activeOutlet.id,
//           operating_hours: operatingHours,
//         },
//         { onConflict: 'outlet_id' }
//       );

//     if (settingsError) {
//       setFeedback({
//         type: 'error',
//         text: `Operating hours update failed: ${settingsError.message}`,
//       });
//       setSaving(false);
//       return;
//     }

//     await refreshTenantData();
//     setSaving(false);
//     setFeedback({
//       type: 'success',
//       text: 'Restaurant profile & Morning/Evening session timings saved successfully!',
//     });
//   };

//   const openCreateBranchModal = () => {
//     setEditingBranch(null);
//     setBranchNameInput('');
//     setBranchSlugInput('');
//     setBranchCityInput('');
//     setBranchPhoneInput('');
//     setBranchError(null);
//     setShowBranchModal(true);
//   };

//   const openEditBranchModal = (branch: Outlet) => {
//     setEditingBranch(branch);
//     setBranchNameInput(branch.name);
//     setBranchSlugInput(branch.slug);
//     setBranchCityInput(branch.city ?? '');
//     setBranchPhoneInput(branch.phone ?? '');
//     setBranchError(null);
//     setShowBranchModal(true);
//   };

//   const handleSaveBranchModal = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!activeOrg || !branchNameInput.trim()) return;
//     setSavingBranch(true);
//     setBranchError(null);

//     const cleanSlug = branchSlugInput
//       .toLowerCase()
//       .trim()
//       .replace(/[^a-z0-9-]+/g, '-')
//       .replace(/^-+|-+$/g, '');

//     if (editingBranch) {
//       const { error } = await supabase
//         .from('outlets')
//         .update({
//           name: branchNameInput.trim(),
//           slug: cleanSlug || editingBranch.slug,
//           city: branchCityInput.trim() || null,
//           phone: branchPhoneInput.trim() || null,
//         })
//         .eq('id', editingBranch.id);

//       if (error) {
//         setBranchError(error.message);
//         setSavingBranch(false);
//         return;
//       }

//       await refreshTenantData();
//       setFeedback({ type: 'success', text: `Updated branch "${branchNameInput.trim()}".` });
//     } else {
//       const slugBase = branchNameInput
//         .toLowerCase()
//         .trim()
//         .replace(/[^a-z0-9]+/g, '-')
//         .replace(/^-+|-+$/g, '');
//       const generatedSlug =
//         cleanSlug || `${slugBase || 'branch'}-${Math.random().toString(36).substring(2, 6)}`;

//       const { data, error } = await supabase
//         .from('outlets')
//         .insert({
//           organization_id: activeOrg.id,
//           name: branchNameInput.trim(),
//           slug: generatedSlug,
//           city: branchCityInput.trim() || null,
//           phone: branchPhoneInput.trim() || null,
//         })
//         .select('id')
//         .single();

//       if (error) {
//         setBranchError(error.message);
//         setSavingBranch(false);
//         return;
//       }

//       await refreshTenantData();
//       await planEvaluation.refreshUsage();
//       if (data?.id) {
//         selectOutlet(data.id);
//       }
//       setFeedback({ type: 'success', text: `Created branch "${branchNameInput.trim()}".` });
//     }

//     setSavingBranch(false);
//     setShowBranchModal(false);
//     setEditingBranch(null);
//   };

//   const handleDeleteBranch = async (branch: Outlet) => {
//     if (outlets.length <= 1) {
//       setFeedback({
//         type: 'error',
//         text: 'You cannot delete the only remaining branch of your restaurant.',
//       });
//       return;
//     }

//     const confirmed = window.confirm(
//       `Delete branch "${branch.name}"? This will permanently remove its delivery zones, branch menu items, and branch settings.`
//     );
//     if (!confirmed) return;

//     setDeletingBranchId(branch.id);
//     setFeedback(null);

//     const { error } = await supabase.from('outlets').delete().eq('id', branch.id);

//     if (error) {
//       setFeedback({ type: 'error', text: `Failed to delete branch: ${error.message}` });
//       setDeletingBranchId(null);
//       return;
//     }

//     const remaining = outlets.filter((o) => o.id !== branch.id);
//     if (activeOutlet?.id === branch.id && remaining[0]) {
//       selectOutlet(remaining[0].id);
//     }

//     await refreshTenantData();
//     await planEvaluation.refreshUsage();
//     setDeletingBranchId(null);
//     setFeedback({ type: 'success', text: `Deleted branch "${branch.name}".` });
//   };

//   const handleSaveAffiliateProgram = async () => {
//     if (!activeOrg) return;
//     setSavingAffiliate(true);
//     setAffiliateFeedback(null);

//     const payload = {
//       organization_id: activeOrg.id,
//       is_enabled: affiliateEnabled,
//       reward_type: rewardType,
//       reward_value: Math.max(0, Number(rewardValue) || 0),
//       is_recurring: isRecurring,
//       max_wallet_redeem_pct: Math.max(1, Math.min(100, Number(maxWalletRedeemPct) || 20)),
//       updated_at: new Date().toISOString(),
//     };

//     if (loyaltyProgramId) {
//       const { error } = await supabase
//         .from('loyalty_programs')
//         .update(payload)
//         .eq('id', loyaltyProgramId);

//       if (error) {
//         setAffiliateFeedback({ type: 'error', text: error.message });
//         setSavingAffiliate(false);
//         return;
//       }
//     } else {
//       const { data, error } = await supabase
//         .from('loyalty_programs')
//         .insert(payload)
//         .select('id')
//         .single();

//       if (error) {
//         setAffiliateFeedback({ type: 'error', text: error.message });
//         setSavingAffiliate(false);
//         return;
//       }
//       if (data?.id) setLoyaltyProgramId(data.id);
//     }

//     setAffiliateFeedback({
//       type: 'success',
//       text: `Brand-isolated referral wallet settings saved for ${activeOrg.brand_name}.`,
//     });
//     setSavingAffiliate(false);
//   };

//   const copyToClipboard = async (key: string, text: string) => {
//     try {
//       await navigator.clipboard.writeText(text);
//       setCopiedKey(key);
//       setTimeout(() => setCopiedKey(null), 2500);
//     } catch {
//       // Fallback ignored
//     }
//   };

//   if (loading) {
//     return (
//       <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
//         Loading restaurant profile...
//       </div>
//     );
//   }

//   if (!activeOrg || !activeOutlet) {
//     return (
//       <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
//         No active restaurant organization found for this account.
//       </div>
//     );
//   }

//   const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
//   const baseStorefrontUrl = `${originUrl}/r/${slug || activeOutlet.slug}`;

//   const floatingWidgetSnippet = `<!-- H2H Direct Ordering Floating Button (${brandName || activeOrg.brand_name}) -->
// <a href="${baseStorefrontUrl}?source=website_widget"
//    target="_blank"
//    rel="noopener noreferrer"
//    style="position:fixed;bottom:24px;right:24px;z-index:9999;background:#ea580c;color:#ffffff;font-family:system-ui,-apple-system,sans-serif;font-weight:700;font-size:15px;padding:14px 22px;border-radius:9999px;text-decoration:none;box-shadow:0 10px 25px rgba(234,88,12,0.35);display:inline-flex;align-items:center;gap:8px;">
//   <span>🍽️ See MENU &amp; Order</span>
// </a>`;

//   const socialSmartLinks = [
//     {
//       id: 'instagram',
//       label: 'Instagram Bio Link',
//       url: `${baseStorefrontUrl}?source=instagram`,
//     },
//     {
//       id: 'facebook',
//       label: 'Facebook Page "Order Food" Button',
//       url: `${baseStorefrontUrl}?source=facebook`,
//     },
//     {
//       id: 'google',
//       label: 'Google Business Profile Order Link',
//       url: `${baseStorefrontUrl}?source=google`,
//     },
//   ];

//   return (
//     <div className="space-y-8">
//       {/* ===================================================================== */}
//       {/* SECTION 1: BRANDING, OUTLET DETAILS & ENTERPRISE MULTI-BRANCH MANAGER */}
//       {/* ===================================================================== */}
//       <form onSubmit={handleSaveProfile} className="space-y-6">
//         <div className="flex flex-wrap items-center justify-between gap-4">
//           <div>
//             <h1 className="text-2xl font-bold text-slate-900">
//               Restaurant Profile, Map &amp; Website Generator
//             </h1>
//             <p className="text-sm text-slate-500">
//               Manage your brand logo, storefront link, FSSAI/GSTIN compliance, operating sessions, delivery map, and embed widget.
//             </p>
//           </div>
//           <button
//             type="submit"
//             disabled={saving}
//             className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-60"
//           >
//             <Save className="h-4 w-4" />
//             {saving ? 'Saving Profile...' : 'Save Profile & Timings'}
//           </button>
//         </div>

//         {feedback && (
//           <div
//             className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
//               feedback.type === 'success'
//                 ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                 : 'border-red-200 bg-red-50 text-red-700'
//             }`}
//           >
//             {feedback.type === 'success' ? (
//               <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
//             ) : (
//               <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
//             )}
//             {feedback.text}
//           </div>
//         )}

//         {/* Brand Outlets / Branches Manager (Switch, Add, Edit, Delete) */}
//         <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
//           <div className="flex flex-wrap items-center justify-between gap-3">
//             <div className="flex items-center gap-2.5">
//               <Store className="h-5 w-5 text-orange-600" />
//               <div>
//                 <h2 className="text-sm font-bold text-slate-900">
//                   Brand Outlets / Branches ({outlets.length} of{' '}
//                   {planEvaluation.maxOutlets >= 999 ? 'Unlimited' : planEvaluation.maxOutlets})
//                 </h2>
//                 <p className="text-xs text-slate-500">
//                   Switch, add, rename, or remove outlets under {activeOrg.brand_name}.
//                 </p>
//               </div>
//             </div>

//             {canAddMoreOutlets ? (
//               <button
//                 type="button"
//                 onClick={openCreateBranchModal}
//                 className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
//               >
//                 <Plus className="h-3.5 w-3.5" />
//                 Add New Branch / Outlet
//               </button>
//             ) : (
//               <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
//                 Upgrade to Enterprise for Multi-Branch
//               </span>
//             )}
//           </div>

//           <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
//             {outlets.map((out) => {
//               const isSelected = out.id === activeOutlet.id;
//               return (
//                 <div
//                   key={out.id}
//                   onClick={() => selectOutlet(out.id)}
//                   className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs transition ${
//                     isSelected
//                       ? 'border-orange-600 bg-orange-50/70 text-orange-950'
//                       : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
//                   }`}
//                 >
//                   <div className="min-w-0 pr-2">
//                     <div className="truncate font-bold">{out.name}</div>
//                     <div className="truncate text-[11px] text-slate-500">
//                       /r/{out.slug} {out.city ? `• ${out.city}` : ''}
//                     </div>
//                   </div>

//                   {canManageBranches && (
//                     <div
//                       className="flex shrink-0 items-center gap-1"
//                       onClick={(e) => e.stopPropagation()}
//                     >
//                       <button
//                         type="button"
//                         onClick={() => openEditBranchModal(out)}
//                         title="Edit Branch Name / Slug"
//                         className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
//                       >
//                         <Edit3 className="h-3.5 w-3.5" />
//                       </button>

//                       {outlets.length > 1 && (
//                         <button
//                           type="button"
//                           disabled={deletingBranchId === out.id}
//                           onClick={() => handleDeleteBranch(out)}
//                           title="Delete Branch"
//                           className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
//                         >
//                           <Trash2 className="h-3.5 w-3.5" />
//                         </button>
//                       )}
//                     </div>
//                   )}
//                 </div>
//               );
//             })}
//           </div>
//         </div>

//         {/* Dual-Session Operating Hours (Morning & Evening) */}
//         <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//           <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//             <Clock className="h-5 w-5 text-orange-600" />
//             <div>
//               <h2 className="text-base font-bold text-slate-900">
//                 Restaurant Open &amp; Close Timings (2 Sessions)
//               </h2>
//               <p className="text-xs text-slate-500">
//                 Configure your Morning (Lunch) and Evening (Dinner) operating windows. Outside these hours, your storefront automatically displays &ldquo;Closed&rdquo; until the next session.
//               </p>
//             </div>
//           </div>

//           <div className="grid gap-4 md:grid-cols-2">
//             {/* Session 1: Morning */}
//             <div
//               className={`rounded-2xl border p-4 transition ${
//                 operatingHours.morning.enabled
//                   ? 'border-orange-200 bg-orange-50/40'
//                   : 'border-slate-200 bg-slate-50 opacity-70'
//               }`}
//             >
//               <div className="flex items-center justify-between">
//                 <div>
//                   <div className="text-sm font-bold text-slate-900">
//                     Session 1 — Morning / Lunch
//                   </div>
//                   <div className="text-[11px] text-slate-500">
//                     e.g., 11:00 AM to 3:30 PM
//                   </div>
//                 </div>
//                 <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
//                   <input
//                     type="checkbox"
//                     checked={operatingHours.morning.enabled}
//                     onChange={(e) =>
//                       setOperatingHours((prev) => ({
//                         ...prev,
//                         morning: { ...prev.morning, enabled: e.target.checked },
//                       }))
//                     }
//                     className="h-4 w-4 accent-orange-600"
//                   />
//                   {operatingHours.morning.enabled ? 'Active' : 'Closed'}
//                 </label>
//               </div>

//               <div className="mt-4 grid grid-cols-2 gap-3">
//                 <div>
//                   <label className="block text-[11px] font-semibold text-slate-600">
//                     Opens At
//                   </label>
//                   <input
//                     type="time"
//                     disabled={!operatingHours.morning.enabled}
//                     value={operatingHours.morning.open}
//                     onChange={(e) =>
//                       setOperatingHours((prev) => ({
//                         ...prev,
//                         morning: { ...prev.morning, open: e.target.value },
//                       }))
//                     }
//                     className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold focus:border-orange-500 focus:outline-none disabled:bg-slate-100"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-[11px] font-semibold text-slate-600">
//                     Closes At
//                   </label>
//                   <input
//                     type="time"
//                     disabled={!operatingHours.morning.enabled}
//                     value={operatingHours.morning.close}
//                     onChange={(e) =>
//                       setOperatingHours((prev) => ({
//                         ...prev,
//                         morning: { ...prev.morning, close: e.target.value },
//                       }))
//                     }
//                     className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold focus:border-orange-500 focus:outline-none disabled:bg-slate-100"
//                   />
//                 </div>
//               </div>
//             </div>

//             {/* Session 2: Evening */}
//             <div
//               className={`rounded-2xl border p-4 transition ${
//                 operatingHours.evening.enabled
//                   ? 'border-orange-200 bg-orange-50/40'
//                   : 'border-slate-200 bg-slate-50 opacity-70'
//               }`}
//             >
//               <div className="flex items-center justify-between">
//                 <div>
//                   <div className="text-sm font-bold text-slate-900">
//                     Session 2 — Evening / Dinner
//                   </div>
//                   <div className="text-[11px] text-slate-500">
//                     e.g., 7:00 PM to 11:00 PM (or 01:00 AM late night)
//                   </div>
//                 </div>
//                 <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
//                   <input
//                     type="checkbox"
//                     checked={operatingHours.evening.enabled}
//                     onChange={(e) =>
//                       setOperatingHours((prev) => ({
//                         ...prev,
//                         evening: { ...prev.evening, enabled: e.target.checked },
//                       }))
//                     }
//                     className="h-4 w-4 accent-orange-600"
//                   />
//                   {operatingHours.evening.enabled ? 'Active' : 'Closed'}
//                 </label>
//               </div>

//               <div className="mt-4 grid grid-cols-2 gap-3">
//                 <div>
//                   <label className="block text-[11px] font-semibold text-slate-600">
//                     Opens At
//                   </label>
//                   <input
//                     type="time"
//                     disabled={!operatingHours.evening.enabled}
//                     value={operatingHours.evening.open}
//                     onChange={(e) =>
//                       setOperatingHours((prev) => ({
//                         ...prev,
//                         evening: { ...prev.evening, open: e.target.value },
//                       }))
//                     }
//                     className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold focus:border-orange-500 focus:outline-none disabled:bg-slate-100"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-[11px] font-semibold text-slate-600">
//                     Closes At
//                   </label>
//                   <input
//                     type="time"
//                     disabled={!operatingHours.evening.enabled}
//                     value={operatingHours.evening.close}
//                     onChange={(e) =>
//                       setOperatingHours((prev) => ({
//                         ...prev,
//                         evening: { ...prev.evening, close: e.target.value },
//                       }))
//                     }
//                     className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold focus:border-orange-500 focus:outline-none disabled:bg-slate-100"
//                   />
//                 </div>
//               </div>
//             </div>
//           </div>
//         </div>

//         {/* Brand Identity, Logo (256x256px) & Cover Banner (1200x400px) */}
//         <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//           <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
//             <Building2 className="h-5 w-5 text-orange-600" />
//             Branding, Storefront Slug &amp; Compliance
//           </div>

//           <div className="grid gap-5 md:grid-cols-2">
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 HQ Brand Name *
//               </label>
//               <input
//                 type="text"
//                 required
//                 value={brandName}
//                 onChange={(e) => setBrandName(e.target.value)}
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Outlet / Branch Name *
//               </label>
//               <input
//                 type="text"
//                 required
//                 value={outletName}
//                 onChange={(e) => setOutletName(e.target.value)}
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Storefront URL Slug (`/r/:slug`) *
//               </label>
//               <div className="mt-1 flex items-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm">
//                 <span className="text-slate-400">/r/</span>
//                 <input
//                   type="text"
//                   required
//                   value={slug}
//                   onChange={(e) => setSlug(e.target.value)}
//                   className="w-full bg-transparent py-2.5 pl-1 text-slate-900 focus:outline-none"
//                 />
//               </div>
//             </div>

//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Cuisine Tagline / Description
//               </label>
//               <input
//                 type="text"
//                 value={description}
//                 onChange={(e) => setDescription(e.target.value)}
//                 placeholder="e.g., Authentic Kolhapuri Thali, Biryani & Tandoor"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//           </div>

//           {/* Logo & Cover Banner Uploaders */}
//           <div className="grid gap-5 md:grid-cols-2">
//             <div className="rounded-xl border border-dashed border-slate-300 p-4">
//               <div className="flex items-center justify-between">
//                 <div>
//                   <div className="text-xs font-bold text-slate-800">
//                     Restaurant Logo (256x256px)
//                   </div>
//                   <div className="text-[11px] text-slate-500">
//                     Uploaded to `restaurant-assets` bucket
//                   </div>
//                 </div>
//                 <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
//                   <Upload className="h-3.5 w-3.5" />
//                   {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
//                   <input
//                     type="file"
//                     accept="image/*"
//                     onChange={handleLogoUpload}
//                     className="hidden"
//                   />
//                 </label>
//               </div>
//               {logoUrl && (
//                 <img
//                   src={logoUrl}
//                   alt="Restaurant Logo"
//                   className="mt-3 h-20 w-20 rounded-xl border border-slate-200 object-cover"
//                 />
//               )}
//             </div>

//             <div className="rounded-xl border border-dashed border-slate-300 p-4">
//               <div className="flex items-center justify-between">
//                 <div>
//                   <div className="text-xs font-bold text-slate-800">
//                     Cover Banner (1200x400px)
//                   </div>
//                   <div className="text-[11px] text-slate-500">
//                     Displayed at top of mobile/web menu
//                   </div>
//                 </div>
//                 <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
//                   <Upload className="h-3.5 w-3.5" />
//                   {uploadingCover ? 'Uploading...' : 'Upload Cover'}
//                   <input
//                     type="file"
//                     accept="image/*"
//                     onChange={handleCoverUpload}
//                     className="hidden"
//                   />
//                 </label>
//               </div>
//               {coverUrl && (
//                 <img
//                   src={coverUrl}
//                   alt="Storefront Cover Banner"
//                   className="mt-3 h-20 w-full rounded-xl border border-slate-200 object-cover"
//                 />
//               )}
//             </div>
//           </div>

//           {/* Address, FSSAI, GSTIN & Pure Veg */}
//           <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
//             <div className="sm:col-span-2">
//               <label className="block text-xs font-semibold text-slate-700">Street Address</label>
//               <input
//                 type="text"
//                 value={address}
//                 onChange={(e) => setAddress(e.target.value)}
//                 placeholder="Shop No. 4, Station Road..."
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">City</label>
//               <input
//                 type="text"
//                 value={city}
//                 onChange={(e) => setCity(e.target.value)}
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">Pincode</label>
//               <input
//                 type="text"
//                 value={pincode}
//                 onChange={(e) => setPincode(e.target.value)}
//                 placeholder="416001"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//           </div>

//           <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 FSSAI Number (14 digits)
//               </label>
//               <input
//                 type="text"
//                 maxLength={14}
//                 value={fssaiNumber}
//                 onChange={(e) => setFssaiNumber(e.target.value)}
//                 placeholder="11524001000123"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">GSTIN</label>
//               <input
//                 type="text"
//                 maxLength={15}
//                 value={gstin}
//                 onChange={(e) => setGstin(e.target.value)}
//                 placeholder="27AABCU9603R1ZM"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm uppercase focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Internal Manager Phone
//               </label>
//               <input
//                 type="tel"
//                 value={phone}
//                 onChange={(e) => setPhone(e.target.value)}
//                 placeholder="+91 98XXXXXXXX"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 WhatsApp Alert Phone
//               </label>
//               <input
//                 type="tel"
//                 value={whatsappPhone}
//                 onChange={(e) => setWhatsappPhone(e.target.value)}
//                 placeholder="+91 98XXXXXXXX"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//           </div>

//           <div className="flex flex-wrap gap-4 pt-1">
//             <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-800">
//               <input
//                 type="checkbox"
//                 checked={isPureVeg}
//                 onChange={(e) => setIsPureVeg(e.target.checked)}
//                 className="h-4 w-4 accent-green-600"
//               />
//               <Leaf className="h-4 w-4 text-green-600" />
//               100% Pure Veg Restaurant
//             </label>

//             <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-800">
//               <input
//                 type="checkbox"
//                 checked={isMarketplaceListed}
//                 onChange={(e) => setIsMarketplaceListed(e.target.checked)}
//                 className="h-4 w-4 accent-orange-600"
//               />
//               <Globe className="h-4 w-4 text-blue-600" />
//               List in H2H Public Food Marketplace
//             </label>
//           </div>
//         </div>
//       </form>

//       {/* ===================================================================== */}
//       {/* SECTION 2: INTERACTIVE DELIVERY ZONE MAP (GATED: GROWTH & ABOVE)      */}
//       {/* ===================================================================== */}
//            {/* ===================================================================== */}
//       {/* SECTION 2: INTERACTIVE DELIVERY ZONE MAP (GATED: GROWTH & ABOVE)      */}
//       {/* ===================================================================== */}
//       <div
//         id="delivery-zones"
//         className="scroll-mt-24 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs"
//       >
//         <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//           <MapPin className="h-5 w-5 text-orange-600" />
//           <div>
//             <h2 className="text-base font-bold text-slate-900">
//               Interactive Delivery Zone &amp; Kitchen Radius Map
//             </h2>
//             <p className="text-xs text-slate-500">
//               Set your exact kitchen GPS location and configure delivery fee &amp; minimum order radius zones (1–50 km).
//             </p>
//           </div>
//         </div>

//         <FeatureGate
//           feature="delivery_management"
//           title="Delivery Zone Map Requires Growth Plan (₹599/mo) or Above"
//           description="Upgrade to Growth to set interactive GPS kitchen coordinates, multi-radius delivery fees, and minimum order rules."
//         >
//           <DeliveryZoneMap
//             outletId={activeOutlet.id}
//             outletName={outletName || activeOutlet.name}
//             latitude={latitude}
//             longitude={longitude}
//             defaultRadiusKm={defaultRadiusKm}
//             onCoordinatesChange={(lat, lng) => {
//               setLatitude(lat);
//               setLongitude(lng);
//             }}
//             onDefaultRadiusChange={(r) => setDefaultRadiusKm(r)}
//           />
//         </FeatureGate>
//       </div>

//       {/* ===================================================================== */}
//       {/* SECTION 3: GLORIAFOOD-STYLE WEBSITE WIDGET & SOCIAL SMART-LINKS       */}
//       {/* ===================================================================== */}
//       <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//         <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//           <Code2 className="h-5 w-5 text-orange-600" />
//           <div>
//             <h2 className="text-base font-bold text-slate-900">
//               Website Embed Widget &amp; Social Media Smart-Links
//             </h2>
//             <p className="text-xs text-slate-500">
//               Add a floating &ldquo;See MENU &amp; Order&rdquo; button to your existing website or share source-tracked links on Instagram, Facebook, and Google.
//             </p>
//           </div>
//         </div>

//         <div>
//           <div className="flex items-center justify-between">
//             <label className="text-xs font-bold text-slate-800">
//               HTML Floating &ldquo;See MENU &amp; Order&rdquo; Button Code
//             </label>
//             <button
//               type="button"
//               onClick={() => copyToClipboard('widget', floatingWidgetSnippet)}
//               className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
//             >
//               {copiedKey === 'widget' ? (
//                 <>
//                   <Check className="h-3.5 w-3.5 text-emerald-400" />
//                   Copied HTML!
//                 </>
//               ) : (
//                 <>
//                   <Copy className="h-3.5 w-3.5" />
//                   Copy Embed Snippet
//                 </>
//               )}
//             </button>
//           </div>
//           <pre className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-3.5 font-mono text-xs text-emerald-300">
//             {floatingWidgetSnippet}
//           </pre>
//         </div>

//         <div className="space-y-2.5 pt-2">
//           <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
//             <Share2 className="h-4 w-4 text-orange-600" />
//             Social Media &amp; Google Business Profile Smart-Links
//           </div>
//           <div className="grid gap-3 md:grid-cols-3">
//             {socialSmartLinks.map((item) => (
//               <div
//                 key={item.id}
//                 className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
//               >
//                 <div className="font-bold text-slate-800">{item.label}</div>
//                 <div className="mt-1 truncate font-mono text-[11px] text-slate-500">
//                   {item.url}
//                 </div>
//                 <div className="mt-2.5 flex items-center gap-2">
//                   <button
//                     type="button"
//                     onClick={() => copyToClipboard(item.id, item.url)}
//                     className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
//                   >
//                     {copiedKey === item.id ? (
//                       <>
//                         <Check className="h-3 w-3 text-emerald-600" />
//                         Copied
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3 w-3" />
//                         Copy Link
//                       </>
//                     )}
//                   </button>
//                   <a
//                     href={item.url}
//                     target="_blank"
//                     rel="noreferrer"
//                     className="inline-flex items-center gap-1 text-orange-600 hover:underline"
//                   >
//                     Open
//                     <ExternalLink className="h-3 w-3" />
//                   </a>
//                 </div>
//               </div>
//             ))}
//           </div>
//         </div>
//       </div>

//       {/* ===================================================================== */}
//       {/* SECTION 4: BRAND-ISOLATED AFFILIATE & LOYALTY WALLET CONFIGURATOR     */}
//       {/* ===================================================================== */}
//       <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//         <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//           <Gift className="h-5 w-5 text-orange-600" />
//           <div>
//             <h2 className="text-base font-bold text-slate-900">
//               Brand-Isolated Customer Affiliate &amp; Referral Wallet
//             </h2>
//             <p className="text-xs text-slate-500">
//               Turn every customer into a brand promoter with personal referral links (`?ref=CODE`) and wallet cash redeemable strictly at {activeOrg.brand_name}.
//             </p>
//           </div>
//         </div>

//         <FeatureGate
//           feature="loyalty_referral"
//           title="Affiliate Referral Wallet Requires Growth Plan (₹599/mo) or Above"
//           description="Upgrade to Growth to reward customers when they refer friends and drive repeat direct orders."
//         >
//           <div className="space-y-4">
//             <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
//               <div>
//                 <div className="text-sm font-bold text-slate-900">
//                   Enable Customer Referral Links for {activeOrg.brand_name}
//                 </div>
//                 <div className="text-xs text-slate-500">
//                   Customers receive a unique referral code after their first order and earn wallet credits when friends order.
//                 </div>
//               </div>
//               <input
//                 type="checkbox"
//                 checked={affiliateEnabled}
//                 onChange={(e) => setAffiliateEnabled(e.target.checked)}
//                 className="h-5 w-5 accent-orange-600"
//               />
//             </label>

//             <div className="grid gap-4 sm:grid-cols-3">
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Referrer Reward Type
//                 </label>
//                 <select
//                   value={rewardType}
//                   onChange={(e) => setRewardType(e.target.value as 'percentage' | 'flat')}
//                   className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium focus:border-orange-500 focus:outline-none"
//                 >
//                   <option value="percentage">Percentage of Friend&apos;s Order (%)</option>
//                   <option value="flat">Flat Amount per Order (₹)</option>
//                 </select>
//               </div>

//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Reward Value ({rewardType === 'percentage' ? '%' : '₹'})
//                 </label>
//                 <input
//                   type="number"
//                   min={0}
//                   step="0.5"
//                   value={rewardValue}
//                   onChange={(e) => setRewardValue(Number(e.target.value))}
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold focus:border-orange-500 focus:outline-none"
//                 />
//               </div>

//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Max Wallet Redemption per Checkout (%)
//                 </label>
//                 <input
//                   type="number"
//                   min={1}
//                   max={100}
//                   value={maxWalletRedeemPct}
//                   onChange={(e) => setMaxWalletRedeemPct(Number(e.target.value))}
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold focus:border-orange-500 focus:outline-none"
//                 />
//               </div>
//             </div>

//             <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-800">
//               <input
//                 type="checkbox"
//                 checked={isRecurring}
//                 onChange={(e) => setIsRecurring(e.target.checked)}
//                 className="h-4 w-4 accent-orange-600"
//               />
//               Recurring Lifetime Commission — Credit referrer wallet on EVERY repeat order placed by their referred friend (not just the first order)
//             </label>

//             {affiliateFeedback && (
//               <div
//                 className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
//                   affiliateFeedback.type === 'success'
//                     ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                     : 'border-red-200 bg-red-50 text-red-700'
//                 }`}
//               >
//                 <CheckCircle2 className="h-4 w-4 shrink-0" />
//                 {affiliateFeedback.text}
//               </div>
//             )}

//             <div className="flex justify-end">
//               <button
//                 type="button"
//                 disabled={savingAffiliate}
//                 onClick={handleSaveAffiliateProgram}
//                 className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
//               >
//                 <Save className="h-4 w-4" />
//                 {savingAffiliate ? 'Saving Referral Rules...' : 'Save Affiliate & Wallet Rules'}
//               </button>
//             </div>
//           </div>
//         </FeatureGate>
//       </div>

//       {/* Add / Edit Branch Modal */}
//       {showBranchModal && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
//           <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
//             <div className="flex items-center justify-between">
//               <h3 className="text-lg font-bold text-slate-900">
//                 {editingBranch ? `Edit Branch — ${editingBranch.name}` : 'Add New Branch / Outlet'}
//               </h3>
//               <button
//                 type="button"
//                 onClick={() => {
//                   setShowBranchModal(false);
//                   setEditingBranch(null);
//                 }}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handleSaveBranchModal} className="mt-4 space-y-4">
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Branch Name *
//                 </label>
//                 <input
//                   type="text"
//                   required
//                   value={branchNameInput}
//                   onChange={(e) => setBranchNameInput(e.target.value)}
//                   placeholder="e.g., Rajarampuri Branch"
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                 />
//               </div>

//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Storefront URL Slug (`/r/:slug`)
//                 </label>
//                 <input
//                   type="text"
//                   value={branchSlugInput}
//                   onChange={(e) => setBranchSlugInput(e.target.value)}
//                   placeholder="e.g., royal-park-rajarampuri"
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                 />
//               </div>

//               <div className="grid grid-cols-2 gap-3">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">City</label>
//                   <input
//                     type="text"
//                     value={branchCityInput}
//                     onChange={(e) => setBranchCityInput(e.target.value)}
//                     placeholder="e.g., Kolhapur"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Branch Phone</label>
//                   <input
//                     type="tel"
//                     value={branchPhoneInput}
//                     onChange={(e) => setBranchPhoneInput(e.target.value)}
//                     placeholder="+91 98XXXXXXXX"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                   />
//                 </div>
//               </div>

//               {branchError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
//                   {branchError}
//                 </div>
//               )}

//               <div className="flex justify-end gap-2 pt-2">
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setShowBranchModal(false);
//                     setEditingBranch(null);
//                   }}
//                   className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
//                 >
//                   Cancel
//                 </button>
//                 <button
//                   type="submit"
//                   disabled={savingBranch}
//                   className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
//                 >
//                   {savingBranch
//                     ? 'Saving...'
//                     : editingBranch
//                       ? 'Save Branch Changes'
//                       : 'Create Branch'}
//                 </button>
//               </div>
//             </form>
//           </div>
//         </div>
//       )}
//     </div>
//   );
// };



//////////////////////////////////
// import React, { useEffect, useState } from 'react';
// import {
//   Save,
//   Upload,
//   CheckCircle2,
//   AlertCircle,
//   Building2,
//   MapPin,
//   Leaf,
//   Globe,
//   Code2,
//   Copy,
//   Check,
//   Share2,
//   Gift,
//   Plus,
//   X,
//   ExternalLink,
//   Store,
//   Edit3,
//   Trash2,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { useAuth } from '@/context/AuthContext';
// import { supabase } from '@/lib/supabase';
// import { FeatureGate } from '@/components/FeatureGate';
// import { DeliveryZoneMap } from '@/components/DeliveryZoneMap';
// import type { Outlet } from '@/types/database';

// export const RestaurantProfilePage: React.FC = () => {
//   const { isSuperAdmin, primaryRole } = useAuth();
//   const {
//     activeOrg,
//     outlets,
//     activeOutlet,
//     activeOutletSettings,
//     planEvaluation,
//     selectOutlet,
//     refreshTenantData,
//     loading,
//   } = useTenant();

//   // Brand (Organization) fields
//   const [brandName, setBrandName] = useState('');
//   const [logoUrl, setLogoUrl] = useState('');

//   // Outlet (Branch) fields
//   const [outletName, setOutletName] = useState('');
//   const [slug, setSlug] = useState('');
//   const [email, setEmail] = useState('');
//   const [phone, setPhone] = useState('');
//   const [whatsappPhone, setWhatsappPhone] = useState('');
//   const [description, setDescription] = useState('');
//   const [address, setAddress] = useState('');
//   const [city, setCity] = useState('');
//   const [stateName, setStateName] = useState('');
//   const [pincode, setPincode] = useState('');
//   const [gstin, setGstin] = useState('');
//   const [fssaiNumber, setFssaiNumber] = useState('');
//   const [isPureVeg, setIsPureVeg] = useState(false);
//   const [isMarketplaceListed, setIsMarketplaceListed] = useState(false);
//   const [coverUrl, setCoverUrl] = useState('');
//   const [latitude, setLatitude] = useState<number | null>(null);
//   const [longitude, setLongitude] = useState<number | null>(null);
//   const [defaultRadiusKm, setDefaultRadiusKm] = useState<number>(8);

//   // Add / Edit Branch Modal
//   const [showBranchModal, setShowBranchModal] = useState(false);
//   const [editingBranch, setEditingBranch] = useState<Outlet | null>(null);
//   const [branchNameInput, setBranchNameInput] = useState('');
//   const [branchSlugInput, setBranchSlugInput] = useState('');
//   const [branchCityInput, setBranchCityInput] = useState('');
//   const [branchPhoneInput, setBranchPhoneInput] = useState('');
//   const [savingBranch, setSavingBranch] = useState(false);
//   const [branchError, setBranchError] = useState<string | null>(null);
//   const [deletingBranchId, setDeletingBranchId] = useState<string | null>(null);

//   // Embed Widget & Smart-Links copy state
//   const [copiedKey, setCopiedKey] = useState<string | null>(null);

//   // Brand Affiliate & Loyalty Program Configurator (loyalty_programs)
//   const [loyaltyProgramId, setLoyaltyProgramId] = useState<string | null>(null);
//   const [affiliateEnabled, setAffiliateEnabled] = useState(true);
//   const [rewardType, setRewardType] = useState<'percentage' | 'flat'>('percentage');
//   const [rewardValue, setRewardValue] = useState<number>(5);
//   const [isRecurring, setIsRecurring] = useState<boolean>(true);
//   const [maxWalletRedeemPct, setMaxWalletRedeemPct] = useState<number>(20);
//   const [savingAffiliate, setSavingAffiliate] = useState(false);
//   const [affiliateFeedback, setAffiliateFeedback] = useState<{
//     type: 'success' | 'error';
//     text: string;
//   } | null>(null);

//   const [uploadingLogo, setUploadingLogo] = useState(false);
//   const [uploadingCover, setUploadingCover] = useState(false);
//   const [saving, setSaving] = useState(false);
//   const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
//     null
//   );

//   const effectiveRole = primaryRole ?? 'hq_owner';
//   const canManageBranches =
//     isSuperAdmin || effectiveRole === 'hq_owner' || effectiveRole === 'area_manager';
//   const canAddMoreOutlets = !planEvaluation.hasReachedOutletLimit && canManageBranches;

//   useEffect(() => {
//     if (activeOrg) {
//       setBrandName(activeOrg.brand_name ?? '');
//       setLogoUrl(activeOrg.logo_url ?? '');
//     }
//     if (activeOutlet) {
//       setOutletName(activeOutlet.name ?? '');
//       setSlug(activeOutlet.slug ?? '');
//       setEmail(activeOutlet.email ?? '');
//       setPhone(activeOutlet.phone ?? '');
//       setWhatsappPhone(activeOutlet.whatsapp_phone ?? '');
//       setDescription(activeOutlet.description ?? '');
//       setAddress(activeOutlet.address ?? '');
//       setCity(activeOutlet.city ?? '');
//       setStateName(activeOutlet.state ?? '');
//       setPincode(activeOutlet.pincode ?? '');
//       setGstin(activeOutlet.gstin ?? '');
//       setFssaiNumber(activeOutlet.fssai_number ?? '');
//       setIsPureVeg(Boolean(activeOutlet.is_pure_veg));
//       setIsMarketplaceListed(Boolean(activeOutlet.is_marketplace_listed));
//       setCoverUrl(activeOutlet.cover_url ?? '');
//       setLatitude(activeOutlet.latitude !== null ? Number(activeOutlet.latitude) : null);
//       setLongitude(activeOutlet.longitude !== null ? Number(activeOutlet.longitude) : null);
//     }
//     if (activeOutletSettings) {
//       setDefaultRadiusKm(Number(activeOutletSettings.max_delivery_radius_km) || 8);
//     }
//   }, [activeOrg, activeOutlet, activeOutletSettings]);

//   useEffect(() => {
//     const loadAffiliateConfig = async () => {
//       if (!activeOrg?.id) return;
//       const { data } = await supabase
//         .from('loyalty_programs')
//         .select('*')
//         .eq('organization_id', activeOrg.id)
//         .maybeSingle();

//       if (data) {
//         setLoyaltyProgramId(data.id);
//         setAffiliateEnabled(Boolean(data.is_enabled));
//         setRewardType(data.reward_type === 'flat' ? 'flat' : 'percentage');
//         setRewardValue(Number(data.reward_value) || 5);
//         setIsRecurring(Boolean(data.is_recurring));
//         setMaxWalletRedeemPct(Number(data.max_wallet_redeem_pct) || 20);
//       } else {
//         setLoyaltyProgramId(null);
//       }
//     };
//     loadAffiliateConfig();
//   }, [activeOrg?.id]);

//   const uploadAsset = async (file: File, folder: 'logos' | 'covers') => {
//     if (!activeOrg) return null;
//     const ext = file.name.split('.').pop() || 'png';
//     const filePath = `${activeOrg.id}/${folder}/${Date.now()}.${ext}`;

//     const { error: uploadError } = await supabase.storage
//       .from('restaurant-assets')
//       .upload(filePath, file, { upsert: true });

//     if (uploadError) {
//       throw new Error(uploadError.message);
//     }

//     const { data } = supabase.storage.from('restaurant-assets').getPublicUrl(filePath);
//     return data.publicUrl;
//   };

//   const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     setUploadingLogo(true);
//     setFeedback(null);
//     try {
//       const publicUrl = await uploadAsset(file, 'logos');
//       if (publicUrl) setLogoUrl(publicUrl);
//     } catch (err) {
//       setFeedback({
//         type: 'error',
//         text: err instanceof Error ? err.message : 'Logo upload failed.',
//       });
//     } finally {
//       setUploadingLogo(false);
//     }
//   };

//   const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     setUploadingCover(true);
//     setFeedback(null);
//     try {
//       const publicUrl = await uploadAsset(file, 'covers');
//       if (publicUrl) setCoverUrl(publicUrl);
//     } catch (err) {
//       setFeedback({
//         type: 'error',
//         text: err instanceof Error ? err.message : 'Cover upload failed.',
//       });
//     } finally {
//       setUploadingCover(false);
//     }
//   };

//   const handleSaveProfile = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!activeOrg || !activeOutlet) return;

//     setSaving(true);
//     setFeedback(null);

//     const sanitizedSlug = slug
//       .toLowerCase()
//       .trim()
//       .replace(/[^a-z0-9-]+/g, '-')
//       .replace(/^-+|-+$/g, '');

//     const { error: orgError } = await supabase
//       .from('organizations')
//       .update({
//         brand_name: brandName.trim(),
//         logo_url: logoUrl.trim() || null,
//       })
//       .eq('id', activeOrg.id);

//     if (orgError) {
//       setFeedback({ type: 'error', text: `Brand update failed: ${orgError.message}` });
//       setSaving(false);
//       return;
//     }

//     const { error: outletError } = await supabase
//       .from('outlets')
//       .update({
//         name: outletName.trim(),
//         slug: sanitizedSlug || activeOutlet.slug,
//         email: email.trim() || null,
//         phone: phone.trim() || null,
//         whatsapp_phone: whatsappPhone.trim() || null,
//         description: description.trim() || null,
//         address: address.trim() || null,
//         city: city.trim() || null,
//         state: stateName.trim() || null,
//         pincode: pincode.trim() || null,
//         gstin: gstin.trim().toUpperCase() || null,
//         fssai_number: fssaiNumber.trim() || null,
//         is_pure_veg: isPureVeg,
//         is_marketplace_listed: isMarketplaceListed,
//         cover_url: coverUrl.trim() || null,
//         latitude,
//         longitude,
//       })
//       .eq('id', activeOutlet.id);

//     if (outletError) {
//       setFeedback({ type: 'error', text: `Outlet update failed: ${outletError.message}` });
//       setSaving(false);
//       return;
//     }

//     await refreshTenantData();
//     setSaving(false);
//     setFeedback({ type: 'success', text: 'Restaurant brand & outlet profile saved successfully!' });
//   };

//   // Open Add or Edit Branch Modal
//   const openCreateBranchModal = () => {
//     setEditingBranch(null);
//     setBranchNameInput('');
//     setBranchSlugInput('');
//     setBranchCityInput('');
//     setBranchPhoneInput('');
//     setBranchError(null);
//     setShowBranchModal(true);
//   };

//   const openEditBranchModal = (branch: Outlet) => {
//     setEditingBranch(branch);
//     setBranchNameInput(branch.name);
//     setBranchSlugInput(branch.slug);
//     setBranchCityInput(branch.city ?? '');
//     setBranchPhoneInput(branch.phone ?? '');
//     setBranchError(null);
//     setShowBranchModal(true);
//   };

//   const handleSaveBranchModal = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!activeOrg || !branchNameInput.trim()) return;
//     setSavingBranch(true);
//     setBranchError(null);

//     const cleanSlug = branchSlugInput
//       .toLowerCase()
//       .trim()
//       .replace(/[^a-z0-9-]+/g, '-')
//       .replace(/^-+|-+$/g, '');

//     if (editingBranch) {
//       const { error } = await supabase
//         .from('outlets')
//         .update({
//           name: branchNameInput.trim(),
//           slug: cleanSlug || editingBranch.slug,
//           city: branchCityInput.trim() || null,
//           phone: branchPhoneInput.trim() || null,
//         })
//         .eq('id', editingBranch.id);

//       if (error) {
//         setBranchError(error.message);
//         setSavingBranch(false);
//         return;
//       }

//       await refreshTenantData();
//       setFeedback({ type: 'success', text: `Updated branch "${branchNameInput.trim()}".` });
//     } else {
//       const slugBase = branchNameInput
//         .toLowerCase()
//         .trim()
//         .replace(/[^a-z0-9]+/g, '-')
//         .replace(/^-+|-+$/g, '');
//       const generatedSlug =
//         cleanSlug || `${slugBase || 'branch'}-${Math.random().toString(36).substring(2, 6)}`;

//       const { data, error } = await supabase
//         .from('outlets')
//         .insert({
//           organization_id: activeOrg.id,
//           name: branchNameInput.trim(),
//           slug: generatedSlug,
//           city: branchCityInput.trim() || null,
//           phone: branchPhoneInput.trim() || null,
//         })
//         .select('id')
//         .single();

//       if (error) {
//         setBranchError(error.message);
//         setSavingBranch(false);
//         return;
//       }

//       await refreshTenantData();
//       await planEvaluation.refreshUsage();
//       if (data?.id) {
//         selectOutlet(data.id);
//       }
//       setFeedback({ type: 'success', text: `Created branch "${branchNameInput.trim()}".` });
//     }

//     setSavingBranch(false);
//     setShowBranchModal(false);
//     setEditingBranch(null);
//   };

//   const handleDeleteBranch = async (branch: Outlet) => {
//     if (outlets.length <= 1) {
//       setFeedback({
//         type: 'error',
//         text: 'You cannot delete the only remaining branch of your restaurant.',
//       });
//       return;
//     }

//     const confirmed = window.confirm(
//       `Delete branch "${branch.name}"? This will permanently remove its delivery zones, branch menu items, and branch settings.`
//     );
//     if (!confirmed) return;

//     setDeletingBranchId(branch.id);
//     setFeedback(null);

//     const { error } = await supabase.from('outlets').delete().eq('id', branch.id);

//     if (error) {
//       setFeedback({ type: 'error', text: `Failed to delete branch: ${error.message}` });
//       setDeletingBranchId(null);
//       return;
//     }

//     const remaining = outlets.filter((o) => o.id !== branch.id);
//     if (activeOutlet?.id === branch.id && remaining[0]) {
//       selectOutlet(remaining[0].id);
//     }

//     await refreshTenantData();
//     await planEvaluation.refreshUsage();
//     setDeletingBranchId(null);
//     setFeedback({ type: 'success', text: `Deleted branch "${branch.name}".` });
//   };

//   const handleSaveAffiliateProgram = async () => {
//     if (!activeOrg) return;
//     setSavingAffiliate(true);
//     setAffiliateFeedback(null);

//     const payload = {
//       organization_id: activeOrg.id,
//       is_enabled: affiliateEnabled,
//       reward_type: rewardType,
//       reward_value: Math.max(0, Number(rewardValue) || 0),
//       is_recurring: isRecurring,
//       max_wallet_redeem_pct: Math.max(1, Math.min(100, Number(maxWalletRedeemPct) || 20)),
//       updated_at: new Date().toISOString(),
//     };

//     if (loyaltyProgramId) {
//       const { error } = await supabase
//         .from('loyalty_programs')
//         .update(payload)
//         .eq('id', loyaltyProgramId);

//       if (error) {
//         setAffiliateFeedback({ type: 'error', text: error.message });
//         setSavingAffiliate(false);
//         return;
//       }
//     } else {
//       const { data, error } = await supabase
//         .from('loyalty_programs')
//         .insert(payload)
//         .select('id')
//         .single();

//       if (error) {
//         setAffiliateFeedback({ type: 'error', text: error.message });
//         setSavingAffiliate(false);
//         return;
//       }
//       if (data?.id) setLoyaltyProgramId(data.id);
//     }

//     setAffiliateFeedback({
//       type: 'success',
//       text: `Brand-isolated referral wallet settings saved for ${activeOrg.brand_name}.`,
//     });
//     setSavingAffiliate(false);
//   };

//   const copyToClipboard = async (key: string, text: string) => {
//     try {
//       await navigator.clipboard.writeText(text);
//       setCopiedKey(key);
//       setTimeout(() => setCopiedKey(null), 2500);
//     } catch {
//       // Fallback ignored
//     }
//   };

//   if (loading) {
//     return (
//       <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
//         Loading restaurant profile...
//       </div>
//     );
//   }

//   if (!activeOrg || !activeOutlet) {
//     return (
//       <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
//         No active restaurant organization found for this account.
//       </div>
//     );
//   }

//   const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
//   const baseStorefrontUrl = `${originUrl}/r/${slug || activeOutlet.slug}`;

//   const floatingWidgetSnippet = `<!-- H2H Direct Ordering Floating Button (${brandName || activeOrg.brand_name}) -->
// <a href="${baseStorefrontUrl}?source=website_widget"
//    target="_blank"
//    rel="noopener noreferrer"
//    style="position:fixed;bottom:24px;right:24px;z-index:9999;background:#ea580c;color:#ffffff;font-family:system-ui,-apple-system,sans-serif;font-weight:700;font-size:15px;padding:14px 22px;border-radius:9999px;text-decoration:none;box-shadow:0 10px 25px rgba(234,88,12,0.35);display:inline-flex;align-items:center;gap:8px;">
//   <span>🍽️ See MENU &amp; Order</span>
// </a>`;

//   const socialSmartLinks = [
//     {
//       id: 'instagram',
//       label: 'Instagram Bio Link',
//       url: `${baseStorefrontUrl}?source=instagram`,
//     },
//     {
//       id: 'facebook',
//       label: 'Facebook Page "Order Food" Button',
//       url: `${baseStorefrontUrl}?source=facebook`,
//     },
//     {
//       id: 'google',
//       label: 'Google Business Profile Order Link',
//       url: `${baseStorefrontUrl}?source=google`,
//     },
//   ];

//   return (
//     <div className="space-y-8">
//       {/* ===================================================================== */}
//       {/* SECTION 1: BRANDING, OUTLET DETAILS & ENTERPRISE MULTI-BRANCH MANAGER */}
//       {/* ===================================================================== */}
//       <form onSubmit={handleSaveProfile} className="space-y-6">
//         <div className="flex flex-wrap items-center justify-between gap-4">
//           <div>
//             <h1 className="text-2xl font-bold text-slate-900">
//               Restaurant Profile, Map &amp; Website Generator
//             </h1>
//             <p className="text-sm text-slate-500">
//               Manage your brand logo, storefront link, FSSAI/GSTIN compliance, delivery radius map, and embed widget.
//             </p>
//           </div>
//           <button
//             type="submit"
//             disabled={saving}
//             className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-60"
//           >
//             <Save className="h-4 w-4" />
//             {saving ? 'Saving Profile...' : 'Save Profile & Details'}
//           </button>
//         </div>

//         {feedback && (
//           <div
//             className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
//               feedback.type === 'success'
//                 ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                 : 'border-red-200 bg-red-50 text-red-700'
//             }`}
//           >
//             {feedback.type === 'success' ? (
//               <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
//             ) : (
//               <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
//             )}
//             {feedback.text}
//           </div>
//         )}

//         {/* Brand Outlets / Branches Manager (Switch, Add, Edit, Delete) */}
//         <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
//           <div className="flex flex-wrap items-center justify-between gap-3">
//             <div className="flex items-center gap-2.5">
//               <Store className="h-5 w-5 text-orange-600" />
//               <div>
//                 <h2 className="text-sm font-bold text-slate-900">
//                   Brand Outlets / Branches ({outlets.length} of{' '}
//                   {planEvaluation.maxOutlets >= 999 ? 'Unlimited' : planEvaluation.maxOutlets})
//                 </h2>
//                 <p className="text-xs text-slate-500">
//                   Switch, add, rename, or remove outlets under {activeOrg.brand_name}.
//                 </p>
//               </div>
//             </div>

//             {canAddMoreOutlets ? (
//               <button
//                 type="button"
//                 onClick={openCreateBranchModal}
//                 className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
//               >
//                 <Plus className="h-3.5 w-3.5" />
//                 Add New Branch / Outlet
//               </button>
//             ) : (
//               <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
//                 Upgrade to Enterprise for Multi-Branch
//               </span>
//             )}
//           </div>

//           <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
//             {outlets.map((out) => {
//               const isSelected = out.id === activeOutlet.id;
//               return (
//                 <div
//                   key={out.id}
//                   onClick={() => selectOutlet(out.id)}
//                   className={`flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs transition ${
//                     isSelected
//                       ? 'border-orange-600 bg-orange-50/70 text-orange-950'
//                       : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
//                   }`}
//                 >
//                   <div className="min-w-0 pr-2">
//                     <div className="truncate font-bold">{out.name}</div>
//                     <div className="truncate text-[11px] text-slate-500">
//                       /r/{out.slug} {out.city ? `• ${out.city}` : ''}
//                     </div>
//                   </div>

//                   {canManageBranches && (
//                     <div
//                       className="flex shrink-0 items-center gap-1"
//                       onClick={(e) => e.stopPropagation()}
//                     >
//                       <button
//                         type="button"
//                         onClick={() => openEditBranchModal(out)}
//                         title="Edit Branch Name / Slug"
//                         className="rounded-lg p-1.5 text-slate-500 hover:bg-white hover:text-slate-900"
//                       >
//                         <Edit3 className="h-3.5 w-3.5" />
//                       </button>

//                       {outlets.length > 1 && (
//                         <button
//                           type="button"
//                           disabled={deletingBranchId === out.id}
//                           onClick={() => handleDeleteBranch(out)}
//                           title="Delete Branch"
//                           className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
//                         >
//                           <Trash2 className="h-3.5 w-3.5" />
//                         </button>
//                       )}
//                     </div>
//                   )}
//                 </div>
//               );
//             })}
//           </div>
//         </div>

//         {/* Brand Identity, Logo (256x256px) & Cover Banner (1200x400px) */}
//         <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//           <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
//             <Building2 className="h-5 w-5 text-orange-600" />
//             Branding, Storefront Slug &amp; Compliance
//           </div>

//           <div className="grid gap-5 md:grid-cols-2">
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 HQ Brand Name *
//               </label>
//               <input
//                 type="text"
//                 required
//                 value={brandName}
//                 onChange={(e) => setBrandName(e.target.value)}
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Outlet / Branch Name *
//               </label>
//               <input
//                 type="text"
//                 required
//                 value={outletName}
//                 onChange={(e) => setOutletName(e.target.value)}
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Storefront URL Slug (`/r/:slug`) *
//               </label>
//               <div className="mt-1 flex items-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm">
//                 <span className="text-slate-400">/r/</span>
//                 <input
//                   type="text"
//                   required
//                   value={slug}
//                   onChange={(e) => setSlug(e.target.value)}
//                   className="w-full bg-transparent py-2.5 pl-1 text-slate-900 focus:outline-none"
//                 />
//               </div>
//             </div>

//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Cuisine Tagline / Description
//               </label>
//               <input
//                 type="text"
//                 value={description}
//                 onChange={(e) => setDescription(e.target.value)}
//                 placeholder="e.g., Authentic Kolhapuri Thali, Biryani & Tandoor"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//           </div>

//           {/* Logo & Cover Banner Uploaders */}
//           <div className="grid gap-5 md:grid-cols-2">
//             <div className="rounded-xl border border-dashed border-slate-300 p-4">
//               <div className="flex items-center justify-between">
//                 <div>
//                   <div className="text-xs font-bold text-slate-800">
//                     Restaurant Logo (256x256px)
//                   </div>
//                   <div className="text-[11px] text-slate-500">
//                     Uploaded to `restaurant-assets` bucket
//                   </div>
//                 </div>
//                 <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
//                   <Upload className="h-3.5 w-3.5" />
//                   {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
//                   <input
//                     type="file"
//                     accept="image/*"
//                     onChange={handleLogoUpload}
//                     className="hidden"
//                   />
//                 </label>
//               </div>
//               {logoUrl && (
//                 <img
//                   src={logoUrl}
//                   alt="Restaurant Logo"
//                   className="mt-3 h-20 w-20 rounded-xl border border-slate-200 object-cover"
//                 />
//               )}
//             </div>

//             <div className="rounded-xl border border-dashed border-slate-300 p-4">
//               <div className="flex items-center justify-between">
//                 <div>
//                   <div className="text-xs font-bold text-slate-800">
//                     Cover Banner (1200x400px)
//                   </div>
//                   <div className="text-[11px] text-slate-500">
//                     Displayed at top of mobile/web menu
//                   </div>
//                 </div>
//                 <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
//                   <Upload className="h-3.5 w-3.5" />
//                   {uploadingCover ? 'Uploading...' : 'Upload Cover'}
//                   <input
//                     type="file"
//                     accept="image/*"
//                     onChange={handleCoverUpload}
//                     className="hidden"
//                   />
//                 </label>
//               </div>
//               {coverUrl && (
//                 <img
//                   src={coverUrl}
//                   alt="Storefront Cover Banner"
//                   className="mt-3 h-20 w-full rounded-xl border border-slate-200 object-cover"
//                 />
//               )}
//             </div>
//           </div>

//           {/* Address, FSSAI, GSTIN & Pure Veg */}
//           <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
//             <div className="sm:col-span-2">
//               <label className="block text-xs font-semibold text-slate-700">Street Address</label>
//               <input
//                 type="text"
//                 value={address}
//                 onChange={(e) => setAddress(e.target.value)}
//                 placeholder="Shop No. 4, Station Road..."
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">City</label>
//               <input
//                 type="text"
//                 value={city}
//                 onChange={(e) => setCity(e.target.value)}
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">Pincode</label>
//               <input
//                 type="text"
//                 value={pincode}
//                 onChange={(e) => setPincode(e.target.value)}
//                 placeholder="416001"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//           </div>

//           <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 FSSAI Number (14 digits)
//               </label>
//               <input
//                 type="text"
//                 maxLength={14}
//                 value={fssaiNumber}
//                 onChange={(e) => setFssaiNumber(e.target.value)}
//                 placeholder="11524001000123"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">GSTIN</label>
//               <input
//                 type="text"
//                 maxLength={15}
//                 value={gstin}
//                 onChange={(e) => setGstin(e.target.value)}
//                 placeholder="27AABCU9603R1ZM"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm uppercase focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Internal Manager Phone
//               </label>
//               <input
//                 type="tel"
//                 value={phone}
//                 onChange={(e) => setPhone(e.target.value)}
//                 placeholder="+91 98XXXXXXXX"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 WhatsApp Alert Phone
//               </label>
//               <input
//                 type="tel"
//                 value={whatsappPhone}
//                 onChange={(e) => setWhatsappPhone(e.target.value)}
//                 placeholder="+91 98XXXXXXXX"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//           </div>

//           <div className="flex flex-wrap gap-4 pt-1">
//             <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-800">
//               <input
//                 type="checkbox"
//                 checked={isPureVeg}
//                 onChange={(e) => setIsPureVeg(e.target.checked)}
//                 className="h-4 w-4 accent-green-600"
//               />
//               <Leaf className="h-4 w-4 text-green-600" />
//               100% Pure Veg Restaurant
//             </label>

//             <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-800">
//               <input
//                 type="checkbox"
//                 checked={isMarketplaceListed}
//                 onChange={(e) => setIsMarketplaceListed(e.target.checked)}
//                 className="h-4 w-4 accent-orange-600"
//               />
//               <Globe className="h-4 w-4 text-blue-600" />
//               List in H2H Public Food Marketplace
//             </label>
//           </div>
//         </div>
//       </form>

//       {/* ===================================================================== */}
//       {/* SECTION 2: INTERACTIVE DELIVERY ZONE MAP (GATED: GROWTH & ABOVE)      */}
//       {/* ===================================================================== */}
//       <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//         <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//           <MapPin className="h-5 w-5 text-orange-600" />
//           <div>
//             <h2 className="text-base font-bold text-slate-900">
//               Interactive Delivery Zone &amp; Kitchen Radius Map
//             </h2>
//             <p className="text-xs text-slate-500">
//               Set your exact kitchen GPS location and configure delivery fee &amp; minimum order radius zones (1–50 km).
//             </p>
//           </div>
//         </div>

//         <FeatureGate
//           feature="delivery_management"
//           title="Delivery Zone Map Requires Growth Plan (₹599/mo) or Above"
//           description="Upgrade to Growth to set interactive GPS kitchen coordinates, multi-radius delivery fees, and minimum order rules."
//         >
//           <DeliveryZoneMap
//             outletId={activeOutlet.id}
//             outletName={outletName || activeOutlet.name}
//             latitude={latitude}
//             longitude={longitude}
//             defaultRadiusKm={defaultRadiusKm}
//             onCoordinatesChange={(lat, lng) => {
//               setLatitude(lat);
//               setLongitude(lng);
//             }}
//             onDefaultRadiusChange={(r) => setDefaultRadiusKm(r)}
//           />
//         </FeatureGate>
//       </div>

//       {/* ===================================================================== */}
//       {/* SECTION 3: GLORIAFOOD-STYLE WEBSITE WIDGET & SOCIAL SMART-LINKS       */}
//       {/* ===================================================================== */}
//       <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//         <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//           <Code2 className="h-5 w-5 text-orange-600" />
//           <div>
//             <h2 className="text-base font-bold text-slate-900">
//               Website Embed Widget &amp; Social Media Smart-Links
//             </h2>
//             <p className="text-xs text-slate-500">
//               Add a floating &ldquo;See MENU &amp; Order&rdquo; button to your existing website or share source-tracked links on Instagram, Facebook, and Google.
//             </p>
//           </div>
//         </div>

//         <div>
//           <div className="flex items-center justify-between">
//             <label className="text-xs font-bold text-slate-800">
//               HTML Floating &ldquo;See MENU &amp; Order&rdquo; Button Code
//             </label>
//             <button
//               type="button"
//               onClick={() => copyToClipboard('widget', floatingWidgetSnippet)}
//               className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
//             >
//               {copiedKey === 'widget' ? (
//                 <>
//                   <Check className="h-3.5 w-3.5 text-emerald-400" />
//                   Copied HTML!
//                 </>
//               ) : (
//                 <>
//                   <Copy className="h-3.5 w-3.5" />
//                   Copy Embed Snippet
//                 </>
//               )}
//             </button>
//           </div>
//           <pre className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-3.5 font-mono text-xs text-emerald-300">
//             {floatingWidgetSnippet}
//           </pre>
//         </div>

//         <div className="space-y-2.5 pt-2">
//           <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
//             <Share2 className="h-4 w-4 text-orange-600" />
//             Social Media &amp; Google Business Profile Smart-Links
//           </div>
//           <div className="grid gap-3 md:grid-cols-3">
//             {socialSmartLinks.map((item) => (
//               <div
//                 key={item.id}
//                 className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
//               >
//                 <div className="font-bold text-slate-800">{item.label}</div>
//                 <div className="mt-1 truncate font-mono text-[11px] text-slate-500">
//                   {item.url}
//                 </div>
//                 <div className="mt-2.5 flex items-center gap-2">
//                   <button
//                     type="button"
//                     onClick={() => copyToClipboard(item.id, item.url)}
//                     className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
//                   >
//                     {copiedKey === item.id ? (
//                       <>
//                         <Check className="h-3 w-3 text-emerald-600" />
//                         Copied
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3 w-3" />
//                         Copy Link
//                       </>
//                     )}
//                   </button>
//                   <a
//                     href={item.url}
//                     target="_blank"
//                     rel="noreferrer"
//                     className="inline-flex items-center gap-1 text-orange-600 hover:underline"
//                   >
//                     Open
//                     <ExternalLink className="h-3 w-3" />
//                   </a>
//                 </div>
//               </div>
//             ))}
//           </div>
//         </div>
//       </div>

//       {/* ===================================================================== */}
//       {/* SECTION 4: BRAND-ISOLATED AFFILIATE & LOYALTY WALLET CONFIGURATOR     */}
//       {/* ===================================================================== */}
//       <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//         <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//           <Gift className="h-5 w-5 text-orange-600" />
//           <div>
//             <h2 className="text-base font-bold text-slate-900">
//               Brand-Isolated Customer Affiliate &amp; Referral Wallet
//             </h2>
//             <p className="text-xs text-slate-500">
//               Turn every customer into a brand promoter with personal referral links (`?ref=CODE`) and wallet cash redeemable strictly at {activeOrg.brand_name}.
//             </p>
//           </div>
//         </div>

//         <FeatureGate
//           feature="loyalty_referral"
//           title="Affiliate Referral Wallet Requires Growth Plan (₹599/mo) or Above"
//           description="Upgrade to Growth to reward customers when they refer friends and drive repeat direct orders."
//         >
//           <div className="space-y-4">
//             <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
//               <div>
//                 <div className="text-sm font-bold text-slate-900">
//                   Enable Customer Referral Links for {activeOrg.brand_name}
//                 </div>
//                 <div className="text-xs text-slate-500">
//                   Customers receive a unique referral code after their first order and earn wallet credits when friends order.
//                 </div>
//               </div>
//               <input
//                 type="checkbox"
//                 checked={affiliateEnabled}
//                 onChange={(e) => setAffiliateEnabled(e.target.checked)}
//                 className="h-5 w-5 accent-orange-600"
//               />
//             </label>

//             <div className="grid gap-4 sm:grid-cols-3">
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Referrer Reward Type
//                 </label>
//                 <select
//                   value={rewardType}
//                   onChange={(e) => setRewardType(e.target.value as 'percentage' | 'flat')}
//                   className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium focus:border-orange-500 focus:outline-none"
//                 >
//                   <option value="percentage">Percentage of Friend&apos;s Order (%)</option>
//                   <option value="flat">Flat Amount per Order (₹)</option>
//                 </select>
//               </div>

//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Reward Value ({rewardType === 'percentage' ? '%' : '₹'})
//                 </label>
//                 <input
//                   type="number"
//                   min={0}
//                   step="0.5"
//                   value={rewardValue}
//                   onChange={(e) => setRewardValue(Number(e.target.value))}
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold focus:border-orange-500 focus:outline-none"
//                 />
//               </div>

//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Max Wallet Redemption per Checkout (%)
//                 </label>
//                 <input
//                   type="number"
//                   min={1}
//                   max={100}
//                   value={maxWalletRedeemPct}
//                   onChange={(e) => setMaxWalletRedeemPct(Number(e.target.value))}
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold focus:border-orange-500 focus:outline-none"
//                 />
//               </div>
//             </div>

//             <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-800">
//               <input
//                 type="checkbox"
//                 checked={isRecurring}
//                 onChange={(e) => setIsRecurring(e.target.checked)}
//                 className="h-4 w-4 accent-orange-600"
//               />
//               Recurring Lifetime Commission — Credit referrer wallet on EVERY repeat order placed by their referred friend (not just the first order)
//             </label>

//             {affiliateFeedback && (
//               <div
//                 className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
//                   affiliateFeedback.type === 'success'
//                     ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                     : 'border-red-200 bg-red-50 text-red-700'
//                 }`}
//               >
//                 <CheckCircle2 className="h-4 w-4 shrink-0" />
//                 {affiliateFeedback.text}
//               </div>
//             )}

//             <div className="flex justify-end">
//               <button
//                 type="button"
//                 disabled={savingAffiliate}
//                 onClick={handleSaveAffiliateProgram}
//                 className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
//               >
//                 <Save className="h-4 w-4" />
//                 {savingAffiliate ? 'Saving Referral Rules...' : 'Save Affiliate & Wallet Rules'}
//               </button>
//             </div>
//           </div>
//         </FeatureGate>
//       </div>

//       {/* Add / Edit Branch Modal */}
//       {showBranchModal && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
//           <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
//             <div className="flex items-center justify-between">
//               <h3 className="text-lg font-bold text-slate-900">
//                 {editingBranch ? `Edit Branch — ${editingBranch.name}` : 'Add New Branch / Outlet'}
//               </h3>
//               <button
//                 type="button"
//                 onClick={() => {
//                   setShowBranchModal(false);
//                   setEditingBranch(null);
//                 }}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handleSaveBranchModal} className="mt-4 space-y-4">
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Branch Name *
//                 </label>
//                 <input
//                   type="text"
//                   required
//                   value={branchNameInput}
//                   onChange={(e) => setBranchNameInput(e.target.value)}
//                   placeholder="e.g., Rajarampuri Branch"
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                 />
//               </div>

//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Storefront URL Slug (`/r/:slug`)
//                 </label>
//                 <input
//                   type="text"
//                   value={branchSlugInput}
//                   onChange={(e) => setBranchSlugInput(e.target.value)}
//                   placeholder="e.g., royal-park-rajarampuri"
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                 />
//               </div>

//               <div className="grid grid-cols-2 gap-3">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">City</label>
//                   <input
//                     type="text"
//                     value={branchCityInput}
//                     onChange={(e) => setBranchCityInput(e.target.value)}
//                     placeholder="e.g., Kolhapur"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                   />
//                 </div>
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Branch Phone</label>
//                   <input
//                     type="tel"
//                     value={branchPhoneInput}
//                     onChange={(e) => setBranchPhoneInput(e.target.value)}
//                     placeholder="+91 98XXXXXXXX"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                   />
//                 </div>
//               </div>

//               {branchError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
//                   {branchError}
//                 </div>
//               )}

//               <div className="flex justify-end gap-2 pt-2">
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setShowBranchModal(false);
//                     setEditingBranch(null);
//                   }}
//                   className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
//                 >
//                   Cancel
//                 </button>
//                 <button
//                   type="submit"
//                   disabled={savingBranch}
//                   className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
//                 >
//                   {savingBranch
//                     ? 'Saving...'
//                     : editingBranch
//                       ? 'Save Branch Changes'
//                       : 'Create Branch'}
//                 </button>
//               </div>
//             </form>
//           </div>
//         </div>
//       )}
//     </div>
//   );
// };

// import React, { useEffect, useState } from 'react';
// import {
//   Save,
//   Upload,
//   CheckCircle2,
//   AlertCircle,
//   Building2,
//   MapPin,
//   FileText,
//   Leaf,
//   Globe,
//   Code2,
//   Copy,
//   Check,
//   Share2,
//   Gift,
//   Plus,
//   X,
//   ExternalLink,
//   Store,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { useAuth } from '@/context/AuthContext';
// import { supabase } from '@/lib/supabase';
// import { FeatureGate } from '@/components/FeatureGate';
// import { DeliveryZoneMap } from '@/components/DeliveryZoneMap';

// export const RestaurantProfilePage: React.FC = () => {
//   const { isSuperAdmin, primaryRole } = useAuth();
//   const {
//     activeOrg,
//     outlets,
//     activeOutlet,
//     activeOutletSettings,
//     planEvaluation,
//     selectOutlet,
//     refreshTenantData,
//     loading,
//   } = useTenant();

//   // Brand (Organization) fields
//   const [brandName, setBrandName] = useState('');
//   const [logoUrl, setLogoUrl] = useState('');

//   // Outlet (Branch) fields
//   const [outletName, setOutletName] = useState('');
//   const [slug, setSlug] = useState('');
//   const [email, setEmail] = useState('');
//   const [phone, setPhone] = useState('');
//   const [whatsappPhone, setWhatsappPhone] = useState('');
//   const [description, setDescription] = useState('');
//   const [address, setAddress] = useState('');
//   const [city, setCity] = useState('');
//   const [stateName, setStateName] = useState('');
//   const [pincode, setPincode] = useState('');
//   const [gstin, setGstin] = useState('');
//   const [fssaiNumber, setFssaiNumber] = useState('');
//   const [isPureVeg, setIsPureVeg] = useState(false);
//   const [isMarketplaceListed, setIsMarketplaceListed] = useState(false);
//   const [coverUrl, setCoverUrl] = useState('');
//   const [latitude, setLatitude] = useState<number | null>(null);
//   const [longitude, setLongitude] = useState<number | null>(null);
//   const [defaultRadiusKm, setDefaultRadiusKm] = useState<number>(8);

//   // Enterprise Add Branch Modal
//   const [showAddBranchModal, setShowAddBranchModal] = useState(false);
//   const [newBranchName, setNewBranchName] = useState('');
//   const [newBranchCity, setNewBranchCity] = useState('');
//   const [creatingBranch, setCreatingBranch] = useState(false);
//   const [branchError, setBranchError] = useState<string | null>(null);

//   // Embed Widget & Smart-Links copy state
//   const [copiedKey, setCopiedKey] = useState<string | null>(null);

//   // Brand Affiliate & Loyalty Program Configurator (loyalty_programs)
//   const [loyaltyProgramId, setLoyaltyProgramId] = useState<string | null>(null);
//   const [affiliateEnabled, setAffiliateEnabled] = useState(true);
//   const [rewardType, setRewardType] = useState<'percentage' | 'flat'>('percentage');
//   const [rewardValue, setRewardValue] = useState<number>(5);
//   const [isRecurring, setIsRecurring] = useState<boolean>(true);
//   const [maxWalletRedeemPct, setMaxWalletRedeemPct] = useState<number>(20);
//   const [savingAffiliate, setSavingAffiliate] = useState(false);
//   const [affiliateFeedback, setAffiliateFeedback] = useState<{
//     type: 'success' | 'error';
//     text: string;
//   } | null>(null);

//   const [uploadingLogo, setUploadingLogo] = useState(false);
//   const [uploadingCover, setUploadingCover] = useState(false);
//   const [saving, setSaving] = useState(false);
//   const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
//     null
//   );

//   const effectiveRole = primaryRole ?? 'hq_owner';
//   const canAddMoreOutlets =
//     !planEvaluation.hasReachedOutletLimit &&
//     (isSuperAdmin || effectiveRole === 'hq_owner' || effectiveRole === 'area_manager');

//   useEffect(() => {
//     if (activeOrg) {
//       setBrandName(activeOrg.brand_name ?? '');
//       setLogoUrl(activeOrg.logo_url ?? '');
//     }
//     if (activeOutlet) {
//       setOutletName(activeOutlet.name ?? '');
//       setSlug(activeOutlet.slug ?? '');
//       setEmail(activeOutlet.email ?? '');
//       setPhone(activeOutlet.phone ?? '');
//       setWhatsappPhone(activeOutlet.whatsapp_phone ?? '');
//       setDescription(activeOutlet.description ?? '');
//       setAddress(activeOutlet.address ?? '');
//       setCity(activeOutlet.city ?? '');
//       setStateName(activeOutlet.state ?? '');
//       setPincode(activeOutlet.pincode ?? '');
//       setGstin(activeOutlet.gstin ?? '');
//       setFssaiNumber(activeOutlet.fssai_number ?? '');
//       setIsPureVeg(Boolean(activeOutlet.is_pure_veg));
//       setIsMarketplaceListed(Boolean(activeOutlet.is_marketplace_listed));
//       setCoverUrl(activeOutlet.cover_url ?? '');
//       setLatitude(activeOutlet.latitude !== null ? Number(activeOutlet.latitude) : null);
//       setLongitude(activeOutlet.longitude !== null ? Number(activeOutlet.longitude) : null);
//     }
//     if (activeOutletSettings) {
//       setDefaultRadiusKm(Number(activeOutletSettings.max_delivery_radius_km) || 8);
//     }
//   }, [activeOrg, activeOutlet, activeOutletSettings]);

//   // Load Brand-Isolated Affiliate & Loyalty Program settings
//   useEffect(() => {
//     const loadAffiliateConfig = async () => {
//       if (!activeOrg?.id) return;
//       const { data } = await supabase
//         .from('loyalty_programs')
//         .select('*')
//         .eq('organization_id', activeOrg.id)
//         .maybeSingle();

//       if (data) {
//         setLoyaltyProgramId(data.id);
//         setAffiliateEnabled(Boolean(data.is_enabled));
//         setRewardType(data.reward_type === 'flat' ? 'flat' : 'percentage');
//         setRewardValue(Number(data.reward_value) || 5);
//         setIsRecurring(Boolean(data.is_recurring));
//         setMaxWalletRedeemPct(Number(data.max_wallet_redeem_pct) || 20);
//       } else {
//         setLoyaltyProgramId(null);
//       }
//     };
//     loadAffiliateConfig();
//   }, [activeOrg?.id]);

//   const uploadAsset = async (file: File, folder: 'logos' | 'covers') => {
//     if (!activeOrg) return null;
//     const ext = file.name.split('.').pop() || 'png';
//     const filePath = `${activeOrg.id}/${folder}/${Date.now()}.${ext}`;

//     const { error: uploadError } = await supabase.storage
//       .from('restaurant-assets')
//       .upload(filePath, file, { upsert: true });

//     if (uploadError) {
//       throw new Error(uploadError.message);
//     }

//     const { data } = supabase.storage.from('restaurant-assets').getPublicUrl(filePath);
//     return data.publicUrl;
//   };

//   const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     setUploadingLogo(true);
//     setFeedback(null);
//     try {
//       const publicUrl = await uploadAsset(file, 'logos');
//       if (publicUrl) setLogoUrl(publicUrl);
//     } catch (err) {
//       setFeedback({
//         type: 'error',
//         text: err instanceof Error ? err.message : 'Logo upload failed.',
//       });
//     } finally {
//       setUploadingLogo(false);
//     }
//   };

//   const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file) return;
//     setUploadingCover(true);
//     setFeedback(null);
//     try {
//       const publicUrl = await uploadAsset(file, 'covers');
//       if (publicUrl) setCoverUrl(publicUrl);
//     } catch (err) {
//       setFeedback({
//         type: 'error',
//         text: err instanceof Error ? err.message : 'Cover upload failed.',
//       });
//     } finally {
//       setUploadingCover(false);
//     }
//   };

//   const handleSaveProfile = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!activeOrg || !activeOutlet) return;

//     setSaving(true);
//     setFeedback(null);

//     const sanitizedSlug = slug
//       .toLowerCase()
//       .trim()
//       .replace(/[^a-z0-9-]+/g, '-')
//       .replace(/^-+|-+$/g, '');

//     const { error: orgError } = await supabase
//       .from('organizations')
//       .update({
//         brand_name: brandName.trim(),
//         logo_url: logoUrl.trim() || null,
//       })
//       .eq('id', activeOrg.id);

//     if (orgError) {
//       setFeedback({ type: 'error', text: `Brand update failed: ${orgError.message}` });
//       setSaving(false);
//       return;
//     }

//     const { error: outletError } = await supabase
//       .from('outlets')
//       .update({
//         name: outletName.trim(),
//         slug: sanitizedSlug || activeOutlet.slug,
//         email: email.trim() || null,
//         phone: phone.trim() || null,
//         whatsapp_phone: whatsappPhone.trim() || null,
//         description: description.trim() || null,
//         address: address.trim() || null,
//         city: city.trim() || null,
//         state: stateName.trim() || null,
//         pincode: pincode.trim() || null,
//         gstin: gstin.trim().toUpperCase() || null,
//         fssai_number: fssaiNumber.trim() || null,
//         is_pure_veg: isPureVeg,
//         is_marketplace_listed: isMarketplaceListed,
//         cover_url: coverUrl.trim() || null,
//         latitude,
//         longitude,
//       })
//       .eq('id', activeOutlet.id);

//     if (outletError) {
//       setFeedback({ type: 'error', text: `Outlet update failed: ${outletError.message}` });
//       setSaving(false);
//       return;
//     }

//     await refreshTenantData();
//     setSaving(false);
//     setFeedback({ type: 'success', text: 'Restaurant brand & outlet profile saved successfully!' });
//   };

//   const handleCreateBranch = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!activeOrg || !newBranchName.trim()) return;
//     setCreatingBranch(true);
//     setBranchError(null);

//     const slugBase = newBranchName
//       .toLowerCase()
//       .trim()
//       .replace(/[^a-z0-9]+/g, '-')
//       .replace(/^-+|-+$/g, '');
//     const uniqueSlug = `${slugBase || 'branch'}-${Math.random().toString(36).substring(2, 6)}`;

//     const { data, error } = await supabase
//       .from('outlets')
//       .insert({
//         organization_id: activeOrg.id,
//         name: newBranchName.trim(),
//         slug: uniqueSlug,
//         city: newBranchCity.trim() || null,
//       })
//       .select('id')
//       .single();

//     if (error) {
//       setBranchError(error.message);
//       setCreatingBranch(false);
//       return;
//     }

//     await refreshTenantData();
//     await planEvaluation.refreshUsage();
//     if (data?.id) {
//       selectOutlet(data.id);
//     }
//     setNewBranchName('');
//     setNewBranchCity('');
//     setCreatingBranch(false);
//     setShowAddBranchModal(false);
//   };

//   const handleSaveAffiliateProgram = async () => {
//     if (!activeOrg) return;
//     setSavingAffiliate(true);
//     setAffiliateFeedback(null);

//     const payload = {
//       organization_id: activeOrg.id,
//       is_enabled: affiliateEnabled,
//       reward_type: rewardType,
//       reward_value: Math.max(0, Number(rewardValue) || 0),
//       is_recurring: isRecurring,
//       max_wallet_redeem_pct: Math.max(1, Math.min(100, Number(maxWalletRedeemPct) || 20)),
//       updated_at: new Date().toISOString(),
//     };

//     if (loyaltyProgramId) {
//       const { error } = await supabase
//         .from('loyalty_programs')
//         .update(payload)
//         .eq('id', loyaltyProgramId);

//       if (error) {
//         setAffiliateFeedback({ type: 'error', text: error.message });
//         setSavingAffiliate(false);
//         return;
//       }
//     } else {
//       const { data, error } = await supabase
//         .from('loyalty_programs')
//         .insert(payload)
//         .select('id')
//         .single();

//       if (error) {
//         setAffiliateFeedback({ type: 'error', text: error.message });
//         setSavingAffiliate(false);
//         return;
//       }
//       if (data?.id) setLoyaltyProgramId(data.id);
//     }

//     setAffiliateFeedback({
//       type: 'success',
//       text: `Brand-isolated referral wallet settings saved for ${activeOrg.brand_name}.`,
//     });
//     setSavingAffiliate(false);
//   };

//   const copyToClipboard = async (key: string, text: string) => {
//     try {
//       await navigator.clipboard.writeText(text);
//       setCopiedKey(key);
//       setTimeout(() => setCopiedKey(null), 2500);
//     } catch {
//       // Fallback ignored
//     }
//   };

//   if (loading) {
//     return (
//       <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
//         Loading restaurant profile...
//       </div>
//     );
//   }

//   if (!activeOrg || !activeOutlet) {
//     return (
//       <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
//         No active restaurant organization found for this account.
//       </div>
//     );
//   }

//   const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://h2h.app';
//   const baseStorefrontUrl = `${originUrl}/r/${slug || activeOutlet.slug}`;

//   const floatingWidgetSnippet = `<!-- H2H Direct Ordering Floating Button (${brandName || activeOrg.brand_name}) -->
// <a href="${baseStorefrontUrl}?source=website_widget"
//    target="_blank"
//    rel="noopener noreferrer"
//    style="position:fixed;bottom:24px;right:24px;z-index:9999;background:#ea580c;color:#ffffff;font-family:system-ui,-apple-system,sans-serif;font-weight:700;font-size:15px;padding:14px 22px;border-radius:9999px;text-decoration:none;box-shadow:0 10px 25px rgba(234,88,12,0.35);display:inline-flex;align-items:center;gap:8px;">
//   <span>🍽️ See MENU &amp; Order</span>
// </a>`;

//   const socialSmartLinks = [
//     {
//       id: 'instagram',
//       label: 'Instagram Bio Link',
//       url: `${baseStorefrontUrl}?source=instagram`,
//     },
//     {
//       id: 'facebook',
//       label: 'Facebook Page "Order Food" Button',
//       url: `${baseStorefrontUrl}?source=facebook`,
//     },
//     {
//       id: 'google',
//       label: 'Google Business Profile Order Link',
//       url: `${baseStorefrontUrl}?source=google`,
//     },
//   ];

//   return (
//     <div className="space-y-8">
//       {/* ===================================================================== */}
//       {/* SECTION 1: BRANDING, OUTLET DETAILS & ENTERPRISE MULTI-BRANCH MANAGER */}
//       {/* ===================================================================== */}
//       <form onSubmit={handleSaveProfile} className="space-y-6">
//         <div className="flex flex-wrap items-center justify-between gap-4">
//           <div>
//             <h1 className="text-2xl font-bold text-slate-900">
//               Restaurant Profile, Map &amp; Website Generator
//             </h1>
//             <p className="text-sm text-slate-500">
//               Manage your brand logo, storefront link, FSSAI/GSTIN compliance, delivery radius map, and embed widget.
//             </p>
//           </div>
//           <button
//             type="submit"
//             disabled={saving}
//             className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-60"
//           >
//             <Save className="h-4 w-4" />
//             {saving ? 'Saving Profile...' : 'Save Profile & Details'}
//           </button>
//         </div>

//         {feedback && (
//           <div
//             className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
//               feedback.type === 'success'
//                 ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                 : 'border-red-200 bg-red-50 text-red-700'
//             }`}
//           >
//             {feedback.type === 'success' ? (
//               <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
//             ) : (
//               <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
//             )}
//             {feedback.text}
//           </div>
//         )}

//         {/* Enterprise Multi-Branch Switcher & Creator */}
//         <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
//           <div className="flex flex-wrap items-center justify-between gap-3">
//             <div className="flex items-center gap-2.5">
//               <Store className="h-5 w-5 text-orange-600" />
//               <div>
//                 <h2 className="text-sm font-bold text-slate-900">
//                   Brand Outlets / Branches ({outlets.length} of{' '}
//                   {planEvaluation.maxOutlets >= 999 ? 'Unlimited' : planEvaluation.maxOutlets})
//                 </h2>
//                 <p className="text-xs text-slate-500">
//                   Switch between branches or add new outlets under {activeOrg.brand_name}.
//                 </p>
//               </div>
//             </div>

//             {canAddMoreOutlets ? (
//               <button
//                 type="button"
//                 onClick={() => setShowAddBranchModal(true)}
//                 className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
//               >
//                 <Plus className="h-3.5 w-3.5" />
//                 Add New Branch / Outlet
//               </button>
//             ) : (
//               <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
//                 Upgrade to Enterprise for Multi-Branch
//               </span>
//             )}
//           </div>

//           <div className="mt-4 flex flex-wrap gap-2">
//             {outlets.map((out) => {
//               const isSelected = out.id === activeOutlet.id;
//               return (
//                 <button
//                   key={out.id}
//                   type="button"
//                   onClick={() => selectOutlet(out.id)}
//                   className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
//                     isSelected
//                       ? 'border-orange-600 bg-orange-50 text-orange-800'
//                       : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
//                   }`}
//                 >
//                   <span>{out.name}</span>
//                   {out.city && <span className="text-slate-400">({out.city})</span>}
//                 </button>
//               );
//             })}
//           </div>
//         </div>

//         {/* Brand Identity, Logo (256x256px) & Cover Banner (1200x400px) */}
//         <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//           <div className="flex items-center gap-2 border-b border-slate-100 pb-3 text-base font-bold text-slate-900">
//             <Building2 className="h-5 w-5 text-orange-600" />
//             Branding, Storefront Slug &amp; Compliance
//           </div>

//           <div className="grid gap-5 md:grid-cols-2">
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 HQ Brand Name *
//               </label>
//               <input
//                 type="text"
//                 required
//                 value={brandName}
//                 onChange={(e) => setBrandName(e.target.value)}
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Outlet / Branch Name *
//               </label>
//               <input
//                 type="text"
//                 required
//                 value={outletName}
//                 onChange={(e) => setOutletName(e.target.value)}
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>

//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Storefront URL Slug (`/r/:slug`) *
//               </label>
//               <div className="mt-1 flex items-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm">
//                 <span className="text-slate-400">/r/</span>
//                 <input
//                   type="text"
//                   required
//                   value={slug}
//                   onChange={(e) => setSlug(e.target.value)}
//                   className="w-full bg-transparent py-2.5 pl-1 text-slate-900 focus:outline-none"
//                 />
//               </div>
//             </div>

//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Cuisine Tagline / Description
//               </label>
//               <input
//                 type="text"
//                 value={description}
//                 onChange={(e) => setDescription(e.target.value)}
//                 placeholder="e.g., Authentic Kolhapuri Thali, Biryani & Tandoor"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//           </div>

//           {/* Logo (256x256px) & Cover Banner (1200x400px) Uploaders */}
//           <div className="grid gap-5 md:grid-cols-2">
//             <div className="rounded-xl border border-dashed border-slate-300 p-4">
//               <div className="flex items-center justify-between">
//                 <div>
//                   <div className="text-xs font-bold text-slate-800">
//                     Restaurant Logo (256x256px)
//                   </div>
//                   <div className="text-[11px] text-slate-500">
//                     Uploaded to `restaurant-assets` bucket
//                   </div>
//                 </div>
//                 <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
//                   <Upload className="h-3.5 w-3.5" />
//                   {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
//                   <input
//                     type="file"
//                     accept="image/*"
//                     onChange={handleLogoUpload}
//                     className="hidden"
//                   />
//                 </label>
//               </div>
//               {logoUrl && (
//                 <img
//                   src={logoUrl}
//                   alt="Restaurant Logo"
//                   className="mt-3 h-20 w-20 rounded-xl border border-slate-200 object-cover"
//                 />
//               )}
//             </div>

//             <div className="rounded-xl border border-dashed border-slate-300 p-4">
//               <div className="flex items-center justify-between">
//                 <div>
//                   <div className="text-xs font-bold text-slate-800">
//                     Cover Banner (1200x400px)
//                   </div>
//                   <div className="text-[11px] text-slate-500">
//                     Displayed at top of mobile/web menu
//                   </div>
//                 </div>
//                 <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
//                   <Upload className="h-3.5 w-3.5" />
//                   {uploadingCover ? 'Uploading...' : 'Upload Cover'}
//                   <input
//                     type="file"
//                     accept="image/*"
//                     onChange={handleCoverUpload}
//                     className="hidden"
//                   />
//                 </label>
//               </div>
//               {coverUrl && (
//                 <img
//                   src={coverUrl}
//                   alt="Storefront Cover Banner"
//                   className="mt-3 h-20 w-full rounded-xl border border-slate-200 object-cover"
//                 />
//               )}
//             </div>
//           </div>

//           {/* Address, FSSAI, GSTIN & Pure Veg */}
//           <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
//             <div className="sm:col-span-2">
//               <label className="block text-xs font-semibold text-slate-700">Street Address</label>
//               <input
//                 type="text"
//                 value={address}
//                 onChange={(e) => setAddress(e.target.value)}
//                 placeholder="Shop No. 4, Station Road..."
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">City</label>
//               <input
//                 type="text"
//                 value={city}
//                 onChange={(e) => setCity(e.target.value)}
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">Pincode</label>
//               <input
//                 type="text"
//                 value={pincode}
//                 onChange={(e) => setPincode(e.target.value)}
//                 placeholder="416001"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//           </div>

//           <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 FSSAI Number (14 digits)
//               </label>
//               <input
//                 type="text"
//                 maxLength={14}
//                 value={fssaiNumber}
//                 onChange={(e) => setFssaiNumber(e.target.value)}
//                 placeholder="11524001000123"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">GSTIN</label>
//               <input
//                 type="text"
//                 maxLength={15}
//                 value={gstin}
//                 onChange={(e) => setGstin(e.target.value)}
//                 placeholder="27AABCU9603R1ZM"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm uppercase focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 Internal Manager Phone
//               </label>
//               <input
//                 type="tel"
//                 value={phone}
//                 onChange={(e) => setPhone(e.target.value)}
//                 placeholder="+91 98XXXXXXXX"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//             <div>
//               <label className="block text-xs font-semibold text-slate-700">
//                 WhatsApp Alert Phone
//               </label>
//               <input
//                 type="tel"
//                 value={whatsappPhone}
//                 onChange={(e) => setWhatsappPhone(e.target.value)}
//                 placeholder="+91 98XXXXXXXX"
//                 className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//               />
//             </div>
//           </div>

//           <div className="flex flex-wrap gap-4 pt-1">
//             <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-800">
//               <input
//                 type="checkbox"
//                 checked={isPureVeg}
//                 onChange={(e) => setIsPureVeg(e.target.checked)}
//                 className="h-4 w-4 accent-green-600"
//               />
//               <Leaf className="h-4 w-4 text-green-600" />
//               100% Pure Veg Restaurant
//             </label>

//             <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-800">
//               <input
//                 type="checkbox"
//                 checked={isMarketplaceListed}
//                 onChange={(e) => setIsMarketplaceListed(e.target.checked)}
//                 className="h-4 w-4 accent-orange-600"
//               />
//               <Globe className="h-4 w-4 text-blue-600" />
//               List in H2H Public Food Marketplace
//             </label>
//           </div>
//         </div>
//       </form>

//       {/* ===================================================================== */}
//       {/* SECTION 2: INTERACTIVE DELIVERY ZONE MAP (GATED: GROWTH & ABOVE)      */}
//       {/* ===================================================================== */}
//       <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//         <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//           <MapPin className="h-5 w-5 text-orange-600" />
//           <div>
//             <h2 className="text-base font-bold text-slate-900">
//               Interactive Delivery Zone &amp; Kitchen Radius Map
//             </h2>
//             <p className="text-xs text-slate-500">
//               Set your exact kitchen GPS location and configure delivery fee &amp; minimum order radius zones (1–50 km).
//             </p>
//           </div>
//         </div>

//         <FeatureGate
//           feature="delivery_management"
//           title="Delivery Zone Map Requires Growth Plan (₹599/mo) or Above"
//           description="Upgrade to Growth to set interactive GPS kitchen coordinates, multi-radius delivery fees, and minimum order rules."
//         >
//           <DeliveryZoneMap
//             outletId={activeOutlet.id}
//             outletName={outletName || activeOutlet.name}
//             latitude={latitude}
//             longitude={longitude}
//             defaultRadiusKm={defaultRadiusKm}
//             onCoordinatesChange={(lat, lng) => {
//               setLatitude(lat);
//               setLongitude(lng);
//             }}
//             onDefaultRadiusChange={(r) => setDefaultRadiusKm(r)}
//           />
//         </FeatureGate>
//       </div>

//       {/* ===================================================================== */}
//       {/* SECTION 3: GLORIAFOOD-STYLE WEBSITE WIDGET & SOCIAL SMART-LINKS       */}
//       {/* ===================================================================== */}
//       <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//         <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//           <Code2 className="h-5 w-5 text-orange-600" />
//           <div>
//             <h2 className="text-base font-bold text-slate-900">
//               Website Embed Widget &amp; Social Media Smart-Links
//             </h2>
//             <p className="text-xs text-slate-500">
//               Add a floating &ldquo;See MENU &amp; Order&rdquo; button to your existing website or share source-tracked links on Instagram, Facebook, and Google.
//             </p>
//           </div>
//         </div>

//         {/* HTML Embed Snippet */}
//         <div>
//           <div className="flex items-center justify-between">
//             <label className="text-xs font-bold text-slate-800">
//               HTML Floating &ldquo;See MENU &amp; Order&rdquo; Button Code
//             </label>
//             <button
//               type="button"
//               onClick={() => copyToClipboard('widget', floatingWidgetSnippet)}
//               className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
//             >
//               {copiedKey === 'widget' ? (
//                 <>
//                   <Check className="h-3.5 w-3.5 text-emerald-400" />
//                   Copied HTML!
//                 </>
//               ) : (
//                 <>
//                   <Copy className="h-3.5 w-3.5" />
//                   Copy Embed Snippet
//                 </>
//               )}
//             </button>
//           </div>
//           <pre className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-3.5 font-mono text-xs text-emerald-300">
//             {floatingWidgetSnippet}
//           </pre>
//         </div>

//         {/* Social Media Smart-Links */}
//         <div className="space-y-2.5 pt-2">
//           <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
//             <Share2 className="h-4 w-4 text-orange-600" />
//             Social Media &amp; Google Business Profile Smart-Links
//           </div>
//           <div className="grid gap-3 md:grid-cols-3">
//             {socialSmartLinks.map((item) => (
//               <div
//                 key={item.id}
//                 className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
//               >
//                 <div className="font-bold text-slate-800">{item.label}</div>
//                 <div className="mt-1 truncate font-mono text-[11px] text-slate-500">
//                   {item.url}
//                 </div>
//                 <div className="mt-2.5 flex items-center gap-2">
//                   <button
//                     type="button"
//                     onClick={() => copyToClipboard(item.id, item.url)}
//                     className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
//                   >
//                     {copiedKey === item.id ? (
//                       <>
//                         <Check className="h-3 w-3 text-emerald-600" />
//                         Copied
//                       </>
//                     ) : (
//                       <>
//                         <Copy className="h-3 w-3" />
//                         Copy Link
//                       </>
//                     )}
//                   </button>
//                   <a
//                     href={item.url}
//                     target="_blank"
//                     rel="noreferrer"
//                     className="inline-flex items-center gap-1 text-orange-600 hover:underline"
//                   >
//                     Open
//                     <ExternalLink className="h-3 w-3" />
//                   </a>
//                 </div>
//               </div>
//             ))}
//           </div>
//         </div>
//       </div>

//       {/* ===================================================================== */}
//       {/* SECTION 4: BRAND-ISOLATED AFFILIATE & LOYALTY WALLET CONFIGURATOR     */}
//       {/* ===================================================================== */}
//       <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
//         <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
//           <Gift className="h-5 w-5 text-orange-600" />
//           <div>
//             <h2 className="text-base font-bold text-slate-900">
//               Brand-Isolated Customer Affiliate &amp; Referral Wallet
//             </h2>
//             <p className="text-xs text-slate-500">
//               Turn every customer into a brand promoter with personal referral links (`?ref=CODE`) and wallet cash redeemable strictly at {activeOrg.brand_name}.
//             </p>
//           </div>
//         </div>

//         <FeatureGate
//           feature="loyalty_referral"
//           title="Affiliate Referral Wallet Requires Growth Plan (₹599/mo) or Above"
//           description="Upgrade to Growth to reward customers when they refer friends and drive repeat direct orders."
//         >
//           <div className="space-y-4">
//             <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
//               <div>
//                 <div className="text-sm font-bold text-slate-900">
//                   Enable Customer Referral Links for {activeOrg.brand_name}
//                 </div>
//                 <div className="text-xs text-slate-500">
//                   Customers receive a unique referral code after their first order and earn wallet credits when friends order.
//                 </div>
//               </div>
//               <input
//                 type="checkbox"
//                 checked={affiliateEnabled}
//                 onChange={(e) => setAffiliateEnabled(e.target.checked)}
//                 className="h-5 w-5 accent-orange-600"
//               />
//             </label>

//             <div className="grid gap-4 sm:grid-cols-3">
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Referrer Reward Type
//                 </label>
//                 <select
//                   value={rewardType}
//                   onChange={(e) => setRewardType(e.target.value as 'percentage' | 'flat')}
//                   className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium focus:border-orange-500 focus:outline-none"
//                 >
//                   <option value="percentage">Percentage of Friend&apos;s Order (%)</option>
//                   <option value="flat">Flat Amount per Order (₹)</option>
//                 </select>
//               </div>

//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Reward Value ({rewardType === 'percentage' ? '%' : '₹'})
//                 </label>
//                 <input
//                   type="number"
//                   min={0}
//                   step="0.5"
//                   value={rewardValue}
//                   onChange={(e) => setRewardValue(Number(e.target.value))}
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold focus:border-orange-500 focus:outline-none"
//                 />
//               </div>

//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Max Wallet Redemption per Checkout (%)
//                 </label>
//                 <input
//                   type="number"
//                   min={1}
//                   max={100}
//                   value={maxWalletRedeemPct}
//                   onChange={(e) => setMaxWalletRedeemPct(Number(e.target.value))}
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold focus:border-orange-500 focus:outline-none"
//                 />
//               </div>
//             </div>

//             <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-800">
//               <input
//                 type="checkbox"
//                 checked={isRecurring}
//                 onChange={(e) => setIsRecurring(e.target.checked)}
//                 className="h-4 w-4 accent-orange-600"
//               />
//               Recurring Lifetime Commission — Credit referrer wallet on EVERY repeat order placed by their referred friend (not just the first order)
//             </label>

//             {affiliateFeedback && (
//               <div
//                 className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
//                   affiliateFeedback.type === 'success'
//                     ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//                     : 'border-red-200 bg-red-50 text-red-700'
//                 }`}
//               >
//                 <CheckCircle2 className="h-4 w-4 shrink-0" />
//                 {affiliateFeedback.text}
//               </div>
//             )}

//             <div className="flex justify-end">
//               <button
//                 type="button"
//                 disabled={savingAffiliate}
//                 onClick={handleSaveAffiliateProgram}
//                 className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
//               >
//                 <Save className="h-4 w-4" />
//                 {savingAffiliate ? 'Saving Referral Rules...' : 'Save Affiliate & Wallet Rules'}
//               </button>
//             </div>
//           </div>
//         </FeatureGate>
//       </div>

//       {/* Add Branch Modal (Enterprise Multi-Branch) */}
//       {showAddBranchModal && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
//           <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
//             <div className="flex items-center justify-between">
//               <h3 className="text-lg font-bold text-slate-900">Add New Branch / Outlet</h3>
//               <button
//                 type="button"
//                 onClick={() => setShowAddBranchModal(false)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handleCreateBranch} className="mt-4 space-y-4">
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Branch Name *
//                 </label>
//                 <input
//                   type="text"
//                   required
//                   value={newBranchName}
//                   onChange={(e) => setNewBranchName(e.target.value)}
//                   placeholder="e.g., Rajarampuri Branch"
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                 />
//               </div>
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">City</label>
//                 <input
//                   type="text"
//                   value={newBranchCity}
//                   onChange={(e) => setNewBranchCity(e.target.value)}
//                   placeholder="e.g., Kolhapur"
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                 />
//               </div>

//               {branchError && (
//                 <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
//                   {branchError}
//                 </div>
//               )}

//               <div className="flex justify-end gap-2 pt-2">
//                 <button
//                   type="button"
//                   onClick={() => setShowAddBranchModal(false)}
//                   className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
//                 >
//                   Cancel
//                 </button>
//                 <button
//                   type="submit"
//                   disabled={creatingBranch}
//                   className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
//                 >
//                   {creatingBranch ? 'Creating...' : 'Create Branch'}
//                 </button>
//               </div>
//             </form>
//           </div>
//         </div>
//       )}
//     </div>
//   );
// };