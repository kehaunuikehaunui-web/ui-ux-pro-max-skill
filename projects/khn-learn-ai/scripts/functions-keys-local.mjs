#!/usr/bin/env node
/**
 * Server keys of the Edge Functions, checked against the local Supabase stack.
 *
 * Runs `ai-gateway` and `account` with plain Deno (the local edge runtime always
 * injects the legacy keys) under four setups:
 *   - secret key only: SUPABASE_SECRET_KEYS, as hosted projects provide it, with
 *     no legacy key (what happens once the legacy keys are disabled);
 *   - legacy key only: SUPABASE_SERVICE_ROLE_KEY;
 *   - control: an invalid secret key, with which both functions must fail;
 *   - no key: both functions must refuse to start.
 * With a working key and a fresh account: the gateway authenticates the caller,
 * reads the profile, learner, controls and quotas, and stops at
 * 503 ai_not_configured (no ANTHROPIC_API_KEY is given, so no model call); an
 * unknown token gets 401; `account` deletes the account and its learner follows.
 *
 * Prerequisite: `npx supabase start` (the edge runtime may be excluded). Refuses
 * a non-local API. Usage: npm run functions:keys:local
 */
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createClient } from '@supabase/supabase-js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DENO = path.join(ROOT, 'node_modules', '.bin', 'deno');
const FUNCTION_URL = 'http://127.0.0.1:8000'; // Deno.serve default port
const LOCAL_HOSTS = ['127.0.0.1', 'localhost'];
const SERVER_VARS = ['SUPABASE_URL', 'SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY', 'ANTHROPIC_API_KEY', 'AI_SIGNING_SECRET'];
const NO_KEY_ERROR = 'SUPABASE_SECRET_KEYS (or SUPABASE_SERVICE_ROLE_KEY) are not available';

const results = [];
const created = [];

function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
}

