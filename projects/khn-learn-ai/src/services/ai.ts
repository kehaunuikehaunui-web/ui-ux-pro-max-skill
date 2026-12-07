/**
 * Client of the `ai-gateway` Edge Function. The app never holds a model
 * provider key: every AI call carries the user's Supabase session and is
 * checked server-side (ownership, parental controls, quotas, moderation).
 */
import { fetch as expoFetch } from 'expo/fetch';
import { Platform } from 'react-native';

import type { AiErrorBody, AiErrorCode, AiRequestOf, AiResponseMap, ChatRequest, ChatStreamEvent, JsonAction } from '@shared/contracts';
import i18n, { isAppLanguage } from '@/i18n';
import { env } from '@/lib/env';
import { isOnline } from '@/lib/network';
import { SseParser } from '@/lib/sse';
import { supabase } from '@/lib/supabase';

import { AppError } from './errors';

const FUNCTION_NAME = 'ai-gateway';

/** Largest upload accepted by the gateway (binary size before base64). */
export const MAX_UPLOAD_MB = 5;

const GATEWAY_TO_APP: Record<AiErrorCode, string> = {
  unauthorized: 'session_expired',
  forbidden: 'forbidden',
  invalid_request: 'generic',
  not_found: 'not_found',
  ai_not_configured: 'ai_not_configured',
  ai_disabled: 'ai_disabled_by_parent',
  assistant_not_allowed: 'assistant_not_allowed',
  feature_not_allowed: 'feature_not_allowed',
  rate_limited: 'rate_limited',
  ai_busy: 'ai_busy',
  blocked: 'blocked',
  refused: 'refused',
  invalid_output: 'invalid_output',
  upstream_error: 'ai_unavailable',
  internal: 'generic',
};

export type AiErrorDetails = { gatewayCode: AiErrorCode; status: number; details?: unknown };

/** Maps a gateway error body to an AppError with a stable app code. */
export function toAppError(status: number, body: Partial<AiErrorBody> | null): AppError {
  const gatewayCode = (body?.error ?? 'internal') as AiErrorCode;
  let code = GATEWAY_TO_APP[gatewayCode] ?? 'generic';
  if (status === 413 || body?.message === 'payload_too_large') code = 'file_too_large';
  if (gatewayCode === 'assistant_not_allowed' && body?.message === 'assistant_disabled') code = 'assistant_disabled';
  if (gatewayCode === 'rate_limited' && (body?.details as { scope?: string } | undefined)?.scope === 'child') code = 'rate_limited_child';
  return new AppError(code, body?.message ?? code, { gatewayCode, status, details: body?.details } satisfies AiErrorDetails);
}

/** True when the gateway answered a self-harm signal: screens show help resources instead of an error. */
export function isSupportCase(error: unknown): boolean {
  if (!(error instanceof AppError) || error.code !== 'blocked') return false;
  const details = (error.details as AiErrorDetails | undefined)?.details as { category?: string } | undefined;
  return details?.category === 'self_harm';
}

function currentLocale(): 'fr' | 'en' {
  const lang = i18n.language?.slice(0, 2);
  return isAppLanguage(lang) ? lang : 'fr';
}

async function requestInit(body: unknown, signal?: AbortSignal) {
  if (!supabase || !env.supabaseUrl || !env.supabaseAnonKey) throw new AppError('backend_not_configured');
  if (!(await isOnline())) throw new AppError('offline');
  // getSession() refreshes an expired access token when needed.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AppError('account_required');
  return {
    url: `${env.supabaseUrl}/functions/v1/${FUNCTION_NAME}`,
    init: {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: env.supabaseAnonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ locale: currentLocale(), ...(body as object) }),
      signal,
    },
  };
}

async function errorFromResponse(res: { status: number; text(): Promise<string> }): Promise<AppError> {
  let body: Partial<AiErrorBody> | null = null;
  try {
    body = JSON.parse(await res.text()) as Partial<AiErrorBody>;
  } catch {
    body = null;
  }
  return toAppError(res.status, body);
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || /abort/i.test(error.message));
}

/** One JSON action (course agents, tools). */
export async function callAi<A extends JsonAction>(
  body: Omit<AiRequestOf<A>, 'locale'>,
  opts: { signal?: AbortSignal } = {},
): Promise<AiResponseMap[A]> {
  const { url, init } = await requestInit(body, opts.signal);
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new AppError('network');
  }
  if (!res.ok) throw await errorFromResponse(res);
  return (await res.json()) as AiResponseMap[A];
}

/**
 * Chat with an assistant. Events arrive as they are produced (meta, delta…,
 * replace?, done | error). `expo/fetch` exposes a streaming body on Android
 * and iOS; the browser fetch does it on web.
 */
export async function streamChat(
  body: Omit<ChatRequest, 'action' | 'locale'>,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const { url, init } = await requestInit({ action: 'chat', ...body }, signal);
  const fetchImpl = Platform.OS === 'web' ? globalThis.fetch : expoFetch;
  let res: Awaited<ReturnType<typeof expoFetch>> | Response;
  try {
    res = await fetchImpl(url, { ...init, headers: { ...init.headers, Accept: 'text/event-stream' } });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new AppError('network');
  }
  if (!res.ok) throw await errorFromResponse(res);

  const parser = new SseParser<ChatStreamEvent>();
  const reader = res.body?.getReader();
  if (!reader) {
    for (const e of [...parser.push(await res.text()), ...parser.flush()]) onEvent(e);
    return;
  }
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const e of parser.push(decoder.decode(value, { stream: true }))) onEvent(e);
    }
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new AppError('network');
  }
  for (const e of [...parser.push(decoder.decode()), ...parser.flush()]) onEvent(e);
}

/** Reads a picked file as base64 for an attachment (size checked before upload). */
export function base64Size(base64: string): number {
  return Math.floor((base64.length * 3) / 4);
}
