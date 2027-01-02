import { formatShort, ISODate } from '../dates';

export type Receipt = {
  id: string;
  /** the day parked; null until it's read or typed in */
  receipt_date: ISODate | null;
  /** possible days when the receipt could be read two ways */
  date_options: ISODate[];
  amount_cents: number | null;
  file_name: string;
  downloaded_at: string | null;
  submitted_at: string | null;
  created_at: string;
};

export type Filter = 'todo' | 'done' | 'all';

export type DayGroup = { date: ISODate | null; title: string; totalCents: number; receipts: Receipt[] };

const total = (rs: Receipt[]) => rs.reduce((sum, r) => sum + (r.amount_cents ?? 0), 0);

/** One group per day, newest first, with undated receipts on top because they need something from you. */
export function groupByDay(receipts: Receipt[], filter: Filter): DayGroup[] {
  const shown = receipts.filter((r) => filter === 'all' || (filter === 'done') === !!r.submitted_at);
  const days = [...new Set(shown.map((r) => r.receipt_date))].sort((a, b) => (a === null ? -1 : b === null ? 1 : b.localeCompare(a)));
  return days.map((date) => {
    const rows = shown
      .filter((r) => r.receipt_date === date)
      .sort((a, b) => a.file_name.localeCompare(b.file_name, undefined, { numeric: true }) || a.id.localeCompare(b.id));
    return { date, title: date ? formatShort(date) : 'Needs a date', totalCents: total(rows), receipts: rows };
  });
}

export function totals(receipts: Receipt[]) {
  const done = receipts.filter((r) => r.submitted_at);
  const todo = receipts.filter((r) => !r.submitted_at);
  return { todoCents: total(todo), doneCents: total(done), todoCount: todo.length, doneCount: done.length };
}

/** Has everything a claim needs. */
export const isComplete = (r: Receipt) => r.receipt_date !== null && r.amount_cents !== null;

/** The next one to submit, in list order after `id`, starting again from the top. */
export function nextToSubmit(receipts: Receipt[], id: string): Receipt | null {
  const order = groupByDay(receipts, 'all').flatMap((g) => g.receipts);
  const at = order.findIndex((r) => r.id === id);
  return [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].find((r) => !r.submitted_at && isComplete(r)) ?? null;
}

/** "2026-12-29_18.00.jpg": date first so files sort by day, and no "$" or spaces, which some upload forms reject. */
export function downloadName(r: Pick<Receipt, 'receipt_date' | 'amount_cents'>): string {
  return `${r.receipt_date ?? 'no-date'}_${r.amount_cents === null ? 'no-total' : (r.amount_cents / 100).toFixed(2)}.jpg`;
}

/** What the list calls it: the download name, or the original file name until the date and price are known. */
export const displayName = (r: Receipt) => (isComplete(r) ? downloadName(r) : r.file_name);

/** "$18", "18.5" or "18,50" to cents; null when it isn't an amount. */
export function parseAmount(text: string): number | null {
  let s = text.replace(/[$\s]/g, '');
  // a comma is a decimal point only in "18,50"; in "1,234.50" it separates thousands
  s = /^\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return cents <= 10_000_000 ? cents : null;
}

export const isISODate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
