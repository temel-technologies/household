import type { Frequency, WindowKind } from './recurrence';

export type TaskTemplate = {
  title: string;
  effort: number;
  frequency: Frequency;
  window_kind: WindowKind;
  interval_days?: number;
  weekday?: number;
  remind_days_before?: number;
  group: 'Daily' | 'Weekly' | 'Every few days' | 'Monthly';
};

/** Starter tasks offered when a household is set up (and from the Tasks tab). */
export const STARTER_TASKS: TaskTemplate[] = [
  { group: 'Daily', title: 'Kitchen reset & dishes', effort: 2, frequency: 'daily', window_kind: 'day' },
  { group: 'Daily', title: 'Tidy living room', effort: 1, frequency: 'daily', window_kind: 'day' },
  { group: 'Daily', title: 'Cook dinner', effort: 3, frequency: 'daily', window_kind: 'day' },
  { group: 'Every few days', title: 'Laundry', effort: 3, frequency: 'every_n_days', window_kind: 'span', interval_days: 3 },
  { group: 'Every few days', title: 'Water plants', effort: 1, frequency: 'every_n_days', window_kind: 'span', interval_days: 4 },
  { group: 'Weekly', title: 'Take out bins', effort: 1, frequency: 'weekly', window_kind: 'day', weekday: 2 },
  { group: 'Weekly', title: 'Change bed sheets', effort: 3, frequency: 'weekly', window_kind: 'weekend' },
  { group: 'Weekly', title: 'Grocery shop', effort: 3, frequency: 'weekly', window_kind: 'weekend' },
  { group: 'Weekly', title: 'Vacuum floors', effort: 3, frequency: 'weekly', window_kind: 'week' },
  { group: 'Weekly', title: 'Clean bathroom', effort: 4, frequency: 'weekly', window_kind: 'week', remind_days_before: 1 },
  { group: 'Weekly', title: 'Mop floors', effort: 3, frequency: 'fortnightly', window_kind: 'week' },
  { group: 'Monthly', title: 'Clean out the fridge', effort: 3, frequency: 'monthly', window_kind: 'month' },
  { group: 'Monthly', title: 'Deep clean (oven, skirting, windows)', effort: 5, frequency: 'monthly', window_kind: 'weekend', remind_days_before: 3 },
];

/** Default heads-up for big jobs: effort 4 → 1 day, effort 5 → 3 days. */
export function defaultRemindDays(effort: number): number {
  if (effort >= 5) return 3;
  if (effort >= 4) return 1;
  return 0;
}

export const EFFORT_LABEL = ['', 'Tiny', 'Light', 'Medium', 'Big', 'Huge'] as const;
