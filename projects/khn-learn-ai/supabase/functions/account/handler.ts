/**
 * `account` function: actions on the caller's own account that need the
 * service role. Only `delete` exists: it removes the auth user, and every
 * row of the account follows through ON DELETE CASCADE (profiles → learners →
 * progress, conversations, usage, memory, private courses...).
 */
import { z } from 'zod';
import { bearerToken, json, preflight } from '@shared/http.ts';

export type AccountDeps = {
  getUser(token: string): Promise<{ id: string } | null>;
  deleteUser(userId: string): Promise<void>;
};

const BodySchema = z.object({ action: z.literal('delete') });

export function createAccountHandler(deps: AccountDeps): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method === 'OPTIONS') return preflight();
    if (request.method !== 'POST') return json({ error: 'invalid_request', message: 'method_not_allowed' }, 405);
    const token = bearerToken(request);
    if (!token) return json({ error: 'unauthorized', message: 'missing_token' }, 401);
    try {
      const user = await deps.getUser(token);
      if (!user) return json({ error: 'unauthorized', message: 'invalid_token' }, 401);
      let body: unknown;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return json({ error: 'invalid_request', message: 'invalid_json' }, 400);
      }
      if (!BodySchema.safeParse(body).success) return json({ error: 'invalid_request', message: 'invalid_body' }, 400);
      await deps.deleteUser(user.id);
      return json({ deleted: true });
    } catch (error) {
      console.error('[account] failed', error instanceof Error ? error.message : error);
      return json({ error: 'internal', message: 'internal_error' }, 500);
    }
  };
}
