import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { OrganizationMember, OrgRole } from '@/types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  memberships: OrganizationMember[];
  isSuperAdmin: boolean;
  primaryRole: OrgRole | null;
  loading: boolean;
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signUpRestaurantOwner: (params: {
    email: string;
    password: string;
    brandName: string;
    outletName: string;
    phone?: string;
    city?: string;
  }) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshMemberships: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const suffix = Math.random().toString(36).substring(2, 6);
  return `${base || 'restaurant'}-${suffix}`;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<OrganizationMember[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const loadMemberships = async (userId: string) => {
    const { data, error } = await supabase
      .from('organization_members')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    if (!error && data) {
      setMemberships(data as OrganizationMember[]);
    } else {
      setMemberships([]);
    }
  };

  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!isMounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        await loadMemberships(data.session.user.id);
      }
      if (isMounted) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        loadMemberships(nextSession.user.id);
      } else {
        setMemberships([]);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const refreshMemberships = async () => {
    if (user?.id) {
      await loadMemberships(user.id);
    }
  };

  const signInWithPassword = async (
    email: string,
    password: string
  ): Promise<{ error: string | null }> => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return { error: error.message };
    }
    return { error: null };
  };

  const signUpRestaurantOwner = async (params: {
    email: string;
    password: string;
    brandName: string;
    outletName: string;
    phone?: string;
    city?: string;
  }): Promise<{ error: string | null }> => {
    const { data: authData, error: signUpError } = await supabase.auth.signUp({
      email: params.email.trim(),
      password: params.password,
    });

    if (signUpError) {
      return { error: signUpError.message };
    }

    const createdUser = authData.user;
    if (!createdUser) {
      return {
        error:
          'Account created. Please check your email inbox to confirm your address before signing in.',
      };
    }

    // Create Organization (defaults to Micro Free plan)
    const brandSlug = slugify(params.brandName);
    const { data: orgData, error: orgError } = await supabase
      .from('organizations')
      .insert({
        owner_id: createdUser.id,
        brand_name: params.brandName.trim(),
        slug: brandSlug,
        plan_code: 'micro',
        subscription_status: 'active',
      })
      .select('*')
      .single();

    if (orgError || !orgData) {
      return { error: orgError?.message ?? 'Failed to initialize restaurant brand.' };
    }

    // Create Primary Outlet (trigger auto-creates outlet_settings)
    const outletSlug = slugify(params.outletName || params.brandName);
    const { data: outletData, error: outletError } = await supabase
      .from('outlets')
      .insert({
        organization_id: orgData.id,
        name: (params.outletName || params.brandName).trim(),
        slug: outletSlug,
        email: params.email.trim(),
        phone: params.phone?.trim() || null,
        city: params.city?.trim() || null,
      })
      .select('*')
      .single();

    if (outletError || !outletData) {
      return { error: outletError?.message ?? 'Failed to initialize primary outlet.' };
    }

    // Attach HQ Owner RBAC membership
    const { error: memberError } = await supabase.from('organization_members').insert({
      organization_id: orgData.id,
      outlet_id: outletData.id,
      user_id: createdUser.id,
      role: 'hq_owner',
      permissions: { all: true },
    });

    if (memberError) {
      return { error: memberError.message };
    }

    await loadMemberships(createdUser.id);
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setMemberships([]);
  };

  const isSuperAdmin = memberships.some((m) => m.role === 'super_admin');
  const primaryRole: OrgRole | null = isSuperAdmin
    ? 'super_admin'
    : (memberships[0]?.role ?? null);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        memberships,
        isSuperAdmin,
        primaryRole,
        loading,
        signInWithPassword,
        signUpRestaurantOwner,
        signOut,
        refreshMemberships,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}