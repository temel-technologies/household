/** Changes to a task being written, shared by the typed and form ways of adding one. */

import { formatShort, ISODate, relativeDayInline, weekday } from './dates';
import { opensOn } from './quick-add';
import { describeRule, Frequency, NO_DATE, WINDOW_OPTIONS, windowsBetween } from './recurrence';
import type { TaskDraft } from './types';

type Timing = Pick<TaskDraft, 'frequency' | 'window_kind' | 'interval_days' | 'weekday' | 'start_date' | 'due_date'>;

/** A one-off to finish by `due`, or whenever if there's no date. */
export function dueBy(due: ISODate | null, today: ISODate): Timing {
  return { frequency: 'once', window_kind: 'span', interval_days: null, weekday: null, start_date: opensOn(due, today), due_date: due };
}

/** A one-off that can only be done on `day`. */
export function onlyOn(day: ISODate): Timing {
  return { frequency: 'once', window_kind: 'day', interval_days: null, weekday: null, start_date: day, due_date: null };
}

/** Starting point when someone picks how often; the finer choices come after. */
export function repeating(frequency: Frequency, today: ISODate): Timing {
  if (frequency === 'once') return dueBy(null, today);
  return {
    frequency,
    window_kind: WINDOW_OPTIONS[frequency][0],
    interval_days: frequency === 'every_n_days' ? 3 : null,
    weekday: null,
    start_date: today,
    due_date: null,
  };
}

/** Switches when in the week or month a repeating task can be done. */
export function withWindowKind(d: TaskDraft, window_kind: TaskDraft['window_kind'], today: ISODate): TaskDraft {
  const weekly = d.frequency === 'weekly' || d.frequency === 'fortnightly';
  return { ...d, window_kind, weekday: weekly && window_kind === 'day' ? (d.weekday ?? weekday(today)) : null };
}

/** Monthly dates are anchored in January (31 days) so any day of the month is valid. */
export function onDayOfMonth(d: TaskDraft, day: number, today: ISODate): TaskDraft {
  const n = Math.min(31, Math.max(1, Math.round(day) || 1));
  return { ...d, start_date: `${today.slice(0, 4)}-01-${String(n).padStart(2, '0')}` };
}

/** Last day a one-off can be done; null when it has no date or repeats. */
export function dueOf(d: Timing): ISODate | null {
  if (d.frequency !== 'once') return null;
  const [w] = windowsBetween(d, d.start_date, NO_DATE);
  return !w || w.end === NO_DATE ? null : w.end;
}

export function blankDraft(today: ISODate, due: ISODate | null = null): TaskDraft {
  return { title: '', notes: null, effort: 2, ...dueBy(due, today), default_assignee: null, remind_days_before: 0 };
}

/** What will happen with it, in a sentence. */
export function draftNote(d: TaskDraft, today: ISODate): string {
  if (d.frequency !== 'once') return `${describeRule(d)}. It comes back by itself.`;
  const due = dueOf(d);
  if (!due) return 'No date needed. It waits under “No date yet”, and comes up in evening planning.';
  if (d.start_date > today) return `Due ${relativeDayInline(due, today)}. It joins your list ${formatShort(d.start_date)}.`;
  return `On your list now, due ${relativeDayInline(due, today)}.`;
}
