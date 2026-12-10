/**
 * Web evening planning reminder using the browser Notification API.
 * Limitation: it only fires while the app is open in a tab. Reminders with the tab closed
 * need Web Push (service worker + server), which is a planned follow-up.
 */
export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'unsupported';
export type ReminderPlan = { enabled: boolean; time: string; title: string; body: string };

let timer: ReturnType<typeof setTimeout> | undefined;

const supported = () => typeof window !== 'undefined' && 'Notification' in window;

export async function getReminderPermission(): Promise<PermissionState> {
  if (!supported()) return 'unsupported';
  return Notification.permission === 'default' ? 'undetermined' : (Notification.permission as PermissionState);
}

export async function requestReminderPermission(): Promise<PermissionState> {
  if (!supported()) return 'unsupported';
  const result = await Notification.requestPermission();
  return result === 'default' ? 'undetermined' : (result as PermissionState);
}

function msUntil(time: string): number {
  const [h, m] = time.split(':').map(Number);
  const now = new Date();
  const next = new Date(now);
  next.setHours(h, m, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

export async function scheduleReminders(plan: ReminderPlan): Promise<void> {
  clearTimeout(timer);
  if (!plan.enabled || (await getReminderPermission()) !== 'granted') return;
  timer = setTimeout(() => {
    const n = new Notification(plan.title, { body: plan.body, tag: 'evening-plan' });
    n.onclick = () => {
      window.focus();
      window.location.assign('/plan');
    };
    scheduleReminders(plan);
  }, msUntil(plan.time));
}
