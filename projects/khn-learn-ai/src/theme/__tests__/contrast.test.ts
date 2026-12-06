import { contrastRatio, parseHex } from '../contrast';
import { themes, tones, type ColorRoles, type ThemeName } from '../themes';

/** [foreground, background] role pairs actually used for text (WCAG AA 4.5:1). */
const TEXT_PAIRS: Array<[keyof ColorRoles, keyof ColorRoles]> = [
  ['text', 'background'],
  ['text', 'surface'],
  ['text', 'surfaceMuted'],
  ['text', 'surfaceElevated'],
  ['textSecondary', 'background'],
  ['textSecondary', 'surface'],
  ['textSecondary', 'surfaceMuted'],
  ['textMuted', 'background'],
  ['textMuted', 'surface'],
  ['onPrimary', 'primary'],
  ['onPrimary', 'primaryPressed'],
  ['primaryText', 'surface'],
  ['primaryText', 'background'],
  ['onPrimarySoft', 'primarySoft'],
  ['onAccent', 'accent'],
  ['accentText', 'surface'],
  ['onAccentSoft', 'accentSoft'],
  ['success', 'surface'],
  ['onSuccessSoft', 'successSoft'],
  ['danger', 'surface'],
  ['onDangerSoft', 'dangerSoft'],
  ['warning', 'surface'],
  ['onWarningSoft', 'warningSoft'],
  ['onHero', 'heroStart'],
  ['onHero', 'heroEnd'],
  ['onHeroMuted', 'heroStart'],
  ['onHeroMuted', 'heroEnd'],
];

/** Non-text UI components (input borders, focus, icons): WCAG 1.4.11, 3:1. */
const UI_PAIRS: Array<[keyof ColorRoles, keyof ColorRoles]> = [
  ['borderStrong', 'surface'],
  ['borderStrong', 'background'],
  ['primary', 'surface'],
  ['primary', 'background'],
  ['focusRing', 'surface'],
  ['focusRing', 'background'],
  ['info', 'surface'],
];

const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

describe.each(Object.keys(themes) as ThemeName[])('%s theme', (name) => {
  const c = themes[name];

  it.each(TEXT_PAIRS)('%s on %s ≥ 4.5:1', (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(UI_PAIRS)('%s on %s ≥ 3:1', (fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(3);
  });

  it('tones are readable (fg on bg ≥ 4.5:1)', () => {
    for (const [tone, value] of Object.entries(tones)) {
      const { fg, bg } = value[name];
      const ratio = contrastRatio(fg, bg);
      if (ratio < 4.5) throw new Error(`${name}/${tone}: ${ratio.toFixed(2)}`);
    }
  });

  it('uses #RRGGBB everywhere except translucent roles', () => {
    for (const [role, value] of Object.entries(c)) {
      if (role === 'scrim') continue;
      expect(isHex(value)).toBe(true);
    }
  });
});

describe('contrast helpers', () => {
  it('matches known WCAG values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
    expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  });
  it('rejects unsupported formats', () => {
    expect(() => parseHex('#FFF')).toThrow();
    expect(parseHex('#4f46e5')).toEqual([79, 70, 229]);
  });
});
