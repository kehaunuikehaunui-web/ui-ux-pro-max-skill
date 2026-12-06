import { palette } from './tokens';

/**
 * Semantic colour roles. Components never use raw hex values: they read these
 * roles from `useTheme()`. Light and dark values are contrast-tested
 * independently (see __tests__/contrast.test.ts).
 */
export type ColorRoles = {
  background: string;
  surface: string;
  surfaceMuted: string;
  surfaceElevated: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  primary: string;
  onPrimary: string;
  primaryPressed: string;
  primaryText: string;
  primarySoft: string;
  onPrimarySoft: string;
  accent: string;
  onAccent: string;
  accentText: string;
  accentSoft: string;
  onAccentSoft: string;
  success: string;
  successSoft: string;
  onSuccessSoft: string;
  danger: string;
  dangerSoft: string;
  onDangerSoft: string;
  warning: string;
  warningSoft: string;
  onWarningSoft: string;
  info: string;
  focusRing: string;
  scrim: string;
  skeleton: string;
  tabBar: string;
  heroStart: string;
  heroEnd: string;
  onHero: string;
  onHeroMuted: string;
};

export const lightColors: ColorRoles = {
  background: '#F5F6FB',
  surface: palette.white,
  surfaceMuted: '#EEF0F7',
  surfaceElevated: palette.white,
  text: palette.slate900,
  textSecondary: palette.slate600,
  textMuted: '#5B6B82',
  border: palette.slate200,
  borderStrong: '#7C8BA1',
  primary: palette.indigo600,
  onPrimary: palette.white,
  primaryPressed: palette.indigo700,
  primaryText: palette.indigo700,
  primarySoft: palette.indigo50,
  onPrimarySoft: palette.indigo800,
  accent: palette.orange700,
  onAccent: palette.white,
  accentText: palette.orange700,
  accentSoft: '#FFEDD5',
  onAccentSoft: '#9A3412',
  success: palette.green700,
  successSoft: '#DCFCE7',
  onSuccessSoft: '#166534',
  danger: palette.red700,
  dangerSoft: '#FEE2E2',
  onDangerSoft: '#991B1B',
  warning: palette.amber700,
  warningSoft: '#FEF3C7',
  onWarningSoft: '#92400E',
  info: palette.sky600,
  focusRing: palette.indigo500,
  scrim: 'rgba(15, 23, 42, 0.55)',
  skeleton: '#E6E9F2',
  tabBar: palette.white,
  heroStart: palette.indigo700,
  heroEnd: '#6D28D9',
  onHero: palette.white,
  onHeroMuted: '#E0E7FF',
};

export const darkColors: ColorRoles = {
  background: palette.slate950,
  surface: '#151D2E',
  surfaceMuted: palette.slate800,
  surfaceElevated: '#1B2438',
  text: palette.slate100,
  textSecondary: palette.slate300,
  textMuted: palette.slate400,
  border: '#273349',
  borderStrong: palette.slate500,
  // Dark mode uses a light primary fill with dark text (indigo-600 is under 3:1 on dark surfaces).
  primary: palette.indigo400,
  onPrimary: palette.slate950,
  primaryPressed: palette.indigo300,
  primaryText: palette.indigo300,
  primarySoft: '#232A4D',
  onPrimarySoft: palette.indigo200,
  accent: palette.orange700,
  onAccent: palette.white,
  accentText: palette.orange400,
  accentSoft: '#3A2416',
  onAccentSoft: '#FDBA74',
  success: '#4ADE80',
  successSoft: '#12301F',
  onSuccessSoft: '#86EFAC',
  danger: palette.red400,
  dangerSoft: '#3B1418',
  onDangerSoft: '#FCA5A5',
  warning: palette.amber400,
  warningSoft: '#3A2A0B',
  onWarningSoft: '#FCD34D',
  info: palette.sky400,
  focusRing: palette.indigo300,
  scrim: 'rgba(2, 6, 23, 0.72)',
  skeleton: '#1F293D',
  tabBar: '#111827',
  heroStart: '#3730A3',
  heroEnd: '#5B21B6',
  onHero: palette.white,
  onHeroMuted: '#C7D2FE',
};

export type ThemeName = 'light' | 'dark';

export const themes: Record<ThemeName, ColorRoles> = {
  light: lightColors,
  dark: darkColors,
};

/** Accent colours for subjects/assistants: icon tint + soft background per theme. */
export type ToneKey =
  | 'indigo'
  | 'blue'
  | 'rose'
  | 'teal'
  | 'slate'
  | 'orange'
  | 'violet'
  | 'red'
  | 'green'
  | 'amber';

export const tones: Record<ToneKey, Record<ThemeName, { fg: string; bg: string }>> = {
  indigo: { light: { fg: '#4338CA', bg: '#EEF2FF' }, dark: { fg: '#A5B4FC', bg: '#232A4D' } },
  blue: { light: { fg: '#0369A1', bg: '#E0F2FE' }, dark: { fg: '#7DD3FC', bg: '#0C2A3F' } },
  rose: { light: { fg: '#BE123C', bg: '#FFE4E6' }, dark: { fg: '#FDA4AF', bg: '#3B1522' } },
  teal: { light: { fg: '#0F766E', bg: '#CCFBF1' }, dark: { fg: '#5EEAD4', bg: '#0F2E2C' } },
  slate: { light: { fg: '#334155', bg: '#E2E8F0' }, dark: { fg: '#CBD5E1', bg: '#253047' } },
  orange: { light: { fg: '#C2410C', bg: '#FFEDD5' }, dark: { fg: '#FDBA74', bg: '#3A2416' } },
  violet: { light: { fg: '#6D28D9', bg: '#EDE9FE' }, dark: { fg: '#C4B5FD', bg: '#2E1F52' } },
  red: { light: { fg: '#B91C1C', bg: '#FEE2E2' }, dark: { fg: '#FCA5A5', bg: '#3B1418' } },
  green: { light: { fg: '#15803D', bg: '#DCFCE7' }, dark: { fg: '#86EFAC', bg: '#12301F' } },
  amber: { light: { fg: '#B45309', bg: '#FEF3C7' }, dark: { fg: '#FCD34D', bg: '#3A2A0B' } },
};
