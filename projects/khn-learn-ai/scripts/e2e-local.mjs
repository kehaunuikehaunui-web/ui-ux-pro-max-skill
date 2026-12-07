/**
 * End-to-end check of the connected flows against a LOCAL Supabase stack:
 * sign-up, onboarding, lesson + quiz synced to Postgres, child profile,
 * parental controls behind the parent PIN, child mode restrictions, AI gateway
 * answer, admin console, sign-out/sign-in restore, data export, account deletion.
 *
 *   npx supabase start && npx supabase functions serve     # second terminal
 *   node scripts/e2e-local.mjs                              # builds, serves, drives Chromium
 *
 * It creates a throwaway account (unique e-mail), promotes it to admin with the
 * service key and deletes it at the end, so it refuses any non-local API URL.
 * Without ANTHROPIC_API_KEY in the functions' environment the AI steps expect
 * the "not configured" message; with a key, run it with E2E_EXPECT_AI=on.
 *
 * Options: --skip-build reuses the last web build. E2E_SHOTS=<dir> saves a
 * screenshot at each key step. E2E_APP_SUPABASE_URL
 * overrides the URL compiled into the app (when functions are not behind the
 * stack's own gateway). Needs `playwright` + Chromium (dev tooling only).
 */
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createClient } from '@supabase/supabase-js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'node_modules', '.cache', 'khn-e2e', 'dist');
const EXPECT_AI = process.env.E2E_EXPECT_AI === 'on';
const PIN = '2580';
const PASSWORD = 'Apprendre2026';
const AI_NOT_CONFIGURED = 'ne sont pas encore activés sur ce serveur';

// ---------------------------------------------------------------- local stack
function localStack() {
  const out = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const env = Object.fromEntries(
    out
      .split('\n')
      .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );
  for (const key of ['API_URL', 'SERVICE_ROLE_KEY']) if (!env[key]) throw new Error(`supabase status: ${key} missing (is the local stack running?)`);
  const host = new URL(env.API_URL).hostname;
  if (!['127.0.0.1', 'localhost'].includes(host)) throw new Error(`refusing to run against a non-local API (${host})`);
  return { apiUrl: env.API_URL, publicKey: env.PUBLISHABLE_KEY || env.ANON_KEY, serviceKey: env.SERVICE_ROLE_KEY };
}

function build(stack) {
  const appUrl = process.env.E2E_APP_SUPABASE_URL || stack.apiUrl;
  if (!['127.0.0.1', 'localhost'].includes(new URL(appUrl).hostname)) throw new Error('E2E_APP_SUPABASE_URL must be local');
  console.log(`Building the web app against ${appUrl}…`);
  execFileSync('npx', ['expo', 'export', '--platform', 'web', '--clear', '--output-dir', DIST], {
    cwd: ROOT,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, CI: '1', EXPO_PUBLIC_SUPABASE_URL: appUrl, EXPO_PUBLIC_SUPABASE_ANON_KEY: stack.publicKey },
  });
}

