import { useEffect, useMemo } from 'react';

import { addDays, WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { planView } from '@/lib/occurrences';
import { scheduleReminders } from '@/lib/reminders';
import { useHousehold } from '@/providers/household';

/** Builds tonight's reminder text from tomorrow's open tasks and keeps the schedule current. */
export function useReminderSync() {
  const { me, items, today } = useHousehold();
  const tomorrow = addDays(today, 1);

  const { title, body } = useMemo(() => {
    const view = planView(items, tomorrow);
    const open = view.options.filter((o) => !o.planned_by).length + view.carryOver.length;
    const parts = [open ? `${open} task${open === 1 ? '' : 's'} up for grabs tomorrow — pick yours.` : 'Pick what you\'ll do tomorrow.'];
    if (view.headsUp.length) {
      const big = view.headsUp
        .slice(0, 2)
        .map((o) => `${o.task.title} (${WEEKDAY_SHORT[weekday(o.window_start)]})`)
        .join(', ');
      parts.push(`Heads up: ${big}.`);
    }
    return { title: 'Plan tomorrow', body: parts.join(' ') };
  }, [items, tomorrow]);

  useEffect(() => {
    if (!me) return;
    scheduleReminders({ enabled: me.reminders_enabled, time: me.plan_reminder_time, title, body }).catch(() => {});
  }, [me, title, body]);
}
