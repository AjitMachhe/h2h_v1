import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet as RouterOutlet, useNavigate } from 'react-router-dom';
import {
  UtensilsCrossed,
  LayoutDashboard,
  Store,
  MapPin,
  BookOpen,
  QrCode,
  ShoppingBag,
  MonitorPlay,
  CreditCard,
  Users,
  Wallet,
  Boxes,
  UserCheck,
  Receipt,
  BarChart3,
  Crown,
  LogOut,
  Menu,
  X,
  Plus,
  AlertTriangle,
  ExternalLink,
  ShieldAlert,
  PauseCircle,
  PlayCircle,
  Clock,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTenant } from '@/context/TenantContext';
import { supabase } from '@/lib/supabase';
import type { OrgRole } from '@/types/database';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  allowedRoles: OrgRole[];
}

const ALL_ADMIN_ROLES: OrgRole[] = [
  'super_admin',
  'hq_owner',
  'area_manager',
  'outlet_manager',
];

const NAV_ITEMS: NavItem[] = [
  {
    label: 'Dashboard',
    to: '/admin/dashboard',
    icon: LayoutDashboard,
    allowedRoles: ALL_ADMIN_ROLES,
  },
  {
    label: 'Restaurant Profile',
    to: '/admin/profile',
    icon: Store,
    allowedRoles: ALL_ADMIN_ROLES,
  },
  // {
  //   label: 'Delivery & Zones',
  //   to: '/admin/profile#delivery-zones',
  //   icon: MapPin,
  //   allowedRoles: ALL_ADMIN_ROLES,
  // },
  {
    label: 'Menu Builder',
    to: '/admin/menu',
    icon: BookOpen,
    allowedRoles: ALL_ADMIN_ROLES,
  },
  {
    label: 'QR Standees',
    to: '/admin/qr',
    icon: QrCode,
    allowedRoles: ALL_ADMIN_ROLES,
  },
  {
    label: 'Live Orders',
    to: '/admin/orders',
    icon: ShoppingBag,
    allowedRoles: [...ALL_ADMIN_ROLES, 'cashier', 'captain', 'rider'],
  },
  {
    label: 'POS Billing',
    to: '/admin/pos',
    icon: CreditCard,
    allowedRoles: [...ALL_ADMIN_ROLES, 'cashier', 'captain'],
  },
  {
    label: 'Kitchen KDS',
    to: '/admin/kds',
    icon: MonitorPlay,
    allowedRoles: [...ALL_ADMIN_ROLES, 'chef', 'captain'],
  },
  {
    label: 'Customers & CRM',
    to: '/admin/customers',
    icon: Users,
    allowedRoles: ALL_ADMIN_ROLES,
  },
  {
    label: 'Coupons & Referrals',
    to: '/admin/marketing',
    icon: Wallet,
    allowedRoles: ALL_ADMIN_ROLES,
  },
  {
    label: 'Inventory & BOM',
    to: '/admin/inventory',
    icon: Boxes,
    allowedRoles: [...ALL_ADMIN_ROLES, 'chef'],
  },
  {
    label: 'Staff & Payroll',
    to: '/admin/staff',
    icon: UserCheck,
    allowedRoles: ALL_ADMIN_ROLES,
  },
  {
    label: 'Daily Galla Expenses',
    to: '/admin/expenses',
    icon: Receipt,
    allowedRoles: [...ALL_ADMIN_ROLES, 'cashier'],
  },
  {
    label: 'Sales & Reports',
    to: '/admin/reports',
    icon: BarChart3,
    allowedRoles: ALL_ADMIN_ROLES,
  },
  {
    label: 'Plan & Billing',
    to: '/admin/subscription',
    icon: Crown,
    allowedRoles: ['super_admin', 'hq_owner'],
  },
];

