import assert from 'node:assert/strict';

import { loadConfig } from '../config.ts';

const NAMES = ['SUPABASE_URL', 'SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY', 'AI_SIGNING_SECRET'] as const;
type Name = (typeof NAMES)[number];

/** Runs `run` with exactly these variables set (the others unset), then restores the environment. */
function withEnv(values: Partial<Record<Name, string>>, run: () => void): void {
  const saved = NAMES.map((name) => [name, Deno.env.get(name)] as const);
  const apply = (name: Name, value: string | undefined) =>
    value === undefined ? Deno.env.delete(name) : Deno.env.set(name, value);
  try {
    for (const name of NAMES) apply(name, values[name]);
    run();
  } finally {
    for (const [name, value] of saved) apply(name, value);
  }
}

const LOCAL_URL = 'http://127.0.0.1:54321';
const SECRET_KEYS = JSON.stringify({ default: 'sb_secret_new' });

Deno.test('config: the secret key is preferred and signs review tokens by default', () => {
  withEnv({ SUPABASE_URL: LOCAL_URL, SUPABASE_SECRET_KEYS: SECRET_KEYS, SUPABASE_SERVICE_ROLE_KEY: 'legacy-jwt' }, () => {
    const config = loadConfig();
    assert.equal(config.supabaseUrl, LOCAL_URL);
    assert.equal(config.serverKey, 'sb_secret_new');
    assert.equal(config.signingSecret, 'sb_secret_new');
  });
});

Deno.test('config: the legacy service_role key still works on its own', () => {
  withEnv({ SUPABASE_URL: LOCAL_URL, SUPABASE_SERVICE_ROLE_KEY: 'legacy-jwt' }, () => {
    const config = loadConfig();
    assert.equal(config.serverKey, 'legacy-jwt');
    assert.equal(config.signingSecret, 'legacy-jwt');
  });
});

Deno.test('config: AI_SIGNING_SECRET replaces the server key for review tokens', () => {
  withEnv({ SUPABASE_URL: LOCAL_URL, SUPABASE_SECRET_KEYS: SECRET_KEYS, AI_SIGNING_SECRET: ' dedicated ' }, () => {
    const config = loadConfig();
    assert.equal(config.serverKey, 'sb_secret_new');
    assert.equal(config.signingSecret, 'dedicated');
  });
});

Deno.test('config: refuses to start without the URL or a server key', () => {
  withEnv({ SUPABASE_URL: LOCAL_URL }, () => assert.throws(() => loadConfig(), /SUPABASE_SECRET_KEYS/));
  withEnv({ SUPABASE_URL: LOCAL_URL, SUPABASE_SECRET_KEYS: '{"default":""}' }, () => assert.throws(() => loadConfig()));
  withEnv({ SUPABASE_SECRET_KEYS: SECRET_KEYS }, () => assert.throws(() => loadConfig(), /SUPABASE_URL/));
});
