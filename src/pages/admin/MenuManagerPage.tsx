import { Link } from 'react-router-dom';
import { QrCode } from 'lucide-react';
import { FileSpreadsheet } from 'lucide-react';
import { MenuCsvImportModal } from '@/components/MenuCsvImportModal';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  Trash2,
  Edit3,
  CheckCircle2,
  AlertCircle,
  CopyCheck,
  X,
  Utensils,
  Sparkles,
  Lock,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';
import { UpgradePlanModal } from '@/components/FeatureGate';

interface MenuCategoryRow {
  id: string;
  organization_id: string;
  outlet_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

interface VariantOption {
  name: string;
  price: number;
}

interface AddonOption {
  name: string;
  price: number;
}

interface MenuItemRow {
  id: string;
  organization_id: string;
  outlet_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  is_veg: boolean;
  is_available: boolean;
  image_url: string | null;
  variants: VariantOption[];
  addons: AddonOption[];
}

export const MenuManagerPage: React.FC = () => {
  const { activeOrg, outlets, activeOutlet, plans, planEvaluation } = useTenant();

  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Category Add / Edit Modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<MenuCategoryRow | null>(null);
  const [categoryNameInput, setCategoryNameInput] = useState('');
  const [categorySortOrder, setCategorySortOrder] = useState<number>(1);
  const [savingCat, setSavingCat] = useState(false);

  // Dish Editor Modal
  const [showDishModal, setShowDishModal] = useState(false);
  const [editingDish, setEditingDish] = useState<MenuItemRow | null>(null);
  const [dishName, setDishName] = useState('');
  const [dishCategoryId, setDishCategoryId] = useState('');
  const [dishDescription, setDishDescription] = useState('');
  const [dishPrice, setDishPrice] = useState<string>('199');
  const [dishIsVeg, setDishIsVeg] = useState<boolean>(true);
  const [dishIsAvailable, setDishIsAvailable] = useState<boolean>(true);
  const [dishImageUrl, setDishImageUrl] = useState<string>('');
  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [addons, setAddons] = useState<AddonOption[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingDish, setSavingDish] = useState(false);

  // Upgrade Modal & Master Menu Sync Modal
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [targetBranchIds, setTargetBranchIds] = useState<string[]>([]);
  const [syncingMenu, setSyncingMenu] = useState(false);

  // CSV Import Modal
  const [showCsvImport, setShowCsvImport] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 4500);
  };

  const loadMenuData = useCallback(async () => {
    if (!activeOutlet?.id) return;
    setLoading(true);

    const [catRes, itemRes] = await Promise.all([
      supabase
        .from('menu_categories')
        .select('*')
        .eq('outlet_id', activeOutlet.id)
        .order('sort_order', { ascending: true }),
      supabase
        .from('menu_items')
        .select('*')
        .eq('outlet_id', activeOutlet.id)
        .order('created_at', { ascending: false }),
    ]);

    if (!catRes.error && catRes.data) {
      setCategories(catRes.data as MenuCategoryRow[]);
    }
    if (!itemRes.error && itemRes.data) {
      const normalized = (itemRes.data as MenuItemRow[]).map((row) => ({
        ...row,
        variants: Array.isArray(row.variants) ? row.variants : [],
        addons: Array.isArray(row.addons) ? row.addons : [],
      }));
      setItems(normalized);
    }

    setLoading(false);
  }, [activeOutlet?.id]);

  useEffect(() => {
    loadMenuData();
  }, [loadMenuData]);

  // Open New or Edit Category Modal
  const openNewCategoryModal = () => {
    setEditingCategory(null);
    setCategoryNameInput('');
    setCategorySortOrder(categories.length + 1);
    setShowCatModal(true);
  };

  const openEditCategoryModal = (cat: MenuCategoryRow) => {
    setEditingCategory(cat);
    setCategoryNameInput(cat.name);
    setCategorySortOrder(cat.sort_order ?? 1);
    setShowCatModal(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !activeOutlet || !categoryNameInput.trim()) return;
    setSavingCat(true);

    if (editingCategory) {
      const { error } = await supabase
        .from('menu_categories')
        .update({
          name: categoryNameInput.trim(),
          sort_order: Math.max(1, Number(categorySortOrder) || 1),
        })
        .eq('id', editingCategory.id);

      if (error) {
        notify('error', error.message);
      } else {
        notify('success', `Renamed category to "${categoryNameInput.trim()}".`);
        setShowCatModal(false);
        setEditingCategory(null);
        await loadMenuData();
      }
    } else {
      const { error } = await supabase.from('menu_categories').insert({
        organization_id: activeOrg.id,
        outlet_id: activeOutlet.id,
        name: categoryNameInput.trim(),
        sort_order: Math.max(1, Number(categorySortOrder) || categories.length + 1),
        is_active: true,
      });

      if (error) {
        notify('error', error.message);
      } else {
        notify('success', `Added category "${categoryNameInput.trim()}".`);
        setCategoryNameInput('');
        setShowCatModal(false);
        await loadMenuData();
      }
    }
    setSavingCat(false);
  };

  const handleDeleteCategory = async (cat: MenuCategoryRow) => {
    const confirmed = window.confirm(
      `Delete category "${cat.name}"? Dishes in this category will remain on your menu as Uncategorized.`
    );
    if (!confirmed) return;

    const { error } = await supabase.from('menu_categories').delete().eq('id', cat.id);
    if (error) {
      notify('error', error.message);
    } else {
      if (selectedCategoryId === cat.id) setSelectedCategoryId('all');
      notify('success', `Deleted category "${cat.name}".`);
      await loadMenuData();
    }
  };

  // Open Add / Edit Dish Modal
  const openNewDishModal = () => {
    if (planEvaluation.hasReachedMenuLimit) {
      setUpgradeModalOpen(true);
      return;
    }
    setEditingDish(null);
    setDishName('');
    setDishCategoryId(categories[0]?.id ?? '');
    setDishDescription('');
    setDishPrice('199');
    setDishIsVeg(true);
    setDishIsAvailable(true);
    setDishImageUrl('');
    setVariants([]);
    setAddons([]);
    setShowDishModal(true);
  };

  const openEditDishModal = (dish: MenuItemRow) => {
    setEditingDish(dish);
    setDishName(dish.name);
    setDishCategoryId(dish.category_id ?? '');
    setDishDescription(dish.description ?? '');
    setDishPrice(String(dish.price));
    setDishIsVeg(Boolean(dish.is_veg));
    setDishIsAvailable(Boolean(dish.is_available));
    setDishImageUrl(dish.image_url ?? '');
    setVariants(dish.variants ? [...dish.variants] : []);
    setAddons(dish.addons ? [...dish.addons] : []);
    setShowDishModal(true);
  };

  const handleDishPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeOrg) return;
    setUploadingPhoto(true);

    const ext = file.name.split('.').pop() || 'jpg';
    const path = `${activeOrg.id}/dishes/${Date.now()}.${ext}`;
    const { error: uploadErr } = await supabase.storage
      .from('restaurant-assets')
      .upload(path, file, { upsert: true });

    if (uploadErr) {
      notify('error', uploadErr.message);
      setUploadingPhoto(false);
      return;
    }

    const { data } = supabase.storage.from('restaurant-assets').getPublicUrl(path);
    setDishImageUrl(data.publicUrl);
    setUploadingPhoto(false);
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !activeOutlet || !dishName.trim()) return;

    if (!editingDish && planEvaluation.hasReachedMenuLimit) {
      setShowDishModal(false);
      setUpgradeModalOpen(true);
      return;
    }

    setSavingDish(true);

    const cleanVariants = variants.filter((v) => v.name.trim() !== '');
    const cleanAddons = addons.filter((a) => a.name.trim() !== '');

    const payload = {
      organization_id: activeOrg.id,
      outlet_id: activeOutlet.id,
      category_id: dishCategoryId || null,
      name: dishName.trim(),
      description: dishDescription.trim() || null,
      price: Math.max(0, Number(dishPrice) || 0),
      is_veg: dishIsVeg,
      is_available: dishIsAvailable,
      image_url: dishImageUrl.trim() || null,
      variants: cleanVariants,
      addons: cleanAddons,
    };

    if (editingDish) {
      const { error } = await supabase
        .from('menu_items')
        .update(payload)
        .eq('id', editingDish.id);

      if (error) {
        notify('error', error.message);
        setSavingDish(false);
        return;
      }
      notify('success', `Updated "${payload.name}".`);
    } else {
      const { error } = await supabase.from('menu_items').insert(payload);

      if (error) {
        notify('error', error.message);
        setSavingDish(false);
        return;
      }
      notify('success', `Added "${payload.name}" to menu.`);
    }

    setShowDishModal(false);
    setSavingDish(false);
    await loadMenuData();
    await planEvaluation.refreshUsage();
  };

  // 1-Tap In Stock / Sold Out Toggle
  const handleToggleStock = async (dish: MenuItemRow) => {
    const nextStatus = !dish.is_available;
    setItems((prev) =>
      prev.map((item) => (item.id === dish.id ? { ...item, is_available: nextStatus } : item))
    );

    const { error } = await supabase
      .from('menu_items')
      .update({ is_available: nextStatus })
      .eq('id', dish.id);

    if (error) {
      notify('error', error.message);
      await loadMenuData();
    }
  };

  const handleDeleteDish = async (dishId: string) => {
    const { error } = await supabase.from('menu_items').delete().eq('id', dishId);
    if (!error) {
      await loadMenuData();
      await planEvaluation.refreshUsage();
    }
  };

  // Enterprise Master Menu Sync across branches
  const handleMasterMenuSync = async () => {
    if (!activeOrg || !activeOutlet || targetBranchIds.length === 0) return;
    setSyncingMenu(true);

    try {
      for (const targetOutletId of targetBranchIds) {
        if (targetOutletId === activeOutlet.id) continue;

        const categoryIdMap = new Map<string, string>();

        for (const cat of categories) {
          const { data: insertedCat } = await supabase
            .from('menu_categories')
            .insert({
              organization_id: activeOrg.id,
              outlet_id: targetOutletId,
              name: cat.name,
              sort_order: cat.sort_order,
              is_active: cat.is_active,
            })
            .select('id')
            .single();

          if (insertedCat?.id) {
            categoryIdMap.set(cat.id, insertedCat.id);
          }
        }

        if (items.length > 0) {
          const clonedItems = items.map((item) => ({
            organization_id: activeOrg.id,
            outlet_id: targetOutletId,
            category_id: item.category_id ? (categoryIdMap.get(item.category_id) ?? null) : null,
            name: item.name,
            description: item.description,
            price: item.price,
            is_veg: item.is_veg,
            is_available: item.is_available,
            image_url: item.image_url,
            variants: item.variants,
            addons: item.addons,
          }));

          await supabase.from('menu_items').insert(clonedItems);
        }
      }

      notify(
        'success',
        `Master Menu synced (${categories.length} categories, ${items.length} items) to ${targetBranchIds.length} branch(es)!`
      );
      setSyncModalOpen(false);
      setTargetBranchIds([]);
      await planEvaluation.refreshUsage();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Master Menu Sync failed.');
    } finally {
      setSyncingMenu(false);
    }
  };

  const filteredItems = items.filter((item) => {
    if (selectedCategoryId !== 'all' && item.category_id !== selectedCategoryId) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      (item.description ?? '').toLowerCase().includes(q)
    );
  });

  const otherBranches = outlets.filter((o) => o.id !== activeOutlet?.id);

  return (
    <div className="space-y-6">
      {/* Top Header & Quota Badge */}
      <Link
        to="/admin/qr"
        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 hover:bg-orange-50 hover:text-orange-700"
      >
        <QrCode className="h-4 w-4 text-orange-600" />
        QR Code Generator
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">Digital Menu Builder</h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                planEvaluation.hasReachedMenuLimit
                  ? 'bg-red-100 text-red-800'
                  : 'bg-orange-100 text-orange-800'
              }`}
            >
              {planEvaluation.maxMenuItems !== null
                ? `${planEvaluation.currentMenuItems} / ${planEvaluation.maxMenuItems} items used on ${planEvaluation.planName} plan`
                : `${planEvaluation.currentMenuItems} items • Unlimited on ${planEvaluation.planName}`}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Organize categories, Half/Full variants, add-ons, photos, and instant Sold Out toggles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {otherBranches.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTargetBranchIds(otherBranches.map((b) => b.id));
                setSyncModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-2xs hover:bg-slate-50"
            >
              <CopyCheck className="h-4 w-4 text-orange-600" />
              Master Menu Sync
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowCsvImport(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Import CSV
          </button>

          <button
            type="button"
            onClick={openNewCategoryModal}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4 text-orange-600" />
            Add Category
          </button>

          <button
            type="button"
            onClick={openNewDishModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-orange-700"
          >
            {planEvaluation.hasReachedMenuLimit ? (
              <>
                <Lock className="h-4 w-4" />
                Upgrade to Add More Dishes
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Add Dish
              </>
            )}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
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

      {/* Category Filter Pills (with Edit & Delete) & Search */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                selectedCategoryId === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All Dishes ({items.length})
            </button>

            {categories.map((cat) => {
              const count = items.filter((i) => i.category_id === cat.id).length;
              const isSelected = selectedCategoryId === cat.id;
              return (
                <div
                  key={cat.id}
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    isSelected
                      ? 'bg-orange-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <button type="button" onClick={() => setSelectedCategoryId(cat.id)}>
                    {cat.name} ({count})
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditCategoryModal(cat)}
                    title="Rename / Reorder Category"
                    className={`ml-1 rounded p-0.5 ${
                      isSelected ? 'hover:bg-orange-700' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Edit3 className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat)}
                    title="Delete Category"
                    className={`rounded p-0.5 ${
                      isSelected ? 'hover:bg-orange-700' : 'text-slate-400 hover:text-red-600'
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="relative min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes..."
              className="w-full rounded-xl border border-slate-300 py-1.5 pl-9 pr-3 text-xs focus:border-orange-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Dishes Grid */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading menu items...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Utensils className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-base font-bold text-slate-900">No dishes in this view yet</h3>
          <p className="mt-1 text-xs text-slate-500">
            Create a category (like Starters, Main Course, Biryani) and add your signature dishes.
          </p>
          <button
            type="button"
            onClick={openNewDishModal}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
          >
            <Plus className="h-4 w-4" />
            Add First Dish
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((dish) => {
            const catName = categories.find((c) => c.id === dish.category_id)?.name;
            return (
              <div
                key={dish.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-2xs transition ${
                  dish.is_available ? 'border-slate-200' : 'border-red-200 bg-red-50/20 opacity-85'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
                          dish.is_veg ? 'border-green-600' : 'border-red-600'
                        }`}
                        title={dish.is_veg ? 'Vegetarian' : 'Non-Vegetarian'}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            dish.is_veg ? 'bg-green-600' : 'bg-red-600'
                          }`}
                        />
                      </span>

                      <div>
                        <h3 className="font-bold text-slate-900">{dish.name}</h3>
                        {catName && (
                          <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {catName}
                          </span>
                        )}
                      </div>
                    </div>

                    {dish.image_url && (
                      <img
                        src={dish.image_url}
                        alt={dish.name}
                        className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    )}
                  </div>

                  {dish.description && (
                    <p className="mt-2 line-clamp-2 text-xs text-slate-500">{dish.description}</p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="text-base font-extrabold text-slate-900">
                      ₹{Number(dish.price).toFixed(0)}
                    </span>
                    {dish.variants?.length > 0 && (
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        {dish.variants.map((v) => `${v.name}: ₹${v.price}`).join(' • ')}
                      </span>
                    )}
                    {dish.addons?.length > 0 && (
                      <span className="rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">
                        +{dish.addons.length} Add-on(s)
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Action Strip */}
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => handleToggleStock(dish)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      dish.is_available
                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                        : 'bg-red-600 text-white hover:bg-red-700'
                    }`}
                  >
                    {dish.is_available ? '● In Stock' : '✕ Sold Out'}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditDishModal(dish)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      title="Edit Dish"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDish(dish.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Delete Dish"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ===================================================================== */}
      {/* ADD / EDIT CATEGORY MODAL                                             */}
      {/* ===================================================================== */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editingCategory ? 'Edit Menu Category' : 'New Menu Category'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowCatModal(false);
                  setEditingCategory(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCategory} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  value={categoryNameInput}
                  onChange={(e) => setCategoryNameInput(e.target.value)}
                  placeholder="e.g., Kolhapuri Special Thali, Starters, Beverages"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Display Order (1 = First on Menu)
                </label>
                <input
                  type="number"
                  min={1}
                  value={categorySortOrder}
                  onChange={(e) => setCategorySortOrder(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCatModal(false);
                    setEditingCategory(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCat}
                  className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
                >
                  {savingCat
                    ? 'Saving...'
                    : editingCategory
                      ? 'Save Category'
                      : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ADD / EDIT DISH MODAL (VARIANTS + ADDONS + PHOTO)                     */}
      {/* ===================================================================== */}
      {showDishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                {editingDish ? `Edit Dish — ${editingDish.name}` : 'Add New Menu Dish'}
              </h3>
              <button
                type="button"
                onClick={() => setShowDishModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDish} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Dish Name *</label>
                  <input
                    type="text"
                    required
                    value={dishName}
                    onChange={(e) => setDishName(e.target.value)}
                    placeholder="e.g., Paneer Tikka Masala"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Category</label>
                  <select
                    value={dishCategoryId}
                    onChange={(e) => setDishCategoryId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Description</label>
                <input
                  type="text"
                  value={dishDescription}
                  onChange={(e) => setDishDescription(e.target.value)}
                  placeholder="Rich spiced gravy cooked with cottage cheese cubes..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Base Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.5"
                    value={dishPrice}
                    onChange={(e) => setDishPrice(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold focus:border-orange-500 focus:outline-none"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => setDishIsVeg((v) => !v)}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                      dishIsVeg
                        ? 'border-green-600 bg-green-50 text-green-800'
                        : 'border-red-600 bg-red-50 text-red-800'
                    }`}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        dishIsVeg ? 'bg-green-600' : 'bg-red-600'
                      }`}
                    />
                    {dishIsVeg ? 'Pure Veg' : 'Non-Veg'}
                  </button>
                </div>

                <div className="flex items-end">
                  <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingPhoto ? 'Uploading...' : 'Dish Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleDishPhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {dishImageUrl && (
                <div className="flex items-center gap-3">
                  <img
                    src={dishImageUrl}
                    alt="Preview"
                    className="h-16 w-16 rounded-xl border border-slate-200 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setDishImageUrl('')}
                    className="text-xs font-semibold text-red-600 hover:underline"
                  >
                    Remove Photo
                  </button>
                </div>
              )}

              {/* Half / Full Variants Editor */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    Portion Variants (e.g., Half, Full, Family Pack)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setVariants((prev) => [
                        ...prev,
                        { name: prev.length === 0 ? 'Half' : 'Full', price: Number(dishPrice) || 150 },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Variant
                  </button>
                </div>

                {variants.map((v, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={v.name}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      placeholder="Half / Full"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      value={v.price}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, price: Number(e.target.value) } : item
                          )
                        )
                      }
                      placeholder="₹ Price"
                      className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Add-ons Editor */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    Extra Add-ons (e.g., Extra Cheese, Butter Roti, Raita)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAddons((prev) => [...prev, { name: 'Extra Cheese', price: 40 }])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Add-on
                  </button>
                </div>

                {addons.map((a, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={a.name}
                      onChange={(e) =>
                        setAddons((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      placeholder="Add-on name"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      value={a.price}
                      onChange={(e) =>
                        setAddons((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, price: Number(e.target.value) } : item
                          )
                        )
                      }
                      placeholder="₹ Price"
                      className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => setAddons((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDishModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDish}
                  className="rounded-xl bg-orange-600 px-5 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                >
                  {savingDish ? 'Saving Dish...' : editingDish ? 'Save Changes' : 'Add Dish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ENTERPRISE MASTER MENU SYNC MODAL                                     */}
      {/* ===================================================================== */}
      {syncModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-orange-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Enterprise Master Menu Sync
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSyncModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-600">
              Push all <strong>{categories.length} categories</strong> and{' '}
              <strong>{items.length} dishes</strong> from{' '}
              <strong>{activeOutlet?.name}</strong> to selected branches:
            </p>

            <div className="mt-3 space-y-2">
              {otherBranches.map((branch) => {
                const checked = targetBranchIds.includes(branch.id);
                return (
                  <label
                    key={branch.id}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-semibold"
                  >
                    <span>
                      {branch.name} {branch.city ? `(${branch.city})` : ''}
                    </span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setTargetBranchIds((prev) => [...prev, branch.id]);
                        } else {
                          setTargetBranchIds((prev) => prev.filter((id) => id !== branch.id));
                        }
                      }}
                      className="accent-orange-600"
                    />
                  </label>
                );
              })}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyncModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={syncingMenu || targetBranchIds.length === 0}
                onClick={handleMasterMenuSync}
                className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                {syncingMenu ? 'Syncing Branches...' : 'Sync Menu Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      <UpgradePlanModal
        isOpen={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        reasonTitle="Menu Item Limit Reached (20 / 20 on Micro Plan)"
        reasonDescription="Upgrade to Starter (₹299/mo) or higher to add unlimited menu items, categories, Half/Full variants, and add-ons."
        plans={plans}
        currentPlanCode={planEvaluation.planCode}
      />

      <MenuCsvImportModal
        isOpen={showCsvImport}
        onClose={() => setShowCsvImport(false)}
        onImported={loadMenuData}
      />
    </div>
  );
};

///////////////////
///////////////////
// import { Link } from 'react-router-dom';
// import { QrCode } from 'lucide-react';
// import { FileSpreadsheet } from 'lucide-react';
// import { MenuCsvImportModal } from '@/components/MenuCsvImportModal';


// import React, { useCallback, useEffect, useState } from 'react';
// import {
//   Plus,
//   Search,
//   Upload,
//   Trash2,
//   Edit3,
//   CheckCircle2,
//   AlertCircle,
//   CopyCheck,
//   X,
//   Utensils,
//   Sparkles,
//   Lock,
// } from 'lucide-react';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import { UpgradePlanModal } from '@/components/FeatureGate';

// interface MenuCategoryRow {
//   id: string;
//   organization_id: string;
//   outlet_id: string;
//   name: string;
//   sort_order: number;
//   is_active: boolean;
// }

// interface VariantOption {
//   name: string;
//   price: number;
// }

// interface AddonOption {
//   name: string;
//   price: number;
// }

// interface MenuItemRow {
//   id: string;
//   organization_id: string;
//   outlet_id: string;
//   category_id: string | null;
//   name: string;
//   description: string | null;
//   price: number;
//   is_veg: boolean;
//   is_available: boolean;
//   image_url: string | null;
//   variants: VariantOption[];
//   addons: AddonOption[];
// }

// export const MenuManagerPage: React.FC = () => {
//   const { activeOrg, outlets, activeOutlet, plans, planEvaluation } = useTenant();

//   const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
//   const [items, setItems] = useState<MenuItemRow[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
//   const [searchQuery, setSearchQuery] = useState('');

//   // Category Add / Edit Modal
//   const [showCatModal, setShowCatModal] = useState(false);
//   const [editingCategory, setEditingCategory] = useState<MenuCategoryRow | null>(null);
//   const [categoryNameInput, setCategoryNameInput] = useState('');
//   const [categorySortOrder, setCategorySortOrder] = useState<number>(1);
//   const [savingCat, setSavingCat] = useState(false);

//   // Dish Editor Modal
//   const [showDishModal, setShowDishModal] = useState(false);
//   const [editingDish, setEditingDish] = useState<MenuItemRow | null>(null);
//   const [dishName, setDishName] = useState('');
//   const [dishCategoryId, setDishCategoryId] = useState('');
//   const [dishDescription, setDishDescription] = useState('');
//   const [dishPrice, setDishPrice] = useState<string>('199');
//   const [dishIsVeg, setDishIsVeg] = useState<boolean>(true);
//   const [dishIsAvailable, setDishIsAvailable] = useState<boolean>(true);
//   const [dishImageUrl, setDishImageUrl] = useState<string>('');
//   const [variants, setVariants] = useState<VariantOption[]>([]);
//   const [addons, setAddons] = useState<AddonOption[]>([]);
//   const [uploadingPhoto, setUploadingPhoto] = useState(false);
//   const [savingDish, setSavingDish] = useState(false);

//   // Upgrade Modal & Master Menu Sync Modal
//   const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
//   const [syncModalOpen, setSyncModalOpen] = useState(false);
//   const [targetBranchIds, setTargetBranchIds] = useState<string[]>([]);
//   const [syncingMenu, setSyncingMenu] = useState(false);

//   const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
//     null
//   );

//   const notify = (type: 'success' | 'error', text: string) => {
//     setFeedback({ type, text });
//     setTimeout(() => setFeedback(null), 4500);
//   };

//   const loadMenuData = useCallback(async () => {
//     if (!activeOutlet?.id) return;
//     setLoading(true);

//     const [catRes, itemRes] = await Promise.all([
//       supabase
//         .from('menu_categories')
//         .select('*')
//         .eq('outlet_id', activeOutlet.id)
//         .order('sort_order', { ascending: true }),
//       supabase
//         .from('menu_items')
//         .select('*')
//         .eq('outlet_id', activeOutlet.id)
//         .order('created_at', { ascending: false }),
//     ]);

//     if (!catRes.error && catRes.data) {
//       setCategories(catRes.data as MenuCategoryRow[]);
//     }
//     if (!itemRes.error && itemRes.data) {
//       const normalized = (itemRes.data as MenuItemRow[]).map((row) => ({
//         ...row,
//         variants: Array.isArray(row.variants) ? row.variants : [],
//         addons: Array.isArray(row.addons) ? row.addons : [],
//       }));
//       setItems(normalized);
//     }

//     setLoading(false);
//   }, [activeOutlet?.id]);

//   useEffect(() => {
//     loadMenuData();
//   }, [loadMenuData]);

//   // Open New or Edit Category Modal
//   const openNewCategoryModal = () => {
//     setEditingCategory(null);
//     setCategoryNameInput('');
//     setCategorySortOrder(categories.length + 1);
//     setShowCatModal(true);
//   };

//   const openEditCategoryModal = (cat: MenuCategoryRow) => {
//     setEditingCategory(cat);
//     setCategoryNameInput(cat.name);
//     setCategorySortOrder(cat.sort_order ?? 1);
//     setShowCatModal(true);
//   };

//   const handleSaveCategory = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!activeOrg || !activeOutlet || !categoryNameInput.trim()) return;
//     setSavingCat(true);

//     if (editingCategory) {
//       const { error } = await supabase
//         .from('menu_categories')
//         .update({
//           name: categoryNameInput.trim(),
//           sort_order: Math.max(1, Number(categorySortOrder) || 1),
//         })
//         .eq('id', editingCategory.id);

//       if (error) {
//         notify('error', error.message);
//       } else {
//         notify('success', `Renamed category to "${categoryNameInput.trim()}".`);
//         setShowCatModal(false);
//         setEditingCategory(null);
//         await loadMenuData();
//       }
//     } else {
//       const { error } = await supabase.from('menu_categories').insert({
//         organization_id: activeOrg.id,
//         outlet_id: activeOutlet.id,
//         name: categoryNameInput.trim(),
//         sort_order: Math.max(1, Number(categorySortOrder) || categories.length + 1),
//         is_active: true,
//       });

//       if (error) {
//         notify('error', error.message);
//       } else {
//         notify('success', `Added category "${categoryNameInput.trim()}".`);
//         setCategoryNameInput('');
//         setShowCatModal(false);
//         await loadMenuData();
//       }
//     }
//     setSavingCat(false);
//   };

//   const handleDeleteCategory = async (cat: MenuCategoryRow) => {
//     const confirmed = window.confirm(
//       `Delete category "${cat.name}"? Dishes in this category will remain on your menu as Uncategorized.`
//     );
//     if (!confirmed) return;

//     const { error } = await supabase.from('menu_categories').delete().eq('id', cat.id);
//     if (error) {
//       notify('error', error.message);
//     } else {
//       if (selectedCategoryId === cat.id) setSelectedCategoryId('all');
//       notify('success', `Deleted category "${cat.name}".`);
//       await loadMenuData();
//     }
//   };

//   // Open Add / Edit Dish Modal
//   const openNewDishModal = () => {
//     if (planEvaluation.hasReachedMenuLimit) {
//       setUpgradeModalOpen(true);
//       return;
//     }
//     setEditingDish(null);
//     setDishName('');
//     setDishCategoryId(categories[0]?.id ?? '');
//     setDishDescription('');
//     setDishPrice('199');
//     setDishIsVeg(true);
//     setDishIsAvailable(true);
//     setDishImageUrl('');
//     setVariants([]);
//     setAddons([]);
//     setShowDishModal(true);
//   };

//   const openEditDishModal = (dish: MenuItemRow) => {
//     setEditingDish(dish);
//     setDishName(dish.name);
//     setDishCategoryId(dish.category_id ?? '');
//     setDishDescription(dish.description ?? '');
//     setDishPrice(String(dish.price));
//     setDishIsVeg(Boolean(dish.is_veg));
//     setDishIsAvailable(Boolean(dish.is_available));
//     setDishImageUrl(dish.image_url ?? '');
//     setVariants(dish.variants ? [...dish.variants] : []);
//     setAddons(dish.addons ? [...dish.addons] : []);
//     setShowDishModal(true);
//   };

//   const handleDishPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
//     const file = e.target.files?.[0];
//     if (!file || !activeOrg) return;
//     setUploadingPhoto(true);

//     const ext = file.name.split('.').pop() || 'jpg';
//     const path = `${activeOrg.id}/dishes/${Date.now()}.${ext}`;
//     const { error: uploadErr } = await supabase.storage
//       .from('restaurant-assets')
//       .upload(path, file, { upsert: true });

//     if (uploadErr) {
//       notify('error', uploadErr.message);
//       setUploadingPhoto(false);
//       return;
//     }

//     const { data } = supabase.storage.from('restaurant-assets').getPublicUrl(path);
//     setDishImageUrl(data.publicUrl);
//     setUploadingPhoto(false);
//   };

//   const handleSaveDish = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!activeOrg || !activeOutlet || !dishName.trim()) return;

//     if (!editingDish && planEvaluation.hasReachedMenuLimit) {
//       setShowDishModal(false);
//       setUpgradeModalOpen(true);
//       return;
//     }

//     setSavingDish(true);

//     const cleanVariants = variants.filter((v) => v.name.trim() !== '');
//     const cleanAddons = addons.filter((a) => a.name.trim() !== '');

//     const payload = {
//       organization_id: activeOrg.id,
//       outlet_id: activeOutlet.id,
//       category_id: dishCategoryId || null,
//       name: dishName.trim(),
//       description: dishDescription.trim() || null,
//       price: Math.max(0, Number(dishPrice) || 0),
//       is_veg: dishIsVeg,
//       is_available: dishIsAvailable,
//       image_url: dishImageUrl.trim() || null,
//       variants: cleanVariants,
//       addons: cleanAddons,
//     };

//     if (editingDish) {
//       const { error } = await supabase
//         .from('menu_items')
//         .update(payload)
//         .eq('id', editingDish.id);

//       if (error) {
//         notify('error', error.message);
//         setSavingDish(false);
//         return;
//       }
//       notify('success', `Updated "${payload.name}".`);
//     } else {
//       const { error } = await supabase.from('menu_items').insert(payload);

//       if (error) {
//         notify('error', error.message);
//         setSavingDish(false);
//         return;
//       }
//       notify('success', `Added "${payload.name}" to menu.`);
//     }

//     setShowDishModal(false);
//     setSavingDish(false);
//     await loadMenuData();
//     await planEvaluation.refreshUsage();
//   };

//   // 1-Tap In Stock / Sold Out Toggle
//   const handleToggleStock = async (dish: MenuItemRow) => {
//     const nextStatus = !dish.is_available;
//     setItems((prev) =>
//       prev.map((item) => (item.id === dish.id ? { ...item, is_available: nextStatus } : item))
//     );

//     const { error } = await supabase
//       .from('menu_items')
//       .update({ is_available: nextStatus })
//       .eq('id', dish.id);

//     if (error) {
//       notify('error', error.message);
//       await loadMenuData();
//     }
//   };

//   const handleDeleteDish = async (dishId: string) => {
//     const { error } = await supabase.from('menu_items').delete().eq('id', dishId);
//     if (!error) {
//       await loadMenuData();
//       await planEvaluation.refreshUsage();
//     }
//   };

//   // Enterprise Master Menu Sync across branches
//   const handleMasterMenuSync = async () => {
//     if (!activeOrg || !activeOutlet || targetBranchIds.length === 0) return;
//     setSyncingMenu(true);

//     try {
//       for (const targetOutletId of targetBranchIds) {
//         if (targetOutletId === activeOutlet.id) continue;

//         const categoryIdMap = new Map<string, string>();

//         for (const cat of categories) {
//           const { data: insertedCat } = await supabase
//             .from('menu_categories')
//             .insert({
//               organization_id: activeOrg.id,
//               outlet_id: targetOutletId,
//               name: cat.name,
//               sort_order: cat.sort_order,
//               is_active: cat.is_active,
//             })
//             .select('id')
//             .single();

//           if (insertedCat?.id) {
//             categoryIdMap.set(cat.id, insertedCat.id);
//           }
//         }

//         if (items.length > 0) {
//           const clonedItems = items.map((item) => ({
//             organization_id: activeOrg.id,
//             outlet_id: targetOutletId,
//             category_id: item.category_id ? (categoryIdMap.get(item.category_id) ?? null) : null,
//             name: item.name,
//             description: item.description,
//             price: item.price,
//             is_veg: item.is_veg,
//             is_available: item.is_available,
//             image_url: item.image_url,
//             variants: item.variants,
//             addons: item.addons,
//           }));

//           await supabase.from('menu_items').insert(clonedItems);
//         }
//       }

//       notify(
//         'success',
//         `Master Menu synced (${categories.length} categories, ${items.length} items) to ${targetBranchIds.length} branch(es)!`
//       );
//       setSyncModalOpen(false);
//       setTargetBranchIds([]);
//       await planEvaluation.refreshUsage();
//     } catch (err) {
//       notify('error', err instanceof Error ? err.message : 'Master Menu Sync failed.');
//     } finally {
//       setSyncingMenu(false);
//     }
//   };

//   const filteredItems = items.filter((item) => {
//     if (selectedCategoryId !== 'all' && item.category_id !== selectedCategoryId) {
//       return false;
//     }
//     if (!searchQuery.trim()) return true;
//     const q = searchQuery.toLowerCase();
//     return (
//       item.name.toLowerCase().includes(q) ||
//       (item.description ?? '').toLowerCase().includes(q)
//     );
//   });

//   const otherBranches = outlets.filter((o) => o.id !== activeOutlet?.id);

//   const [showCsvImport, setShowCsvImport] = useState(false);
//   <button
//   type="button"
//   onClick={() => setShowCsvImport(true)}
//   className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-50"
// >
//   <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
//   Import CSV
// </button>

//   return (
//     <div className="space-y-6">
//       {/* Top Header & Quota Badge */}
//       <Link
//   to="/admin/qr"
//   className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-800 hover:bg-orange-50 hover:text-orange-700"
// >
//   <QrCode className="h-4 w-4 text-orange-600" />
//   QR Code Generator
// </Link>
//       <div className="flex flex-wrap items-center justify-between gap-4">
//         <div>
//           <div className="flex flex-wrap items-center gap-2.5">
//             <h1 className="text-2xl font-bold text-slate-900">Digital Menu Builder</h1>
//             <span
//               className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
//                 planEvaluation.hasReachedMenuLimit
//                   ? 'bg-red-100 text-red-800'
//                   : 'bg-orange-100 text-orange-800'
//               }`}
//             >
//               {planEvaluation.maxMenuItems !== null
//                 ? `${planEvaluation.currentMenuItems} / ${planEvaluation.maxMenuItems} items used on ${planEvaluation.planName} plan`
//                 : `${planEvaluation.currentMenuItems} items • Unlimited on ${planEvaluation.planName}`}
//             </span>
//           </div>
//           <p className="mt-1 text-sm text-slate-500">
//             Organize categories, Half/Full variants, add-ons, photos, and instant Sold Out toggles.
//           </p>
//         </div>

//         <div className="flex flex-wrap items-center gap-2.5">
//           {otherBranches.length > 0 && (
//             <button
//               type="button"
//               onClick={() => {
//                 setTargetBranchIds(otherBranches.map((b) => b.id));
//                 setSyncModalOpen(true);
//               }}
//               className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-2xs hover:bg-slate-50"
//             >
//               <CopyCheck className="h-4 w-4 text-orange-600" />
//               Master Menu Sync
//             </button>
//           )}

//           <button
//             type="button"
//             onClick={openNewCategoryModal}
//             className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
//           >
//             <Plus className="h-4 w-4 text-orange-600" />
//             Add Category
//           </button>

//           <button
//             type="button"
//             onClick={openNewDishModal}
//             className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-orange-700"
//           >
//             {planEvaluation.hasReachedMenuLimit ? (
//               <>
//                 <Lock className="h-4 w-4" />
//                 Upgrade to Add More Dishes
//               </>
//             ) : (
//               <>
//                 <Plus className="h-4 w-4" />
//                 Add Dish
//               </>
//             )}
//           </button>
//         </div>
//       </div>

//       {feedback && (
//         <div
//           className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
//             feedback.type === 'success'
//               ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
//               : 'border-red-200 bg-red-50 text-red-700'
//           }`}
//         >
//           {feedback.type === 'success' ? (
//             <CheckCircle2 className="h-4 w-4 shrink-0" />
//           ) : (
//             <AlertCircle className="h-4 w-4 shrink-0" />
//           )}
//           {feedback.text}
//         </div>
//       )}

//       {/* Category Filter Pills (with Edit & Delete) & Search */}
//       <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
//         <div className="flex flex-wrap items-center justify-between gap-3">
//           <div className="flex flex-wrap items-center gap-2">
//             <button
//               type="button"
//               onClick={() => setSelectedCategoryId('all')}
//               className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
//                 selectedCategoryId === 'all'
//                   ? 'bg-slate-900 text-white'
//                   : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
//               }`}
//             >
//               All Dishes ({items.length})
//             </button>

//             {categories.map((cat) => {
//               const count = items.filter((i) => i.category_id === cat.id).length;
//               const isSelected = selectedCategoryId === cat.id;
//               return (
//                 <div
//                   key={cat.id}
//                   className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
//                     isSelected
//                       ? 'bg-orange-600 text-white'
//                       : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
//                   }`}
//                 >
//                   <button type="button" onClick={() => setSelectedCategoryId(cat.id)}>
//                     {cat.name} ({count})
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => openEditCategoryModal(cat)}
//                     title="Rename / Reorder Category"
//                     className={`ml-1 rounded p-0.5 ${
//                       isSelected ? 'hover:bg-orange-700' : 'text-slate-500 hover:text-slate-900'
//                     }`}
//                   >
//                     <Edit3 className="h-3 w-3" />
//                   </button>
//                   <button
//                     type="button"
//                     onClick={() => handleDeleteCategory(cat)}
//                     title="Delete Category"
//                     className={`rounded p-0.5 ${
//                       isSelected ? 'hover:bg-orange-700' : 'text-slate-400 hover:text-red-600'
//                     }`}
//                   >
//                     <X className="h-3 w-3" />
//                   </button>
//                 </div>
//               );
//             })}
//           </div>

//           <div className="relative min-w-[220px]">
//             <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
//             <input
//               type="text"
//               value={searchQuery}
//               onChange={(e) => setSearchQuery(e.target.value)}
//               placeholder="Search dishes..."
//               className="w-full rounded-xl border border-slate-300 py-1.5 pl-9 pr-3 text-xs focus:border-orange-500 focus:outline-none"
//             />
//           </div>
//         </div>
//       </div>

//       {/* Dishes Grid */}
//       {loading ? (
//         <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
//           Loading menu items...
//         </div>
//       ) : filteredItems.length === 0 ? (
//         <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
//           <Utensils className="mx-auto h-10 w-10 text-slate-300" />
//           <h3 className="mt-3 text-base font-bold text-slate-900">No dishes in this view yet</h3>
//           <p className="mt-1 text-xs text-slate-500">
//             Create a category (like Starters, Main Course, Biryani) and add your signature dishes.
//           </p>
//           <button
//             type="button"
//             onClick={openNewDishModal}
//             className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
//           >
//             <Plus className="h-4 w-4" />
//             Add First Dish
//           </button>
//         </div>
//       ) : (
//         <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
//           {filteredItems.map((dish) => {
//             const catName = categories.find((c) => c.id === dish.category_id)?.name;
//             return (
//               <div
//                 key={dish.id}
//                 className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-2xs transition ${
//                   dish.is_available ? 'border-slate-200' : 'border-red-200 bg-red-50/20 opacity-85'
//                 }`}
//               >
//                 <div>
//                   <div className="flex items-start justify-between gap-3">
//                     <div className="flex items-start gap-2.5">
//                       <span
//                         className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${
//                           dish.is_veg ? 'border-green-600' : 'border-red-600'
//                         }`}
//                         title={dish.is_veg ? 'Vegetarian' : 'Non-Vegetarian'}
//                       >
//                         <span
//                           className={`h-2 w-2 rounded-full ${
//                             dish.is_veg ? 'bg-green-600' : 'bg-red-600'
//                           }`}
//                         />
//                       </span>

//                       <div>
//                         <h3 className="font-bold text-slate-900">{dish.name}</h3>
//                         {catName && (
//                           <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
//                             {catName}
//                           </span>
//                         )}
//                       </div>
//                     </div>

//                     {dish.image_url && (
//                       <img
//                         src={dish.image_url}
//                         alt={dish.name}
//                         className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
//                       />
//                     )}
//                   </div>

//                   {dish.description && (
//                     <p className="mt-2 line-clamp-2 text-xs text-slate-500">{dish.description}</p>
//                   )}

//                   <div className="mt-3 flex flex-wrap items-center gap-1.5">
//                     <span className="text-base font-extrabold text-slate-900">
//                       ₹{Number(dish.price).toFixed(0)}
//                     </span>
//                     {dish.variants?.length > 0 && (
//                       <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
//                         {dish.variants.map((v) => `${v.name}: ₹${v.price}`).join(' • ')}
//                       </span>
//                     )}
//                     {dish.addons?.length > 0 && (
//                       <span className="rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700">
//                         +{dish.addons.length} Add-on(s)
//                       </span>
//                     )}
//                   </div>
//                 </div>

//                 {/* Bottom Action Strip */}
//                 <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
//                   <button
//                     type="button"
//                     onClick={() => handleToggleStock(dish)}
//                     className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
//                       dish.is_available
//                         ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
//                         : 'bg-red-600 text-white hover:bg-red-700'
//                     }`}
//                   >
//                     {dish.is_available ? '● In Stock' : '✕ Sold Out'}
//                   </button>

//                   <div className="flex items-center gap-1">
//                     <button
//                       type="button"
//                       onClick={() => openEditDishModal(dish)}
//                       className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
//                       title="Edit Dish"
//                     >
//                       <Edit3 className="h-4 w-4" />
//                     </button>
//                     <button
//                       type="button"
//                       onClick={() => handleDeleteDish(dish.id)}
//                       className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
//                       title="Delete Dish"
//                     >
//                       <Trash2 className="h-4 w-4" />
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             );
//           })}
//         </div>
//       )}

//       {/* ===================================================================== */}
//       {/* ADD / EDIT CATEGORY MODAL                                             */}
//       {/* ===================================================================== */}
//       {showCatModal && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
//           <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
//             <div className="flex items-center justify-between">
//               <h3 className="text-lg font-bold text-slate-900">
//                 {editingCategory ? 'Edit Menu Category' : 'New Menu Category'}
//               </h3>
//               <button
//                 type="button"
//                 onClick={() => {
//                   setShowCatModal(false);
//                   setEditingCategory(null);
//                 }}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>
//             <form onSubmit={handleSaveCategory} className="mt-4 space-y-4">
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Category Name *
//                 </label>
//                 <input
//                   type="text"
//                   required
//                   value={categoryNameInput}
//                   onChange={(e) => setCategoryNameInput(e.target.value)}
//                   placeholder="e.g., Kolhapuri Special Thali, Starters, Beverages"
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
//                 />
//               </div>
//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">
//                   Display Order (1 = First on Menu)
//                 </label>
//                 <input
//                   type="number"
//                   min={1}
//                   value={categorySortOrder}
//                   onChange={(e) => setCategorySortOrder(Number(e.target.value))}
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
//                 />
//               </div>
//               <div className="flex justify-end gap-2">
//                 <button
//                   type="button"
//                   onClick={() => {
//                     setShowCatModal(false);
//                     setEditingCategory(null);
//                   }}
//                   className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
//                 >
//                   Cancel
//                 </button>
//                 <button
//                   type="submit"
//                   disabled={savingCat}
//                   className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
//                 >
//                   {savingCat
//                     ? 'Saving...'
//                     : editingCategory
//                       ? 'Save Category'
//                       : 'Create Category'}
//                 </button>
//               </div>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* ===================================================================== */}
//       {/* ADD / EDIT DISH MODAL (VARIANTS + ADDONS + PHOTO)                     */}
//       {/* ===================================================================== */}
//       {showDishModal && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
//           <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <h3 className="text-lg font-bold text-slate-900">
//                 {editingDish ? `Edit Dish — ${editingDish.name}` : 'Add New Menu Dish'}
//               </h3>
//               <button
//                 type="button"
//                 onClick={() => setShowDishModal(false)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <form onSubmit={handleSaveDish} className="mt-4 space-y-4">
//               <div className="grid gap-4 sm:grid-cols-2">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Dish Name *</label>
//                   <input
//                     type="text"
//                     required
//                     value={dishName}
//                     onChange={(e) => setDishName(e.target.value)}
//                     placeholder="e.g., Paneer Tikka Masala"
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
//                   />
//                 </div>

//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">Category</label>
//                   <select
//                     value={dishCategoryId}
//                     onChange={(e) => setDishCategoryId(e.target.value)}
//                     className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
//                   >
//                     <option value="">Uncategorized</option>
//                     {categories.map((c) => (
//                       <option key={c.id} value={c.id}>
//                         {c.name}
//                       </option>
//                     ))}
//                   </select>
//                 </div>
//               </div>

//               <div>
//                 <label className="block text-xs font-semibold text-slate-700">Description</label>
//                 <input
//                   type="text"
//                   value={dishDescription}
//                   onChange={(e) => setDishDescription(e.target.value)}
//                   placeholder="Rich spiced gravy cooked with cottage cheese cubes..."
//                   className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none"
//                 />
//               </div>

//               <div className="grid gap-4 sm:grid-cols-3">
//                 <div>
//                   <label className="block text-xs font-semibold text-slate-700">
//                     Base Price (₹) *
//                   </label>
//                   <input
//                     type="number"
//                     required
//                     min={0}
//                     step="0.5"
//                     value={dishPrice}
//                     onChange={(e) => setDishPrice(e.target.value)}
//                     className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold focus:border-orange-500 focus:outline-none"
//                   />
//                 </div>

//                 <div className="flex items-end">
//                   <button
//                     type="button"
//                     onClick={() => setDishIsVeg((v) => !v)}
//                     className={`flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
//                       dishIsVeg
//                         ? 'border-green-600 bg-green-50 text-green-800'
//                         : 'border-red-600 bg-red-50 text-red-800'
//                     }`}
//                   >
//                     <span
//                       className={`h-2.5 w-2.5 rounded-full ${
//                         dishIsVeg ? 'bg-green-600' : 'bg-red-600'
//                       }`}
//                     />
//                     {dishIsVeg ? 'Pure Veg' : 'Non-Veg'}
//                   </button>
//                 </div>

//                 <div className="flex items-end">
//                   <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800">
//                     <Upload className="h-3.5 w-3.5" />
//                     {uploadingPhoto ? 'Uploading...' : 'Dish Photo'}
//                     <input
//                       type="file"
//                       accept="image/*"
//                       onChange={handleDishPhotoUpload}
//                       className="hidden"
//                     />
//                   </label>
//                 </div>
//               </div>

//               {dishImageUrl && (
//                 <div className="flex items-center gap-3">
//                   <img
//                     src={dishImageUrl}
//                     alt="Preview"
//                     className="h-16 w-16 rounded-xl border border-slate-200 object-cover"
//                   />
//                   <button
//                     type="button"
//                     onClick={() => setDishImageUrl('')}
//                     className="text-xs font-semibold text-red-600 hover:underline"
//                   >
//                     Remove Photo
//                   </button>
//                 </div>
//               )}

//               {/* Half / Full Variants Editor */}
//               <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
//                 <div className="flex items-center justify-between">
//                   <span className="text-xs font-bold text-slate-800">
//                     Portion Variants (e.g., Half, Full, Family Pack)
//                   </span>
//                   <button
//                     type="button"
//                     onClick={() =>
//                       setVariants((prev) => [
//                         ...prev,
//                         { name: prev.length === 0 ? 'Half' : 'Full', price: Number(dishPrice) || 150 },
//                       ])
//                     }
//                     className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"
//                   >
//                     <Plus className="h-3.5 w-3.5" />
//                     Add Variant
//                   </button>
//                 </div>

//                 {variants.map((v, idx) => (
//                   <div key={idx} className="flex items-center gap-2">
//                     <input
//                       type="text"
//                       value={v.name}
//                       onChange={(e) =>
//                         setVariants((prev) =>
//                           prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
//                         )
//                       }
//                       placeholder="Half / Full"
//                       className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                     />
//                     <input
//                       type="number"
//                       value={v.price}
//                       onChange={(e) =>
//                         setVariants((prev) =>
//                           prev.map((item, i) =>
//                             i === idx ? { ...item, price: Number(e.target.value) } : item
//                           )
//                         )
//                       }
//                       placeholder="₹ Price"
//                       className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
//                     />
//                     <button
//                       type="button"
//                       onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
//                       className="p-1 text-slate-400 hover:text-red-600"
//                     >
//                       <X className="h-4 w-4" />
//                     </button>
//                   </div>
//                 ))}
//               </div>

//               {/* Add-ons Editor */}
//               <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
//                 <div className="flex items-center justify-between">
//                   <span className="text-xs font-bold text-slate-800">
//                     Extra Add-ons (e.g., Extra Cheese, Butter Roti, Raita)
//                   </span>
//                   <button
//                     type="button"
//                     onClick={() =>
//                       setAddons((prev) => [...prev, { name: 'Extra Cheese', price: 40 }])
//                     }
//                     className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline"
//                   >
//                     <Plus className="h-3.5 w-3.5" />
//                     Add Add-on
//                   </button>
//                 </div>

//                 {addons.map((a, idx) => (
//                   <div key={idx} className="flex items-center gap-2">
//                     <input
//                       type="text"
//                       value={a.name}
//                       onChange={(e) =>
//                         setAddons((prev) =>
//                           prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
//                         )
//                       }
//                       placeholder="Add-on name"
//                       className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
//                     />
//                     <input
//                       type="number"
//                       value={a.price}
//                       onChange={(e) =>
//                         setAddons((prev) =>
//                           prev.map((item, i) =>
//                             i === idx ? { ...item, price: Number(e.target.value) } : item
//                           )
//                         )
//                       }
//                       placeholder="₹ Price"
//                       className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
//                     />
//                     <button
//                       type="button"
//                       onClick={() => setAddons((prev) => prev.filter((_, i) => i !== idx))}
//                       className="p-1 text-slate-400 hover:text-red-600"
//                     >
//                       <X className="h-4 w-4" />
//                     </button>
//                   </div>
//                 ))}
//               </div>

//               <div className="flex justify-end gap-2 pt-2">
//                 <button
//                   type="button"
//                   onClick={() => setShowDishModal(false)}
//                   className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
//                 >
//                   Cancel
//                 </button>
//                 <button
//                   type="submit"
//                   disabled={savingDish}
//                   className="rounded-xl bg-orange-600 px-5 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
//                 >
//                   {savingDish ? 'Saving Dish...' : editingDish ? 'Save Changes' : 'Add Dish'}
//                 </button>
//               </div>
//             </form>
//           </div>
//         </div>
//       )}

//       {/* ===================================================================== */}
//       {/* ENTERPRISE MASTER MENU SYNC MODAL                                     */}
//       {/* ===================================================================== */}
//       {syncModalOpen && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
//           <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
//             <div className="flex items-center justify-between border-b border-slate-100 pb-3">
//               <div className="flex items-center gap-2">
//                 <Sparkles className="h-5 w-5 text-orange-600" />
//                 <h3 className="text-base font-bold text-slate-900">
//                   Enterprise Master Menu Sync
//                 </h3>
//               </div>
//               <button
//                 type="button"
//                 onClick={() => setSyncModalOpen(false)}
//                 className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
//               >
//                 <X className="h-5 w-5" />
//               </button>
//             </div>

//             <p className="mt-3 text-xs text-slate-600">
//               Push all <strong>{categories.length} categories</strong> and{' '}
//               <strong>{items.length} dishes</strong> from{' '}
//               <strong>{activeOutlet?.name}</strong> to selected branches:
//             </p>

//             <div className="mt-3 space-y-2">
//               {otherBranches.map((branch) => {
//                 const checked = targetBranchIds.includes(branch.id);
//                 return (
//                   <label
//                     key={branch.id}
//                     className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-semibold"
//                   >
//                     <span>
//                       {branch.name} {branch.city ? `(${branch.city})` : ''}
//                     </span>
//                     <input
//                       type="checkbox"
//                       checked={checked}
//                       onChange={(e) => {
//                         if (e.target.checked) {
//                           setTargetBranchIds((prev) => [...prev, branch.id]);
//                         } else {
//                           setTargetBranchIds((prev) => prev.filter((id) => id !== branch.id));
//                         }
//                       }}
//                       className="accent-orange-600"
//                     />
//                   </label>
//                 );
//               })}
//             </div>

//             <div className="mt-5 flex justify-end gap-2">
//               <button
//                 type="button"
//                 onClick={() => setSyncModalOpen(false)}
//                 className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
//               >
//                 Cancel
//               </button>
//               <button
//                 type="button"
//                 disabled={syncingMenu || targetBranchIds.length === 0}
//                 onClick={handleMasterMenuSync}
//                 className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
//               >
//                 {syncingMenu ? 'Syncing Branches...' : 'Sync Menu Now'}
//               </button>
//             </div>
//           </div>
//         </div>
//       )}

//       <UpgradePlanModal
//         isOpen={upgradeModalOpen}
//         onClose={() => setUpgradeModalOpen(false)}
//         reasonTitle="Menu Item Limit Reached (20 / 20 on Micro Plan)"
//         reasonDescription="Upgrade to Starter (₹299/mo) or higher to add unlimited menu items, categories, Half/Full variants, and add-ons."
//         plans={plans}
//         currentPlanCode={planEvaluation.planCode}
//       />

//             <MenuCsvImportModal
//         isOpen={showCsvImport}
//         onClose={() => setShowCsvImport(false)}
//         onImported={loadMenu}
//       />

//     </div>
//   );
// };