export const AdminLayout: React.FC = () => {
  const { user, signOut, isSuperAdmin, primaryRole } = useAuth();
  const {
    organizations,
    activeOrg,
    outlets,
    activeOutlet,
    planEvaluation,
    selectOrganization,
    selectOutlet,
    refreshTenantData,
  } = useTenant();

  const [activeOrderCount, setActiveOrderCount] = useState<number>(0);
  const [pendingOrderCount, setPendingOrderCount] = useState<number>(0);

  const fetchOrderCounts = useCallback(async () => {
    if (!activeOutlet?.id) {
      setActiveOrderCount(0);
      setPendingOrderCount(0);
      return;
    }

    const { data, error } = await supabase
      .from('orders')
      .select('status')
      .eq('outlet_id', activeOutlet.id)
      .not('status', 'in', '("completed","cancelled")');

    if (!error && data) {
      setActiveOrderCount(data.length);
      setPendingOrderCount(data.filter((r) => r.status === 'pending').length);
    }
  }, [activeOutlet?.id]);

  useEffect(() => {
    fetchOrderCounts();
  }, [fetchOrderCounts]);

  useEffect(() => {
    if (!activeOutlet?.id) return;

    const channel = supabase
      .channel(`sidebar-orders-badge-${activeOutlet.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `outlet_id=eq.${activeOutlet.id}`,
        },
        () => {
          fetchOrderCounts();
        }
      )
      .subscribe();

    const interval = setInterval(fetchOrderCounts, 8000);

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [activeOutlet?.id, fetchOrderCounts]);

  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [showAddBranchModal, setShowAddBranchModal] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCity, setNewBranchCity] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);

  const effectiveRole: OrgRole = primaryRole ?? 'hq_owner';
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => isSuperAdmin || item.allowedRoles.includes(effectiveRole)
  );

  const canAddMoreOutlets =
    !planEvaluation.hasReachedOutletLimit &&
    (isSuperAdmin || effectiveRole === 'hq_owner' || effectiveRole === 'area_manager');

  const isPausedByTimer = Boolean(
    activeOutlet?.paused_until && new Date(activeOutlet.paused_until).getTime() > Date.now()
  );
  const isLiveAccepting = Boolean(activeOutlet?.is_accepting_orders) && !isPausedByTimer;

  const handleOrderAcceptanceChange = async (minutesToPause: number | null) => {
    if (!activeOutlet) return;
    setUpdatingStatus(true);

    if (minutesToPause === null) {
      await supabase
        .from('outlets')
        .update({
          is_accepting_orders: true,
          paused_until: null,
        })
        .eq('id', activeOutlet.id);
    } else {
      const resumeAt = new Date(Date.now() + minutesToPause * 60 * 1000).toISOString();
      await supabase
        .from('outlets')
        .update({
          is_accepting_orders: false,
          paused_until: resumeAt,
        })
        .eq('id', activeOutlet.id);
    }

    await refreshTenantData();
    setUpdatingStatus(false);
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || !newBranchName.trim()) return;
    setCreatingBranch(true);
    setBranchError(null);

    const slugBase = newBranchName
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const uniqueSlug = `${slugBase || 'branch'}-${Math.random().toString(36).substring(2, 6)}`;

    const { data, error } = await supabase
      .from('outlets')
      .insert({
        organization_id: activeOrg.id,
        name: newBranchName.trim(),
        slug: uniqueSlug,
        city: newBranchCity.trim() || null,
      })
      .select('id')
      .single();

    if (error) {
      setBranchError(error.message);
      setCreatingBranch(false);
      return;
    }

    await refreshTenantData();
    await planEvaluation.refreshUsage();
    if (data?.id) {
      selectOutlet(data.id);
    }
    setNewBranchName('');
    setNewBranchCity('');
    setCreatingBranch(false);
    setShowAddBranchModal(false);
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Sticky Top 3-Day Grace Period Warning Banner */}
      {planEvaluation.isInGracePeriod && (
        <div className="sticky top-0 z-50 border-b border-amber-300 bg-amber-500 px-4 py-2.5 text-white shadow-sm">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Subscription overdue! Renew within{' '}
                <strong>{planEvaluation.graceDaysRemaining} day(s)</strong> to avoid service interruption.
              </span>
            </div>
            <Link
              to="/admin/subscription"
              className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-bold text-white hover:bg-slate-800"
            >
              Pay Now
            </Link>
          </div>
        </div>
      )}

      {/* Mobile Header */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-600 text-white">
            <UtensilsCrossed className="h-4 w-4" />
          </div>
          <span className="font-bold text-slate-900">H2H Admin</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="rounded-lg border border-slate-200 p-2 text-slate-700"
          aria-label="Toggle Menu"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      <div className="flex min-h-screen">
        {/* Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <Link to="/admin/dashboard" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
                <UtensilsCrossed className="h-5 w-5" />
              </div>
              <div>
                <div className="text-base font-extrabold tracking-tight text-slate-900">
                  H2H <span className="text-orange-600">Hotel to Home</span>
                </div>
                <div className="text-[11px] font-medium text-slate-500">
                  Restaurant Operating System
                </div>
              </div>
            </Link>
          </div>

          {/* Outlet Switcher & Plan Quota Summary */}
          <div className="space-y-2.5 border-b border-slate-100 bg-slate-50/70 p-4">
            {organizations.length > 1 && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Brand / HQ
                </label>
                <select
                  value={activeOrg?.id ?? ''}
                  onChange={(e) => selectOrganization(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-orange-500 focus:outline-none"
                >
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.brand_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Outlet ({outlets.length}/
                  {planEvaluation.maxOutlets >= 999 ? '∞' : planEvaluation.maxOutlets})
                </label>
                {canAddMoreOutlets && activeOrg && (
                  <button
                    type="button"
                    onClick={() => setShowAddBranchModal(true)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-orange-600 hover:text-orange-700"
                  >
                    <Plus className="h-3 w-3" />
                    Add Branch
                  </button>
                )}
              </div>
              <select
                value={activeOutlet?.id ?? ''}
                onChange={(e) => selectOutlet(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-orange-500 focus:outline-none"
              >
                {outlets.map((outlet) => (
                  <option key={outlet.id} value={outlet.id}>
                    {outlet.name} {outlet.city ? `(${outlet.city})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Live Plan & Monthly Order Quota */}
            <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-600">Plan Tier</span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                    planEvaluation.isExpiredOrSuspended
                      ? 'bg-red-100 text-red-700'
                      : planEvaluation.isInGracePeriod
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-orange-50 text-orange-700'
                  }`}
                >
                  {planEvaluation.planName}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                <span>Monthly Orders</span>
                <span className="font-semibold text-slate-800">
                  {planEvaluation.currentMonthOrders} /{' '}
                  {planEvaluation.maxMonthlyOrders ?? '∞'}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>Menu Items</span>
                <span className="font-semibold text-slate-800">
                  {planEvaluation.currentMenuItems} / {planEvaluation.maxMenuItems ?? '∞'}
                </span>
              </div>
            </div>
          </div>

          {/* Role-Filtered Navigation */}
          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (item.to === '/admin/profile#delivery-zones') {
                      setTimeout(() => {
                        document
                          .getElementById('delivery-zones')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 150);
                    }
                  }}
                  className={({ isActive }) => {
                    const isDeliveryZones = item.to === '/admin/profile#delivery-zones';
                    const isProfile = item.to === '/admin/profile';
                    const currentHash =
                      typeof window !== 'undefined' ? window.location.hash : '';
                    const active = isDeliveryZones
                      ? currentHash === '#delivery-zones'
                      : isProfile
                        ? isActive && currentHash !== '#delivery-zones'
                        : isActive;

                    return `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? 'bg-orange-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`;
                  }}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.to === '/admin/orders' && activeOrderCount > 0 && (
                    <span
                      className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-extrabold leading-none ${
                        pendingOrderCount > 0
                          ? 'animate-pulse bg-red-600 text-white'
                          : 'bg-slate-900 text-white'
                      }`}
                    >
                      {activeOrderCount}
                    </span>
                  )}
                </NavLink>
              );
            })}

            {isSuperAdmin && (
              <NavLink
                to="/super-admin"
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `mt-3 flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
                  }`
                }
              >
                <ShieldAlert className="h-4 w-4 text-orange-600" />
                Super Admin Console
              </NavLink>
            )}
          </nav>

          {/* Footer User & Sign Out */}
          <div className="border-t border-slate-100 p-4">
            <div className="truncate text-xs font-medium text-slate-500">{user?.email}</div>
            <div className="mt-0.5 text-[11px] font-semibold uppercase text-slate-400">
              Role: {effectiveRole.replace('_', ' ')}
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </aside>

        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          />
        )}

        {/* Main Content Column */}
        <div className="flex flex-1 flex-col">
          {/* Live "Accepting Online Orders" Status Bar with Quick Pause Buttons */}
          <header className="border-b border-slate-200 bg-white px-4 py-3.5 sm:px-8">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {activeOrg?.brand_name ?? 'Restaurant Workspace'}
                  {activeOutlet ? ` — ${activeOutlet.name}` : ''}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold ${
                      isLiveAccepting
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isLiveAccepting ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                    {isLiveAccepting
                      ? 'Accepting Online Orders'
                      : isPausedByTimer && activeOutlet?.paused_until
                        ? `Paused until ${new Date(activeOutlet.paused_until).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : 'Online Ordering Paused'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeOutlet && (
                  <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
                    {isLiveAccepting ? (
                      <>
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => handleOrderAcceptanceChange(30)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-white hover:shadow-2xs disabled:opacity-50"
                        >
                          <Clock className="h-3.5 w-3.5 text-amber-600" />
                          Pause 30m
                        </button>
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => handleOrderAcceptanceChange(60)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-white hover:shadow-2xs disabled:opacity-50"
                        >
                          <PauseCircle className="h-3.5 w-3.5 text-red-600" />
                          Pause 1h
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingStatus}
                        onClick={() => handleOrderAcceptanceChange(null)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        Resume Orders
                      </button>
                    )}
                  </div>
                )}

                {activeOutlet && (
                  <a
                    href={`/r/${activeOutlet.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Live Storefront
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          </header>

          {/* Expired / Suspended Lockout Banner */}
          {planEvaluation.isExpiredOrSuspended && (
            <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-8">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                  <span>
                    <strong>Subscription Expired or Suspended:</strong> Paid modules and storefront ordering are locked until you renew your plan.
                  </span>
                </div>
                <Link
                  to="/admin/subscription"
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  Renew Subscription
                </Link>
              </div>
            </div>
          )}

          {/* Active Page Outlet */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-6 sm:px-8">
            <RouterOutlet />
          </main>
        </div>
      </div>

      {/* Add Branch Modal */}
      {showAddBranchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Add New Outlet Branch</h3>
              <button
                type="button"
                onClick={() => setShowAddBranchModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateBranch} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Branch Name *
                </label>
                <input
                  type="text"
                  required
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="e.g., Tarabai Park Branch"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">City</label>
                <input
                  type="text"
                  value={newBranchCity}
                  onChange={(e) => setNewBranchCity(e.target.value)}
                  placeholder="e.g., Kolhapur"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>

              {branchError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {branchError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddBranchModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingBranch}
                  className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                >
                  {creatingBranch ? 'Creating...' : 'Create Branch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

//////////////////////
//////////////////////

// import React, { useCallback, useEffect, useState } from 'react';
// import { Link, NavLink, Outlet as RouterOutlet, useNavigate } from 'react-router-dom';
// import {
//   UtensilsCrossed,
//   LayoutDashboard,
//   Store,
//   MapPin,
//   BookOpen,
//   QrCode,
//   ShoppingBag,
//   MonitorPlay,
//   CreditCard,
//   Users,
//   Wallet,
//   Boxes,
//   UserCheck,
//   Receipt,
//   BarChart3,
//   Crown,
//   LogOut,
//   Menu,
//   X,
//   Plus,
//   AlertTriangle,
//   ExternalLink,
//   ShieldAlert,
//   PauseCircle,
//   PlayCircle,
//   Clock,
// } from 'lucide-react';
// import { useAuth } from '@/context/AuthContext';
// import { useTenant } from '@/context/TenantContext';
// import { supabase } from '@/lib/supabase';
// import type { OrgRole } from '@/types/database';


// interface NavItem {
//   label: string;
//   to: string;
//   icon: React.ComponentType<{ className?: string }>;
//   allowedRoles: OrgRole[];  
// }


// const ALL_ADMIN_ROLES: OrgRole[] = [
//   'super_admin',
//   'hq_owner',
//   'area_manager',
//   'outlet_manager',
// ];

// const NAV_ITEMS: NavItem[] = [

//   {
//   label: 'Dashboard',
//   to: '/admin/dashboard',
//   icon: LayoutDashboard,
//   allowedRoles: ALL_ADMIN_ROLES,
// },

//   {
//     label: 'Restaurant Profile',
//     to: '/admin/profile',
//     icon: Store,
//     allowedRoles: ALL_ADMIN_ROLES,
//   },
//   // {
//   //   label: 'Delivery & Zones',
//   //   to: '/admin/settings',
//   //   icon: MapPin,
//   //   allowedRoles: ALL_ADMIN_ROLES,
//   // },
//   {
//    label: 'Delivery & Zones',
//     to: '/admin/profile#delivery-zones',
//     icon: MapPin,
//     allowedRoles: ALL_ADMIN_ROLES,
//   },

//   {
//     label: 'Menu Builder',
//     to: '/admin/menu',
//     icon: BookOpen,
//     allowedRoles: ALL_ADMIN_ROLES,
//   },
//   {
//     label: 'QR Standees',
//     to: '/admin/qr',
//     icon: QrCode,
//     allowedRoles: ALL_ADMIN_ROLES,
//   },
//   {
//     label: 'Live Orders',
//     to: '/admin/orders',
//     icon: ShoppingBag,
//     allowedRoles: [...ALL_ADMIN_ROLES, 'cashier', 'captain', 'rider'],
//   },
//   {
//     label: 'POS Billing',
//     to: '/admin/pos',
//     icon: CreditCard,
//     allowedRoles: [...ALL_ADMIN_ROLES, 'cashier', 'captain'],
//   },
//   {
//     label: 'Kitchen KDS',
//     to: '/admin/kds',
//     icon: MonitorPlay,
//     allowedRoles: [...ALL_ADMIN_ROLES, 'chef', 'captain'],
//   },
//   {
//     label: 'Customers & CRM',
//     to: '/admin/customers',
//     icon: Users,
//     allowedRoles: ALL_ADMIN_ROLES,
//   },
//   {
//     label: 'Coupons & Referrals',
//     to: '/admin/marketing',
//     icon: Wallet,
//     allowedRoles: ALL_ADMIN_ROLES,
//   },
//   {
//     label: 'Inventory & BOM',
//     to: '/admin/inventory',
//     icon: Boxes,
//     allowedRoles: [...ALL_ADMIN_ROLES, 'chef'],
//   },
//   {
//     label: 'Staff & Payroll',
//     to: '/admin/staff',
//     icon: UserCheck,
//     allowedRoles: ALL_ADMIN_ROLES,
//   },
//   {
//     label: 'Daily Galla Expenses',
//     to: '/admin/expenses',
//     icon: Receipt,
//     allowedRoles: [...ALL_ADMIN_ROLES, 'cashier'],
//   },
//   {
//     label: 'Sales & Reports',
//     to: '/admin/reports',
//     icon: BarChart3,
//     allowedRoles: ALL_ADMIN_ROLES,
//   },
//   {
//     label: 'Plan & Billing',
//     to: '/admin/subscription',
//     icon: Crown,
//     allowedRoles: ['super_admin', 'hq_owner'],
//   },
  
// ];

// export const AdminLayout: React.FC = () => {
//   const { user, signOut, isSuperAdmin, primaryRole } = useAuth();
//   const {
//     organizations,
//     activeOrg,
//     outlets,
//     activeOutlet,
//     planEvaluation,
//     selectOrganization,
//     selectOutlet,
//     refreshTenantData,
//   } = useTenant();

//   const [activeOrderCount, setActiveOrderCount] = useState<number>(0);
//   const [pendingOrderCount, setPendingOrderCount] = useState<number>(0);

//   const fetchOrderCounts = useCallback(async () => {
//     if (!activeOutlet?.id) {
//       setActiveOrderCount(0);
//       setPendingOrderCount(0);
//       return;
//     }

//     const { data, error } = await supabase
//       .from('orders')
//       .select('status')
//       .eq('outlet_id', activeOutlet.id)
//       .not('status', 'in', '("completed","cancelled")');

//     if (!error && data) {
//       setActiveOrderCount(data.length);
//       setPendingOrderCount(data.filter((r) => r.status === 'pending').length);
//     }
//   }, [activeOutlet?.id]);

//   useEffect(() => {
//     fetchOrderCounts();
//   }, [fetchOrderCounts]);

//   useEffect(() => {
//     if (!activeOutlet?.id) return;

//     const channel = supabase
//       .channel(`sidebar-orders-badge-${activeOutlet.id}`)
//       .on(
//         'postgres_changes',
//         {
//           event: '*',
//           schema: 'public',
//           table: 'orders',
//           filter: `outlet_id=eq.${activeOutlet.id}`,
//         },
//         () => {
//           fetchOrderCounts();
//         }
//       )
//       .subscribe();

//     const interval = setInterval(fetchOrderCounts, 8000);

//     return () => {
//       clearInterval(interval);
//       supabase.removeChannel(channel);
//     };
//   }, [activeOutlet?.id, fetchOrderCounts]);

//   const navigate = useNavigate();
//   const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
//   const [updatingStatus, setUpdatingStatus] = useState(false);
//   const [showAddBranchModal, setShowAddBranchModal] = useState(false);
//   const [newBranchName, setNewBranchName] = useState('');
//   const [newBranchCity, setNewBranchCity] = useState('');
//   const [creatingBranch, setCreatingBranch] = useState(false);
//   const [branchError, setBranchError] = useState<string | null>(null);

//   const effectiveRole: OrgRole = primaryRole ?? 'hq_owner';
//   const visibleNavItems = NAV_ITEMS.filter(
//     (item) => isSuperAdmin || item.allowedRoles.includes(effectiveRole)
//   );

//   const canAddMoreOutlets =
//     !planEvaluation.hasReachedOutletLimit &&
//     (isSuperAdmin || effectiveRole === 'hq_owner' || effectiveRole === 'area_manager');

//   const isPausedByTimer = Boolean(
//     activeOutlet?.paused_until && new Date(activeOutlet.paused_until).getTime() > Date.now()
//   );
//   const isLiveAccepting = Boolean(activeOutlet?.is_accepting_orders) && !isPausedByTimer;

//   const handleOrderAcceptanceChange = async (minutesToPause: number | null) => {
//     if (!activeOutlet) return;
//     setUpdatingStatus(true);

//     if (minutesToPause === null) {
//       await supabase
//         .from('outlets')
//         .update({
//           is_accepting_orders: true,
//           paused_until: null,
//         })
//         .eq('id', activeOutlet.id);
//     } else {
//       const resumeAt = new Date(Date.now() + minutesToPause * 60 * 1000).toISOString();
//       await supabase
//         .from('outlets')
//         .update({
//           is_accepting_orders: false,
//           paused_until: resumeAt,
//         })
//         .eq('id', activeOutlet.id);
//     }

//     await refreshTenantData();
//     setUpdatingStatus(false);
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

//   const handleSignOut = async () => {
//     await signOut();
//     navigate('/login');
//   };

//   return (
//     <div className="min-h-screen bg-slate-50 text-slate-900">
//       {/* Sticky Top 3-Day Grace Period Warning Banner */}
//       {planEvaluation.isInGracePeriod && (
//         <div className="sticky top-0 z-50 border-b border-amber-300 bg-amber-500 px-4 py-2.5 text-white shadow-sm">
//           <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
//             <div className="flex items-center gap-2 font-medium">
//               <AlertTriangle className="h-4 w-4 shrink-0" />
//               <span>
//                 Subscription overdue! Renew within{' '}
//                 <strong>{planEvaluation.graceDaysRemaining} day(s)</strong> to avoid service interruption.
//               </span>
//             </div>
//             <Link
//               to="/admin/subscription"
//               className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-bold text-white hover:bg-slate-800"
//             >
//               Pay Now
//             </Link>
//           </div>
//         </div>
//       )}

//       {/* Mobile Header */}
//       <div className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
//         <div className="flex items-center gap-2.5">
//           <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-600 text-white">
//             <UtensilsCrossed className="h-4 w-4" />
//           </div>
//           <span className="font-bold text-slate-900">H2H Admin</span>
//         </div>
//         <button
//           type="button"
//           onClick={() => setMobileMenuOpen((prev) => !prev)}
//           className="rounded-lg border border-slate-200 p-2 text-slate-700"
//           aria-label="Toggle Menu"
//         >
//           {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
//         </button>
//       </div>

//       <div className="flex min-h-screen">
//         {/* Sidebar */}
//         <aside
//           className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
//             mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
//           }`}
//         >
//           <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
//             <Link to="/admin/profile" className="flex items-center gap-2.5">
//               <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
//                 <UtensilsCrossed className="h-5 w-5" />
//               </div>
//               <div>
//                 <div className="text-base font-extrabold tracking-tight text-slate-900">
//                   H2H <span className="text-orange-600">Hotel to Home</span>
//                 </div>
//                 <div className="text-[11px] font-medium text-slate-500">
//                   Restaurant Operating System
//                 </div>
//               </div>
//             </Link>
//           </div>

//           {/* Outlet Switcher & Plan Quota Summary */}
//           <div className="space-y-2.5 border-b border-slate-100 bg-slate-50/70 p-4">
//             {organizations.length > 1 && (
//               <div>
//                 <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
//                   Brand / HQ
//                 </label>
//                 <select
//                   value={activeOrg?.id ?? ''}
//                   onChange={(e) => selectOrganization(e.target.value)}
//                   className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-orange-500 focus:outline-none"
//                 >
//                   {organizations.map((org) => (
//                     <option key={org.id} value={org.id}>
//                       {org.brand_name}
//                     </option>
//                   ))}
//                 </select>
//               </div>
//             )}

//             <div>
//               <div className="flex items-center justify-between">
//                 <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
//                   Outlet ({outlets.length}/
//                   {planEvaluation.maxOutlets >= 999 ? '∞' : planEvaluation.maxOutlets})
//                 </label>
//                 {canAddMoreOutlets && activeOrg && (
//                   <button
//                     type="button"
//                     onClick={() => setShowAddBranchModal(true)}
//                     className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-orange-600 hover:text-orange-700"
//                   >
//                     <Plus className="h-3 w-3" />
//                     Add Branch
//                   </button>
//                 )}
//               </div>
//               <select
//                 value={activeOutlet?.id ?? ''}
//                 onChange={(e) => selectOutlet(e.target.value)}
//                 className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-orange-500 focus:outline-none"
//               >
//                 {outlets.map((outlet) => (
//                   <option key={outlet.id} value={outlet.id}>
//                     {outlet.name} {outlet.city ? `(${outlet.city})` : ''}
//                   </option>
//                 ))}
//               </select>
//             </div>

//             {/* Live Plan & Monthly Order Quota */}
//             <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs">
//               <div className="flex items-center justify-between">
//                 <span className="font-semibold text-slate-600">Plan Tier</span>
//                 <span
//                   className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
//                     planEvaluation.isExpiredOrSuspended
//                       ? 'bg-red-100 text-red-700'
//                       : planEvaluation.isInGracePeriod
//                         ? 'bg-amber-100 text-amber-800'
//                         : 'bg-orange-50 text-orange-700'
//                   }`}
//                 >
//                   {planEvaluation.planName}
//                 </span>
//               </div>
//               <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
//                 <span>Monthly Orders</span>
//                 <span className="font-semibold text-slate-800">
//                   {planEvaluation.currentMonthOrders} /{' '}
//                   {planEvaluation.maxMonthlyOrders ?? '∞'}
//                 </span>
//               </div>
//               <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
//                 <span>Menu Items</span>
//                 <span className="font-semibold text-slate-800">
//                   {planEvaluation.currentMenuItems} / {planEvaluation.maxMenuItems ?? '∞'}
//                 </span>
//               </div>
//             </div>
//           </div>

//           {/* Role-Filtered Navigation */}
//           <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
//             {visibleNavItems.map((item) => {
//               const Icon = item.icon;
//               return (
//                 <NavLink
//                   key={item.to}
//                   to={item.to}
//                    onClick={() => {
//                     setMobileMenuOpen(false);
//                     if (item.to === '/admin/profile#delivery-zones') {
//                       setTimeout(() => {
//                         document
//                           .getElementById('delivery-zones')
//                           ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
//                       }, 150);
//                     }
//                   }}
//                 >
//                   <Icon className="h-4 w-4 shrink-0" />
//                   {item.label}
//                   {item.to === '/admin/orders' && activeOrderCount > 0 && (
//                     <span
//                       className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-extrabold leading-none ${
//                         pendingOrderCount > 0
//                           ? 'animate-pulse bg-red-600 text-white'
//                           : 'bg-slate-900 text-white'
//                       }`}
//                     >
//                       {activeOrderCount}
//                     </span>
//                   )}
//                 </NavLink>
//               );
//             })}

//             {isSuperAdmin && (
//               <NavLink
//                 to="/super-admin"
//                 onClick={() => setMobileMenuOpen(false)}
//                 className={({ isActive }) =>
//                   `mt-3 flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold transition ${
//                     isActive
//                       ? 'bg-slate-900 text-white'
//                       : 'bg-slate-50 text-slate-800 hover:bg-slate-100'
//                   }`
//                 }
//               >
//                 <ShieldAlert className="h-4 w-4 text-orange-600" />
//                 Super Admin Console
//               </NavLink>
//             )}
//           </nav>

//           {/* Footer User & Sign Out */}
//           <div className="border-t border-slate-100 p-4">
//             <div className="truncate text-xs font-medium text-slate-500">{user?.email}</div>
//             <div className="mt-0.5 text-[11px] font-semibold uppercase text-slate-400">
//               Role: {effectiveRole.replace('_', ' ')}
//             </div>
//             <button
//               type="button"
//               onClick={handleSignOut}
//               className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
//             >
//               <LogOut className="h-3.5 w-3.5" />
//               Sign Out
//             </button>
//           </div>
//         </aside>

//         {mobileMenuOpen && (
//           <div
//             onClick={() => setMobileMenuOpen(false)}
//             className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
//           />
//         )}

//         {/* Main Content Column */}
//         <div className="flex flex-1 flex-col">
//           {/* Live "Accepting Online Orders" Status Bar with Quick Pause Buttons */}
//           <header className="border-b border-slate-200 bg-white px-4 py-3.5 sm:px-8">
//             <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
//               <div>
//                 <h2 className="text-base font-bold text-slate-900">
//                   {activeOrg?.brand_name ?? 'Restaurant Workspace'}
//                   {activeOutlet ? ` — ${activeOutlet.name}` : ''}
//                 </h2>
//                 <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
//                   <span
//                     className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-semibold ${
//                       isLiveAccepting
//                         ? 'bg-emerald-50 text-emerald-700'
//                         : 'bg-red-50 text-red-700'
//                     }`}
//                   >
//                     <span
//                       className={`h-2 w-2 rounded-full ${
//                         isLiveAccepting ? 'bg-emerald-500' : 'bg-red-500'
//                       }`}
//                     />
//                     {isLiveAccepting
//                       ? 'Accepting Online Orders'
//                       : isPausedByTimer && activeOutlet?.paused_until
//                         ? `Paused until ${new Date(activeOutlet.paused_until).toLocaleTimeString([], {
//                             hour: '2-digit',
//                             minute: '2-digit',
//                           })}`
//                         : 'Online Ordering Paused'}
//                   </span>
//                 </div>
//               </div>

//               <div className="flex flex-wrap items-center gap-2">
//                 {activeOutlet && (
//                   <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
//                     {isLiveAccepting ? (
//                       <>
//                         <button
//                           type="button"
//                           disabled={updatingStatus}
//                           onClick={() => handleOrderAcceptanceChange(30)}
//                           className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-white hover:shadow-2xs disabled:opacity-50"
//                         >
//                           <Clock className="h-3.5 w-3.5 text-amber-600" />
//                           Pause 30m
//                         </button>
//                         <button
//                           type="button"
//                           disabled={updatingStatus}
//                           onClick={() => handleOrderAcceptanceChange(60)}
//                           className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-white hover:shadow-2xs disabled:opacity-50"
//                         >
//                           <PauseCircle className="h-3.5 w-3.5 text-red-600" />
//                           Pause 1h
//                         </button>
//                       </>
//                     ) : (
//                       <button
//                         type="button"
//                         disabled={updatingStatus}
//                         onClick={() => handleOrderAcceptanceChange(null)}
//                         className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
//                       >
//                         <PlayCircle className="h-3.5 w-3.5" />
//                         Resume Orders
//                       </button>
//                     )}
//                   </div>
//                 )}

//                 {activeOutlet && (
//                   <a
//                     href={`/r/${activeOutlet.slug}`}
//                     target="_blank"
//                     rel="noreferrer"
//                     className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
//                   >
//                     Live Storefront
//                     <ExternalLink className="h-3.5 w-3.5" />
//                   </a>
//                 )}
//               </div>
//             </div>
//           </header>

//           {/* Expired / Suspended Lockout Banner */}
//           {planEvaluation.isExpiredOrSuspended && (
//             <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-8">
//               <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
//                 <div className="flex items-center gap-2">
//                   <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
//                   <span>
//                     <strong>Subscription Expired or Suspended:</strong> Paid modules and storefront ordering are locked until you renew your plan.
//                   </span>
//                 </div>
//                 <Link
//                   to="/admin/subscription"
//                   className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
//                 >
//                   Renew Subscription
//                 </Link>
//               </div>
//             </div>
//           )}

//           {/* Active Page Outlet */}
//           <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-6 sm:px-8">
//             <RouterOutlet />
//           </main>
//         </div>
//       </div>

//       {/* Add Branch Modal */}
//       {showAddBranchModal && (
//         <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
//           <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
//             <div className="flex items-center justify-between">
//               <h3 className="text-lg font-bold text-slate-900">Add New Outlet Branch</h3>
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
//                   placeholder="e.g., Tarabai Park Branch"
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