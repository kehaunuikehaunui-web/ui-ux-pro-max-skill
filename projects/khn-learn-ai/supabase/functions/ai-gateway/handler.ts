/**
 * HTTP entry of the AI gateway: authentication, size limits, validation,
 * ownership + parental controls + quotas, then dispatch to the action.
 * Dependencies are injected so the whole flow is tested without network.
 */
import { AiRequestSchema } from '@shared/contracts.ts';
import { bearerToken, json, preflight, readBodyText } from '@shared/http.ts';

import { runJsonAction } from './actions.ts';
import { handleChat } from './chat.ts';
import { buildContext, type GatewayDeps } from './context.ts';
import { errorResponse, GatewayError } from './errors.ts';
import { checkAccess, maxBodyBytes, usesModel } from './policy.ts';

const MAX_BODY_BYTES = maxBodyBytes('chat');

export function createHandler(deps: GatewayDeps): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const requestId = crypto.randomUUID();
    if (request.method === 'OPTIONS') return preflight();
    try {
      if (request.method !== 'POST') throw new GatewayError('invalid_request', 'method_not_allowed', { status: 405 });

      const token = bearerToken(request);
      if (!token) throw new GatewayError('unauthorized', 'missing_token');
      const user = await deps.store.getUser(token);
      if (!user) throw new GatewayError('unauthorized', 'invalid_token');

      const raw = await readBodyText(request, MAX_BODY_BYTES);
      if (raw === null) throw new GatewayError('invalid_request', 'payload_too_large', { status: 413 });
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        throw new GatewayError('invalid_request', 'invalid_json');
      }
      const action = typeof body === 'object' && body !== null && 'action' in body ? String((body as { action: unknown }).action) : null;
      if (new TextEncoder().encode(raw).byteLength > maxBodyBytes(action)) {
        throw new GatewayError('invalid_request', 'payload_too_large', { status: 413 });
      }
      const parsed = AiRequestSchema.safeParse(body);
      if (!parsed.success) {
        throw new GatewayError('invalid_request', 'invalid_body', {
          details: parsed.error.issues.slice(0, 6).map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
      }
      const req = parsed.data;

      const { ctx, usage } = await buildContext(deps, user, req, requestId);
      checkAccess({
        req,
        learner: ctx.learner,
        controls: ctx.controls,
        assistant: ctx.assistant,
        usage,
        limits: { ownerDailyRequests: deps.config.ownerDailyRequests, ownerDailyTokens: deps.config.ownerDailyTokens },
      });
      const llm = deps.llm;
      if (usesModel(req) && !llm) throw new GatewayError('ai_not_configured', 'ai_not_configured');
      const ready = { ...deps, llm: llm as NonNullable<typeof llm> };

      if (req.action === 'chat') return await handleChat(req, ctx, ready, request.signal);
      const result = await runJsonAction(req, ctx, ready, request.signal);
      return json(result, 200, { 'x-request-id': requestId });
    } catch (error) {
      return errorResponse(error, requestId);
    }
  };
}
