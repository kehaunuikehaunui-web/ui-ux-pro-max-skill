import assert from 'node:assert/strict';

import { supportsDisabledThinking } from '../llm.ts';

Deno.test('thinking can be disabled only where the model accepts it', () => {
  assert.equal(supportsDisabledThinking('claude-haiku-5-5'), true);
  assert.equal(supportsDisabledThinking('claude-haiku-5'), true);
  assert.equal(supportsDisabledThinking('claude-opus-5-5'), false);
  assert.equal(supportsDisabledThinking('claude-sonnet-5-5'), false);
  assert.equal(supportsDisabledThinking('claude-haiku-4-5'), false);
});
