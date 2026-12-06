/**
 * Public runtime configuration. EXPO_PUBLIC_* values are inlined at build time
 * and readable by anyone holding the app: only public identifiers belong here
 * (Supabase URL + anon key, protected by RLS). Secrets live server-side only.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || null;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() || null;

export const env = {
  supabaseUrl: url,
  supabaseAnonKey: anonKey,
} as const;

export const isBackendConfigured = Boolean(url && anonKey);
