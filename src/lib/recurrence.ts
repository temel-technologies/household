/**
 * Turns a task's recurrence rule into dated windows ("occurrences").
 *
 * frequency   — how often a new occurrence appears
 * window_kind — how long each occurrence stays open:
 *   day      a single day (weekly: on `weekday`; monthly: on start_date's day of month)
 *   weekend  Saturday–Sunday
 *   week     Monday–Sunday
 *   month    the whole calendar month
 *   span     every_n_days: the whole interval; once: start_date → due_date, or open-ended with no due_date
 */

import {
  addDays,
  addMonths,
  daysInMonth,
  diffDays,
  endOfMonth,
  formatDayMonth,
  ISODate,
  maxDate,
  nextWeekday,
  relativeDay,
  startOfMonth,
  startOfWeek,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  weekday,
} from './dates';

export type Frequency = 'once' | 'daily' | 'weekly' | 'fortnightly' | 'monthly' | 'every_n_days';
export type WindowKind = 'day' | 'weekend' | 'week' | 'month' | 'span';

export type RecurrenceRule = {
  frequency: Frequency;
  window_kind: WindowKind;
  interval_days?: number | null;
  weekday?: number | null;
  start_date: ISODate;
  due_date?: ISODate | null;
};

export type Window = { start: ISODate; end: ISODate };

/** Window end of a one-off nobody has given a date yet: it never goes overdue and sorts last. */
export const NO_DATE: ISODate = '9999-12-31';

/** Window kinds that make sense for each frequency; the first is the default. */
export const WINDOW_OPTIONS: Record<Frequency, WindowKind[]> = {
  once: ['span', 'day', 'weekend', 'week'],
  daily: ['day'],
  weekly: ['week', 'weekend', 'day'],
  fortnightly: ['week', 'weekend', 'day'],
  monthly: ['month', 'weekend', 'day'],
  every_n_days: ['span', 'day'],
};

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  once: 'One-off',
  daily: 'Daily',
  weekly: 'Weekly',
  fortnightly: 'Fortnightly',
  monthly: 'Monthly',
  every_n_days: 'Every few days',
};

export function windowKindLabel(kind: WindowKind, frequency: Frequency, weekdayValue?: number | null): string {
  switch (kind) {
    case 'day':
      if (frequency === 'weekly' || frequency === 'fortnightly') {
        return `On ${WEEKDAY_LONG[weekdayValue ?? 1]}`;
      }
      if (frequency === 'monthly') return 'On a set date';
      if (frequency === 'once') return 'On the day';
      return 'That day';
    case 'weekend':
      return frequency === 'monthly' ? 'First weekend' : 'Any time Sat–Sun';
    case 'week':
      return 'Any time that week';
    case 'month':
      return 'Any time that month';
    case 'span':
      return frequency === 'once' ? 'Any time before due date' : 'Any time in between';
  }
}

/** Windows that overlap [from, to], never starting before the rule's start_date window. */
export function windowsBetween(rule: RecurrenceRule, from: ISODate, to: ISODate): Window[] {
  const all = candidateWindows(rule, from, to);
  return all.filter((w) => w.end >= rule.start_date && w.end >= from && w.start <= to);
}

function candidateWindows(rule: RecurrenceRule, from: ISODate, to: ISODate): Window[] {
  const out: Window[] = [];
  const start = rule.start_date;

  switch (rule.frequency) {
    case 'once': {
      return [onceWindow(rule)];
    }

    case 'daily': {
      for (let d = maxDate(start, from); d <= to; d = addDays(d, 1)) {
        out.push({ start: d, end: d });
      }
      return out;
    }

    case 'every_n_days': {
      const n = Math.max(2, rule.interval_days ?? 2);
      const length = rule.window_kind === 'day' ? 1 : n;
      // jump straight to the first cycle that could still be open on `from`
      const skip = Math.max(0, Math.floor((diffDays(start, from) - length + 1) / n));
      for (let k = skip; ; k++) {
        const s = addDays(start, k * n);
        if (s > to) break;
        out.push({ start: s, end: addDays(s, length - 1) });
      }
      return out;
    }

    case 'weekly':
    case 'fortnightly': {
      const step = rule.frequency === 'weekly' ? 7 : 14;
      const anchor = startOfWeek(start);
      const skip = Math.max(0, Math.floor(diffDays(anchor, startOfWeek(from)) / step));
      for (let k = skip; ; k++) {
        const monday = addDays(anchor, k * step);
        if (monday > to) break;
        out.push(weekWindow(monday, rule.window_kind, rule.weekday));
      }
      return out;
    }

    case 'monthly': {
      // start a month early so a window spilling over the month boundary is never missed
      let month = maxDate(startOfMonth(start), addMonths(startOfMonth(from), -1));
      for (; month <= to; month = addMonths(month, 1)) {
        out.push(monthWindow(month, rule.window_kind, start));
      }
      return out;
    }
  }
}

