import assert from 'node:assert/strict';

import { signReview, verifyReview } from '../signing.ts';

const payload = { outline: { title: 'A' }, review: { approved: true } };

Deno.test('review tokens: valid only for the same content, learner and period', async () => {
  const now = Date.UTC(2026, 11, 7);
  const token = await signReview('secret', 'learner-1', payload, now);
  assert.equal(await verifyReview('secret', 'learner-1', payload, token, now + 1000), true);
  assert.equal(await verifyReview('secret', 'learner-1', { ...payload, outline: { title: 'B' } }, token, now), false);
  assert.equal(await verifyReview('secret', 'learner-2', payload, token, now), false);
  assert.equal(await verifyReview('other-secret', 'learner-1', payload, token, now), false);
  assert.equal(await verifyReview('secret', 'learner-1', payload, token, now + 3 * 60 * 60 * 1000), false);
  assert.equal(await verifyReview('secret', 'learner-1', payload, 'garbage', now), false);
  const [expires] = token.split('.');
  assert.equal(await verifyReview('secret', 'learner-1', payload, `${Number(expires) + 99999}.${token.split('.')[1]}`, now), false);
});
