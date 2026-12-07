import * as Notifications from 'expo-notifications';
// Named import: eslint-plugin-import cannot follow this enum through the namespace re-export.
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

/** Daily study reminder: a local notification, no server and no push token involved. */
const CHANNEL_ID = 'reminders';
const REMINDER_ID = 'khn-daily-reminder';

export const remindersSupported = Platform.OS !== 'web';

export type ReminderTexts = { title: string; body: string; channelName: string };

export async function requestReminderPermission(): Promise<boolean> {
  if (!remindersSupported) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function hasReminderPermission(): Promise<boolean> {
  if (!remindersSupported) return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

export async function scheduleDailyReminder(hour: number, minute: number, texts: ReminderTexts): Promise<void> {
  if (!remindersSupported) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: texts.channelName, importance: AndroidImportance.DEFAULT });
  }
  await cancelDailyReminder();
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: { title: texts.title, body: texts.body },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL_ID },
  });
}

export async function cancelDailyReminder(): Promise<void> {
  if (!remindersSupported) return;
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => undefined);
}
