/** Pure selectors that sort occurrences into the lists each screen shows. */

import { addDays, diffDays, ISODate, startOfWeek, toISODate } from './dates';
import { NO_DATE } from './recurrence';
import type { Occurrence, Task } from './types';

export type Item = Occurrence & { task: Task };

export function enrich(occurrences: Occurrence[], tasks: Task[]): Item[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out: Item[] = [];
  for (const o of occurrences) {
    const task = byId.get(o.task_id);
    if (task) out.push({ ...o, task });
  }
  return out;
}

const urgency = (a: Item, b: Item) =>
  a.window_end.localeCompare(b.window_end) || b.effort - a.effort || a.task.title.localeCompare(b.task.title);

export const isOpen = (o: Occurrence) => o.status === 'open';
export const isOverdue = (o: Occurrence, today: ISODate) => o.status === 'open' && o.window_end < today;
/** Jotted down without a date, and nobody has picked a day for it. */
export const isUndated = (o: Occurrence) => o.status === 'open' && o.window_end === NO_DATE && o.planned_for === null;
export const covers = (o: Occurrence, date: ISODate) => o.window_start <= date && date <= o.window_end;

/** Is this person doing it on `date`? (assigned with no day, or planned for that day or earlier) */
export function isPlannedBy(o: Occurrence, userId: string, date: ISODate): boolean {
  return o.planned_by === userId && (o.planned_for === null || o.planned_for <= date);
}

/** Everyone who gets credit for a finished task: whoever ticked it plus anyone they did it with. */
export function creditedTo(o: Occurrence): string[] {
  if (o.status !== 'done' || !o.completed_by) return [];
  return [o.completed_by, ...(o.completed_with ?? []).filter((id) => id !== o.completed_by)];
}

/** Points with at most one decimal, e.g. 3, 1.5. */
export function formatPoints(n: number): string {
  return String(Math.round(n * 10) / 10);
}

export function completedOn(o: Occurrence): ISODate | null {
  return o.completed_at ? toISODate(new Date(o.completed_at)) : null;
}

export type TodayView = {
  overdue: Item[];
  /** mine, and today is the last day of the window */
  mine: Item[];
  /** mine for today, but the window runs past today (e.g. due this month) */
  mineFlexible: Item[];
  others: Item[];
  /** claimed by someone for a later day — spoken for, so not up for grabs */
  later: Item[];
  available: Item[];
  /** no date yet, whoever it's for */
  undated: Item[];
  done: Item[];
};

export function todayView(items: Item[], me: string, today: ISODate): TodayView {
  const view: TodayView = { overdue: [], mine: [], mineFlexible: [], others: [], later: [], available: [], undated: [], done: [] };
  for (const o of items) {
    if (o.status === 'done') {
      if (completedOn(o) === today) view.done.push(o);
      continue;
    }
    if (o.status !== 'open') continue;
    if (o.window_end < today) view.overdue.push(o);
    else if (o.window_start > today) continue;
    else if (isUndated(o)) view.undated.push(o);
    else if (!o.planned_by) view.available.push(o);
    else if (o.planned_for && o.planned_for > today) view.later.push(o);
    else if (o.planned_by === me) (o.window_end === today ? view.mine : view.mineFlexible).push(o);
    else view.others.push(o);
  }
  view.overdue.sort(urgency);
  view.mine.sort(urgency);
  view.mineFlexible.sort(urgency);
  view.others.sort(urgency);
  view.later.sort((a, b) => (a.planned_for ?? '').localeCompare(b.planned_for ?? ''));
  view.available.sort(urgency);
  view.undated.sort((a, b) => a.created_at.localeCompare(b.created_at));
  view.done.sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
  return view;
}

export type PlanView = {
  /** open and due on/around the plan date */
  options: Item[];
  /** windows that close before the plan date but are still open (carry-overs) */
  carryOver: Item[];
  /** big tasks starting soon, inside their reminder window */
  headsUp: Item[];
};

export function planView(items: Item[], date: ISODate): PlanView {
  const view: PlanView = { options: [], carryOver: [], headsUp: [] };
  for (const o of items) {
    if (o.status !== 'open') continue;
    // someone's undated task isn't a pick for this day; unclaimed ones come up as cards
    if (isUndated(o) && o.planned_by) continue;
    if (covers(o, date)) view.options.push(o);
    else if (o.window_end < date) view.carryOver.push(o);
    else if (o.task.remind_days_before > 0 && diffDays(date, o.window_start) <= o.task.remind_days_before) {
      view.headsUp.push(o);
    }
  }
  view.options.sort(urgency);
  view.carryOver.sort(urgency);
  view.headsUp.sort((a, b) => a.window_start.localeCompare(b.window_start));
  return view;
}

/** points are split evenly on shared tasks; count is tasks they had a hand in */
export type MemberStats = { points: number; count: number };

export function statsSince(items: Item[], since: ISODate): Map<string, MemberStats> {
  const out = new Map<string, MemberStats>();
  for (const o of items) {
    const who = creditedTo(o);
    if (!who.length) continue;
    const day = completedOn(o);
    if (!day || day < since) continue;
    for (const id of who) {
      const s = out.get(id) ?? { points: 0, count: 0 };
      s.points += o.effort / who.length;
      s.count += 1;
      out.set(id, s);
    }
  }
  return out;
}

/** Effort points per member per week, oldest first. */
export function weeklyPoints(items: Item[], today: ISODate, weeks: number): { week: ISODate; byMember: Map<string, number> }[] {
  const first = addDays(startOfWeek(today), -7 * (weeks - 1));
  const rows = Array.from({ length: weeks }, (_, i) => ({ week: addDays(first, i * 7), byMember: new Map<string, number>() }));
  for (const o of items) {
    const who = creditedTo(o);
    if (!who.length) continue;
    const day = completedOn(o);
    if (!day || day < first) continue;
    const row = rows[Math.floor(diffDays(first, day) / 7)];
    if (!row) continue;
    for (const id of who) row.byMember.set(id, (row.byMember.get(id) ?? 0) + o.effort / who.length);
  }
  return rows;
}
