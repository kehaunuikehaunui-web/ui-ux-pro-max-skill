/**
 * KHN LEARN AI — design tokens.
 *
 * Source: ui-ux-pro-max design system (education / AI tutor), adapted for an
 * all-ages audience: indigo primary (trust, focus), orange accent (energy,
 * rewards), Plus Jakarta Sans (friendly + professional), 4/8 spacing rhythm.
 * Every text/background pair used by components is contrast-tested in
 * `src/theme/__tests__/contrast.test.ts` (WCAG AA, both themes).
 */

export const palette = {
  indigo50: '#EEF2FF',
  indigo100: '#E0E7FF',
  indigo200: '#C7D2FE',
  indigo300: '#A5B4FC',
  indigo400: '#818CF8',
  indigo500: '#6366F1',
  indigo600: '#4F46E5',
  indigo700: '#4338CA',
  indigo800: '#3730A3',
  indigo900: '#312E81',
  indigo950: '#1E1B4B',
  orange400: '#FB923C',
  orange500: '#F97316',
  orange600: '#EA580C',
  orange700: '#C2410C',
  slate50: '#F8FAFC',
  slate100: '#F1F5F9',
  slate200: '#E2E8F0',
  slate300: '#CBD5E1',
  slate400: '#94A3B8',
  slate500: '#64748B',
  slate600: '#475569',
  slate700: '#334155',
  slate800: '#1E293B',
  slate850: '#172033',
  slate900: '#0F172A',
  slate950: '#0B1120',
  green500: '#22C55E',
  green600: '#16A34A',
  green700: '#15803D',
  red400: '#F87171',
  red500: '#EF4444',
  red600: '#DC2626',
  red700: '#B91C1C',
  amber400: '#FBBF24',
  amber500: '#F59E0B',
  amber700: '#B45309',
  sky400: '#38BDF8',
  sky600: '#0284C7',
  teal500: '#14B8A6',
  teal600: '#0D9488',
  pink500: '#EC4899',
  pink600: '#DB2777',
  violet500: '#8B5CF6',
  violet600: '#7C3AED',
  cyan600: '#0891B2',
  rose600: '#E11D48',
  white: '#FFFFFF',
  black: '#000000',
} as const;

export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
  huge: 64,
} as const;

export const radii = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

export const fontFamily = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

/** Type scale (pt). Body never below 16; captions never below 13. */
export const typeScale = {
  display: { fontSize: 32, lineHeight: 40, fontFamily: fontFamily.extrabold, letterSpacing: -0.5 },
  title1: { fontSize: 26, lineHeight: 34, fontFamily: fontFamily.bold, letterSpacing: -0.3 },
  title2: { fontSize: 21, lineHeight: 28, fontFamily: fontFamily.bold, letterSpacing: -0.2 },
  title3: { fontSize: 18, lineHeight: 25, fontFamily: fontFamily.semibold, letterSpacing: 0 },
  body: { fontSize: 16, lineHeight: 24, fontFamily: fontFamily.regular, letterSpacing: 0 },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontFamily: fontFamily.semibold, letterSpacing: 0 },
  callout: { fontSize: 15, lineHeight: 22, fontFamily: fontFamily.medium, letterSpacing: 0 },
  caption: { fontSize: 13, lineHeight: 18, fontFamily: fontFamily.medium, letterSpacing: 0.1 },
  overline: { fontSize: 12, lineHeight: 16, fontFamily: fontFamily.bold, letterSpacing: 0.8 },
  mono: { fontSize: 14, lineHeight: 21, fontFamily: 'monospace', letterSpacing: 0 },
} as const;

export type TypeVariant = keyof typeof typeScale;

/** Motion tokens (ms). Exit faster than enter; respect reduced motion. */
export const motion = {
  instant: 90,
  fast: 160,
  base: 240,
  slow: 360,
  stagger: 55,
} as const;

export const iconSize = {
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
} as const;

/** Minimum touch target (Android 48dp ≥ iOS 44pt). */
export const touchTarget = 48;

export const layout = {
  maxContentWidth: 760,
  maxReadingWidth: 680,
  tabletBreakpoint: 768,
} as const;
