/**
 * KHN LEARN AI — AI gateway (Supabase Edge Function).
 * The only place where the model provider key is used. Deploy with:
 *   supabase functions deploy ai-gateway
 *   supabase secrets set ANTHROPIC_API_KEY=...
 */
import { loadConfig } from './config.ts';
import { createHandler } from './handler.ts';
import { createAnthropicLlm } from './llm.ts';
import { createSupabaseStore } from './store.ts';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

const config = loadConfig();
if (!config.anthropicApiKey) {
  console.warn('[ai-gateway] ANTHROPIC_API_KEY is not set: AI actions answer 503 ai_not_configured');
}

const handler = createHandler({
  store: createSupabaseStore(config.supabaseUrl, config.serviceRoleKey),
  llm: config.anthropicApiKey ? createAnthropicLlm(config.anthropicApiKey) : null,
  config,
  background: (task) => {
    const guarded = task.catch((error) => console.warn('[ai-gateway] background task failed', error instanceof Error ? error.message : error));
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(guarded);
  },
  now: () => new Date(),
});

Deno.serve(handler);
