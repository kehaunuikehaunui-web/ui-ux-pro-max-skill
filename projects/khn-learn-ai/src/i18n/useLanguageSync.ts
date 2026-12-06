import { getLocales } from 'expo-localization';
import { useEffect } from 'react';

import { useSettings } from '@/stores/settings';

import { DEFAULT_LANGUAGE, isAppLanguage, setLanguage, type AppLanguage } from './index';

export function deviceLanguage(): AppLanguage {
  const code = getLocales()[0]?.languageCode ?? null;
  return isAppLanguage(code) ? code : DEFAULT_LANGUAGE;
}

export function resolveLanguage(preference: AppLanguage | null): AppLanguage {
  return preference ?? deviceLanguage();
}

/** Applies the language chosen in the settings (or the device language). */
export function useLanguageSync(): AppLanguage {
  const preference = useSettings((s) => s.language);
  const language = resolveLanguage(preference);
  useEffect(() => {
    void setLanguage(language);
  }, [language]);
  return language;
}
