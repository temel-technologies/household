import { describe, expect, it } from 'vitest';

import { addDays, relativeDay, startOfWeek, weekday } from './dates';
import { describeRule, RecurrenceRule, windowLabel, windowsBetween, windowsToGenerate } from './recurrence';

// 2026-12-10 is a Thursday
const THU = '2026-12-10';

const rule = (r: Partial<RecurrenceRule>): RecurrenceRule => ({
  frequency: 'weekly',
  window_kind: 'week',
  start_date: '2026-12-01',
  ...r,
});

describe('dates', () => {
  it('knows weekdays and week starts', () => {
    expect(weekday(THU)).toBe(4);
    expect(startOfWeek(THU)).toBe('2026-12-07');
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07'); // Sunday belongs to the Mon-start week
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30'); // across a DST change
  });

  it('labels days relative to today', () => {
    expect(relativeDay(THU, THU)).toBe('Today');
    expect(relativeDay('2026-12-11', THU)).toBe('Tomorrow');
    expect(relativeDay('2026-12-13', THU)).toBe('Sunday');
  });
});

describe('windowsBetween', () => {
  it('daily: one window per day from start', () => {
    const w = windowsBetween(rule({ frequency: 'daily', window_kind: 'day' }), THU, '2026-12-11');
    expect(w).toEqual([
      { start: THU, end: THU },
      { start: '2026-12-11', end: '2026-12-11' },
    ]);
  });

  it('daily: nothing before the start date', () => {
    const w = windowsBetween(rule({ frequency: 'daily', window_kind: 'day', start_date: '2026-12-11' }), THU, '2026-12-11');
    expect(w).toEqual([{ start: '2026-12-11', end: '2026-12-11' }]);
  });

  it('weekly weekend: "change sheets this weekend"', () => {
    const w = windowsBetween(rule({ window_kind: 'weekend' }), THU, '2026-12-20');
    expect(w).toEqual([
      { start: '2026-12-12', end: '2026-12-13' },
      { start: '2026-12-19', end: '2026-12-20' },
    ]);
  });

  it('weekly week: the whole Monday–Sunday week stays open', () => {
    const w = windowsBetween(rule({ window_kind: 'week' }), THU, THU);
    expect(w).toEqual([{ start: '2026-12-07', end: '2026-12-13' }]);
  });

  it('weekly on a specific day', () => {
    const w = windowsBetween(rule({ window_kind: 'day', weekday: 2 }), THU, '2026-12-20');
    expect(w).toEqual([{ start: '2026-12-15', end: '2026-12-15' }]); // Tue 15th; Tue 8th already passed
  });

  it('fortnightly skips every other week from the start week', () => {
    const r = rule({ frequency: 'fortnightly', window_kind: 'weekend', start_date: '2026-12-01' });
    const w = windowsBetween(r, '2026-12-01', '2026-12-31');
    expect(w.map((x) => x.start)).toEqual(['2026-12-05', '2026-12-19']);
  });

  it('monthly whole month and set date (clamped to short months)', () => {
    expect(windowsBetween(rule({ frequency: 'monthly', window_kind: 'month' }), THU, THU)).toEqual([
      { start: '2026-12-01', end: '2026-12-31' },
    ]);
    const r = rule({ frequency: 'monthly', window_kind: 'day', start_date: '2026-01-31' });
    expect(windowsBetween(r, '2026-02-01', '2026-02-28')).toEqual([{ start: '2026-02-28', end: '2026-02-28' }]);
  });

  it('monthly first weekend', () => {
    const r = rule({ frequency: 'monthly', window_kind: 'weekend' });
    expect(windowsBetween(r, '2027-01-01', '2027-01-31')).toEqual([{ start: '2027-01-02', end: '2027-01-03' }]);
  });

  it('every n days spans the interval', () => {
    const r = rule({ frequency: 'every_n_days', window_kind: 'span', interval_days: 3, start_date: '2026-12-01' });
    // cycles: 1–3, 4–6, 7–9, 10–12
    expect(windowsBetween(r, THU, THU)).toEqual([{ start: '2026-12-10', end: '2026-12-12' }]);
    expect(windowsBetween(r, '2026-12-09', '2026-12-09')).toEqual([{ start: '2026-12-07', end: '2026-12-09' }]);
  });

  it('one-off with a date range and with a weekend preset', () => {
    expect(windowsBetween(rule({ frequency: 'once', window_kind: 'span', start_date: THU, due_date: '2026-12-20' }), THU, THU)).toEqual([
      { start: THU, end: '2026-12-20' },
    ]);
    expect(windowsBetween(rule({ frequency: 'once', window_kind: 'weekend', start_date: THU }), THU, '2026-12-31')).toEqual([
      { start: '2026-12-12', end: '2026-12-13' },
    ]);
    // a finished one-off is never regenerated
    expect(windowsBetween(rule({ frequency: 'once', window_kind: 'day', start_date: '2026-12-01' }), THU, THU)).toEqual([]);
  });
});

describe('windowsToGenerate', () => {
  it('covers today and tomorrow, plus reminder look-ahead', () => {
    const daily = windowsToGenerate(rule({ frequency: 'daily', window_kind: 'day' }), THU);
    expect(daily.map((w) => w.start)).toEqual([THU, '2026-12-11']);

    // Big monthly job on the 15th with 5 days heads-up: generated early so it can be flagged
    const big = rule({ frequency: 'monthly', window_kind: 'day', start_date: '2026-11-15' });
    expect(windowsToGenerate(big, THU, 0)).toEqual([]);
    expect(windowsToGenerate(big, THU, 5)).toEqual([{ start: '2026-12-15', end: '2026-12-15' }]);
  });
});

describe('labels', () => {
  it('describes rules', () => {
    expect(describeRule(rule({ window_kind: 'weekend' }))).toBe('Weekly · any time sat–sun');
    expect(describeRule(rule({ window_kind: 'day', weekday: 1 }))).toBe('Weekly · Mon');
    expect(describeRule(rule({ frequency: 'every_n_days', window_kind: 'span', interval_days: 3 }))).toBe(
      'Every 3 days · any time in between',
    );
  });

  it('labels windows', () => {
    expect(windowLabel({ start: '2026-12-12', end: '2026-12-13' }, THU)).toBe('This weekend');
    expect(windowLabel({ start: '2026-12-19', end: '2026-12-20' }, THU)).toBe('Next weekend');
    expect(windowLabel({ start: '2026-12-07', end: '2026-12-13' }, THU)).toBe('By Sunday');
    expect(windowLabel({ start: THU, end: THU }, THU)).toBe('Today');
    expect(windowLabel({ start: '2026-12-08', end: '2026-12-08' }, THU)).toBe('Overdue 2d');
  });
});
