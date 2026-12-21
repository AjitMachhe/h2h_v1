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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<OrganizationMember[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const loadMemberships = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('organization_members')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });

      if (!error && data) {
        setMemberships(data as OrganizationMember[]);
      } else {
        if (error) console.error('loadMemberships error:', error);
        setMemberships([]);
      }
    } catch (err) {
      console.error('loadMemberships exception:', err);
      setMemberships([]);
    }
  };

  useEffect(() => {
    let isMounted = true;

    const initAuth = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!isMounted) return;
        if (error) {
          console.error('Auth getSession error:', error);
          setSession(null);
          setUser(null);
          setMemberships([]);
          return;
        }
        setSession(data.session);
        setUser(data.session?.user ?? null);
        if (data.session?.user) {
          await loadMemberships(data.session.user.id);
        } else {
          setMemberships([]);
        }
      } catch (err) {
        console.error('Auth initialization failed:', err);
        if (isMounted) {
          setSession(null);
          setUser(null);
          setMemberships([]);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    initAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        await loadMemberships(nextSession.user.id);
      } else {
        setMemberships([]);
      }
      if (isMounted) setLoading(false);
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
        error: 'Unable to create auth user. Please try again.',
      };
    }

    // Call atomic SECURITY DEFINER RPC so onboarding succeeds even if email confirmation is enabled
    const { error: rpcError } = await supabase.rpc('register_restaurant_owner', {
      p_user_id: createdUser.id,
      p_email: params.email.trim(),
      p_brand_name: params.brandName.trim(),
      p_outlet_name: (params.outletName || params.brandName).trim(),
      p_phone: params.phone?.trim() || null,
      p_city: params.city?.trim() || null,
    });

    if (rpcError) {
      return { error: rpcError.message };
    }

    if (!authData.session) {
      return {
        error:
          'Account & restaurant created! Please check your email to confirm your address (or disable "Confirm email" in Supabase Auth settings) and then sign in.',
      };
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