import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { TenantProvider, useTenant } from '@/context/TenantContext';
import { isSupabaseConfigured, supabaseConfigError } from '@/lib/supabase';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AuthPage } from '@/pages/auth/AuthPages';
import { SuperAdminPage } from '@/pages/super-admin/SuperAdminPage';

const ProtectedAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading H2H Workspace...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const ProtectedSuperAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading, isSuperAdmin } = useAuth();
  const { platformSettings, loading: tenantLoading } = useTenant();

  if (loading || tenantLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verifying Super Admin Credentials...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const configuredEmail = (
    (platformSettings as { super_admin_email?: string | null } | null)?.super_admin_email ??
    'admin1@gmail.com'
  )
    .trim()
    .toLowerCase();

  const isEmailAuthorized =
    Boolean(user.email) && user.email!.trim().toLowerCase() === configuredEmail;

  if (!isSuperAdmin && !isEmailAuthorized) {
    return <Navigate to="/admin/profile" replace />;
  }

  return <>{children}</>;
};

const AdminOverviewReadyCard: React.FC = () => {
  const { activeOrg, activeOutlet, activeOutletSettings, planEvaluation } = useTenant();
  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
      <div className="flex items-center gap-2.5 text-emerald-700">
        <CheckCircle2 className="h-5 w-5" />
        <h1 className="text-xl font-bold text-slate-900">
          Workspace Active — {activeOrg?.brand_name ?? 'Restaurant'}
        </h1>
      </div>
      <p className="text-sm text-slate-600">
        Outlet <strong>{activeOutlet?.name}</strong> is provisioned on the{' '}
        <strong>{planEvaluation.planName}</strong> plan with a default{' '}
        <strong>{activeOutletSettings?.max_delivery_radius_km ?? 8} km</strong> delivery radius.
      </p>
    </div>
  );
};

const ModulePlaceholder: React.FC<{ title: string }> = ({ title }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-2xs">
    <h1 className="text-xl font-bold text-slate-900">{title}</h1>
    <p className="mt-1 text-sm text-slate-500">
      Queued for upcoming build phase.
    </p>
  </div>
);

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      {!isSupabaseConfigured && (
        <div className="border-b border-red-300 bg-red-600 px-4 py-3 text-xs font-semibold text-white">
          <div className="mx-auto flex max-w-6xl items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Supabase Configuration Required: {supabaseConfigError} Add{' '}
              <code className="rounded bg-red-800 px-1 py-0.5">VITE_SUPABASE_URL</code> and{' '}
              <code className="rounded bg-red-800 px-1 py-0.5">VITE_SUPABASE_ANON_KEY</code> to
              your <code className="rounded bg-red-800 px-1 py-0.5">.env</code> file.
            </span>
          </div>
        </div>
      )}

      <AuthProvider>
        <TenantProvider>
          <Routes>
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<AuthPage initialMode="login" />} />
            <Route path="/register" element={<AuthPage initialMode="register" />} />

            <Route
              path="/super-admin"
              element={
                <ProtectedSuperAdminRoute>
                  <SuperAdminPage />
                </ProtectedSuperAdminRoute>
              }
            />

            <Route
              path="/admin"
              element={
                <ProtectedAdminRoute>
                  <AdminLayout />
                </ProtectedAdminRoute>
              }
            >
              <Route index element={<Navigate to="/admin/profile" replace />} />
              <Route path="profile" element={<AdminOverviewReadyCard />} />
              <Route path="settings" element={<ModulePlaceholder title="Delivery & Zones" />} />
              <Route path="menu" element={<ModulePlaceholder title="Menu Builder" />} />
              <Route path="orders" element={<ModulePlaceholder title="Live Orders" />} />
              <Route path="pos" element={<ModulePlaceholder title="POS Billing" />} />
              <Route path="kds" element={<ModulePlaceholder title="Kitchen KDS" />} />
              <Route path="customers" element={<ModulePlaceholder title="Customers & CRM" />} />
              <Route path="marketing" element={<ModulePlaceholder title="Coupons & Referrals" />} />
              <Route path="inventory" element={<ModulePlaceholder title="Inventory & BOM" />} />
              <Route path="staff" element={<ModulePlaceholder title="Staff & Payroll" />} />
              <Route path="expenses" element={<ModulePlaceholder title="Daily Galla Expenses" />} />
              <Route path="reports" element={<ModulePlaceholder title="Sales & Reports" />} />
              <Route path="subscription" element={<ModulePlaceholder title="Plan & Billing" />} />
            </Route>

            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </TenantProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;