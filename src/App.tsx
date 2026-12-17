import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { TenantProvider, useTenant } from '@/context/TenantContext';
import { isSupabaseConfigured, supabaseConfigError } from '@/lib/supabase';
import { AdminLayout } from '@/layouts/AdminLayout';
import { AuthPage } from '@/pages/auth/AuthPages';
import { SuperAdminLoginPage } from '@/pages/auth/SuperAdminLoginPage';
import { SuperAdminPage } from '@/pages/super-admin/SuperAdminPage';
import { RestaurantProfilePage } from '@/pages/admin/RestaurantProfilePage';
import { MenuManagerPage } from '@/pages/admin/MenuManagerPage';
import { CouponsPage } from '@/pages/admin/CouponsPage';
import { CustomersCrmPage } from '@/pages/admin/CustomersCrmPage';
import { QrGeneratorPage } from '@/pages/admin/QrGeneratorPage';
import { LiveOrdersPage } from '@/pages/admin/LiveOrdersPage';
import { PosBillingPage } from '@/pages/admin/PosBillingPage';
import { PublicStorefrontPage } from '@/pages/public/PublicStorefrontPage_old';
import { KitchenKdsPage } from '@/pages/admin/KitchenKdsPage';
import { InventoryBomPage } from '@/pages/admin/InventoryBomPage';
import { ReportsPage } from '@/pages/admin/ReportsPage';
import { StaffPayrollPage } from '@/pages/admin/StaffPayrollPage';
import { DailyExpensesPage } from '@/pages/admin/DailyExpensesPage';
import { SubscriptionPage } from '@/pages/admin/SubscriptionPage';
import { DashboardPage } from '@/pages/admin/DashboardPage';
import { LandingPage } from '@/pages/public/LandingPage';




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
    // return <Navigate to="/login" replace />;
    return <Route path="/" element={<LandingPage />} />
  }
  return <>{children}</>;
};

const ProtectedSuperAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading, isSuperAdmin } = useAuth();
  const { platformSettings, loading: tenantLoading } = useTenant();

  if (loading || tenantLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Verifying Super Admin Credentials...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/super-admin/login" replace />;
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
    return <Navigate to="/super-admin/login" replace />;
  }

  return <>{children}</>;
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

            {/* Restaurant Owner & Staff Login / Onboarding */}
            <Route path="/login" element={<AuthPage initialMode="login" />} />
            <Route path="/register" element={<AuthPage initialMode="register" />} />

            {/* Dedicated Platform Super Admin Login & Console */}
            <Route path="/super-admin/login" element={<SuperAdminLoginPage />} />
            <Route
              path="/super-admin"
              element={
                <ProtectedSuperAdminRoute>
                  <SuperAdminPage />
                </ProtectedSuperAdminRoute>
              }
            />

            {/* Public Customer Ordering Storefront */}
            <Route path="/r/:slug" element={<PublicStorefrontPage />} />

            <Route
              path="/admin"
              element={
                <ProtectedAdminRoute>
                  <AdminLayout />
                </ProtectedAdminRoute>
              }
            ><Route index element={<Navigate to="/admin/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="profile" element={<RestaurantProfilePage />} />
              <Route path="settings" element={<Navigate to="/admin/profile" replace />} />
              <Route path="menu" element={<MenuManagerPage />} />
              <Route path="orders" element={<LiveOrdersPage />} />
              <Route path="pos" element={<PosBillingPage />} />
              <Route path="customers" element={<CustomersCrmPage />} />
              <Route path="offers" element={<CouponsPage />} />
              <Route path="marketing" element={<Navigate to="/admin/offers" replace />} />
              <Route path="qr" element={<QrGeneratorPage />} />
              <Route path="kds" element={<KitchenKdsPage />} />
              <Route path="inventory" element={<InventoryBomPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="staff" element={<StaffPayrollPage />} />
              <Route path="expenses" element={<DailyExpensesPage />} />
              <Route path="subscription" element={<SubscriptionPage />} />

              {/* <Route index element={<Navigate to="/admin/profile" replace />} />
              <Route path="profile" element={<RestaurantProfilePage />} />
              <Route path="settings" element={<Navigate to="/admin/profile" replace />} />
              <Route path="menu" element={<MenuManagerPage />} />
              <Route path="orders" element={<LiveOrdersPage />} />
              <Route path="pos" element={<PosBillingPage />} />
              <Route path="customers" element={<CustomersCrmPage />} />
              <Route path="offers" element={<CouponsPage />} />
              <Route path="marketing" element={<Navigate to="/admin/offers" replace />} />
              <Route path="qr" element={<QrGeneratorPage />} />
              <Route path="kds" element={<KitchenKdsPage />} />
              <Route path="inventory" element={<InventoryBomPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="staff" element={<StaffPayrollPage />} />
              <Route path="expenses" element={<DailyExpensesPage />} />
              <Route path="subscription" element={<SubscriptionPage />} />
              <Route index element={<Navigate to="/admin/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} /> */}
            </Route>

            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </TenantProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;


////////////////////////////////
// import React from 'react';
// import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
// import { AlertTriangle } from 'lucide-react';
// import { AuthProvider, useAuth } from '@/context/AuthContext';
// import { TenantProvider, useTenant } from '@/context/TenantContext';
// import { isSupabaseConfigured, supabaseConfigError } from '@/lib/supabase';
// import { AdminLayout } from '@/layouts/AdminLayout';
// import { AuthPage } from '@/pages/auth/AuthPages';
// import { SuperAdminLoginPage } from '@/pages/auth/SuperAdminLoginPage';
// import { SuperAdminPage } from '@/pages/super-admin/SuperAdminPage';
// import { RestaurantProfilePage } from '@/pages/admin/RestaurantProfilePage';
// import { MenuManagerPage } from '@/pages/admin/MenuManagerPage';
// import { CouponsPage } from '@/pages/admin/CouponsPage';
// import { CustomersCrmPage } from '@/pages/admin/CustomersCrmPage';
// import { QrGeneratorPage } from '@/pages/admin/QrGeneratorPage';
// import { PublicStorefrontPage } from '@/pages/public/PublicStorefrontPage';

// const ProtectedAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
//   const { user, loading } = useAuth();
//   if (loading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Loading H2H Workspace...
//       </div>
//     );
//   }
//   if (!user) {
//     return <Navigate to="/login" replace />;
//   }
//   return <>{children}</>;
// };

// const ProtectedSuperAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
//   const { user, loading, isSuperAdmin } = useAuth();
//   const { platformSettings, loading: tenantLoading } = useTenant();

//   if (loading || tenantLoading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
//         Verifying Super Admin Credentials...
//       </div>
//     );
//   }

//   if (!user) {
//     return <Navigate to="/super-admin/login" replace />;
//   }

//   const configuredEmail = (
//     (platformSettings as { super_admin_email?: string | null } | null)?.super_admin_email ??
//     'admin1@gmail.com'
//   )
//     .trim()
//     .toLowerCase();

//   const isEmailAuthorized =
//     Boolean(user.email) && user.email!.trim().toLowerCase() === configuredEmail;

//   if (!isSuperAdmin && !isEmailAuthorized) {
//     return <Navigate to="/super-admin/login" replace />;
//   }

//   return <>{children}</>;
// };

// const ModulePlaceholder: React.FC<{ title: string }> = ({ title }) => (
//   <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-2xs">
//     <h1 className="text-xl font-bold text-slate-900">{title}</h1>
//     <p className="mt-1 text-sm text-slate-500">
//       Queued for upcoming build phase.
//     </p>
//   </div>
// );

// export const App: React.FC = () => {
//   return (
//     <BrowserRouter>
//       {!isSupabaseConfigured && (
//         <div className="border-b border-red-300 bg-red-600 px-4 py-3 text-xs font-semibold text-white">
//           <div className="mx-auto flex max-w-6xl items-center gap-2">
//             <AlertTriangle className="h-4 w-4 shrink-0" />
//             <span>
//               Supabase Configuration Required: {supabaseConfigError} Add{' '}
//               <code className="rounded bg-red-800 px-1 py-0.5">VITE_SUPABASE_URL</code> and{' '}
//               <code className="rounded bg-red-800 px-1 py-0.5">VITE_SUPABASE_ANON_KEY</code> to
//               your <code className="rounded bg-red-800 px-1 py-0.5">.env</code> file.
//             </span>
//           </div>
//         </div>
//       )}

//       <AuthProvider>
//         <TenantProvider>
//           <Routes>
//             <Route path="/" element={<Navigate to="/login" replace />} />

//             {/* Restaurant Owner & Staff Login / Onboarding */}
//             <Route path="/login" element={<AuthPage initialMode="login" />} />
//             <Route path="/register" element={<AuthPage initialMode="register" />} />

//             {/* Dedicated Platform Super Admin Login & Console */}
//             <Route path="/super-admin/login" element={<SuperAdminLoginPage />} />
//             <Route
//               path="/super-admin"
//               element={
//                 <ProtectedSuperAdminRoute>
//                   <SuperAdminPage />
//                 </ProtectedSuperAdminRoute>
//               }
//             />

//             {/* Public Customer Ordering Storefront */}
//             <Route path="/r/:slug" element={<PublicStorefrontPage />} />

//             <Route
//               path="/admin"
//               element={
//                 <ProtectedAdminRoute>
//                   <AdminLayout />
//                 </ProtectedAdminRoute>
//               }
//             >
//               <Route index element={<Navigate to="/admin/profile" replace />} />
//               <Route path="profile" element={<RestaurantProfilePage />} />
//               <Route path="settings" element={<Navigate to="/admin/profile" replace />} />
//               <Route path="menu" element={<MenuManagerPage />} />
//               <Route path="orders" element={<ModulePlaceholder title="Live Orders" />} />
//               <Route path="pos" element={<ModulePlaceholder title="POS Billing" />} />
//               <Route path="kds" element={<ModulePlaceholder title="Kitchen KDS" />} />
//               <Route path="customers" element={<CustomersCrmPage />} />
//               <Route path="offers" element={<CouponsPage />} />
//               <Route path="marketing" element={<Navigate to="/admin/offers" replace />} />
//               <Route path="qr" element={<QrGeneratorPage />} />
//               <Route path="inventory" element={<ModulePlaceholder title="Inventory & BOM" />} />
//               <Route path="staff" element={<ModulePlaceholder title="Staff & Payroll" />} />
//               <Route path="expenses" element={<ModulePlaceholder title="Daily Galla Expenses" />} />
//               <Route path="reports" element={<ModulePlaceholder title="Sales & Reports" />} />
//               <Route path="subscription" element={<ModulePlaceholder title="Plan & Billing" />} />
//             </Route>

//             <Route path="*" element={<Navigate to="/login" replace />} />
//           </Routes>
//         </TenantProvider>
//       </AuthProvider>
//     </BrowserRouter>
//   );
// };

// export default App;


// import React from 'react';
// import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
// import { AlertTriangle } from 'lucide-react';
// import { AuthProvider, useAuth } from '@/context/AuthContext';
// import { TenantProvider, useTenant } from '@/context/TenantContext';
// import { isSupabaseConfigured, supabaseConfigError } from '@/lib/supabase';
// import { AdminLayout } from '@/layouts/AdminLayout';
// import { AuthPage } from '@/pages/auth/AuthPages';
// import { SuperAdminPage } from '@/pages/super-admin/SuperAdminPage';
// import { RestaurantProfilePage } from '@/pages/admin/RestaurantProfilePage';
// import { MenuManagerPage } from '@/pages/admin/MenuManagerPage';
// import { CouponsPage } from '@/pages/admin/CouponsPage';
// import { CustomersCrmPage } from '@/pages/admin/CustomersCrmPage';
// import { QrGeneratorPage } from '@/pages/admin/QrGeneratorPage';
// import { PublicStorefrontPage } from '@/pages/public/PublicStorefrontPage';

// const ProtectedAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
//   const { user, loading } = useAuth();
//   if (loading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Loading H2H Workspace...
//       </div>
//     );
//   }
//   if (!user) {
//     return <Navigate to="/login" replace />;
//   }
//   return <>{children}</>;
// };

// const ProtectedSuperAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
//   const { user, loading, isSuperAdmin } = useAuth();
//   const { platformSettings, loading: tenantLoading } = useTenant();

//   if (loading || tenantLoading) {
//     return (
//       <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
//         Verifying Super Admin Credentials...
//       </div>
//     );
//   }

//   if (!user) {
//     return <Navigate to="/login" replace />;
//   }

//   const configuredEmail = (
//     (platformSettings as { super_admin_email?: string | null } | null)?.super_admin_email ??
//     'admin1@gmail.com'
//   )
//     .trim()
//     .toLowerCase();

//   const isEmailAuthorized =
//     Boolean(user.email) && user.email!.trim().toLowerCase() === configuredEmail;

//   if (!isSuperAdmin && !isEmailAuthorized) {
//     return <Navigate to="/admin/profile" replace />;
//   }

//   return <>{children}</>;
// };

// const ModulePlaceholder: React.FC<{ title: string }> = ({ title }) => (
//   <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-2xs">
//     <h1 className="text-xl font-bold text-slate-900">{title}</h1>
//     <p className="mt-1 text-sm text-slate-500">
//       Queued for upcoming build phase.
//     </p>
//   </div>
// );

// export const App: React.FC = () => {
//   return (
//     <BrowserRouter>
//       {!isSupabaseConfigured && (
//         <div className="border-b border-red-300 bg-red-600 px-4 py-3 text-xs font-semibold text-white">
//           <div className="mx-auto flex max-w-6xl items-center gap-2">
//             <AlertTriangle className="h-4 w-4 shrink-0" />
//             <span>
//               Supabase Configuration Required: {supabaseConfigError} Add{' '}
//               <code className="rounded bg-red-800 px-1 py-0.5">VITE_SUPABASE_URL</code> and{' '}
//               <code className="rounded bg-red-800 px-1 py-0.5">VITE_SUPABASE_ANON_KEY</code> to
//               your <code className="rounded bg-red-800 px-1 py-0.5">.env</code> file.
//             </span>
//           </div>
//         </div>
//       )}

//       <AuthProvider>
//         <TenantProvider>
//           <Routes>
//             <Route path="/" element={<Navigate to="/login" replace />} />
//             <Route path="/login" element={<AuthPage initialMode="login" />} />
//             <Route path="/register" element={<AuthPage initialMode="register" />} />

//             {/* Public Customer Ordering Storefront */}
//             <Route path="/r/:slug" element={<PublicStorefrontPage />} />

//             <Route
//               path="/super-admin"
//               element={
//                 <ProtectedSuperAdminRoute>
//                   <SuperAdminPage />
//                 </ProtectedSuperAdminRoute>
//               }
//             />

//             <Route
//               path="/admin"
//               element={
//                 <ProtectedAdminRoute>
//                   <AdminLayout />
//                 </ProtectedAdminRoute>
//               }
//             >
//               <Route index element={<Navigate to="/admin/profile" replace />} />
//               <Route path="profile" element={<RestaurantProfilePage />} />
//               <Route path="settings" element={<Navigate to="/admin/profile" replace />} />
//               <Route path="menu" element={<MenuManagerPage />} />
//               <Route path="orders" element={<ModulePlaceholder title="Live Orders" />} />
//               <Route path="pos" element={<ModulePlaceholder title="POS Billing" />} />
//               <Route path="kds" element={<ModulePlaceholder title="Kitchen KDS" />} />
//               <Route path="customers" element={<CustomersCrmPage />} />
//               <Route path="offers" element={<CouponsPage />} />
//               <Route path="marketing" element={<Navigate to="/admin/offers" replace />} />
//               <Route path="qr" element={<QrGeneratorPage />} />
//               <Route path="inventory" element={<ModulePlaceholder title="Inventory & BOM" />} />
//               <Route path="staff" element={<ModulePlaceholder title="Staff & Payroll" />} />
//               <Route path="expenses" element={<ModulePlaceholder title="Daily Galla Expenses" />} />
//               <Route path="reports" element={<ModulePlaceholder title="Sales & Reports" />} />
//               <Route path="subscription" element={<ModulePlaceholder title="Plan & Billing" />} />
//             </Route>

//             <Route path="*" element={<Navigate to="/login" replace />} />
//           </Routes>
//         </TenantProvider>
//       </AuthProvider>
//     </BrowserRouter>
//   );
// };

// export default App;