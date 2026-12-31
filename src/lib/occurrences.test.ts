import { describe, expect, it } from 'vitest';

import { enrich, formatPoints, planView, statsSince, todayView, weeklyPoints } from './occurrences';
import type { Occurrence, Task } from './types';

const TODAY = '2026-12-10';
const ME = 'me';
const PARTNER = 'partner';

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  household_id: 'h',
  title: id,
  notes: null,
  effort: 2,
  frequency: 'weekly',
  interval_days: null,
  window_kind: 'week',
  weekday: null,
  start_date: '2026-12-01',
  due_date: null,
  default_assignee: null,
  remind_days_before: 0,
  active: true,
  created_by: null,
  created_at: '',
  event_id: null,
  event_offset_days: null,
  ...extra,
});

let n = 0;
const occ = (task_id: string, start: string, end: string, extra: Partial<Occurrence> = {}): Occurrence => ({
  id: `o${n++}`,
  household_id: 'h',
  task_id,
  window_start: start,
  window_end: end,
  status: 'open',
  planned_for: null,
  planned_by: null,
  completed_by: null,
  completed_with: [],
  completed_at: null,
  closed_at: null,
  effort: 2,
  created_at: '',
  ...extra,
});

describe('todayView', () => {
  it('splits into overdue, mine, partner, available and done', () => {
    const tasks = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => task(id));
    const items = enrich(
      [
        occ('a', '2026-12-08', '2026-12-08'), // overdue
        occ('b', TODAY, TODAY, { planned_by: ME, planned_for: TODAY }), // mine
        occ('c', '2026-12-07', '2026-12-13', { planned_by: PARTNER, planned_for: TODAY }), // partner
        occ('d', '2026-12-12', '2026-12-13'), // weekend, not yet
        occ('e', '2026-12-07', '2026-12-13', { planned_by: ME, planned_for: '2026-12-12' }), // mine but for Saturday
        occ('g', '2026-12-07', '2026-12-13'), // weekly, nobody has it
        occ('h', '2026-12-01', '2026-12-31', { planned_by: ME, planned_for: TODAY }), // mine today, due end of month
        occ('f', TODAY, TODAY, { status: 'done', completed_by: ME, completed_at: new Date(2026, 11, 10, 9).toISOString() }),
      ],
      tasks,
    );
    const v = todayView(items, ME, TODAY);
    expect(v.overdue.map((o) => o.task_id)).toEqual(['a']);
    expect(v.mine.map((o) => o.task_id)).toEqual(['b']);
    expect(v.mineFlexible.map((o) => o.task_id)).toEqual(['h']);
    expect(v.others.map((o) => o.task_id)).toEqual(['c']);
    // claimed for Saturday: spoken for, not up for grabs
    expect(v.later.map((o) => o.task_id)).toEqual(['e']);
    expect(v.available.map((o) => o.task_id)).toEqual(['g']);
    expect(v.done.map((o) => o.task_id)).toEqual(['f']);
  });
});

describe('planView', () => {
  it('finds options for tomorrow, carry-overs and heads-up for big jobs', () => {
    const tasks = [task('dishes'), task('sheets'), task('deep', { remind_days_before: 3, effort: 5 }), task('far', { remind_days_before: 1 })];
    const items = enrich(
      [
        occ('dishes', TODAY, TODAY),
        occ('sheets', '2026-12-11', '2026-12-11'),
        occ('deep', '2026-12-13', '2026-12-14'),
        occ('far', '2026-12-14', '2026-12-14'),
      ],
      tasks,
    );
    const v = planView(items, '2026-12-11');
    expect(v.options.map((o) => o.task_id)).toEqual(['sheets']);
    expect(v.carryOver.map((o) => o.task_id)).toEqual(['dishes']);
    expect(v.headsUp.map((o) => o.task_id)).toEqual(['deep']);
  });
});

describe('statsSince', () => {
  it('sums effort per person', () => {
    const at = new Date(2026, 11, 9, 12).toISOString();
    const items = enrich(
      [
        occ('a', TODAY, TODAY, { status: 'done', completed_by: ME, completed_at: at, effort: 3 }),
        occ('a', TODAY, TODAY, { status: 'done', completed_by: ME, completed_at: at, effort: 2 }),
        occ('a', TODAY, TODAY, { status: 'done', completed_by: PARTNER, completed_at: at, effort: 4 }),
        occ('a', TODAY, TODAY, { status: 'missed' }),
      ],
      [task('a')],
    );
    const s = statsSince(items, '2026-12-07');
    expect(s.get(ME)).toEqual({ points: 5, count: 2 });
    expect(s.get(PARTNER)).toEqual({ points: 4, count: 1 });
  });

  it('splits points on tasks done together', () => {
    const at = new Date(2026, 11, 9, 12).toISOString();
    const items = enrich(
      [
        occ('a', TODAY, TODAY, { status: 'done', completed_by: ME, completed_with: [PARTNER], completed_at: at, effort: 3 }),
        occ('a', TODAY, TODAY, { status: 'done', completed_by: PARTNER, completed_with: [PARTNER], completed_at: at, effort: 2 }),
      ],
      [task('a')],
    );
    const s = statsSince(items, '2026-12-07');
    expect(s.get(ME)).toEqual({ points: 1.5, count: 1 });
    expect(s.get(PARTNER)).toEqual({ points: 3.5, count: 2 });
  });
});

describe('weeklyPoints', () => {
  it('splits shared tasks between people', () => {
    const at = new Date(2026, 11, 9, 12).toISOString();
    const items = enrich(
      [occ('a', TODAY, TODAY, { status: 'done', completed_by: ME, completed_with: [PARTNER], completed_at: at, effort: 4 })],
      [task('a')],
    );
    const last = weeklyPoints(items, TODAY, 2).at(-1)!;
    expect(last.byMember.get(ME)).toBe(2);
    expect(last.byMember.get(PARTNER)).toBe(2);
  });
});

describe('formatPoints', () => {
  it('keeps one decimal at most', () => {
    expect(formatPoints(3)).toBe('3');
    expect(formatPoints(1.5)).toBe('1.5');
    expect(formatPoints(10 / 3)).toBe('3.3');
  });
});

describe('tasks with no date', () => {
  const t = task('someday', { frequency: 'once', window_kind: 'span', due_date: null });
  const list = (extra: Partial<Occurrence> = {}) => enrich([occ('someday', '2026-12-01', '9999-12-31', extra)], [t]);

  it('sit in their own list, whoever they are for', () => {
    expect(todayView(list(), ME, TODAY).undated).toHaveLength(1);
    expect(todayView(list(), ME, TODAY).available).toHaveLength(0);
    expect(todayView(list({ planned_by: PARTNER }), ME, TODAY).undated).toHaveLength(1);
  });
  it('join my plan once I pick a day', () => {
    const view = todayView(list({ planned_by: ME, planned_for: TODAY }), ME, TODAY);
    expect(view.undated).toHaveLength(0);
    expect(view.mineFlexible).toHaveLength(1);
  });
  it('come up in evening planning until someone has them', () => {
    expect(planView(list(), TODAY).options).toHaveLength(1);
    expect(planView(list({ planned_by: PARTNER }), TODAY).options).toHaveLength(0);
  });
});
