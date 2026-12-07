import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { Banner, Button, Card, Chip, ListItem, Screen, SectionHeader, SegmentedControl, Text, ToggleRow } from '@/components/ui';
import { getDb } from '@/db/client';
import { updateLearnerLocal } from '@/db/people';
import { DAILY_GOAL_OPTIONS, type DailyGoalKey } from '@/domain/gamification';
import { confirmAsync, notify } from '@/lib/dialogs';
import { isBackendConfigured } from '@/lib/env';
import { useOnline } from '@/lib/network';
import { invalidateLearning, qk, queryClient } from '@/lib/query';
import { useAppSession } from '@/providers/SessionProvider';
import { flushBeforeSignOut, signOutAndForget } from '@/services/account';
import { userMessage } from '@/services/errors';
import { remindersSupported, requestReminderPermission } from '@/services/reminders';
import { scheduleSync, syncInfo, syncNow } from '@/services/sync';
import { useSession } from '@/stores/session';
import { useSettings, type TextSize, type ThemePreference } from '@/stores/settings';
import { spacing } from '@/theme/tokens';

const REMINDER_TIMES: [number, number][] = [
  [7, 30],
  [12, 30],
  [17, 0],
  [18, 30],
  [20, 0],
  [21, 0],
];

const two = (n: number) => String(n).padStart(2, '0');

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const { isGuest, isChildMode, learner } = useAppSession();
  const userId = useSession((s) => s.userId);
  const email = useSession((s) => s.email);
  const { theme, language, textSize, reminders, haptics, setTheme, setLanguage, setTextSize, setReminders, setHaptics } = useSettings();
  const online = useOnline();
  const sync = useQuery({ queryKey: qk.syncInfo(userId), queryFn: () => syncInfo(userId as string), enabled: !!userId && !isChildMode });
  const [syncing, setSyncing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [reminderError, setReminderError] = useState<string | null>(null);
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const goalKey = (Object.keys(DAILY_GOAL_OPTIONS) as DailyGoalKey[]).find((k) => DAILY_GOAL_OPTIONS[k] === learner?.dailyGoalXp);

  const setDailyGoal = async (key: DailyGoalKey) => {
    if (!learner) return;
    await updateLearnerLocal(getDb(), learner.id, { dailyGoalXp: DAILY_GOAL_OPTIONS[key] });
    await queryClient.invalidateQueries({ queryKey: ['learners'] });
    invalidateLearning(learner.id);
    scheduleSync(1000);
  };

  const toggleReminders = async (enabled: boolean) => {
    setReminderError(null);
    if (enabled && !(await requestReminderPermission())) {
      setReminderError(t('settings.notificationsDenied'));
      return;
    }
    setReminders({ ...reminders, enabled });
  };

  const runSync = async () => {
    setSyncing(true);
    try {
      const result = await syncNow();
      await sync.refetch();
      if (result.status === 'error') notify(userMessage(result.error, t));
      else if (result.status === 'ok') notify(t('settings.syncDone'));
    } finally {
      setSyncing(false);
    }
  };

  const onSignOut = async () => {
    if (!userId) return;
    const ok = await confirmAsync({
      title: t('settings.signOutTitle'),
      message: t('settings.signOutMessage'),
      confirmLabel: t('settings.signOut'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    setSigningOut(true);
    try {
      const pending = await flushBeforeSignOut(userId);
      if (pending > 0) {
        const force = await confirmAsync({
          title: t('settings.signOutTitle'),
          message: t('settings.signOutPending'),
          confirmLabel: t('settings.signOutAnyway'),
          cancelLabel: t('common.cancel'),
          destructive: true,
        });
        if (!force) return;
      }
      await signOutAndForget(userId);
    } catch (error) {
      notify(userMessage(error, t));
    } finally {
      setSigningOut(false);
    }
  };

  const lastSync = sync.data?.lastSync;

  return (
    <Screen>
      <SectionHeader title={t('settings.appearance')} />
      <Card>
        <View style={styles.group}>
          <SegmentedControl<ThemePreference>
            accessibilityLabel={t('settings.appearance')}
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'system', label: t('settings.themeSystem') },
              { value: 'light', label: t('settings.themeLight') },
              { value: 'dark', label: t('settings.themeDark') },
            ]}
          />
          <Text variant="callout">{t('settings.textSize')}</Text>
          <SegmentedControl<TextSize>
            accessibilityLabel={t('settings.textSize')}
            value={textSize}
            onChange={setTextSize}
            options={[
              { value: 'small', label: t('settings.textSmall') },
              { value: 'default', label: t('settings.textNormal') },
              { value: 'large', label: t('settings.textLarge') },
              { value: 'xlarge', label: t('settings.textXLarge') },
            ]}
          />
          <Text variant="callout">{t('settings.language')}</Text>
          <SegmentedControl<'device' | 'fr' | 'en'>
            accessibilityLabel={t('settings.language')}
            value={language ?? 'device'}
            onChange={(v) => setLanguage(v === 'device' ? null : v)}
            options={[
              { value: 'device', label: t('settings.languageDevice') },
              { value: 'fr', label: 'Français' },
              { value: 'en', label: 'English' },
            ]}
          />
          {Platform.OS !== 'web' ? <ToggleRow label={t('settings.haptics')} value={haptics} onValueChange={setHaptics} /> : null}
        </View>
      </Card>

      {!isChildMode ? (
        <>
          <SectionHeader title={t('settings.dailyGoal')} />
          <View style={styles.chips}>
            {(Object.keys(DAILY_GOAL_OPTIONS) as DailyGoalKey[]).map((key) => (
              <Chip key={key} label={t(`dailyGoals.${key}`)} selected={goalKey === key} role="radio" onPress={() => void setDailyGoal(key)} />
            ))}
          </View>

          <SectionHeader title={t('settings.reminders')} />
          <Card>
            {remindersSupported ? (
              <View style={styles.group}>
                <ToggleRow label={t('settings.reminders')} description={t('settings.remindersHint')} value={reminders.enabled} onValueChange={(v) => void toggleReminders(v)} testID="settings-reminders" />
                {reminderError ? <Banner tone="warning" message={reminderError} /> : null}
                {reminders.enabled ? (
                  <>
                    <Text variant="callout">{t('settings.reminderTime')}</Text>
                    <View style={styles.chips}>
                      {REMINDER_TIMES.map(([h, m]) => (
                        <Chip
                          key={`${h}:${m}`}
                          label={`${two(h)}:${two(m)}`}
                          role="radio"
                          selected={reminders.hour === h && reminders.minute === m}
                          onPress={() => setReminders({ enabled: true, hour: h, minute: m })}
                        />
                      ))}
                    </View>
                  </>
                ) : null}
              </View>
            ) : (
              <Text color="textSecondary">{t('settings.remindersWeb')}</Text>
            )}
          </Card>
        </>
      ) : null}

      {!isGuest && !isChildMode ? (
        <>
          <SectionHeader title={t('settings.sync')} />
          <Card>
            <View style={styles.group}>
              <Text>{lastSync ? t('settings.lastSync', { time: new Date(lastSync).toLocaleString(i18n.language) }) : t('settings.neverSynced')}</Text>
              {sync.data?.pending ? (
                <Text variant="caption" color="textSecondary">
                  {t('settings.pendingChanges', { count: sync.data.pending })}
                </Text>
              ) : null}
              {!online ? <Text color="textSecondary">{t('offline.banner')}</Text> : null}
              <Button label={t('settings.syncNow')} icon="sync" variant="secondary" loading={syncing} disabled={!online} onPress={runSync} />
            </View>
          </Card>

          <Card padding="none">
            <ListItem title={t('settings.memory')} icon="bulb-outline" tone="amber" onPress={() => router.push('/settings/memory')} />
            <ListItem title={t('settings.privacy')} icon="shield-outline" tone="teal" onPress={() => router.push('/settings/privacy')} />
          </Card>
        </>
      ) : null}

      <SectionHeader title={t('settings.localAi')} />
      <Card variant="muted">
        <Text color="textSecondary">{t('settings.localAiText')}</Text>
      </Card>

      {!isChildMode ? (
        <>
          <SectionHeader title={t('settings.account')} />
          {isGuest ? (
            <Card>
              <View style={styles.group}>
                <Text variant="bodyStrong">{t('settings.guestTitle')}</Text>
                <Text color="textSecondary">{t('settings.guestText')}</Text>
                {isBackendConfigured ? <Button label={t('profile.signIn')} icon="person-add-outline" onPress={() => useSettings.getState().setGuestMode(false)} /> : null}
              </View>
            </Card>
          ) : (
            <Card>
              <View style={styles.group}>
                {email ? <Text color="textSecondary">{email}</Text> : null}
                <Button label={t('settings.signOut')} icon="log-out-outline" variant="danger" loading={signingOut} onPress={onSignOut} testID="settings-sign-out" />
              </View>
            </Card>
          )}
        </>
      ) : null}

      <SectionHeader title={t('settings.about')} />
      <Text variant="caption" color="textSecondary">
        {t('common.appName')} · {t('settings.version', { version })}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
