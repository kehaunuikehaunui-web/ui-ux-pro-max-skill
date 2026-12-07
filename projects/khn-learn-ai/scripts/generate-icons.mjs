/**
 * Generates every app image (store icon, Android adaptive layers, splash,
 * favicon, notification icon) from one vector mark: an open book with an
 * AI spark. Rendered with Playwright's Chromium so the output is identical
 * on every machine:
 *
 *   node scripts/generate-icons.mjs
 *
 * Needs the `playwright` package and its Chromium (dev tooling only, not an
 * app dependency): `npx playwright install chromium` if it is missing.
 * Chromium's PNGs are barely compressed: run them through an optimizer
 * afterwards (for example Pillow's `optimize=True`, oxipng or pngcrush).
 */
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// CommonJS resolution so a globally installed Playwright (NODE_PATH) works too.
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'images');

// Brand colours (src/theme/tokens.ts): indigo 500 -> 700, orange 300 -> 500, indigo 100, indigo 900.
const C = {
  bgFrom: '#6366F1',
  bgTo: '#4338CA',
  sparkFrom: '#FDBA74',
  sparkTo: '#F97316',
  page: '#FFFFFF',
  pageShade: '#E0E7FF',
  cover: '#312E81',
};

/** Four-point star with concave sides. */
function spark(cx, cy, r) {
  const k = r * 0.16;
  return `M ${cx} ${cy - r} Q ${cx + k} ${cy - k} ${cx + r} ${cy} Q ${cx + k} ${cy + k} ${cx} ${cy + r} Q ${cx - k} ${cy + k} ${cx - r} ${cy} Q ${cx - k} ${cy - k} ${cx} ${cy - r} Z`;
}

const LEFT_PAGE = 'M 500 524 C 430 474 330 459 236 474 L 236 764 C 330 749 430 764 500 809 Z';
const RIGHT_PAGE = 'M 524 524 C 594 474 694 459 788 474 L 788 764 C 694 749 594 764 524 809 Z';
const COVER = 'M 512 566 C 420 512 318 502 214 516 L 214 796 C 318 784 420 796 512 846 C 604 796 706 784 810 796 L 810 516 C 706 502 604 512 512 566 Z';
const BIG_SPARK = spark(512, 330, 122);
const SMALL_SPARK = spark(684, 232, 46);
// Visual centre of the mark: sparks top 186 -> cover bottom 846 (pages bottom 809 without the cover).
const MARK_CENTER_Y = 516;
const MONO_CENTER_Y = 498;

/** The mark, in a 1024 space, scaled about its centre and placed at the canvas centre. */
function mark({ scale = 1, mono = null }) {
  const pageL = mono ?? 'url(#pageL)';
  const pageR = mono ?? 'url(#pageR)';
  const sparkFill = mono ?? 'url(#spark)';
  return `
    <g transform="translate(512 512) scale(${scale}) translate(-512 ${-(mono ? MONO_CENTER_Y : MARK_CENTER_Y)})">
      ${mono ? '' : `<path d="${COVER}" fill="${C.cover}" fill-opacity="0.55"/>`}
      <path d="${LEFT_PAGE}" fill="${pageL}"/>
      <path d="${RIGHT_PAGE}" fill="${pageR}"/>
      <path d="${BIG_SPARK}" fill="${sparkFill}"/>
      <path d="${SMALL_SPARK}" fill="${sparkFill}"/>
    </g>`;
}

const DEFS = `
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${C.bgFrom}"/><stop offset="1" stop-color="${C.bgTo}"/>
    </linearGradient>
    <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.sparkFrom}"/><stop offset="1" stop-color="${C.sparkTo}"/>
    </linearGradient>
    <linearGradient id="pageL" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${C.page}"/><stop offset="1" stop-color="${C.pageShade}"/>
    </linearGradient>
    <linearGradient id="pageR" x1="1" y1="0" x2="0" y2="0">
      <stop offset="0" stop-color="${C.page}"/><stop offset="1" stop-color="${C.pageShade}"/>
    </linearGradient>
    <clipPath id="tile"><rect width="1024" height="1024" rx="232"/></clipPath>
  </defs>`;

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="100%" height="100%">${DEFS}${body}</svg>`;

const IMAGES = [
  // iOS / store icon: full bleed and opaque (the OS applies its own mask).
  { file: 'icon.png', size: 1024, opaque: true, body: `<rect width="1024" height="1024" fill="url(#bg)"/>${mark({ scale: 1 })}` },
  // Android adaptive icon: the background colour comes from app.config.ts; keep the mark inside the 66dp safe circle.
  { file: 'android-icon-foreground.png', size: 1024, body: mark({ scale: 0.78 }) },
  { file: 'android-icon-monochrome.png', size: 1024, body: mark({ scale: 0.78, mono: '#FFFFFF' }) },
  // Splash and favicon: the rounded tile, readable on light and dark backgrounds.
  { file: 'splash-icon.png', size: 512, body: `<g clip-path="url(#tile)"><rect width="1024" height="1024" fill="url(#bg)"/>${mark({ scale: 1 })}</g>` },
  { file: 'favicon.png', size: 48, body: `<g clip-path="url(#tile)"><rect width="1024" height="1024" fill="url(#bg)"/>${mark({ scale: 1.08 })}</g>` },
  // In-app brand mark (welcome screen), shown at 40pt: 192 px covers @3x and up.
  { file: 'brand-mark.png', size: 192, body: mark({ scale: 1.4 }) },
  // Android status bar: white silhouette on transparent, Android only uses the alpha channel.
  { file: 'notification-icon.png', size: 96, body: mark({ scale: 1.4, mono: '#FFFFFF' }) },
];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const image of IMAGES) {
    const page = await browser.newPage({ viewport: { width: image.size, height: image.size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">${svg(image.body)}</body></html>`,
    );
    await page.screenshot({ path: path.join(OUT, image.file), omitBackground: !image.opaque, clip: { x: 0, y: 0, width: image.size, height: image.size } });
    await page.close();
    console.log(`${image.file} ${image.size}x${image.size}`);
  }
} finally {
  await browser.close();
}
