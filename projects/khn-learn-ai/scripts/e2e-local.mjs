/**
 * End-to-end check of the connected flows against a LOCAL Supabase stack:
 * sign-up, onboarding, lesson + quiz synced to Postgres, offline progress
 * pushed on reconnection, child profile, parental controls behind the parent
 * PIN, child mode restrictions, AI gateway answer, admin console (assistants,
 * subjects, roles, course publication, reports), server course downloaded and
 * read offline, sign-out/sign-in restore, child daily time limit, data export,
 * password reset through the local mail server, account deletion.
 *
 *   npx supabase start      # database, Auth, API, Edge runtime (serves the functions), Mailpit
 *   npm run e2e:local       # builds, serves, drives Chromium
 *
 * It creates throwaway accounts (unique e-mails) and a draft test course,
 * promotes the main account to admin with the service key and deletes
 * everything at the end, so it refuses any non-local API URL.
 * Without ANTHROPIC_API_KEY in the functions' environment the AI steps expect
 * the "not configured" message; with a key, run it with E2E_EXPECT_AI=on.
 *
 * The build is served at http://127.0.0.1:8082, listed in supabase/config.jsonc
 * as an Auth redirect URL so the password-reset link comes back to it; the
 * e-mail is read from the stack's Mailpit.
 *
 * Options: --skip-build reuses the last web build. E2E_SHOTS=<dir> saves a
 * screenshot at a few key steps. E2E_APP_SUPABASE_URL overrides the URL
 * compiled into the app (when functions are not behind the stack's own
 * gateway). Needs `playwright` + Chromium (dev tooling only).
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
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
const PORT = 8082;
const EXPECT_AI = process.env.E2E_EXPECT_AI === 'on';
const PIN = '2580';
const PASSWORD = 'Apprendre2026';
const NEW_PASSWORD = 'Nouveau2026x';
const AI_NOT_CONFIGURED = 'ne sont pas encore activés sur ce serveur';
const LOCAL_HOSTS = ['127.0.0.1', 'localhost'];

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
  if (!LOCAL_HOSTS.includes(new URL(env.API_URL).hostname)) throw new Error(`refusing to run against a non-local API (${env.API_URL})`);
  return {
    apiUrl: env.API_URL,
    publicKey: env.PUBLISHABLE_KEY || env.ANON_KEY,
    serviceKey: env.SERVICE_ROLE_KEY,
    mailUrl: env.MAILPIT_URL || env.INBUCKET_URL || null,
  };
}

function build(stack) {
  const appUrl = process.env.E2E_APP_SUPABASE_URL || stack.apiUrl;
  if (!LOCAL_HOSTS.includes(new URL(appUrl).hostname)) throw new Error('E2E_APP_SUPABASE_URL must be local');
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
    // As a real host would: hashed bundles are immutable, so screens already opened
    // (each route is a chunk loaded on demand on the web) still load offline.
    res.setHeader('Cache-Control', /^\/(_expo|assets)\//.test(req.url ?? '') ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', (e) => reject(e.code === 'EADDRINUSE' ? new Error(`port ${PORT} is busy: stop what uses it, the reset link comes back to it`) : e));
    server.listen(PORT, '127.0.0.1', () => resolve(server));
  });
}

// ---------------------------------------------------------------- helpers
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
/** First lines of an error (Playwright appends a coloured call log). */
const describe = (error) =>
  (error instanceof Error ? error.message : String(error))
    .replace(/\x1b\[[0-9;]*m/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(' ');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function poll(read, until, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let value = await read();
  while (!until(value) && Date.now() < deadline) {
    await sleep(500);
    value = await read();
  }
  return value;
}

/** Test data the scenario creates; removed at the end whatever happens. */
const created = { users: [], courses: [] };
async function cleanUp(db) {
  for (const courseId of created.courses) {
    await db.from('content_reports').delete().eq('target_id', courseId);
    await db.from('courses').delete().eq('id', courseId);
  }
  for (const userId of created.users) await db.auth.admin.deleteUser(userId).catch(() => undefined);
}

async function seedDraftCourse(db, tag) {
  const courseId = randomUUID();
  const lessonId = randomUUID();
  const title = `Fractions E2E ${tag}`;
  await one(
    db.from('courses').insert({
      id: courseId,
      subject_id: 'maths',
      title,
      summary: 'Cours de test créé par le scénario de bout en bout.',
      level: 'college',
      age_min: 10,
      age_max: 14,
      locale: 'fr',
      duration_minutes: 5,
      source: 'official',
      status: 'draft',
      tags: ['e2e'],
    }).select('id'),
  );
  created.courses.push(courseId);
  await one(
    db.from('lessons').insert({
      id: lessonId,
      course_id: courseId,
      position: 0,
      title: 'Additionner des fractions',
      content: '## Même dénominateur\n\nOn additionne les numérateurs et on garde le dénominateur : 1/5 + 2/5 = 3/5.',
      key_points: ['On garde le dénominateur.'],
      duration_minutes: 5,
    }).select('id'),
  );
  await one(
    db.from('questions').insert({
      id: randomUUID(),
      course_id: courseId,
      lesson_id: lessonId,
      position: 0,
      type: 'single_choice',
      prompt: 'Combien font 1/5 + 2/5 ?',
      choices: ['3/10', '3/5', '2/5', '1/5'],
      answer: { kind: 'single_choice', index: 1 },
      explanation: 'Même dénominateur : on additionne les numérateurs.',
      difficulty: 1,
    }).select('id'),
  );
  return { courseId, title };
}

async function waitForMail(mailUrl, to) {
  const found = await poll(
    async () => {
      const res = await fetch(`${mailUrl}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
      return res.ok ? ((await res.json()).messages ?? []) : [];
    },
    (messages) => messages.length > 0,
    20000,
  );
  if (!found.length) return null;
  const message = await (await fetch(`${mailUrl}/api/v1/message/${found[0].ID}`)).json();
  const href = (message.HTML ?? '').match(/href="([^"]+\/verify\?[^"]+)"/)?.[1] ?? (message.Text ?? '').match(/https?:\/\/\S+\/verify\?\S+/)?.[0];
  return href ? href.replace(/&amp;/g, '&').replace(/\)$/, '') : null;
}

// ---------------------------------------------------------------- scenario
async function run(base, db, stack) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = []; // printed when something fails, for diagnosis
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400));
  });
  // The app uses confirm()/alert() on the web. A dialog still open when the test navigates is closed by the browser.
  page.on('dialog', (d) => d.accept().catch(() => undefined));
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
  const visible = (locator, timeout = 10000) => locator.waitFor({ timeout }).then(() => true, () => false);
  const xpTotal = async () => (await body()).match(/([0-9]+) XP au total/)?.[1] ?? null;
  const askAi = async (assistant, question) => {
    await go(`/chat/${assistant}`);
    await page.getByPlaceholder('Écrivez votre question…').fill(question);
    await button('Envoyer').click();
    if (!EXPECT_AI) return visible(page.getByText(AI_NOT_CONFIGURED).first(), 15000);
    await page.waitForTimeout(45000);
    const text = await body();
    return !text.includes(AI_NOT_CONFIGURED) && !/Une erreur|réessayer/i.test(text);
  };
  const finishLesson = async () => {
    await page.mouse.wheel(0, 5000);
    await button('J’ai terminé cette leçon').click();
    await page.waitForTimeout(800);
  };
  const completedLessons = async (learnerId, courseId) =>
    (await one(db.from('course_progress').select('completed_lessons').eq('learner_id', learnerId).eq('course_id', courseId)))[0]?.completed_lessons?.length ?? 0;
  const audited = async (actorId, action, target) =>
    (await one(db.from('admin_audit_log').select('id').eq('actor_id', actorId).eq('action', action).eq('target', target))).length;

  const tag = Date.now();
  const email = `e2e.${tag}@example.com`;
  const testCourse = await seedDraftCourse(db, tag);
  const peer = (await one(db.auth.admin.createUser({ email: `e2e.peer.${tag}@example.com`, password: `Pair${tag}Aa`, email_confirm: true, user_metadata: { display_name: `Alex ${tag}`, birth_year: '1990' } }))).user;
  created.users.push(peer.id);
  const pythagoras = await one(db.from('courses').select('id').eq('title', 'Le théorème de Pythagore').single());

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
    if (user) created.users.push(user.id);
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
    // The greeting depends on the time of day (Bonjour / Bonsoir).
    check('Onboarding terminé → accueil', await visible(page.getByText(/^Bon(jour|soir) Camille$/).first(), 15000));

    // 3. Lesson + quiz, pushed by the sync engine
    await page.getByRole('tab', { name: 'Cours' }).click();
    await page.locator('text=Le théorème de Pythagore').last().click();
    await page.getByText(/^Lecture\s:\s[0-9]+\smin/).first().click();
    await finishLesson();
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

    // 4. Progress made offline is kept, then pushed as soon as the network is back
    await go(`/course/${pythagoras.id}`);
    await ctx.setOffline(true);
    await id('lesson-item-1').click();
    await finishLesson();
    await page.waitForTimeout(6000);
    const whileOffline = await completedLessons(self.id, pythagoras.id);
    await ctx.setOffline(false);
    const afterReconnect = await poll(() => completedLessons(self.id, pythagoras.id), (n) => n >= 2, 15000);
    check('Hors ligne : leçon gardée sur l’appareil, envoyée au retour du réseau', whileOffline === 1 && afterReconnect === 2, `${whileOffline} → ${afterReconnect} leçons côté serveur`);

    // 5. Child profile (server RPC) with protective defaults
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

    // 6. Parent PIN, then parental settings saved server-side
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

    // 7. Child mode restrictions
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

    // 8. Leaving child mode needs the PIN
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

    // 9. Adult AI request
    check(EXPECT_AI ? 'Adulte : réponse IA reçue' : 'Adulte : « IA non configurée » affiché', await askAi('math', 'Comment résoudre 2x + 3 = 11 ?'));

    // 10. Admin console, only for the admin role
    await go('/profile');
    const hiddenForMember = !(await body()).includes('Console d’administration');
    await one(db.from('profiles').update({ role: 'admin' }).eq('id', user.id).select('id'));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);
    check('Admin : entrée cachée pour un membre, visible après promotion', hiddenForMember && (await body()).includes('Console d’administration'));
    await go('/admin');
    await shot('admin');
    check('Admin : statistiques affichées', await visible(id('admin-stats')));

    const toggleCreator = async () => {
      await go('/admin/assistants');
      await id('admin-assistant-creator-enabled').click();
      await id('admin-assistant-creator-save').click();
      await page.waitForTimeout(1500);
      return (await one(db.from('assistants_config').select('enabled').eq('id', 'creator').single())).enabled;
    };
    const off = await toggleCreator();
    const on = await toggleCreator();
    check('Admin : réglage d’assistant enregistré et journalisé', off === false && on === true && (await audited(user.id, 'assistant.config', 'creator')) === 2);

    const renameSubject = async (name) => {
      await go('/admin/subjects');
      await id('admin-subject-langues').getByRole('textbox').first().fill(name);
      await id('admin-subject-langues-save').click();
      await page.waitForTimeout(1500);
      return (await one(db.from('subjects').select('name_fr').eq('id', 'langues').single())).name_fr;
    };
    const renamed = await renameSubject('Langues vivantes');
    const restored = await renameSubject('Langues');
    check('Admin : matière renommée puis rétablie, modifications journalisées', renamed === 'Langues vivantes' && restored === 'Langues' && (await audited(user.id, 'subject.update', 'langues')) === 2);

    await go('/admin/users');
    await id('admin-users-search').fill(`Alex ${tag}`);
    await id(`admin-user-${peer.id}`).click();
    await page.getByRole('radio', { name: 'Modérateur', exact: true }).first().click();
    const peerRole = await poll(async () => (await one(db.from('profiles').select('role').eq('id', peer.id).single())).role, (r) => r === 'moderator');
    check('Admin : rôle d’un autre compte changé, journalisé', peerRole === 'moderator' && (await audited(user.id, 'user.role', peer.id)) === 1);

    await go('/admin/courses');
    await id(`admin-course-${testCourse.courseId}-published`).click();
    const status = await poll(async () => (await one(db.from('courses').select('status').eq('id', testCourse.courseId).single())).status, (s) => s === 'published');
    check('Admin : cours publié, journalisé', status === 'published' && (await audited(user.id, 'course.status', testCourse.courseId)) === 1);

    // 11. A server course downloaded, then read without network
    await go(`/course/${testCourse.courseId}`);
    await button('Télécharger pour le hors ligne').click();
    await page.waitForTimeout(2000);
    await page.reload({ waitUntil: 'networkidle' }); // nothing left in memory: content must come from SQLite
    await page.waitForTimeout(1500);
    await ctx.setOffline(true);
    await id('lesson-item-0').click();
    const readOffline = await visible(page.getByText('Même dénominateur').first());
    await shot('offline-lesson');
    await ctx.setOffline(false);
    check('Cours du serveur téléchargé puis lu hors ligne', readOffline);

    // 12. Content report, handled in the admin console
    await go(`/course/${testCourse.courseId}`);
    await button('Signaler un problème').click();
    await id('report-reason-incorrect').click();
    await id('report-details').fill('Signalement créé par le test de bout en bout.');
    await id('report-submit').click();
    await id('report-submit').waitFor({ state: 'detached', timeout: 10000 }).catch(() => undefined); // alert accepted, screen closed
    const report = (await poll(() => one(db.from('content_reports').select('id, status').eq('target_id', testCourse.courseId)), (rows) => rows.length > 0))[0];
    await go('/admin/reports');
    if (report) await id(`admin-report-${report.id}-resolve`).click();
    const reportStatus = report ? await poll(async () => (await one(db.from('content_reports').select('status').eq('id', report.id).single())).status, (s) => s === 'reviewed') : null;
    check('Signalement envoyé, traité dans la console, journalisé', report?.status === 'open' && reportStatus === 'reviewed' && (await audited(user.id, 'report.status', report.id)) === 1);

    // 13. Sign-out purges the device; sign-in restores from the server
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

    // 14. Daily time limit of the child profile (time fast-forwarded in the page)
    await id('pin-input').fill(PIN);
    await id('pin-confirm').fill(PIN);
    await id('pin-submit').click();
    await page.waitForURL('**/parental/**');
    const limit15 = page.getByRole('radio', { name: '15 min', exact: true }).first();
    await limit15.waitFor();
    await limit15.click();
    await id('parental-save').click();
    const minutes = await poll(async () => (await one(db.from('parental_controls').select('daily_minutes_limit').eq('learner_id', child.id).single())).daily_minutes_limit, (m) => m === 15);
    await go('/learners');
    await id(`learner-child-${child.id}`).click();
    await page.waitForTimeout(1500);
    await page.clock.install();
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    const before = (await body()).includes('C’est fini pour aujourd’hui');
    await page.clock.fastForward('16:00');
    const timeUp = await visible(page.getByText('C’est fini pour aujourd’hui !').first(), 15000);
    await shot('time-limit');
    await id('pinpad-input').fill(PIN);
    await id('pinpad-submit').click();
    await page.waitForTimeout(1500);
    const lifted = !(await body()).includes('C’est fini pour aujourd’hui') && !(await body()).includes('Mode enfant');
    check('Limite de temps enfant : écran de fin après 15 min, levé par le code parent', minutes === 15 && !before && timeUp && lifted);

    // 15. Data export (RGPD)
    await go('/settings/privacy');
    const [download] = await Promise.all([page.waitForEvent('download'), id('privacy-export').click()]);
    const exported = JSON.parse(readFileSync(await download.path(), 'utf8'));
    check('Export des données : fichier JSON complet', ['profile', 'learners', 'course_progress', 'quiz_attempts', 'parental_controls'].every((k) => k in exported));

    // 16. Forgotten password: e-mail caught by the local mail server, link opened, new password
    await go('/settings');
    await id('settings-sign-out').click();
    await page.waitForTimeout(2000);
    await id('welcome-sign-in').click();
    await button('Mot de passe oublié ?').click();
    await id('forgot-email').fill(email);
    await id('forgot-submit').click();
    await page.waitForTimeout(1500);
    const sentText = await body();
    const sent = sentText.includes('un e-mail vient d’être envoyé');
    const link = stack.mailUrl && sent ? await waitForMail(stack.mailUrl, email) : null;
    let password = PASSWORD;
    if (link) {
      await page.goto(link, { waitUntil: 'networkidle' });
      await page.waitForURL('**/reset-password**', { timeout: 15000 });
      await id('reset-password').fill(NEW_PASSWORD);
      await id('reset-submit').click();
      if (await visible(id('reset-continue'))) {
        const fresh = createClient(stack.apiUrl, stack.publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
        if (!(await fresh.auth.signInWithPassword({ email, password: NEW_PASSWORD })).error) password = NEW_PASSWORD;
        await id('reset-continue').click();
        await page.waitForTimeout(2000);
      }
    }
    check(
      'Mot de passe oublié : e-mail reçu, lien ouvert, nouveau mot de passe accepté',
      password === NEW_PASSWORD,
      sentText.includes('Trop de demandes d’e-mail') ? 'limite d’envoi d’e-mails atteinte' : !sent ? 'demande non envoyée' : link ? '' : 'e-mail introuvable',
    );

    // 17. Account deletion (Edge Function `account`)
    await go('/');
    if (await visible(id('welcome-sign-in'), 3000)) {
      // The reset did not go through: sign in again to reach the deletion screen.
      await id('welcome-sign-in').click();
      await id('sign-in-email').fill(email);
      await id('sign-in-password').fill(password);
      await id('sign-in-submit').click();
      await page.waitForURL(base + '/', { timeout: 20000 });
    }
    await go('/settings/privacy');
    await id('privacy-delete-confirm').fill('SUPPRIMER');
    await id('privacy-delete').click();
    await page.waitForTimeout(5000);
    const gone = (await db.auth.admin.getUserById(user.id)).data?.user == null;
    const leftovers = (await one(db.from('learners').select('id').eq('owner_id', user.id))).length + (await one(db.from('profiles').select('id').eq('id', user.id))).length;
    const anonymised = (await one(db.from('admin_audit_log').select('id').eq('actor_id', user.id))).length === 0;
    check('Suppression du compte : utilisateur et données effacés, audit anonymisé', gone && leftovers === 0 && anonymised && (await body()).includes('Créer un compte'));
  } catch (error) {
    check('Scénario interrompu', false, describe(error));
  } finally {
    check('Aucune erreur JavaScript dans la page', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
    if (results.some((r) => !r.ok) && consoleErrors.length) console.log(`\nDernières erreurs de la console :\n  ${consoleErrors.slice(-8).join('\n  ')}`);
    await browser.close();
  }
}

const stack = localStack();
if (!process.argv.includes('--skip-build') || !existsSync(path.join(DIST, 'index.html'))) build(stack);
const db = createClient(stack.apiUrl, stack.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const server = await serve(DIST);
try {
  await run(`http://127.0.0.1:${PORT}`, db, stack);
} catch (error) {
  check('Scénario interrompu', false, describe(error));
} finally {
  server.close();
  await cleanUp(db);
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} vérifications réussies.`);
process.exit(failed ? 1 : 0);
