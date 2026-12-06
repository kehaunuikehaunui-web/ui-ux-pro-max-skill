import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import type { Database } from '@shared/database.types';

import { env, isBackendConfigured } from './env';
import { encryptedSessionStorage } from './session-storage';

export type AppSupabaseClient = SupabaseClient<Database>;

/**
 * The client exists only when the public Supabase URL/anon key are configured.
 * Without them the app runs in offline/guest mode (starter courses, local
 * progress) and says clearly that accounts and AI are unavailable.
 */
export const supabase: AppSupabaseClient | null = isBackendConfigured
  ? createClient<Database>(env.supabaseUrl as string, env.supabaseAnonKey as string, {
      auth: {
        storage: encryptedSessionStorage,
        storageKey: 'khn-auth',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === 'web',
      },
    })
  : null;

if (supabase && Platform.OS !== 'web') {
  // Refresh tokens only while the app is in the foreground (Supabase RN guidance).
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export function requireSupabase(): AppSupabaseClient {
  if (!supabase) throw new Error('backend_not_configured');
  return supabase;
}
