import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldAlert,
  ArrowRight,
  Lock,
  Mail,
  AlertCircle,
  Store,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useTenant } from '@/context/TenantContext';
import { SUPABASE_PROJECT_REF, supabase } from '@/lib/supabase';

export const SuperAdminLoginPage: React.FC = () => {
  const { user, loading, isSuperAdmin, signInWithPassword, signOut } = useAuth();
  const { platformSettings, loading: tenantLoading } = useTenant();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const configuredEmail = (
    (platformSettings as { super_admin_email?: string | null } | null)?.super_admin_email ??
    'admin1@gmail.com'
  )
    .trim()
    .toLowerCase();

  useEffect(() => {
    if (loading || tenantLoading || !user) return;

    const userEmail = (user.email ?? '').trim().toLowerCase();
    const authorized = isSuperAdmin || userEmail === configuredEmail;

    if (authorized) {
      navigate('/super-admin', { replace: true });
    }
  }, [user, loading, tenantLoading, isSuperAdmin, configuredEmail, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    const cleanEmail = email.trim().toLowerCase();
    const res = await signInWithPassword(cleanEmail, password);

    if (res.error) {
      setErrorMsg(res.error);
      setSubmitting(false);
      return;
    }

    // Verify Super Admin privileges immediately after sign-in
    const {
      data: { user: signedInUser },
    } = await supabase.auth.getUser();

    if (!signedInUser) {
      setErrorMsg('Authentication failed. Please try again.');
      setSubmitting(false);
      return;
    }

    const { data: memberRows } = await supabase
      .from('organization_members')
      .select('role')
      .eq('user_id', signedInUser.id)
      .eq('role', 'super_admin');

    const hasSuperRole = Boolean(memberRows && memberRows.length > 0);
    const matchesMasterEmail =
      (signedInUser.email ?? '').trim().toLowerCase() === configuredEmail;

    if (!hasSuperRole && !matchesMasterEmail) {
      await signOut();
      setErrorMsg(
        'Access Denied: This login is restricted to Platform Super Admins. Restaurant owners should use the Restaurant Admin Login.'
      );
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    navigate('/super-admin', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-950 text-white">
      {/* Top Security Bar */}
      <header className="border-b border-slate-800 bg-slate-900/80 px-4 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-600 text-white shadow-md">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight">
                MenuOrbit <span className="text-orange-500">Super Admin</span>
              </div>
              <div className="text-[11px] text-slate-400">
                Platform Governance &amp; SaaS Revenue Console
              </div>
            </div>
          </div>

          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <Store className="h-3.5 w-3.5 text-orange-400" />
            Restaurant Owner Login
          </Link>
        </div>
      </header>

      {/* Center Login Card */}
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-7 shadow-2xl sm:p-8">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-orange-400">
            <Lock className="h-3 w-3" />
            Restricted Master Access
          </div>

          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white">
            Super Admin Sign In
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Authenticate with your master platform credentials to manage tenants, Razorpay billing, and plan limits.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300">
                Super Admin Email *
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin1@gmail.com"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3.5 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300">
                Master Password *
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3.5 text-sm text-white placeholder-slate-500 focus:border-orange-500 focus:outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-950/60 px-3.5 py-2.5 text-xs font-medium text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-3 text-sm font-bold text-white shadow-md transition hover:bg-orange-700 disabled:opacity-60"
            >
              {submitting ? 'Verifying Master Access...' : 'Enter Super Admin Console'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </main>

      <footer className="border-t border-slate-900 py-4 text-center text-[11px] text-slate-500">
        MenuOrbit Control Plane • Node {SUPABASE_PROJECT_REF}
      </footer>
    </div>
  );
};