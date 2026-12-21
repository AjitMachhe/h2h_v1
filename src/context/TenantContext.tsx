import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { usePlanFeatures, type PlanEvaluation } from '@/hooks/usePlanFeatures';
import type {
  Organization,
  Outlet,
  OutletSettings,
  PlatformSettings,
  SubscriptionPlan,
} from '@/types/database';

interface TenantContextValue {
  organizations: Organization[];
  activeOrg: Organization | null;
  outlets: Outlet[];
  activeOutlet: Outlet | null;
  activeOutletSettings: OutletSettings | null;
  plans: SubscriptionPlan[];
  activePlan: SubscriptionPlan | null;
  platformSettings: PlatformSettings | null;
  planEvaluation: PlanEvaluation;
  loading: boolean;
  selectOrganization: (orgId: string) => void;
  selectOutlet: (outletId: string) => void;
  refreshTenantData: () => Promise<void>;
}

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

const STORAGE_ORG_KEY = 'h2h_active_org_id';
const STORAGE_OUTLET_KEY = 'h2h_active_outlet_id';

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, memberships, isSuperAdmin } = useAuth();

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_ORG_KEY)
  );
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [activeOutletId, setActiveOutletId] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_OUTLET_KEY)
  );
  const [activeOutletSettings, setActiveOutletSettings] = useState<OutletSettings | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const loadGlobalMetadata = useCallback(async () => {
    try {
      const [plansRes, platformRes] = await Promise.all([
        supabase
          .from('subscription_plans')
          .select('*')
          .eq('is_active', true)
          .order('monthly_price_inr', { ascending: true, nullsFirst: false }),
        supabase.from('platform_settings').select('*').limit(1).maybeSingle(),
      ]);

      if (!plansRes.error && plansRes.data) {
        setPlans(plansRes.data as SubscriptionPlan[]);
      }
      if (!platformRes.error && platformRes.data) {
        setPlatformSettings(platformRes.data as PlatformSettings);
      }
    } catch (err) {
      console.error('loadGlobalMetadata failed:', err);
    }
  }, []);

  const loadUserTenants = useCallback(async () => {
    if (!user) {
      setOrganizations([]);
      setOutlets([]);
      setActiveOutletSettings(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      let orgQuery = supabase
        .from('organizations')
        .select('*')
        .order('created_at', { ascending: true });

      if (!isSuperAdmin) {
        const memberOrgIds = Array.from(new Set(memberships.map((m) => m.organization_id)));
        if (memberOrgIds.length > 0) {
          orgQuery = orgQuery.or(
            `owner_id.eq.${user.id},id.in.(${memberOrgIds.join(',')})`
          );
        } else {
          orgQuery = orgQuery.eq('owner_id', user.id);
        }
      }

      const { data: orgRows, error: orgError } = await orgQuery;
      if (orgError) console.error('loadUserTenants orgs error:', orgError);
      const loadedOrgs = (!orgError && orgRows ? orgRows : []) as Organization[];
      setOrganizations(loadedOrgs);

      if (loadedOrgs.length === 0) {
        setActiveOrgId(null);
        setOutlets([]);
        setActiveOutletId(null);
        setActiveOutletSettings(null);
        return;
      }

      const chosenOrg =
        loadedOrgs.find((o) => o.id === activeOrgId) ?? loadedOrgs[0];
      if (chosenOrg.id !== activeOrgId) {
        setActiveOrgId(chosenOrg.id);
      }
      localStorage.setItem(STORAGE_ORG_KEY, chosenOrg.id);

      const { data: outletRows, error: outletError } = await supabase
        .from('outlets')
        .select('*')
        .eq('organization_id', chosenOrg.id)
        .order('created_at', { ascending: true });

      if (outletError) console.error('loadUserTenants outlets error:', outletError);
      const loadedOutlets = (!outletError && outletRows ? outletRows : []) as Outlet[];
      setOutlets(loadedOutlets);

      if (loadedOutlets.length > 0) {
        const chosenOutlet =
          loadedOutlets.find((out) => out.id === activeOutletId) ?? loadedOutlets[0];
        if (chosenOutlet.id !== activeOutletId) {
          setActiveOutletId(chosenOutlet.id);
        }
        localStorage.setItem(STORAGE_OUTLET_KEY, chosenOutlet.id);

        const { data: settingsRow } = await supabase
          .from('outlet_settings')
          .select('*')
          .eq('outlet_id', chosenOutlet.id)
          .maybeSingle();

        setActiveOutletSettings((settingsRow as OutletSettings) ?? null);
      } else {
        setActiveOutletId(null);
        setActiveOutletSettings(null);
      }
    } catch (err) {
      console.error('loadUserTenants failed:', err);
    } finally {
      setLoading(false);
    }
  }, [user, memberships, isSuperAdmin, activeOrgId, activeOutletId]);

  useEffect(() => {
    loadGlobalMetadata();
  }, [loadGlobalMetadata]);

  useEffect(() => {
    const handleFocus = () => {
      loadGlobalMetadata();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [loadGlobalMetadata]);

  useEffect(() => {
    loadUserTenants();
  }, [loadUserTenants]);

  const selectOrganization = (orgId: string) => {
    setActiveOrgId(orgId);
    localStorage.setItem(STORAGE_ORG_KEY, orgId);
    setActiveOutletId(null);
    localStorage.removeItem(STORAGE_OUTLET_KEY);
  };

  const selectOutlet = (outletId: string) => {
    setActiveOutletId(outletId);
    localStorage.setItem(STORAGE_OUTLET_KEY, outletId);
  };

  const activeOrg = organizations.find((o) => o.id === activeOrgId) ?? null;
  const activeOutlet = outlets.find((o) => o.id === activeOutletId) ?? null;
  const activePlan =
    plans.find((p) => p.code === (activeOrg?.plan_code ?? 'micro')) ?? null;

  const planEvaluation = usePlanFeatures(
    activeOrg,
    activePlan,
    platformSettings?.grace_period_days ?? 3
  );

  return (
    <TenantContext.Provider
      value={{
        organizations,
        activeOrg,
        outlets,
        activeOutlet,
        activeOutletSettings,
        plans,
        activePlan,
        platformSettings,
        planEvaluation,
        loading,
        selectOrganization,
        selectOutlet,
        refreshTenantData: async () => {
          await Promise.all([loadGlobalMetadata(), loadUserTenants()]);
        },
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export function useTenant(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenant must be used inside <TenantProvider>');
  }
  return ctx;
}