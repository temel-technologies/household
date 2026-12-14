import type { ISODate } from './dates';
import type { Frequency, WindowKind } from './recurrence';

export type Household = {
  id: string;
  name: string;
  invite_code: string;
  auto_close_overdue: boolean;
  created_at: string;
};

export type Member = {
  household_id: string;
  user_id: string;
  display_name: string;
  color: string;
  reminders_enabled: boolean;
  plan_reminder_time: string; // "HH:MM"
  joined_at: string;
};

export type Task = {
  id: string;
  household_id: string;
  title: string;
  notes: string | null;
  effort: number;
  frequency: Frequency;
  interval_days: number | null;
  window_kind: WindowKind;
  weekday: number | null;
  start_date: ISODate;
  due_date: ISODate | null;
  default_assignee: string | null;
  remind_days_before: number;
  active: boolean;
  created_by: string | null;
  created_at: string;
  /** set for lead-up tasks of a calendar event */
  event_id: string | null;
  event_offset_days: number | null;
};

export type CalendarEvent = {
  id: string;
  household_id: string;
  title: string;
  notes: string | null;
  event_date: ISODate;
  event_time: string | null; // "HH:MM"
  assignees: string[];
  created_by: string | null;
  created_at: string;
};

export type EventDraft = Pick<CalendarEvent, 'title' | 'notes' | 'event_date' | 'event_time' | 'assignees'>;

/** A lead-up task as entered in the event editor. */
export type PrepDraft = { title: string; offset_days: number; effort: number; assignee: string | null };

export type OccurrenceStatus = 'open' | 'done' | 'skipped' | 'missed';

export type Occurrence = {
  id: string;
  household_id: string;
  task_id: string;
  window_start: ISODate;
  window_end: ISODate;
  status: OccurrenceStatus;
  planned_for: ISODate | null;
  planned_by: string | null;
  completed_by: string | null;
  /** others who did it too; the points are split evenly with completed_by */
  completed_with: string[];
  completed_at: string | null;
  closed_at: string | null;
  effort: number;
  created_at: string;
};

export type TaskDraft = Omit<Task, 'id' | 'household_id' | 'created_at' | 'created_by' | 'active' | 'event_id' | 'event_offset_days'>;
