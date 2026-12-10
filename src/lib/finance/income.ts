/**
 * Expected income: each source (a paycheque, a monthly top-up, a quarterly stock vest…) has an
 * amount and a schedule. From those we list the payments due in a date range, and check each past
 * one against the deposits on uploaded statements.
 *
 * Schedules:
 *   biweekly     every 14 days from start_date
 *   semimonthly  on each day in days_of_month (e.g. the 5th and 23rd)
 *   monthly      on days_of_month[0] (31 = the last day of shorter months)
 *   quarterly    every 3 months on start_date's day
 *   once         start_date only
 * Day-of-month payments that land on a weekend are expected the Friday before.
 */

import { addDays, addMonths, daysInMonth, diffDays, formatShort, ISODate, weekday } from '../dates';
import type { Txn } from './analysis';

export type IncomeSchedule = 'biweekly' | 'semimonthly' | 'monthly' | 'quarterly' | 'once';

export type IncomeSource = {
  id: string;
  name: string;
  amount_cents: number;
  schedule: IncomeSchedule;
  start_date: ISODate;
  days_of_month: number[] | null;
  end_date: ISODate | null;
  owner_id: string | null;
  account_id: string | null;
};

export const SCHEDULE_LABEL: Record<IncomeSchedule, string> = {
  biweekly: 'Every 2 weeks',
  semimonthly: 'Twice a month',
  monthly: 'Monthly',
  quarterly: 'Every 3 months',
  once: 'One-off',
};

/** "Twice a month · 5th & 23rd", "Every 3 months", "On Fri 18 Dec" */
export function scheduleText(s: Pick<IncomeSource, 'schedule' | 'days_of_month' | 'start_date'>): string {
  const days = (s.days_of_month ?? []).map(ordinal).join(' & ');
  if ((s.schedule === 'semimonthly' || s.schedule === 'monthly') && days) return `${SCHEDULE_LABEL[s.schedule]} · ${days}`;
  if (s.schedule === 'once') return `On ${formatShort(s.start_date)}`;
  return SCHEDULE_LABEL[s.schedule];
}

/** 1 → "1st", 23 → "23rd", 31 → "last day" */
export function ordinal(n: number): string {
  if (n >= 31) return 'last day';
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}

export type ExpectedPayment = { sourceId: string; date: ISODate; cents: number };

/** `day` of the month starting `monthStart`, clamped to the month's length, moved off a weekend to the Friday before. */
function payday(monthStart: ISODate, day: number): ISODate {
  const d = Math.min(day, daysInMonth(monthStart));
  const date = `${monthStart.slice(0, 8)}${String(d).padStart(2, '0')}`;
  const w = weekday(date);
  return w === 6 ? addDays(date, -1) : w === 0 ? addDays(date, -2) : date;
}

/** Dates the source pays on, from `from` to `to` inclusive. */
export function paymentDates(src: Pick<IncomeSource, 'schedule' | 'start_date' | 'days_of_month' | 'end_date'>, from: ISODate, to: ISODate): ISODate[] {
  const last = src.end_date && src.end_date < to ? src.end_date : to;
  const first = src.start_date > from ? src.start_date : from;
  if (first > last) return [];
  const out: ISODate[] = [];

  switch (src.schedule) {
    case 'once':
      return src.start_date >= from && src.start_date <= last ? [src.start_date] : [];
    case 'biweekly': {
      const k = Math.max(0, Math.ceil(diffDays(src.start_date, first) / 14));
      for (let d = addDays(src.start_date, k * 14); d <= last; d = addDays(d, 14)) out.push(d);
      return out;
    }
    case 'quarterly': {
      const day = Number(src.start_date.slice(8, 10));
      for (let i = 0; ; i += 3) {
        const month = addMonths(src.start_date, i);
        if (month > last) break;
        const d = `${month.slice(0, 8)}${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`;
        if (d >= first && d <= last) out.push(d);
      }
      return out;
    }
    case 'monthly':
    case 'semimonthly': {
      const days = (src.days_of_month?.length ? src.days_of_month : [Number(src.start_date.slice(8, 10))]).slice(0, src.schedule === 'monthly' ? 1 : 2);
      // start a month early: a weekend shift can pull the 1st back into the previous month
      for (let month = addMonths(first, -1); month <= last; month = addMonths(month, 1)) {
        for (const day of [...days].sort((a, b) => a - b)) {
          const d = payday(month, day);
          if (d >= first && d <= last) out.push(d);
        }
      }
      return out;
    }
  }
}

