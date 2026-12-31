import { usePathname } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { addDays, WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { planView } from '@/lib/occurrences';
import { scheduleReminders } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** Builds tonight's reminder text from tomorrow's open tasks and keeps the schedule current. */
export function useReminderSync() {
  const { me, items, today } = useHousehold();
  const tomorrow = addDays(today, 1);
  const dinnerOpen = useDinnerOpen(today);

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
    if (dinnerOpen) parts.push('Mark dinner cooked too, so the pantry stays right.');
    return { title: 'Plan tomorrow', body: parts.join(' ') };
  }, [items, tomorrow, dinnerOpen]);

  useEffect(() => {
    if (!me) return;
    scheduleReminders({ enabled: me.reminders_enabled, time: me.plan_reminder_time, title, body }).catch(() => {});
  }, [me, title, body]);
}

/** Whether tonight's planned dinner hasn't been marked cooked yet. */
function useDinnerOpen(today: string): boolean {
  const { household } = useHousehold();
  const hid = household?.id;
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!hid) return;
    let live = true;
    supabase
      .from('meals')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', hid)
      .eq('meal_date', today)
      .eq('status', 'planned')
      .then(({ count }) => {
        if (live) setOpen(!!count);
      });
    return () => {
      live = false;
    };
    // checked again when moving between pages, which is when dinners get planned or cooked
  }, [hid, today, path]);
  return open;
}
