/**
 * Calendar-date helpers. Dates are plain 'YYYY-MM-DD' strings in the household's local time,
 * and arithmetic runs in UTC so daylight-saving changes never shift a day.
 */

export type ISODate = string;

const DAY_MS = 86_400_000;

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function toUTC(iso: ISODate): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Local calendar date for a JS Date (defaults to now). */
export function toISODate(date: Date = new Date()): ISODate {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(iso: ISODate, days: number): ISODate {
  return fromUTC(toUTC(iso) + days * DAY_MS);
}

/** b - a in whole days. */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(b) - toUTC(a)) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(iso: ISODate): number {
  return new Date(toUTC(iso)).getUTCDay();
}

/** Monday of the week containing `iso`. */
export function startOfWeek(iso: ISODate): ISODate {
  return addDays(iso, -((weekday(iso) + 6) % 7));
}

export function startOfMonth(iso: ISODate): ISODate {
  return `${iso.slice(0, 7)}-01`;
}

export function daysInMonth(iso: ISODate): number {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function endOfMonth(iso: ISODate): ISODate {
  return `${iso.slice(0, 7)}-${String(daysInMonth(iso)).padStart(2, '0')}`;
}

export function addMonths(iso: ISODate, months: number): ISODate {
  const [y, m] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}-01`;
}

/** Next date on or after `iso` that falls on `day` (0 = Sunday). */
export function nextWeekday(iso: ISODate, day: number): ISODate {
  return addDays(iso, (day - weekday(iso) + 7) % 7);
}

export function minDate(a: ISODate, b: ISODate): ISODate {
  return a < b ? a : b;
}

export function maxDate(a: ISODate, b: ISODate): ISODate {
  return a > b ? a : b;
}

/** "Mon 14 Dec" */
export function formatShort(iso: ISODate): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${WEEKDAY_SHORT[weekday(iso)]} ${d} ${MONTH_SHORT[m - 1]}`;
}

/** "14 Dec" */
export function formatDayMonth(iso: ISODate): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

/** Human label relative to `today`: Today, Tomorrow, Yesterday, Saturday (within a week) or "Mon 14 Dec". */
export function relativeDay(iso: ISODate, today: ISODate): string {
  const diff = diffDays(today, iso);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return WEEKDAY_LONG[weekday(iso)];
  return formatShort(iso);
}

/** relativeDay for use mid-sentence: "by tomorrow", "by Saturday", "by Mon 14 Dec". */
export function relativeDayInline(iso: ISODate, today: ISODate): string {
  const label = relativeDay(iso, today);
  return label === 'Today' || label === 'Tomorrow' || label === 'Yesterday' ? label.toLowerCase() : label;
}

/** The day in a page address, or today when it's missing or not a date. */
export function pickedDay(param: string | undefined, today: ISODate): ISODate {
  return param && /^\d{4}-\d{2}-\d{2}$/.test(param) && !Number.isNaN(Date.parse(param)) ? param : today;
}