const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.css': 'text/css' };
function serve(root) {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent((req.url ?? '/').split('?')[0]));
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, 'index.html');
    // SQLite runs in OPFS on the web, which requires cross-origin isolation.
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// ---------------------------------------------------------------- assertions
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✔' : '✘'} ${name}${detail ? ` — ${detail}` : ''}`);
}
async function one(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

// ---------------------------------------------------------------- scenario
async function run(base, db) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('dialog', (d) => void d.accept()); // web confirm()/alert() used by the app
  const id = (testId) => page.locator(`[data-testid="${testId}"]`).first();
  const button = (name) => page.getByRole('button', { name }).first();
  const body = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  const go = async (route) => {
    await page.goto(base + route, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
  };
  const shot = async (name) => {
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, `${name}.png`) });
  };
  const xpTotal = async () => (await body()).match(/([0-9]+) XP au total/)?.[1] ?? null;
  const askAi = async (assistant, question) => {
    await go(`/chat/${assistant}`);
    await page.getByPlaceholder('Écrivez votre question…').fill(question);
    await button('Envoyer').click();
    if (!EXPECT_AI) {
      await page.getByText(AI_NOT_CONFIGURED).first().waitFor({ timeout: 15000 }).catch(() => {});
      return (await body()).includes(AI_NOT_CONFIGURED);
    }
    await page.waitForTimeout(45000);
    const text = await body();
    return !text.includes(AI_NOT_CONFIGURED) && !/Une erreur|réessayer/i.test(text);
  };
  const email = `e2e.${Date.now()}@example.com`;

  try {
    // 1. Sign-up → server-side profile + self learner
    await go('/');
    await id('welcome-sign-up').click();
    await id('sign-up-name').fill('Camille');
    await id('sign-up-email').fill(email);
    await id('sign-up-password').fill(PASSWORD);
    await id('sign-up-birth-year').fill('1988');
    await id('sign-up-terms').click();
    await id('sign-up-submit').click();
    await page.waitForURL('**/onboarding', { timeout: 20000 });
    const user = (await one(db.auth.admin.listUsers({ perPage: 1000 }))).users.find((u) => u.email === email);
    const profile = user ? await one(db.from('profiles').select('display_name, role').eq('id', user.id).single()) : null;
    const self = user ? await one(db.from('learners').select('id').eq('owner_id', user.id).eq('kind', 'self').single()) : null;
    check('Inscription : compte, profil « member » et apprenant créés', profile?.role === 'member' && profile.display_name === 'Camille' && !!self);
    if (!user || !self) throw new Error('sign-up failed, stopping');

    // 2. Onboarding
    // Short pauses: each step must render before the next tap (state updates are batched).
    const step = async (action) => {
      await action();
      await page.waitForTimeout(400);
    };
    await step(() => page.getByText('Moi', { exact: true }).first().click());
    await step(() => button('Continuer').click());
    await step(() => button('Continuer').click());
    await step(() => page.getByText('Préparer un examen').click());
    await step(() => button('Continuer').click());
    await button('C’est parti').click();
    check('Onboarding terminé → accueil', await page.getByText('Bonjour Camille').first().waitFor({ timeout: 15000 }).then(() => true, () => false));

    // 3. Lesson + quiz, pushed by the sync engine
    await page.getByRole('tab', { name: 'Cours' }).click();
    await page.locator('text=Le théorème de Pythagore').last().click();
    await page.getByText(/^Lecture\s:\s[0-9]+\smin/).first().click();
    await page.mouse.wheel(0, 5000);
    await button('J’ai terminé cette leçon').click();
    await page.waitForTimeout(800);
    await page.goBack();
    await button('Faire le quiz').click();
    for (let q = 1; q <= 20; q++) {
      await page.getByText(new RegExp(`^Question ${q} sur [0-9]+$`)).first().waitFor();
      const radios = page.getByRole('radio');
      const boxes = page.getByRole('checkbox');
      if (await radios.count()) await radios.nth(1).click();
      else if (await boxes.count()) await boxes.first().click();
      else await page.getByRole('textbox').first().fill('5');
      await button('Vérifier').click();
      const next = page.getByRole('button', { name: /Question suivante|Voir mes résultats/ }).first();
      const label = await next.innerText();
      await next.click();
      if (label.includes('résultats')) break;
    }
    await page.getByText('Résultats').first().waitFor();
    await page.waitForTimeout(9000); // sync debounce is 4 s
    const progress = await one(db.from('course_progress').select('completed_lessons, best_quiz_percent').eq('learner_id', self.id));
    const attempts = await one(db.from('quiz_attempts').select('percent').eq('learner_id', self.id));
    check('Synchro : leçon terminée + quiz enregistrés dans Postgres', progress[0]?.completed_lessons?.length >= 1 && progress[0]?.best_quiz_percent !== null && attempts.length === 1, `${attempts[0]?.percent ?? '?'} %`);

    // 4. Child profile (server RPC) with protective defaults
    await go('/learners');
    await id('learners-add-child').click();
    await id('child-name').fill('Léo');
    await id('child-birth-year').fill('2016');
    await id('child-submit').click();
    await page.waitForTimeout(2500);
    const child = await one(db.from('learners').select('id').eq('owner_id', user.id).eq('kind', 'child').single());
    const controls = await one(db.from('parental_controls').select('*').eq('learner_id', child.id).single());
    check(
      'Profil enfant : contrôles par défaut protecteurs',
      controls.ai_enabled && !controls.allowed_assistants.includes('creator') && controls.daily_ai_messages === 30 && !controls.course_generation_enabled && !controls.image_upload_enabled,
    );

    // 5. Parent PIN, then parental settings saved server-side
    await page.waitForTimeout(500);
    await id(`learner-parental-${child.id}`).click();
    await id('pin-input').fill(PIN);
    await id('pin-confirm').fill(PIN);
    await id('pin-submit').click();
    await page.waitForURL('**/parental/**');
    const limit10 = page.getByRole('radio', { name: '10', exact: true }).first();
    await limit10.waitFor();
    await shot('parental');
    await limit10.click();
    await id('parental-save').click();
    await page.waitForTimeout(2000);
    const saved = await one(db.from('parental_controls').select('daily_ai_messages').eq('learner_id', child.id).single());
    check('Contrôle parental : code parent créé, limite enregistrée', saved.daily_ai_messages === 10);

    // 6. Child mode restrictions
    await go('/learners');
    await id(`learner-child-${child.id}`).click();
    await page.waitForTimeout(1500);
    check('Mode enfant actif', (await body()).includes('Mode enfant — Léo'));
    await page.getByRole('tab', { name: 'Assistants' }).click();
    await page.waitForTimeout(800);
    await id('assistant-creator').scrollIntoViewIfNeeded();
    await shot('child-assistants');
    check('Mode enfant : AI CREATOR verrouillé', (await id('assistant-creator').innerText()).includes('Non autorisé'));
    await go('/tools/create-course');
    check('Mode enfant : création de cours bloquée', (await body()).includes('désactivée par un parent'));
    check(EXPECT_AI ? 'Mode enfant : réponse IA reçue' : 'Mode enfant : passerelle IA atteinte, « IA non configurée » affiché', await askAi('teacher', 'Pourquoi le ciel est-il bleu ?'));

    // 7. Leaving child mode needs the PIN
    await go('/learners');
    await id(`learner-self-${self.id}`).click();
    await id('pin-input').fill('1111');
    await id('pin-submit').click();
    await page.waitForTimeout(600);
    const wrong = (await body()).includes('Code incorrect');
    await id('pin-input').fill(PIN);
    await id('pin-submit').click();
    await page.waitForTimeout(1500);
    check('Sortie du mode enfant : mauvais code refusé, bon code accepté', wrong && !(await body()).includes('Mode enfant'));

    // 8. Adult AI request
    check(EXPECT_AI ? 'Adulte : réponse IA reçue' : 'Adulte : « IA non configurée » affiché', await askAi('math', 'Comment résoudre 2x + 3 = 11 ?'));

    // 9. Admin console, only for the admin role
    await go('/profile');
    const hiddenForMember = !(await body()).includes('Console d’administration');
    await one(db.from('profiles').update({ role: 'admin' }).eq('id', user.id).select('id'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);
    check('Admin : entrée cachée pour un membre, visible après promotion', hiddenForMember && (await body()).includes('Console d’administration'));
    await go('/admin');
    await shot('admin');
    check('Admin : statistiques affichées', await id('admin-stats').waitFor({ timeout: 10000 }).then(() => true, () => false));
    const toggleCreator = async () => {
      await go('/admin/assistants');
      await id('admin-assistant-creator-enabled').click();
      await id('admin-assistant-creator-save').click();
      await page.waitForTimeout(1500);
      return (await one(db.from('assistants_config').select('enabled').eq('id', 'creator').single())).enabled;
    };
    const off = await toggleCreator();
    const on = await toggleCreator();
    const audit = await one(db.from('admin_audit_log').select('action').eq('actor_id', user.id));
    check('Admin : réglage d’assistant enregistré et journalisé', off === false && on === true && audit.filter((a) => a.action === 'assistant.config').length === 2);

    // 10. Sign-out purges the device; sign-in restores from the server
    await go('/');
    const xpBefore = await xpTotal();
    await go('/settings');
    await id('settings-sign-out').click();
    await page.waitForTimeout(2500);
    const keys = await page.evaluate(() => Object.keys(localStorage));
    check('Déconnexion : retour à l’accueil, session retirée', (await body()).includes('Créer un compte') && !keys.some((k) => k.includes('auth')));
    await id('welcome-sign-in').click();
    await id('sign-in-email').fill(email);
    await id('sign-in-password').fill('Mauvais2026x');
    await id('sign-in-submit').click();
    await page.waitForTimeout(1500);
    const refused = (await body()).includes('E-mail ou mot de passe incorrect');
    await id('sign-in-password').fill(PASSWORD);
    await id('sign-in-submit').click();
    await page.waitForURL(base + '/', { timeout: 20000 });
    await page.waitForTimeout(5000);
    check('Connexion : mauvais mot de passe refusé, données restaurées', refused && xpBefore !== null && (await xpTotal()) === xpBefore, `${xpBefore} XP`);
    await go('/learners');
    await id(`learner-parental-${child.id}`).click();
    await page.waitForTimeout(800);
    check('Code parent effacé à la déconnexion (nouveau code demandé)', (await body()).includes('Créez un code parent'));

    // 11. Data export (RGPD)
    await go('/settings/privacy');
    const [download] = await Promise.all([page.waitForEvent('download'), id('privacy-export').click()]);
    const exported = JSON.parse(readFileSync(await download.path(), 'utf8'));
    check('Export des données : fichier JSON complet', ['profile', 'learners', 'course_progress', 'quiz_attempts', 'parental_controls'].every((k) => k in exported));

    // 12. Account deletion (Edge Function `account`)
    await id('privacy-delete-confirm').fill('SUPPRIMER');
    await id('privacy-delete').click();
    await page.waitForTimeout(5000);
    const gone = (await db.auth.admin.getUserById(user.id)).data?.user == null;
    const leftovers = (await one(db.from('learners').select('id').eq('owner_id', user.id))).length + (await one(db.from('profiles').select('id').eq('id', user.id))).length;
    const anonymised = (await one(db.from('admin_audit_log').select('id').eq('actor_id', user.id))).length === 0;
    check('Suppression du compte : utilisateur et données effacés, audit anonymisé', gone && leftovers === 0 && anonymised && (await body()).includes('Créer un compte'));
  } finally {
    check('Aucune erreur JavaScript dans la page', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
    await browser.close();
  }
}

const stack = localStack();
if (!process.argv.includes('--skip-build') || !existsSync(path.join(DIST, 'index.html'))) build(stack);
const db = createClient(stack.apiUrl, stack.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const server = await serve(DIST);
try {
  await run(`http://127.0.0.1:${server.address().port}`, db);
} catch (error) {
  check('Scénario interrompu', false, error instanceof Error ? error.message : String(error));
} finally {
  server.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} vérifications réussies.`);
process.exit(failed ? 1 : 0);
