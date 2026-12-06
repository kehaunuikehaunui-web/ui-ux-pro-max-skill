import { createContext, useContext, useMemo, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';

import { TEXT_SCALE, useSettings } from '@/stores/settings';

import { themes, tones, type ColorRoles, type ThemeName, type ToneKey } from './themes';

export type Theme = {
  name: ThemeName;
  dark: boolean;
  colors: ColorRoles;
  /** User text-size preference multiplier (on top of the OS font scale). */
  textScale: number;
  tone: (key: ToneKey) => { fg: string; bg: string };
};

const ThemeContext = createContext<Theme | null>(null);

export function resolveThemeName(preference: 'system' | ThemeName, system: string | null | undefined): ThemeName {
  if (preference === 'light' || preference === 'dark') return preference;
  return system === 'dark' ? 'dark' : 'light';
}

export function AppThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const preference = useSettings((s) => s.theme);
  const textSize = useSettings((s) => s.textSize);

  const value = useMemo<Theme>(() => {
    const name = resolveThemeName(preference, system);
    return {
      name,
      dark: name === 'dark',
      colors: themes[name],
      textScale: TEXT_SCALE[textSize],
      tone: (key) => tones[key][name],
    };
  }, [preference, system, textSize]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside <AppThemeProvider>');
  return theme;
}
