/**
 * Server-side configuration. Secrets only exist here (Edge Function secrets),
 * never in the app bundle:
 *   supabase secrets set ANTHROPIC_API_KEY=...
 * SUPABASE_URL and the server key (SUPABASE_SECRET_KEYS, or the legacy
 * SUPABASE_SERVICE_ROLE_KEY) are injected by the platform.
 */
import { resolveServerKey } from '@shared/keys.ts';

export type GatewayConfig = {
  supabaseUrl: string;
  /** Secret key (or legacy service_role key): bypasses RLS, server side only. */
  serverKey: string;
  anthropicApiKey: string | null;
  /** HMAC secret for review tokens (falls back to the server key). */
  signingSecret: string;
  /** Max AI requests per account (all profiles) over a rolling 24 h window. */
  ownerDailyRequests: number;
  /** Max tokens (input + output) per account over a rolling 24 h window. */
  ownerDailyTokens: number;
  /** Model used for moderation and memory extraction. */
  utilityModel: string;
};

function intEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = Deno.env.get(name);
  const value = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function loadConfig(): GatewayConfig {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serverKey = resolveServerKey((name) => Deno.env.get(name));
  if (!supabaseUrl || !serverKey) {
    throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEYS (or SUPABASE_SERVICE_ROLE_KEY) are not available to the function');
  }
  return {
    supabaseUrl,
    serverKey,
    anthropicApiKey: Deno.env.get('ANTHROPIC_API_KEY')?.trim() || null,
    signingSecret: Deno.env.get('AI_SIGNING_SECRET')?.trim() || serverKey,
    ownerDailyRequests: intEnv('AI_OWNER_DAILY_REQUESTS', 200, 1, 100_000),
    ownerDailyTokens: intEnv('AI_OWNER_DAILY_TOKENS', 2_000_000, 10_000, 1_000_000_000),
    utilityModel: Deno.env.get('AI_UTILITY_MODEL')?.trim() || 'claude-haiku-5-5',
  };
}
