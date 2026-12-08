/**
 * Server-side Supabase API key of the Edge Functions (bypasses RLS: never sent to the app).
 *
 * Supabase injects two kinds of server key into every function:
 *   - SUPABASE_SECRET_KEYS: JSON dictionary of the project's secret keys (`sb_secret_…`), the
 *     default one under "default";
 *   - SUPABASE_SERVICE_ROLE_KEY: the legacy service_role JWT, which stops working once the
 *     legacy API keys are deactivated in the dashboard.
 * The secret key comes first so the functions keep working after that switch; the legacy key
 * stays the fallback where only it is provided.
 */
export function resolveServerKey(env: (name: string) => string | undefined): string | null {
  return defaultSecretKey(env('SUPABASE_SECRET_KEYS')) ?? (env('SUPABASE_SERVICE_ROLE_KEY')?.trim() || null);
}

function defaultSecretKey(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  let keys: unknown;
  try {
    keys = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof keys !== 'object' || keys === null || Array.isArray(keys)) return null;
  const value = (keys as Record<string, unknown>)['default'];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
