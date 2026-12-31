import { describe, expect, it } from 'vitest';

import { calendarTasks } from './calendar-tasks';
import type { Item } from './occurrences';
import { NO_DATE } from './recurrence';
import { blankDraft, draftNote, dueBy, dueOf, onDayOfMonth, onlyOn, repeating, withWindowKind } from './task-draft';
import type { Task } from './types';

const today = '2026-12-30'; // Wednesday

describe('task drafts', () => {
  it('starts as a one-off with no date', () => {
    const d = blankDraft(today);
    expect(d.frequency).toBe('once');
    expect(dueOf(d)).toBeNull();
    expect(draftNote(d, today)).toContain('No date needed');
  });

  it('keeps the due date for both kinds of one-off', () => {
    expect(dueOf(dueBy('2027-01-02', today))).toBe('2027-01-02');
    expect(dueOf(onlyOn('2027-01-02'))).toBe('2027-01-02');
  });

  it('says when a later one joins the list', () => {
    const d = { ...blankDraft(today, '2027-01-20') };
    expect(d.start_date).toBe('2027-01-13');
    expect(draftNote(d, today)).toContain('joins your list Wed 13 Jan');
    expect(draftNote(blankDraft(today, '2027-01-02'), today)).toBe('On your list now, due Saturday.');
  });

  it('repeats have no due date, and only a set weekday stores one', () => {
    const d = { ...blankDraft(today, '2027-01-02'), ...repeating('weekly', today) };
    expect(d.due_date).toBeNull();
    expect(dueOf(d)).toBeNull();
    const onDay = withWindowKind(d, 'day', today);
    expect(onDay.weekday).toBe(3);
    expect(withWindowKind(onDay, 'week', today).weekday).toBeNull();
  });

  it('keeps the day of the month valid', () => {
    const d = { ...blankDraft(today), ...repeating('monthly', today) };
    expect(onDayOfMonth(d, 31, today).start_date).toBe('2026-01-31');
    expect(onDayOfMonth(d, 99, today).start_date).toBe('2026-01-31');
    expect(onDayOfMonth(d, NaN, today).start_date).toBe('2026-01-01');
  });
});

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  household_id: 'h',
  active: true,
  created_by: null,
  created_at: '2026-12-01T00:00:00Z',
  event_id: null,
  event_offset_days: null,
  ...blankDraft(today),
  title: id,
  ...over,
});
const item = (t: Task, over: Partial<Item> = {}): Item => ({
  id: `o-${t.id}`,
  household_id: 'h',
  task_id: t.id,
  window_start: t.start_date,
  window_end: t.due_date ?? NO_DATE,
  status: 'open',
  planned_for: null,
  planned_by: null,
  completed_by: null,
  completed_with: [],
  completed_at: null,
  closed_at: null,
  effort: 2,
  created_at: '2026-12-30T00:00:00Z',
  task: t,
  ...over,
});
const dates = (tasks: Task[], items: Item[] = []) => calendarTasks(tasks, items, '2026-12-28', '2027-01-31', today).map((x) => x.date);

describe('calendar tasks', () => {
  it('shows a weekly chore on each of its days, from today on', () => {
    expect(dates([task('bins', { ...repeating('weekly', today), window_kind: 'day', weekday: 2 })])).toEqual([
      '2027-01-05',
      '2027-01-12',
      '2027-01-19',
      '2027-01-26',
    ]);
  });

  it('leaves out daily chores and ones with no date', () => {
    const undated = task('dentist');
    expect(dates([task('dishes', repeating('daily', today)), undated], [item(undated)])).toEqual([]);
    expect(dates([undated])).toEqual([]);
  });

  it('shows a one-off once, before and after its to-do entry exists', () => {
    const later = task('shoes', dueBy('2027-01-20', today));
    expect(dates([later])).toEqual(['2027-01-20']);
    expect(dates([later], [item(later)])).toEqual(['2027-01-20']);
  });

  it('moves to the day someone picked, and goes away once done', () => {
    const gift = task('gift', dueBy('2027-01-02', today));
    expect(dates([gift], [item(gift, { planned_by: 'a', planned_for: '2026-12-31' })])).toEqual(['2026-12-31']);
    expect(dates([gift], [item(gift, { status: 'done' })])).toEqual([]);
  });

  it('puts an undated task on the calendar once a day is picked', () => {
    const t = task('dentist');
    expect(dates([t], [item(t, { planned_by: 'a', planned_for: '2027-01-04' })])).toEqual(['2027-01-04']);
  });
});