function onceWindow(rule: RecurrenceRule): Window {
  const s = rule.start_date;
  switch (rule.window_kind) {
    case 'day':
      return { start: s, end: s };
    case 'weekend': {
      // the weekend on/after start; if start is a Sunday it's that Sunday only
      const sat = weekday(s) === 0 ? s : nextWeekday(s, 6);
      return { start: s > sat ? s : sat, end: weekday(s) === 0 ? s : addDays(sat, 1) };
    }
    case 'week':
      return { start: s, end: addDays(startOfWeek(s), 6) };
    case 'month':
      return { start: s, end: endOfMonth(s) };
    case 'span':
      return { start: s, end: rule.due_date ? maxDate(rule.due_date, s) : NO_DATE };
  }
}

function weekWindow(monday: ISODate, kind: WindowKind, day?: number | null): Window {
  switch (kind) {
    case 'weekend':
      return { start: addDays(monday, 5), end: addDays(monday, 6) };
    case 'day': {
      const d = addDays(monday, ((day ?? 1) + 6) % 7);
      return { start: d, end: d };
    }
    default:
      return { start: monday, end: addDays(monday, 6) };
  }
}

function monthWindow(first: ISODate, kind: WindowKind, start: ISODate): Window {
  switch (kind) {
    case 'day': {
      const dom = Math.min(Number(start.slice(8, 10)), daysInMonth(first));
      const d = `${first.slice(0, 7)}-${String(dom).padStart(2, '0')}`;
      return { start: d, end: d };
    }
    case 'weekend': {
      const sat = nextWeekday(first, 6);
      return { start: sat, end: addDays(sat, 1) };
    }
    default:
      return { start: first, end: endOfMonth(first) };
  }
}

/**
 * Windows to create now: everything still open today, plus anything starting by tomorrow
 * (for evening planning), plus `remindDaysBefore` days of look-ahead for heads-up reminders.
 */
export function windowsToGenerate(rule: RecurrenceRule, today: ISODate, remindDaysBefore = 0): Window[] {
  return windowsBetween(rule, today, addDays(today, 1 + Math.max(0, remindDaysBefore)));
}

/** "Weekly · any time Sat–Sun" */
export function describeRule(rule: RecurrenceRule): string {
  const window = windowKindLabel(rule.window_kind, rule.frequency, rule.weekday);
  switch (rule.frequency) {
    case 'once':
      if (rule.window_kind === 'span' && !rule.due_date) return 'One-off · no date yet';
      if (rule.window_kind === 'span' && rule.due_date && rule.due_date !== rule.start_date) {
        return `One-off · ${formatDayMonth(rule.start_date)} – ${formatDayMonth(rule.due_date)}`;
      }
      return `One-off · ${window.toLowerCase()}`;
    case 'daily':
      return 'Every day';
    case 'every_n_days':
      return `Every ${rule.interval_days ?? 2} days${rule.window_kind === 'span' ? ' · any time in between' : ''}`;
    case 'weekly':
    case 'fortnightly': {
      const base = rule.frequency === 'weekly' ? 'Weekly' : 'Fortnightly';
      if (rule.window_kind === 'day') return `${base} · ${WEEKDAY_SHORT[rule.weekday ?? 1]}`;
      return `${base} · ${window.toLowerCase()}`;
    }
    case 'monthly':
      if (rule.window_kind === 'day') return `Monthly · on the ${ordinal(Number(rule.start_date.slice(8, 10)))}`;
      return `Monthly · ${window.toLowerCase()}`;
  }
}

/** Short label for an occurrence's window relative to today: "Today", "This weekend", "By Sun", "Overdue 2d". */
export function windowLabel(w: Window, today: ISODate): string {
  if (w.end === NO_DATE) return 'No date yet';
  if (w.end < today) {
    const days = diffDays(w.end, today);
    return `Overdue ${days}d`;
  }
  if (w.start === w.end) return relativeDay(w.start, today);
  const isWeekend = weekday(w.start) === 6 && diffDays(w.start, w.end) === 1;
  if (isWeekend) {
    const weeksAway = diffDays(startOfWeek(today), startOfWeek(w.start)) / 7;
    if (weeksAway === 0) return 'This weekend';
    if (weeksAway === 1) return 'Next weekend';
  }
  if (w.start > today) return `From ${relativeDay(w.start, today)}`;
  if (w.end === today) return 'Today';
  return `By ${relativeDay(w.end, today)}`;
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