function localStack() {
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const env = Object.fromEntries(
    out
      .split('\n')
      .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );
  for (const key of ['API_URL', 'SERVICE_ROLE_KEY', 'SECRET_KEY']) {
    if (!env[key]) throw new Error(`supabase status: ${key} missing (is the local stack running?)`);
  }
  if (!LOCAL_HOSTS.includes(new URL(env.API_URL).hostname)) throw new Error(`refusing to run against a non-local API (${env.API_URL})`);
  return { apiUrl: env.API_URL, publicKey: env.PUBLISHABLE_KEY || env.ANON_KEY, legacyKey: env.SERVICE_ROLE_KEY, secretKey: env.SECRET_KEY };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const exited = (child) => child.exitCode !== null || child.signalCode !== null;

/** Starts a function with exactly `vars` as its server environment (nothing inherited from this shell). */
function spawnFunction(name, vars) {
  const env = { ...process.env, NO_COLOR: '1' };
  for (const key of SERVER_VARS) delete env[key];
  Object.assign(env, vars);
  const child = spawn(
    DENO,
    ['run', '--config', 'supabase/functions/deno.json', '--allow-net', '--allow-env', '--allow-read', `supabase/functions/${name}/index.ts`],
    { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  return { child, output: () => output };
}

function stop(child) {
  return new Promise((resolve) => {
    if (exited(child)) return resolve();
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
  });
}

async function listening() {
  try {
    return (await fetch(FUNCTION_URL, { method: 'OPTIONS' })).status === 204;
  } catch {
    return false;
  }
}

async function startFunction(name, vars) {
  if (await listening()) throw new Error(`${FUNCTION_URL} is already in use`);
  const run = spawnFunction(name, vars);
  for (const deadline = Date.now() + 60_000; Date.now() < deadline; await wait(250)) {
    if (exited(run.child)) throw new Error(`${name} exited: ${run.output()}`);
    if (await listening()) return run;
  }
  await stop(run.child);
  throw new Error(`${name} did not start: ${run.output()}`);
}

/** Starts a function that must refuse to start; resolves with its output once it has exited. */
async function failedStart(name, vars) {
  const run = spawnFunction(name, vars);
  for (const deadline = Date.now() + 60_000; Date.now() < deadline && !exited(run.child); ) await wait(250);
  const stillRunning = !exited(run.child);
  await stop(run.child);
  return { stillRunning, exitCode: run.child.exitCode, output: run.output() };
}

async function post(token, body) {
  const res = await fetch(FUNCTION_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Not JSON: reported through the status only.
  }
  return { status: res.status, code: json?.error ?? null, json };
}

async function newAccount(stack, admin, label) {
  const tag = `${Date.now().toString(36)}${label}`;
  const email = `keys.${tag}@example.com`;
  const password = `Cles${tag}Aa1`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: `Keys ${label}`, birth_year: '1990' },
  });
  if (error) throw error;
  created.push(data.user.id);
  const app = createClient(stack.apiUrl, stack.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const signIn = await app.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const learner = await admin.from('learners').select('id').eq('owner_id', data.user.id).eq('kind', 'self').single();
  if (learner.error) throw learner.error;
  return { userId: data.user.id, token: signIn.data.session.access_token, learnerId: learner.data.id };
}

async function accountState(admin, userId) {
  const user = await admin.auth.admin.getUserById(userId);
  const learners = await admin.from('learners').select('id').eq('owner_id', userId);
  if (learners.error) throw learners.error;
  return { userExists: Boolean(user.data?.user), learners: learners.data.length };
}

async function runSetup(stack, admin, label, vars, working) {
  const account = await newAccount(stack, admin, label);
  const chatBody = { action: 'chat', learnerId: account.learnerId, assistantId: 'teacher', message: 'Bonjour' };

  const gateway = await startFunction('ai-gateway', { SUPABASE_URL: stack.apiUrl, ...vars });
  try {
    const chat = await post(account.token, chatBody);
    if (working) {
      check(`[${label}] ai-gateway : appelant authentifié, données lues, arrêt à 503 ai_not_configured`, chat.status === 503 && chat.code === 'ai_not_configured', `${chat.status} ${chat.code}`);
      const unknown = await post('not-a-valid-token', chatBody);
      check(`[${label}] ai-gateway : jeton inconnu refusé`, unknown.status === 401 && unknown.code === 'unauthorized', `${unknown.status} ${unknown.code}`);
    } else {
      check(`[${label}] ai-gateway : la demande échoue`, chat.status >= 400 && chat.status !== 503, `${chat.status} ${chat.code}`);
    }
  } finally {
    await stop(gateway.child);
  }

  const accountFn = await startFunction('account', { SUPABASE_URL: stack.apiUrl, ...vars });
  try {
    const before = await accountState(admin, account.userId);
    const res = await post(account.token, { action: 'delete' });
    const after = await accountState(admin, account.userId);
    if (working) {
      check(`[${label}] account : suppression acceptée`, res.status === 200 && res.json?.deleted === true, `${res.status}`);
      check(`[${label}] account : compte et profil d'apprenant supprimés`, before.userExists && before.learners === 1 && !after.userExists && after.learners === 0, `apprenants ${before.learners} → ${after.learners}`);
    } else {
      check(`[${label}] account : suppression refusée, compte intact`, res.status >= 400 && after.userExists && after.learners === 1, `${res.status} ${res.code}`);
    }
  } finally {
    await stop(accountFn.child);
  }
}

async function main() {
  const stack = localStack();
  const admin = createClient(stack.apiUrl, stack.legacyKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const secretKeys = (key) => JSON.stringify({ default: key });
  try {
    await runSetup(stack, admin, 'secret', { SUPABASE_SECRET_KEYS: secretKeys(stack.secretKey) }, true);
    await runSetup(stack, admin, 'legacy', { SUPABASE_SERVICE_ROLE_KEY: stack.legacyKey }, true);
    await runSetup(stack, admin, 'control', { SUPABASE_SECRET_KEYS: secretKeys('sb_secret_invalid_key_for_this_check') }, false);
    for (const name of ['ai-gateway', 'account']) {
      const run = await failedStart(name, { SUPABASE_URL: stack.apiUrl });
      check(`[sans clé] ${name} : refuse de démarrer`, !run.stillRunning && run.output.includes(NO_KEY_ERROR), `code ${run.exitCode}`);
    }
  } finally {
    for (const userId of created) await admin.auth.admin.deleteUser(userId).catch(() => undefined);
  }
  const passed = results.filter(Boolean).length;
  console.log(`\n${passed}/${results.length} vérifications réussies`);
  process.exitCode = passed === results.length ? 0 : 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
