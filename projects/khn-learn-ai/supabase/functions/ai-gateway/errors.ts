import type { AiErrorBody, AiErrorCode } from '@shared/contracts.ts';
import { json } from '@shared/http.ts';

const STATUS: Record<AiErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  invalid_request: 400,
  not_found: 404,
  ai_not_configured: 503,
  ai_disabled: 403,
  assistant_not_allowed: 403,
  feature_not_allowed: 403,
  rate_limited: 429,
  ai_busy: 503,
  blocked: 422,
  refused: 422,
  invalid_output: 502,
  upstream_error: 502,
  internal: 500,
};

/** Error that is safe to show to the client (code + short technical message, never secrets). */
export class GatewayError extends Error {
  readonly code: AiErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: AiErrorCode, message: string = code, opts: { status?: number; details?: unknown } = {}) {
    super(message);
    this.name = 'GatewayError';
    this.code = code;
    this.status = opts.status ?? STATUS[code];
    this.details = opts.details;
  }
}

export function toErrorBody(error: unknown): { status: number; body: AiErrorBody } {
  if (error instanceof GatewayError) {
    return {
      status: error.status,
      body: { error: error.code, message: error.message, ...(error.details !== undefined ? { details: error.details } : {}) },
    };
  }
  // Unknown errors are logged server-side only; the client gets a generic message.
  return { status: 500, body: { error: 'internal', message: 'internal_error' } };
}

export function errorResponse(error: unknown, requestId: string): Response {
  const { status, body } = toErrorBody(error);
  if (status >= 500) {
    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error(`[ai-gateway] ${requestId} ${body.error}`, detail);
  }
  return json(body, status, { 'x-request-id': requestId });
}
