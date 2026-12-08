import assert from 'node:assert/strict';

import { resolveServerKey } from './keys.ts';

const envOf = (values: Record<string, string>) => (name: string) => values[name];

Deno.test('the default secret key comes before the legacy service_role key', () => {
  const env = envOf({
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_new', other: 'sb_secret_other' }),
    SUPABASE_SERVICE_ROLE_KEY: 'legacy-jwt',
  });
  assert.equal(resolveServerKey(env), 'sb_secret_new');
});

Deno.test('the legacy key is used when no secret key is provided', () => {
  assert.equal(resolveServerKey(envOf({ SUPABASE_SERVICE_ROLE_KEY: ' legacy-jwt ' })), 'legacy-jwt');
});

Deno.test('an unusable SUPABASE_SECRET_KEYS falls back to the legacy key', () => {
  for (const raw of ['', '   ', 'not json', '[]', '"sb_secret_x"', 'null', '{}', '{"default":""}', '{"default":42}', '{"other":"sb_secret_x"}']) {
    assert.equal(resolveServerKey(envOf({ SUPABASE_SECRET_KEYS: raw, SUPABASE_SERVICE_ROLE_KEY: 'legacy-jwt' })), 'legacy-jwt', raw);
  }
});

Deno.test('no key at all gives null', () => {
  assert.equal(resolveServerKey(envOf({})), null);
  assert.equal(resolveServerKey(envOf({ SUPABASE_SECRET_KEYS: 'not json', SUPABASE_SERVICE_ROLE_KEY: '  ' })), null);
});

Deno.test('the secret key is trimmed', () => {
  assert.equal(resolveServerKey(envOf({ SUPABASE_SECRET_KEYS: '{"default":"  sb_secret_new \\n"}' })), 'sb_secret_new');
});
