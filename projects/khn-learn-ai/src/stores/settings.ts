import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { AppLanguage } from '@/i18n';
import { kvStateStorage } from '@/lib/kv';

export type ThemePreference = 'system' | 'light' | 'dark';
export type TextSize = 'small' | 'default' | 'large' | 'xlarge';

export const TEXT_SCALE: Record<TextSize, number> = {
  small: 0.92,
  default: 1,
  large: 1.15,
  xlarge: 1.3,
};

export type ReminderSettings = { enabled: boolean; hour: number; minute: number };

type SettingsState = {
  theme: ThemePreference;
  /** null = follow the device language (falls back to French). */
  language: AppLanguage | null;
  textSize: TextSize;
  reminders: ReminderSettings;
  haptics: boolean;
  /** Guest mode: local-only learner, no account, AI unavailable. */
  guestMode: boolean;
  setTheme: (theme: ThemePreference) => void;
  setLanguage: (language: AppLanguage | null) => void;
  setTextSize: (size: TextSize) => void;
  setReminders: (reminders: ReminderSettings) => void;
  setHaptics: (enabled: boolean) => void;
  setGuestMode: (enabled: boolean) => void;
};

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'system',
      language: null,
      textSize: 'default',
      reminders: { enabled: false, hour: 18, minute: 30 },
      haptics: true,
      guestMode: false,
      setTheme: (theme) => set({ theme }),
      setLanguage: (language) => set({ language }),
      setTextSize: (textSize) => set({ textSize }),
      setReminders: (reminders) => set({ reminders }),
      setHaptics: (haptics) => set({ haptics }),
      setGuestMode: (guestMode) => set({ guestMode }),
    }),
    {
      name: 'khn.settings.v1',
      storage: createJSONStorage(() => kvStateStorage),
      partialize: ({ theme, language, textSize, reminders, haptics, guestMode }) => ({
        theme,
        language,
        textSize,
        reminders,
        haptics,
        guestMode,
      }),
    },
  ),
);
