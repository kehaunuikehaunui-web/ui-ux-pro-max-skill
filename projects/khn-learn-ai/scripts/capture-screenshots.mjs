/**
 * Regenerates the README overview images (docs/screenshots/overview-{light,dark}.png):
 * four screens of the web build in local mode (home, lesson, quiz correction,
 * assistants), captured at 2x on a 390×844 phone viewport and laid out side by side.
 *
 *   npx expo export --platform web      # builds dist/
 *   node scripts/capture-screenshots.mjs
 *
 * Needs the `playwright` package and its Chromium (dev tooling only, not an app
 * dependency). The web build stores its SQLite database in OPFS, which requires
 * cross-origin isolation: the built-in server sends the COOP/COEP headers.
 * Chromium's PNGs are barely compressed: run them through an optimizer afterwards.
 */
import { createReadStream, existsSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp } from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'docs', 'screenshots');
const FONT = require.resolve('@expo-google-fonts/plus-jakarta-sans/600SemiBold/PlusJakartaSans_600SemiBold.ttf', { paths: [ROOT] });

const THEMES = {
  light: { surround: '#E4E7F1', border: '#D3D8E6', caption: '#475569', shadow: 'rgba(15, 23, 42, 0.10)' },
  dark: { surround: '#05070D', border: '#1E293B', caption: '#CBD5E1', shadow: 'rgba(0, 0, 0, 0.45)' },
};
const SCREENS = [
  ['home', 'Accueil'],
  ['lesson', 'Leçon hors ligne'],
  ['quiz', 'Quiz corrigé'],
  ['assistants', 'Assistants IA'],
];
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.css': 'text/css' };

function serve(root) {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent((req.url ?? '/').split('?')[0]));
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, 'index.html');
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function capture(browser, base, scheme, dir) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: scheme,
    locale: 'fr-FR',
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const tap = (name) => page.getByRole('button', { name, exact: false }).first().click();
  const shot = async (name) => {
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(dir, `${scheme}-${name}.png`) });
  };

  // Local mode onboarding.
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await tap('Continuer sans compte');
  await page.getByRole('textbox').first().fill('Léa');
  await tap('Continuer');
  await tap('Continuer');
  await page.getByText('Préparer un examen').click();
  await tap('Continuer');
  await tap('C’est parti');
  await page.waitForTimeout(2500);

  // First lesson of a bundled course, then mark it done (progress on the home screen).
  await page.getByRole('tab', { name: 'Cours' }).click();
  await page.waitForTimeout(800);
  await page.locator('text=Le théorème de Pythagore').last().click();
  await page.waitForTimeout(800);
  await page.getByText(/^Lecture\s:\s[0-9]+\smin/).first().click();
  await shot('lesson');
  await page.mouse.move(195, 420);
  await page.mouse.wheel(0, 6000);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /J’ai terminé cette leçon/ }).first().click();
  await page.waitForTimeout(800);
  await page.goBack();
  await page.waitForTimeout(800);

  // Quiz: a wrong answer shows the correction.
  await tap('Faire le quiz');
  await page.waitForTimeout(800);
  await page.getByRole('radio').nth(1).click();
  await page.getByRole('button', { name: 'Vérifier' }).first().click();
  await shot('quiz');

  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  await shot('home');
  await page.goto(`${base}/assistants`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  await shot('assistants');

  await ctx.close();
  if (errors.length) throw new Error(`${scheme}: ${errors.join(' | ')}`);
}

async function compose(browser, scheme, dir) {
  const t = THEMES[scheme];
  const figures = SCREENS.map(
    ([name, label]) => `<figure><img src="${scheme}-${name}.png" alt=""><figcaption>${label}</figcaption></figure>`,
  ).join('');
  const file = path.join(dir, `${scheme}.html`);
  writeFileSync(
    file,
    `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: 'Jakarta'; src: url('file://${FONT}'); font-weight: 600; }
html, body { margin: 0; background: ${t.surround}; }
main { display: inline-flex; gap: 28px; padding: 36px 40px 28px; }
figure { margin: 0; display: flex; flex-direction: column; align-items: center; gap: 14px; }
img { width: 292px; height: 632px; display: block; border-radius: 28px; border: 1px solid ${t.border}; box-shadow: 0 10px 30px ${t.shadow}; }
figcaption { font: 600 15px/20px 'Jakarta', sans-serif; color: ${t.caption}; }
</style></head><body><main>${figures}</main></body></html>`,
  );
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`file://${file}`);
  await page.evaluate(() => document.fonts.ready);
  const out = path.join(OUT, `overview-${scheme}.png`);
  await page.locator('main').screenshot({ path: out });
  await ctx.close();
  console.log(`wrote ${path.relative(ROOT, out)}`);
}

if (!existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/ is missing: run `npx expo export --platform web` first.');
  process.exit(1);
}
await mkdir(OUT, { recursive: true });
const dir = await mkdtemp(path.join(os.tmpdir(), 'khn-shots-'));
const server = await serve(DIST);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  for (const scheme of ['light', 'dark']) {
    await capture(browser, base, scheme, dir);
    await compose(browser, scheme, dir);
  }
} finally {
  await browser.close();
  server.close();
}
