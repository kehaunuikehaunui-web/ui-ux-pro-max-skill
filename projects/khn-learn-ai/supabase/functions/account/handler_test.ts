import assert from 'node:assert/strict';

import { createAccountHandler } from './handler.ts';

function setup() {
  const deleted: string[] = [];
  const handler = createAccountHandler({
    getUser: (token) => Promise.resolve(token === 'good' ? { id: 'user-1' } : null),
    deleteUser: (id) => {
      deleted.push(id);
      return Promise.resolve();
    },
  });
  const req = (body: unknown, token: string | null = 'good') =>
    new Request('http://localhost/account', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  return { handler, deleted, req };
}

Deno.test('account deletion only deletes the authenticated caller', async () => {
  const { handler, deleted, req } = setup();
  assert.equal((await handler(req({ action: 'delete' }, null))).status, 401);
  assert.equal((await handler(req({ action: 'delete' }, 'bad'))).status, 401);
  assert.equal((await handler(req({ action: 'delete', userId: 'someone-else' }))).status, 200);
  assert.deepEqual(deleted, ['user-1']);
  assert.equal((await handler(req({ action: 'wipe' }))).status, 400);
  assert.equal((await handler(new Request('http://localhost/account', { method: 'GET' }))).status, 405);
});
