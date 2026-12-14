import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const EXPECTED_PROJECT_REF = 'vdozxldvlhxqisuvfvhb';
export const SUPABASE_PROJECT_REF = EXPECTED_PROJECT_REF;

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
export const supabaseAnonKey = rawAnonKey;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseAnonKey.includes('your_supabase_') &&
    supabaseUrl.includes(EXPECTED_PROJECT_REF)
);

export const supabaseConfigError: string | null =
  !supabaseUrl || !supabaseAnonKey
    ? 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in your .env or Vercel Environment Variables.'
    : !supabaseUrl.includes(EXPECTED_PROJECT_REF)
      ? 'Supabase URL mismatch: expected project "' + EXPECTED_PROJECT_REF + '", received "' + supabaseUrl + '".'
      : null;

const safeClientUrl = supabaseUrl || 'https://' + EXPECTED_PROJECT_REF + '.supabase.co';
const safeClientKey = supabaseAnonKey || 'missing-anon-key';

export const supabase: SupabaseClient = createClient(safeClientUrl, safeClientKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});
