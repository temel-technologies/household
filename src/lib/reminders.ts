/**
 * Native (iOS/Android) evening planning reminder: a local notification repeating daily at
 * the member's chosen time. Content is refreshed every time the app opens.
 * Web uses reminders.web.ts.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'unsupported';
export type ReminderPlan = { enabled: boolean; time: string; title: string; body: string };

const REMINDER_ID = 'evening-plan';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function getReminderPermission(): Promise<PermissionState> {
  const { status } = await Notifications.getPermissionsAsync();
  return status as PermissionState;
}

export async function requestReminderPermission(): Promise<PermissionState> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'Reminders',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const { status } = await Notifications.requestPermissionsAsync();
  return status as PermissionState;
}

export async function scheduleReminders(plan: ReminderPlan): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => {});
  if (!plan.enabled || (await getReminderPermission()) !== 'granted') return;
  const [hour, minute] = plan.time.split(':').map(Number);
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: { title: plan.title, body: plan.body, data: { url: '/plan' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: 'reminders' },
  });
}
