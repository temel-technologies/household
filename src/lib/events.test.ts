import { describe, expect, it } from 'vitest';

import { assigneeLabel, formatTime, offsetLabel, prepWindow } from './events';
import type { Member } from './types';

const TODAY = '2026-12-10';

const member = (user_id: string, display_name: string): Member => ({
  household_id: 'h',
  user_id,
  display_name,
  color: '#000',
  reminders_enabled: true,
  plan_reminder_time: '20:00',
  joined_at: '',
});

describe('prepWindow', () => {
  it('is due N days before the event and opens a week earlier', () => {
    // event Sat 26 Dec, buy gift 3 days before → due Wed 23, visible from Wed 16
    expect(prepWindow('2026-12-26', 3, TODAY)).toEqual({ start: '2026-12-16', due: '2026-12-23' });
  });

  it('never opens before today', () => {
    expect(prepWindow('2026-12-14', 1, TODAY)).toEqual({ start: TODAY, due: '2026-12-13' });
  });

  it('is a single overdue day when the due date has passed', () => {
    expect(prepWindow('2026-12-11', 3, TODAY)).toEqual({ start: '2026-12-08', due: '2026-12-08' });
  });

  it('day-of tasks are due on the event date', () => {
    expect(prepWindow('2026-12-12', 0, TODAY)).toEqual({ start: TODAY, due: '2026-12-12' });
  });
});

describe('labels', () => {
  it('describes offsets', () => {
    expect(offsetLabel(0)).toBe('Day of');
    expect(offsetLabel(1)).toBe('1 day before');
    expect(offsetLabel(3)).toBe('3 days before');
    expect(offsetLabel(7)).toBe('1 week before');
  });

  it('describes who an event is for', () => {
    const members = [member('me', 'Jon'), member('p', 'Sam')];
    expect(assigneeLabel(['me'], members, 'me')).toBe('You');
    expect(assigneeLabel(['p'], members, 'me')).toBe('Sam');
    expect(assigneeLabel(['me', 'p'], members, 'me')).toBe('Both of you');
    expect(assigneeLabel([], members, 'me')).toBe('Both of you');
  });

  it('formats times', () => {
    expect(formatTime('19:30')).toBe('7:30 pm');
    expect(formatTime('09:00')).toBe('9 am');
    expect(formatTime('00:15')).toBe('12:15 am');
    expect(formatTime(null)).toBeNull();
  });
});
