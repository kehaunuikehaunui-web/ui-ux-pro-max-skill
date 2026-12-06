import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { cancelDailyReminder, hasReminderPermission, remindersSupported, scheduleDailyReminder } from '@/services/reminders';
import { useSettings } from '@/stores/settings';

/**
 * Keeps the OS schedule in line with the saved setting (language change,
 * restored backup…). Never prompts: permission is requested from Settings.
 */
export function useReminderSync(): void {
  const { t, i18n } = useTranslation();
  const { enabled, hour, minute } = useSettings((s) => s.reminders);
  useEffect(() => {
    if (!remindersSupported) return;
    void (async () => {
      if (!enabled) return cancelDailyReminder();
      if (!(await hasReminderPermission())) return;
      await scheduleDailyReminder(hour, minute, {
        title: t('notifications.reminderTitle'),
        body: t('notifications.reminderBody'),
        channelName: t('notifications.channelName'),
      });
    })().catch((error) => console.warn('[reminders] could not schedule', error));
  }, [enabled, hour, minute, i18n.language, t]);
}
