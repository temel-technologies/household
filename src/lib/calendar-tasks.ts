/** Which tasks show on which calendar day. */

import { ISODate, maxDate } from './dates';
import { isUndated, Item } from './occurrences';
import { Window, windowsBetween } from './recurrence';
import type { Task } from './types';

export type CalendarTask = {
  key: string;
  date: ISODate;
  task: Task;
  window: Window;
  /** who has it, or who usually does it when it's still to come */
  owner: string | null;
  /** the to-do entry, once there is one (they're only made shortly before) */
  item: Item | null;
};

/**
 * Open and upcoming tasks between two dates. Each sits on the day someone picked for it,
 * otherwise on the last day it can be done. Daily chores are left out so the month stays readable.
 */
export function calendarTasks(tasks: Task[], items: Item[], from: ISODate, to: ISODate, today: ISODate): CalendarTask[] {
  const out: CalendarTask[] = [];
  const known = new Set<string>();
  const inRange = (d: ISODate) => from <= d && d <= to;

  for (const o of items) {
    const key = `${o.task_id}|${o.window_start}`;
    known.add(key);
    if (o.status !== 'open' || o.task.frequency === 'daily' || isUndated(o)) continue;
    const date = o.planned_for ?? o.window_end;
    if (inRange(date)) {
      out.push({ key, date, task: o.task, window: { start: o.window_start, end: o.window_end }, owner: o.planned_by, item: o });
    }
  }

  const start = maxDate(from, today);
  if (start <= to) {
    for (const task of tasks) {
      if (task.frequency === 'daily') continue;
      for (const w of windowsBetween(task, start, to)) {
        const key = `${task.id}|${w.start}`;
        if (known.has(key) || !inRange(w.end)) continue;
        out.push({ key, date: w.end, task, window: w, owner: task.default_assignee, item: null });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.task.title.localeCompare(b.task.title));
}