/** Every payment due from all sources between two dates, in date order. */
export function expectedPayments(sources: IncomeSource[], from: ISODate, to: ISODate): ExpectedPayment[] {
  return sources
    .flatMap((s) => paymentDates(s, from, to).map((date) => ({ sourceId: s.id, date, cents: s.amount_cents })))
    .sort((a, b) => a.date.localeCompare(b.date) || b.cents - a.cents);
}

/** How many days either side of the expected date a deposit can land. */
export const MATCH_DAYS = 6;
/** How far the deposit's amount can be from the expected amount (pay, top-ups and vests vary). */
export const MATCH_TOLERANCE = 0.5;
/** With the employer's name in the description ("AMAZON"), a deposit can be this far off and still count. */
const NAMED_TOLERANCE = 0.75;

/** Words in a source's name too general to recognise a deposit by. */
const GENERIC = new Set(['salary', 'base', 'bonus', 'income', 'payroll', 'paycheque', 'paycheck', 'monthly', 'stock', 'vest', 'vesting', 'deposit', 'transfer', 'from', 'with']);

/** Distinctive words of a source's name, e.g. "Jonathon Amazon Base Salary" → amazon, jonathon. */
function nameWords(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !GENERIC.has(w));
}

/** `past`: the date has gone by and no deposit was recognised — often it just hasn't been uploaded yet. */
export type PaymentStatus = 'received' | 'upcoming' | 'past';
export type CheckedPayment = ExpectedPayment & { status: PaymentStatus; txnId?: string; actualCents?: number };

/**
 * Check expected payments against deposits. A deposit counts when it's within MATCH_DAYS of the
 * date and MATCH_TOLERANCE of the amount (more if the description names the source, like
 * "AMAZON"), and is money into the source's own account — or, with no account set, income or an
 * unlinked transfer in on any account. Closest matches are taken first; each deposit counts once.
 */
export function checkPayments(payments: ExpectedPayment[], sources: IncomeSource[], txns: Txn[], today: ISODate): CheckedPayment[] {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const words = new Map(sources.map((s) => [s.id, nameWords(s.name)]));
  const candidates: { p: number; t: Txn; score: number }[] = [];
  payments.forEach((pay, p) => {
    const src = byId.get(pay.sourceId);
    const ws = words.get(pay.sourceId) ?? [];
    for (const t of txns) {
      if (t.amount_cents <= 0) continue;
      const named = ws.some((w) => t.description.toLowerCase().includes(w));
      const eligible = src?.account_id
        ? t.account_id === src.account_id
        : named || t.kind === 'income' || (t.kind === 'transfer' && !t.transfer_pair_id);
      if (!eligible) continue;
      const gap = Math.abs(diffDays(pay.date, t.txn_date));
      const off = Math.abs(t.amount_cents - pay.cents) / pay.cents;
      if (gap <= MATCH_DAYS && off <= (named ? NAMED_TOLERANCE : MATCH_TOLERANCE)) {
        candidates.push({ p, t, score: gap + off * 10 - (named ? 5 : 0) });
      }
    }
  });
  candidates.sort((a, b) => a.score - b.score);
  const usedTxn = new Set<string>();
  const matched = new Map<number, Txn>();
  for (const c of candidates) {
    if (matched.has(c.p) || usedTxn.has(c.t.id)) continue;
    matched.set(c.p, c.t);
    usedTxn.add(c.t.id);
  }
  return payments.map((pay, p) => {
    const t = matched.get(p);
    if (t) return { ...pay, status: 'received', txnId: t.id, actualCents: t.amount_cents };
    return { ...pay, status: pay.date > today ? 'upcoming' : 'past' };
  });
}

/** One source's typical income per month, for comparing sources on different schedules. */
export function monthlyEquivalent(src: Pick<IncomeSource, 'schedule' | 'amount_cents' | 'days_of_month'>): number {
  switch (src.schedule) {
    case 'biweekly':
      return Math.round((src.amount_cents * 26) / 12);
    case 'semimonthly':
      return src.amount_cents * Math.max(1, Math.min(2, src.days_of_month?.length ?? 2));
    case 'monthly':
      return src.amount_cents;
    case 'quarterly':
      return Math.round(src.amount_cents / 3);
    case 'once':
      return 0;
  }
}
