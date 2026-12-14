import { createClient } from '@supabase/supabase-js';

const EXPECTED_PROJECT_REF = 'vdozxldvlhxqisuvfvhb';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

// Normalize URL in case /rest/v1/ was accidentally appended
const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    '[H2H Config Error] Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env'
  );
}

if (!supabaseUrl.includes(EXPECTED_PROJECT_REF)) {
  throw new Error(
    `[H2H Config Error] Supabase URL mismatch. Expected project "${EXPECTED_PROJECT_REF}", got "${supabaseUrl}".`
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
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

export const SUPABASE_PROJECT_REF = EXPECTED_PROJECT_REF;