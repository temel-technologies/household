/** Calendar events and the lead-up tasks that count back from them. */

import { addDays, ISODate } from './dates';
import type { CalendarEvent, Member } from './types';

/** How far before the event a lead-up task is due. */
export const PREP_OFFSETS = [0, 1, 2, 3, 7, 14] as const;

/** A lead-up task becomes visible this many days before it's due. */
const PREP_LEAD_DAYS = 7;

export function offsetLabel(days: number): string {
  if (days === 0) return 'Day of';
  if (days === 7) return '1 week before';
  if (days === 14) return '2 weeks before';
  return `${days} day${days === 1 ? '' : 's'} before`;
}

/**
 * Window for a lead-up task: due `offsetDays` before the event, appearing on the list
 * a week before that (never earlier than today). If the due date has already passed,
 * the window is just that day so it shows as overdue.
 */
export function prepWindow(eventDate: ISODate, offsetDays: number, today: ISODate): { start: ISODate; due: ISODate } {
  const due = addDays(eventDate, -offsetDays);
  if (due < today) return { start: due, due };
  const opens = addDays(due, -PREP_LEAD_DAYS);
  return { start: opens > today ? opens : today, due };
}

export function eventsOn(events: CalendarEvent[], date: ISODate): CalendarEvent[] {
  return events.filter((e) => e.event_date === date).sort(byTime);
}

export function upcomingEvents(events: CalendarEvent[], today: ISODate): CalendarEvent[] {
  return events.filter((e) => e.event_date >= today).sort((a, b) => a.event_date.localeCompare(b.event_date) || byTime(a, b));
}

function byTime(a: CalendarEvent, b: CalendarEvent): number {
  return (a.event_time ?? '99:99').localeCompare(b.event_time ?? '99:99') || a.title.localeCompare(b.title);
}

/** "You", "Sam", "Both of you" or "Everyone" for an event's assignees. */
export function assigneeLabel(assignees: string[], members: Member[], me: string | undefined): string {
  if (assignees.length === 0 || (members.length > 1 && assignees.length >= members.length)) {
    return members.length === 2 ? 'Both of you' : 'Everyone';
  }
  if (assignees.length === 1) {
    if (assignees[0] === me) return 'You';
    return members.find((m) => m.user_id === assignees[0])?.display_name ?? 'Someone';
  }
  return assignees.map((id) => (id === me ? 'You' : (members.find((m) => m.user_id === id)?.display_name ?? '?'))).join(' & ');
}

/** "7:30 pm" from "19:30" */
export function formatTime(hhmm: string | null): string | null {
  if (!hhmm) return null;
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
}
