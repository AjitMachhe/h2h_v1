import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Package,
  Plus,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  UtensilsCrossed,
  Trash2,
  Search,
  History,
  CheckCircle2,
  X,
} from 'lucide-react';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';
import { FeatureGate } from '@/components/FeatureGate';

interface RawMaterialRow {
  id: string;
  organization_id: string;
  outlet_id: string;
  name: string;
  unit: string;
  current_stock: number;
  low_stock_threshold: number;
  cost_per_unit: number;
  supplier_notes: string | null;
  updated_at: string;
}

interface MenuItemOption {
  id: string;
  name: string;
  price: number;
  is_veg: boolean;
}

interface RecipeIngredientRow {
  id: string;
  menu_item_id: string;
  raw_material_id: string;
  quantity_required: number;
  raw_materials?: {
    name: string;
    unit: string;
    cost_per_unit: number;
  } | null;
}

interface StockMovementRow {
  id: string;
  raw_material_id: string;
  movement_type: 'purchase' | 'order_deduction' | 'wastage' | 'adjustment';
  quantity_delta: number;
  unit_cost: number | null;
  notes: string | null;
  created_at: string;
  raw_materials?: {
    name: string;
    unit: string;
  } | null;
}

export const InventoryBomPage: React.FC = () => {
  const { activeOrg, activeOutlet } = useTenant();

  const [activeTab, setActiveTab] = useState<'materials' | 'recipes' | 'movements'>('materials');
  const [loading, setLoading] = useState(true);

  const [materials, setMaterials] = useState<RawMaterialRow[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemOption[]>([]);
  const [recipes, setRecipes] = useState<RecipeIngredientRow[]>([]);
  const [movements, setMovements] = useState<StockMovementRow[]>([]);

  const [materialSearch, setMaterialSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Add Raw Material Modal
  const [addMaterialOpen, setAddMaterialOpen] = useState(false);
  const [matName, setMatName] = useState('');
  const [matUnit, setMatUnit] = useState('kg');
  const [matInitialStock, setMatInitialStock] = useState('10');
  const [matThreshold, setMatThreshold] = useState('3');
  const [matCost, setMatCost] = useState('0');
  const [matSupplier, setMatSupplier] = useState('');
  const [savingMat, setSavingMat] = useState(false);

  // Stock Purchase / Adjustment Modal
  const [stockModalMat, setStockModalMat] = useState<RawMaterialRow | null>(null);
  const [moveType, setMoveType] = useState<'purchase' | 'wastage' | 'adjustment'>('purchase');
  const [moveQty, setMoveQty] = useState('');
  const [moveUnitCost, setMoveUnitCost] = useState('');
  const [moveNotes, setMoveNotes] = useState('');
  const [savingMove, setSavingMove] = useState(false);

  // Recipe BOM Builder State
  const [selectedMenuItemId, setSelectedMenuItemId] = useState<string>('');
  const [bomMaterialId, setBomMaterialId] = useState<string>('');
  const [bomQty, setBomQty] = useState<string>('0.150');
  const [savingBom, setSavingBom] = useState(false);

  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const fetchInventoryData = useCallback(async () => {
    if (!activeOutlet?.id) return;
    setLoading(true);

    const [matRes, menuRes, recRes, movRes] = await Promise.all([
      supabase
        .from('raw_materials')
        .select('*')
        .eq('outlet_id', activeOutlet.id)
        .order('name', { ascending: true }),
      supabase
        .from('menu_items')
        .select('id, name, price, is_veg')
        .eq('outlet_id', activeOutlet.id)
        .order('name', { ascending: true }),
      supabase
        .from('recipe_ingredients')
        .select('id, menu_item_id, raw_material_id, quantity_required, raw_materials(name, unit, cost_per_unit)')
        .eq('outlet_id', activeOutlet.id),
      supabase
        .from('stock_movements')
        .select('id, raw_material_id, movement_type, quantity_delta, unit_cost, notes, created_at, raw_materials(name, unit)')
        .eq('outlet_id', activeOutlet.id)
        .order('created_at', { ascending: false })
        .limit(150),
    ]);

    if (matRes.data) {
      const typedMats = matRes.data as RawMaterialRow[];
      setMaterials(typedMats);
      if (typedMats.length > 0 && !bomMaterialId) {
        setBomMaterialId(typedMats[0].id);
      }
    }
    if (menuRes.data) {
      const typedMenu = menuRes.data as MenuItemOption[];
      setMenuItems(typedMenu);
      if (typedMenu.length > 0 && !selectedMenuItemId) {
        setSelectedMenuItemId(typedMenu[0].id);
      }
    }
    if (recRes.data) setRecipes(recRes.data as unknown as RecipeIngredientRow[]);
    if (movRes.data) setMovements(movRes.data as unknown as StockMovementRow[]);

    setLoading(false);
  }, [activeOutlet?.id, bomMaterialId, selectedMenuItemId]);

  useEffect(() => {
    fetchInventoryData();
  }, [fetchInventoryData]);

  const lowStockCount = useMemo(
    () =>
      materials.filter((m) => Number(m.current_stock) <= Number(m.low_stock_threshold)).length,
    [materials]
  );

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg?.id || !activeOutlet?.id || !matName.trim()) return;
    setSavingMat(true);

    const initQty = Math.max(0, Number(matInitialStock) || 0);
    const unitCost = Math.max(0, Number(matCost) || 0);

    const { data: inserted, error } = await supabase
      .from('raw_materials')
      .insert({
        organization_id: activeOrg.id,
        outlet_id: activeOutlet.id,
        name: matName.trim(),
        unit: matUnit.trim() || 'kg',
        current_stock: initQty,
        low_stock_threshold: Math.max(0, Number(matThreshold) || 0),
        cost_per_unit: unitCost,
        supplier_notes: matSupplier.trim() || null,
      })
      .select('id')
      .single();

    if (!error && inserted && initQty > 0) {
      await supabase.from('stock_movements').insert({
        organization_id: activeOrg.id,
        outlet_id: activeOutlet.id,
        raw_material_id: inserted.id,
        movement_type: 'purchase',
        quantity_delta: initQty,
        unit_cost: unitCost,
        notes: 'Opening stock entry',
      });
    }

    setSavingMat(false);
    setAddMaterialOpen(false);
    setMatName('');
    setMatInitialStock('10');
    setMatThreshold('3');
    setMatCost('0');
    setMatSupplier('');
    setBannerMsg('Raw material added to inventory.');
    await fetchInventoryData();
  };

  const handleLogStockMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg?.id || !activeOutlet?.id || !stockModalMat) return;
    const qtyNum = Number(moveQty);
    if (!qtyNum || qtyNum <= 0) return;

    setSavingMove(true);

    const delta = moveType === 'purchase' ? qtyNum : -qtyNum;
    const nextStock = Math.max(0, Number(stockModalMat.current_stock) + delta);
    const parsedCost = moveUnitCost.trim() ? Number(moveUnitCost) : Number(stockModalMat.cost_per_unit);

    await supabase
      .from('raw_materials')
      .update({
        current_stock: nextStock,
        cost_per_unit: moveType === 'purchase' && parsedCost > 0 ? parsedCost : stockModalMat.cost_per_unit,
        updated_at: new Date().toISOString(),
      })
      .eq('id', stockModalMat.id);

    await supabase.from('stock_movements').insert({
      organization_id: activeOrg.id,
      outlet_id: activeOutlet.id,
      raw_material_id: stockModalMat.id,
      movement_type: moveType,
      quantity_delta: delta,
      unit_cost: parsedCost || null,
      notes:
        moveNotes.trim() ||
        (moveType === 'purchase' ? 'Inward supplier purchase' : `Manual ${moveType}`),
    });

    setSavingMove(false);
    setStockModalMat(null);
    setMoveQty('');
    setMoveUnitCost('');
    setMoveNotes('');
    setBannerMsg(`Stock updated for ${stockModalMat.name}.`);
    await fetchInventoryData();
  };

  const handleAddRecipeIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg?.id || !activeOutlet?.id || !selectedMenuItemId || !bomMaterialId) return;
    const qty = Number(bomQty);
    if (!qty || qty <= 0) return;

    setSavingBom(true);

    await supabase.from('recipe_ingredients').upsert(
      {
        organization_id: activeOrg.id,
        outlet_id: activeOutlet.id,
        menu_item_id: selectedMenuItemId,
        raw_material_id: bomMaterialId,
        quantity_required: qty,
      },
      { onConflict: 'menu_item_id,raw_material_id' }
    );

    setSavingBom(false);
    setBannerMsg('Recipe BOM ingredient saved.');
    await fetchInventoryData();
  };

  const handleDeleteRecipeIngredient = async (id: string) => {
    await supabase.from('recipe_ingredients').delete().eq('id', id);
    await fetchInventoryData();
  };

  const filteredMaterials = materials.filter((m) => {
    if (lowStockOnly && Number(m.current_stock) > Number(m.low_stock_threshold)) return false;
    if (!materialSearch.trim()) return true;
    return (
      m.name.toLowerCase().includes(materialSearch.toLowerCase()) ||
      (m.supplier_notes ?? '').toLowerCase().includes(materialSearch.toLowerCase())
    );
  });

  const activeDishRecipes = recipes.filter((r) => r.menu_item_id === selectedMenuItemId);
  const selectedDishObj = menuItems.find((m) => m.id === selectedMenuItemId);
  const estimatedDishCost = activeDishRecipes.reduce(
    (sum, r) =>
      sum + Number(r.quantity_required || 0) * Number(r.raw_materials?.cost_per_unit || 0),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">
              Inventory, Recipe BOM &amp; Stock Auto-Deduction
            </h1>
            {lowStockCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-3 py-1 text-xs font-extrabold text-white">
                <AlertTriangle className="h-3.5 w-3.5" />
                {lowStockCount} Low Stock Alert(s)
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Track raw ingredients, log inward purchases, and link dish recipes for automatic stock deduction on completed orders.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAddMaterialOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-orange-700"
        >
          <Plus className="h-4 w-4" />
          Add Raw Material
        </button>
      </div>

      <FeatureGate
        feature="inventory"
        title="Inventory & Recipe BOM Requires Business Plan (₹999/mo) or Above"
        description="Upgrade to Business or Enterprise to track raw material stock, low-stock alerts, inward purchases, and automatic recipe deduction."
      >
        {bannerMsg && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              {bannerMsg}
            </span>
            <button type="button" onClick={() => setBannerMsg(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Sub-Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('materials')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              activeTab === 'materials'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            Raw Materials &amp; Stock ({materials.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('recipes')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              activeTab === 'recipes'
                ? 'bg-orange-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <UtensilsCrossed className="h-3.5 w-3.5" />
            Recipe BOM Mapper ({recipes.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('movements')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold ${
              activeTab === 'movements'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Stock Movements &amp; Auto-Deductions
          </button>
        </div>

        {/* =================================================================== */}
        {/* TAB 1: RAW MATERIALS & LOW-STOCK ALERTS                             */}
        {/* =================================================================== */}
        {activeTab === 'materials' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={materialSearch}
                  onChange={(e) => setMaterialSearch(e.target.value)}
                  placeholder="Search paneer, chicken, basmati rice, oil..."
                  className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-orange-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => setLowStockOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                  lowStockOnly
                    ? 'border-red-600 bg-red-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Low Stock Only ({lowStockCount})
              </button>
            </div>

            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                Loading raw materials...
              </div>
            ) : filteredMaterials.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
                <Package className="mx-auto h-10 w-10 text-slate-300" />
                <h3 className="mt-3 text-base font-bold text-slate-900">No Raw Materials Yet</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Add ingredients like Paneer, Chicken, Cooking Oil, or Packaging Boxes to start tracking stock.
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Ingredient</th>
                        <th className="px-4 py-3">Current Stock</th>
                        <th className="px-4 py-3">Min Threshold</th>
                        <th className="px-4 py-3">Unit Cost</th>
                        <th className="px-4 py-3">Supplier Notes</th>
                        <th className="px-4 py-3 text-right">Stock Inward / Adjust</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMaterials.map((mat) => {
                        const isLow =
                          Number(mat.current_stock) <= Number(mat.low_stock_threshold);

                        return (
                          <tr
                            key={mat.id}
                            className={isLow ? 'bg-red-50/70' : 'hover:bg-slate-50/70'}
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-slate-900">{mat.name}</span>
                                {isLow && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
                                    LOW STOCK
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`text-sm font-black ${
                                  isLow ? 'text-red-700' : 'text-emerald-700'
                                }`}
                              >
                                {Number(mat.current_stock).toFixed(2)} {mat.unit}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {Number(mat.low_stock_threshold).toFixed(2)} {mat.unit}
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-800">
                              ₹{Number(mat.cost_per_unit).toFixed(2)} / {mat.unit}
                            </td>
                            <td className="px-4 py-3 text-slate-500">
                              {mat.supplier_notes || '—'}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setStockModalMat(mat);
                                  setMoveType('purchase');
                                  setMoveQty('');
                                  setMoveUnitCost(String(mat.cost_per_unit || ''));
                                  setMoveNotes('');
                                }}
                                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                              >
                                <Plus className="h-3.5 w-3.5 text-emerald-400" />
                                Stock In / Adjust
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 2: RECIPE INGREDIENTS (BOM) MAPPER                              */}
        {/* =================================================================== */}
        {activeTab === 'recipes' && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left 4 Cols: Menu Dish Selector */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-4">
              <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Select Menu Dish
              </div>
              <div className="max-h-[460px] space-y-1.5 overflow-y-auto">
                {menuItems.map((dish) => {
                  const linkedCount = recipes.filter((r) => r.menu_item_id === dish.id).length;
                  const active = dish.id === selectedMenuItemId;
                  return (
                    <button
                      key={dish.id}
                      type="button"
                      onClick={() => setSelectedMenuItemId(dish.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                        active
                          ? 'border-orange-600 bg-orange-50 font-extrabold text-orange-950'
                          : 'border-slate-200 bg-white font-semibold text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate pr-2">{dish.name}</span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          linkedCount > 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {linkedCount} ing.
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right 8 Cols: Ingredients & Costing for Selected Dish */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-8">
              {selectedDishObj ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Recipe BOM: {selectedDishObj.name}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Selling Price: <strong>₹{Number(selectedDishObj.price).toFixed(0)}</strong> •
                        Estimated Raw Food Cost:{' '}
                        <strong className="text-orange-600">
                          ₹{estimatedDishCost.toFixed(2)}
                        </strong>
                      </p>
                    </div>
                  </div>

                  {/* Add Ingredient Form */}
                  <form
                    onSubmit={handleAddRecipeIngredient}
                    className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5"
                  >
                    <div className="min-w-[180px] flex-1">
                      <label className="block text-[11px] font-bold text-slate-700">
                        Raw Material
                      </label>
                      <select
                        required
                        value={bomMaterialId}
                        onChange={(e) => setBomMaterialId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                      >
                        <option value="">Select ingredient...</option>
                        {materials.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.unit})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="w-36">
                      <label className="block text-[11px] font-bold text-slate-700">
                        Qty per 1 Dish
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        required
                        value={bomQty}
                        onChange={(e) => setBomQty(e.target.value)}
                        placeholder="0.200"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingBom || materials.length === 0}
                      className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-50"
                    >
                      {savingBom ? 'Saving...' : '+ Link Ingredient'}
                    </button>
                  </form>

                  {/* Linked Recipe Table */}
                  {activeDishRecipes.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                      No raw ingredients linked to <strong>{selectedDishObj.name}</strong> yet.
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                          <tr>
                            <th className="px-4 py-2.5">Ingredient</th>
                            <th className="px-4 py-2.5">Qty Deducted / Order</th>
                            <th className="px-4 py-2.5">Est. Cost</th>
                            <th className="px-4 py-2.5 text-right">Remove</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeDishRecipes.map((rec) => {
                            const unit = rec.raw_materials?.unit ?? 'unit';
                            const cpu = Number(rec.raw_materials?.cost_per_unit ?? 0);
                            const lineCost = Number(rec.quantity_required) * cpu;

                            return (
                              <tr key={rec.id}>
                                <td className="px-4 py-2.5 font-bold text-slate-900">
                                  {rec.raw_materials?.name ?? 'Ingredient'}
                                </td>
                                <td className="px-4 py-2.5 font-semibold text-slate-700">
                                  {Number(rec.quantity_required).toFixed(3)} {unit}
                                </td>
                                <td className="px-4 py-2.5 text-slate-600">
                                  ₹{lineCost.toFixed(2)}
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRecipeIngredient(rec.id)}
                                    className="rounded-lg p-1 text-red-600 hover:bg-red-50"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <div className="py-12 text-center text-xs text-slate-500">
                  Add menu dishes in Menu Builder first to map their recipe ingredients.
                </div>
              )}
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 3: STOCK MOVEMENT & AUTO-DEDUCTION LEDGER                       */}
        {/* =================================================================== */}
        {activeTab === 'movements' && (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date &amp; Time</th>
                    <th className="px-4 py-3">Ingredient</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Quantity Change</th>
                    <th className="px-4 py-3">Notes / Order Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                        No stock movements recorded yet. Complete an order with linked recipes or log a purchase!
                      </td>
                    </tr>
                  ) : (
                    movements.map((mv) => {
                      const isPositive = Number(mv.quantity_delta) > 0;
                      const unit = mv.raw_materials?.unit ?? '';
                      return (
                        <tr key={mv.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-slate-500">
                            {new Date(mv.created_at).toLocaleString('en-IN', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-900">
                            {mv.raw_materials?.name ?? 'Material'}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                mv.movement_type === 'purchase'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : mv.movement_type === 'order_deduction'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isPositive ? (
                                <ArrowDownLeft className="h-3 w-3" />
                              ) : (
                                <ArrowUpRight className="h-3 w-3" />
                              )}
                              {mv.movement_type.replace('_', ' ')}
                            </span>
                          </td>
                          <td
                            className={`px-4 py-3 font-extrabold ${
                              isPositive ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {isPositive ? '+' : ''}
                            {Number(mv.quantity_delta).toFixed(3)} {unit}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{mv.notes || '—'}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </FeatureGate>

      {/* Add Raw Material Modal */}
      {addMaterialOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">Add Raw Material</h3>
              <button
                type="button"
                onClick={() => setAddMaterialOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateMaterial} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700">Ingredient Name *</label>
                <input
                  type="text"
                  required
                  value={matName}
                  onChange={(e) => setMatName(e.target.value)}
                  placeholder="e.g., Fresh Malai Paneer"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700">Unit *</label>
                  <select
                    value={matUnit}
                    onChange={(e) => setMatUnit(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                  >
                    <option value="kg">kg</option>
                    <option value="gm">gm</option>
                    <option value="ltr">ltr</option>
                    <option value="ml">ml</option>
                    <option value="pcs">pcs</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700">Opening Stock *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={matInitialStock}
                    onChange={(e) => setMatInitialStock(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700">Low-Stock Alert At *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={matThreshold}
                    onChange={(e) => setMatThreshold(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700">Cost per Unit (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={matCost}
                    onChange={(e) => setMatCost(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700">Supplier Notes</label>
                <input
                  type="text"
                  value={matSupplier}
                  onChange={(e) => setMatSupplier(e.target.value)}
                  placeholder="Vendor name, phone, delivery days..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingMat}
                className="mt-2 w-full rounded-xl bg-orange-600 py-3 text-xs font-extrabold text-white hover:bg-orange-700"
              >
                {savingMat ? 'Saving...' : 'Save Raw Material'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Stock Inward Purchase / Adjustment Modal */}
      {stockModalMat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">
                Update Stock: {stockModalMat.name}
              </h3>
              <button
                type="button"
                onClick={() => setStockModalMat(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleLogStockMovement} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'purchase', label: '+ Inward Purchase' },
                    { id: 'wastage', label: '- Wastage' },
                    { id: 'adjustment', label: '- Stock Out' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMoveType(opt.id)}
                    className={`rounded-xl border py-2 font-extrabold ${
                      moveType === opt.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700">
                    Quantity ({stockModalMat.unit}) *
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={moveQty}
                    onChange={(e) => setMoveQty(e.target.value)}
                    placeholder="5.00"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                  />
                </div>

                {moveType === 'purchase' && (
                  <div>
                    <label className="block font-bold text-slate-700">Purchase Rate (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={moveUnitCost}
                      onChange={(e) => setMoveUnitCost(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700">Invoice / Reason Notes</label>
                <input
                  type="text"
                  value={moveNotes}
                  onChange={(e) => setMoveNotes(e.target.value)}
                  placeholder="Bill #104, morning dairy delivery..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingMove}
                className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white hover:bg-emerald-700"
              >
                {savingMove ? 'Updating Stock...' : 'Confirm Stock Entry'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};