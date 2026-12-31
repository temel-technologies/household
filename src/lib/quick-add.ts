/**
 * Reads loosely typed English ("gift for the new baby by saturday, call mum, bins every tuesday")
 * into one or more tasks. Runs on the device: nothing typed leaves the app until it's saved.
 */

import {
  addDays,
  addMonths,
  diffDays,
  endOfMonth,
  ISODate,
  maxDate,
  nextWeekday,
  startOfMonth,
  startOfWeek,
} from './dates';
import { defaultRemindDays } from './defaults';
import type { Frequency, WindowKind } from './recurrence';
import type { TaskDraft } from './types';

export type Repeat = {
  frequency: Exclude<Frequency, 'once'>;
  window_kind: WindowKind;
  interval_days?: number;
  weekday?: number;
  /** monthly on a set date */
  day_of_month?: number;
};

export type QuickTask = {
  title: string;
  /** last day it can be done; null = no date yet. Repeating tasks don't use it. */
  due: ISODate | null;
  repeat: Repeat | null;
  assignee: string | null;
  effort: number;
};

type Person = { user_id: string; display_name: string };
export type QuickContext = { today: ISODate; members: Person[]; me: string | null };

/** A one-off joins the to-do list this many days before it's due. */
const LEAD_DAYS = 7;
const MAX_TITLE = 120;

const DAY = '(mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?';
const FULL_DAY = '(monday|tuesday|wednesday|thursday|friday|saturday|sunday)';
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const BY = '(?:(by|before|on|for|until|this|due)\\s+)?(?:the\\s+)?';
const END = '(?=$|[\\s,.!?])';

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMBER_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const NUM = `(\\d{1,3}|${Object.keys(NUMBER_WORDS).join('|')})`;

const toNumber = (s: string) => NUMBER_WORDS[s.toLowerCase()] ?? Number(s);
const dayIndex = (s: string) => DAY_KEYS.indexOf(s.slice(0, 3).toLowerCase());
const re = (body: string) => new RegExp(`(?:^|\\s)${body}${END}`, 'i');
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Words that usually start a chore; "and"/"," only split a sentence in front of one of these. */
const VERBS = new Set(
  (
    'add arrange ask assemble bake book buy call cancel change check chase clean clear collect cook declutter defrost deliver donate ' +
    'drop dust email empty feed fill find finish fix fold get give go grab hang hoover install invite iron make message mop mow move ' +
    'order organise organize pack paint pay phone pick plan plant post prep prepare print put remove renew repair replace reply return ' +
    'ring schedule sell send service set sort start swap sweep take tell text throw tidy top update vacuum walk wash water wipe wrap write'
  ).split(' '),
);

const LEAD_IN =
  /^(?:(?:ok|okay|also|and|then|plus|oh|so|please|pls|todo|to do|to-do)[\s:,-]+)*(?:(?:(?:we|i)(?:'ve|’ve)?\s+)?(?:really\s+)?(?:need to|have to|has to|got to|gotta|should|must|want to|gonna|going to)\s+|(?:don'?t|don’t|do not|dont)\s+forget\s+(?:to\s+)?|remember\s+(?:to\s+)?|remind\s+(?:me|us)\s+(?:to\s+|about\s+)?|can (?:you|we|someone)\s+|(?:i|we)(?:'ll|’ll| will)\s+)?(?:please\s+)?/i;

/** "we need a gift" → "get a gift" */
const NEEDS_THING = /^(?:(?:we|i)(?:'ve|’ve)?\s+)?(?:really\s+)?need\s+(?!to\b)(?:some\s+)?/i;

/** Mine only when it clearly says so; "we need to" stays up for grabs. */
const MINE = /^(?:(?:ok|okay|also|and|then|so)\s+)?(?:i(?:'ll|’ll| will| need to| have to| should| must|'ve got to|’ve got to)\s|remind me\s)/i;

type Found = { due?: ISODate; repeat?: Repeat; assignee?: string; rest: string };

/** Pulls a repeat, a date and a person out of a phrase; `rest` is what's left. */
function extract(input: string, ctx: QuickContext): Found {
  const { today } = ctx;
  let rest = input;
  const out: Found = { rest };
  const take = (r: RegExp): RegExpMatchArray | null => {
    const m = rest.match(r);
    if (m) rest = `${rest.slice(0, m.index)} ${rest.slice(m.index! + m[0].length)}`.trim();
    return m;
  };

  // who
  const names = ctx.members.map((m) => ({ id: m.user_id, name: escape(m.display_name.trim()) })).filter((m) => m.name);
  if (ctx.me) names.push({ id: ctx.me, name: 'me' });
  for (const { id, name } of names) {
    const asked =
      name === 'me'
        ? null
        : (take(new RegExp(`^(?:ask|get|tell)\\s+${name}\\s+to\\s+`, 'i')) ??
          take(new RegExp(`^${name}\\s+(?:to|needs to|has to|should|can|will|must)\\s+`, 'i')));
    if (asked ?? take(re(`@${name}`)) ?? take(new RegExp(`\\s+[-–—]\\s*${name}$`, 'i'))) {
      out.assignee = id;
      break;
    }
  }
  if (!out.assignee && ctx.me && MINE.test(rest)) out.assignee = ctx.me;

  // how often
  let m: RegExpMatchArray | null;
  if ((m = take(re(`(?:every|each)\\s+(?:other|second|2nd)\\s+(day|week|${DAY})`)))) {
    const unit = m[1].toLowerCase();
    if (unit === 'day') out.repeat = { frequency: 'every_n_days', window_kind: 'span', interval_days: 2 };
    else if (unit === 'week') out.repeat = { frequency: 'fortnightly', window_kind: 'week' };
    else out.repeat = { frequency: 'fortnightly', window_kind: 'day', weekday: dayIndex(unit) };
  } else if ((m = take(re(`(?:every|each)\\s+${NUM}\\s+(day|week)s?`)))) {
    const n = toNumber(m[1]) * (m[2].toLowerCase() === 'week' ? 7 : 1);
    if (n <= 1) out.repeat = { frequency: 'daily', window_kind: 'day' };
    else if (n === 7) out.repeat = { frequency: 'weekly', window_kind: 'week' };
    else if (n === 14 && m[2].toLowerCase() === 'week') out.repeat = { frequency: 'fortnightly', window_kind: 'week' };
    else out.repeat = { frequency: 'every_n_days', window_kind: 'span', interval_days: Math.min(n, 365) };
  } else if ((m = take(re(`(?:(?:every|each)\\s+month|monthly)(?:\\s+on)?\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?`))) ??
    (m = take(re(`(?:on\\s+)?the\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+of\\s+(?:every|each)\\s+month`)))) {
    out.repeat = { frequency: 'monthly', window_kind: 'day', day_of_month: Math.min(31, Math.max(1, Number(m[1]))) };
  } else if (take(re('(?:(?:every|each)\\s+(?:day|night|morning|evening)|daily|nightly)'))) {
    out.repeat = { frequency: 'daily', window_kind: 'day' };
  } else if (take(re('(?:every|each)\\s+weekend'))) {
    out.repeat = { frequency: 'weekly', window_kind: 'weekend' };
  } else if ((m = take(re(`(?:every|each)\\s+${DAY}`)) ?? take(re('(?:on\\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)s')))) {
    out.repeat = { frequency: 'weekly', window_kind: 'day', weekday: dayIndex(m[1]) };
  } else if (take(re('(?:fortnightly|(?:every|each)\\s+fortnight)'))) {
    out.repeat = { frequency: 'fortnightly', window_kind: 'week' };
  } else if (take(re('(?:(?:every|each)\\s+week|weekly|once a week)'))) {
    out.repeat = { frequency: 'weekly', window_kind: 'week' };
  } else if (take(re('(?:(?:every|each)\\s+month|monthly|once a month)'))) {
    out.repeat = { frequency: 'monthly', window_kind: 'month' };
  }

  // by when ("before Saturday" means Friday)
  if (!out.repeat) {
    const nextMonday = addDays(startOfWeek(today), 7);
    const before = (word: string | undefined, date: ISODate) => (word?.toLowerCase() === 'before' ? maxDate(today, addDays(date, -1)) : date);
    const dayOfMonth = (day: number, month?: number): ISODate | null => {
      const make = (first: ISODate) => (day >= 1 && addDays(first, day - 1) <= endOfMonth(first) ? addDays(first, day - 1) : null);
      if (month === undefined) {
        const here = make(startOfMonth(today));
        return here && here >= today ? here : make(addMonths(startOfMonth(today), 1));
      }
      const year = Number(today.slice(0, 4));
      const first = (y: number) => `${y}-${String(month + 1).padStart(2, '0')}-01`;
      const here = make(first(year));
      return here && here >= today ? here : make(first(year + 1));
    };
    const patterns: [RegExp, (x: RegExpMatchArray) => ISODate | null][] = [
      [re(`${BY}(?:day after tomorrow)`), (x) => before(x[1], addDays(today, 2))],
      [re(`${BY}(?:tomorrow|tmrw|tmr|tomoz)(?:\\s+(?:morning|afternoon|evening|night))?`), (x) => before(x[1], addDays(today, 1))],
      [re(`${BY}(?:today|tonight|asap|(?:this\\s+)?(?:morning|afternoon|evening))`), () => today],
      [re(`${BY}next\\s+weekend`), (x) => before(x[1], addDays(nextMonday, x[1]?.toLowerCase() === 'before' ? 5 : 6))],
      [re(`${BY}(?:this\\s+)?weekend`), (x) => before(x[1], x[1]?.toLowerCase() === 'before' ? nextWeekday(today, 6) : nextWeekday(today, 0))],
      [re(`${BY}next\\s+week`), (x) => before(x[1], x[1]?.toLowerCase() === 'before' ? nextMonday : addDays(nextMonday, 6))],
      [re(`${BY}(?:this\\s+week|end of (?:the|this) week)`), () => addDays(startOfWeek(today), 6)],
      [re(`${BY}next\\s+month`), () => endOfMonth(addMonths(startOfMonth(today), 1))],
      [re(`${BY}(?:this\\s+month|end of (?:the|this) month|month end)`), () => endOfMonth(today)],
      [re(`(?:with)?in\\s+(?:the next\\s+)?${NUM}\\s+(day|week)s?(?:\\s+time)?`), (x) => addDays(today, toNumber(x[1]) * (x[2].toLowerCase() === 'week' ? 7 : 1))],
      [re(`${BY}next\\s+${DAY}`), (x) => before(x[1], nextWeekday(nextMonday, dayIndex(x[2])))],
      [re(`${BY}(?:${DAY}\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}`), (x) => {
        const d = dayOfMonth(Number(x[3]), MONTH_KEYS.indexOf(x[4].slice(0, 3).toLowerCase()));
        return d && before(x[1], d);
      }],
      [re(`${BY}(?:${DAY}\\s+)?${MONTH}\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?`), (x) => {
        const d = dayOfMonth(Number(x[4]), MONTH_KEYS.indexOf(x[3].slice(0, 3).toLowerCase()));
        return d && before(x[1], d);
      }],
      [re(`(by|before|on|due)\\s+the\\s+(\\d{1,2})(?:st|nd|rd|th)`), (x) => {
        const d = dayOfMonth(Number(x[2]));
        return d && before(x[1], d);
      }],
      [re(`${BY}${FULL_DAY}`), (x) => before(x[1], nextWeekday(today, dayIndex(x[2])))],
      // short day names need a lead word, so "sun cream" and "sat nav" stay as they are
      [re(`(by|before|on|this|due)\\s+${DAY}`), (x) => before(x[1], nextWeekday(today, dayIndex(x[2])))],
    ];
    const hits = patterns
      .map(([r, read], order) => {
        const x = rest.match(r);
        const date = x ? read(x) : null;
        return x && date ? { r, date, order, deadline: /^\s*(by|before|due)\b/i.test(x[0]) } : null;
      })
      .filter((x) => x !== null)
      // "get cake by friday for the party on saturday": the deadline wins
      .sort((a, b) => Number(b.deadline) - Number(a.deadline) || a.order - b.order);
    if (hits.length) {
      take(hits[0].r);
      out.due = hits[0].date;
    }
  }

  out.rest = rest;
  return out;
}

function cleanTitle(raw: string): string {
  let s = raw.replace(/\s+/g, ' ').trim().replace(/^[\s,;:.–—-]+/, '');
  s = NEEDS_THING.test(s) ? s.replace(NEEDS_THING, 'get ') : s.replace(LEAD_IN, '');
  s = s
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/[\s,;:.–—-]+$/, '')
    .trim();
  return s ? (s[0].toUpperCase() + s.slice(1)).slice(0, MAX_TITLE) : '';
}

/** A light guess so points stay roughly right; it can be changed before adding. */
function guessEffort(title: string): number {
  if (/^(call|text|email|message|phone|ring|reply|pay|book|post|renew|cancel|order)\b/i.test(title)) return 1;
  if (/\b(deep clean|declutter|paint|assemble|move house|clear out)\b/i.test(title)) return 4;
  return 2;
}

/** Does this look like the start of a new chore? */
function startsTask(s: string, ctx: QuickContext): boolean {
  const text = s.trim();
  const lead = text.match(LEAD_IN)?.[0].trim() ?? '';
  if (/\b(need to|have to|should|must|forget|remember|remind|got to|gotta)\b/i.test(lead)) return true;
  if (/^i(?:'|’)?ll\s/i.test(text) || NEEDS_THING.test(text)) return true;
  if (ctx.members.some((m) => new RegExp(`^${escape(m.display_name.trim())}\\s+(?:to|needs to|has to|should|can|will|must)\\s`, 'i').test(text))) return true;
  const first = text.slice(lead.length).trim().split(/[\s,]/)[0]?.toLowerCase() ?? '';
  return VERBS.has(first);
}

/** Splits one line at commas / "and" / "then", but only in front of a new chore: "milk, eggs and bread" stays whole. */
function splitLine(line: string, ctx: QuickContext): string[] {
  const parts: string[] = [];
  let from = 0;
  const joiner = /[.!?]+\s+|\s*,\s*(?:and\s+|then\s+|also\s+)*|\s+(?:and then|and also|and|then|also|plus)\s+|\s*&\s*/gi;
  for (let m = joiner.exec(line); m; m = joiner.exec(line)) {
    const left = line.slice(from, m.index).trim();
    const right = line.slice(m.index + m[0].length);
    // "wash and fold laundry", "pick up and drop off the kids" are one job
    const leftIsWhole = left.split(/\s+/).length >= 2 && !/^\w+\s+(up|off|out|down|away)$/i.test(left);
    if (left && (leftIsWhole || /[,.!?]/.test(m[0])) && startsTask(right, ctx)) {
      parts.push(left);
      from = m.index + m[0].length;
    }
  }
  parts.push(line.slice(from).trim());
  return parts.filter(Boolean);
}

export function parseTasks(input: string, ctx: QuickContext): QuickTask[] {
  const out: QuickTask[] = [];
  const lines = input
    .split(/\n|;/)
    .map((l) => l.replace(/^\s*(?:[-*•–]|\d+[.)]|\[\s?\])\s+/, '').trim())
    .filter(Boolean);

  // "This weekend: clean the car, mow the lawn" applies to everything on that line, or to the lines under it when it stands alone
  let listed: Found | null = null;
  for (let line of lines) {
    let shared = listed;
    const heading = line.match(/^([^:]{2,30}):\s*(.*)$/);
    if (heading) {
      const person = ctx.members.find((m) => m.display_name.trim().toLowerCase() === heading[1].trim().toLowerCase());
      const found: Found = person ? { assignee: person.user_id, rest: '' } : extract(heading[1], ctx);
      if (!found.rest.trim()) {
        shared = found;
        line = heading[2];
        if (!line) {
          listed = found;
          continue;
        }
      }
    }
    for (const part of splitLine(line, ctx)) {
      const found = extract(part, ctx);
      const title = cleanTitle(found.rest);
      if (!title) continue;
      const repeat = found.repeat ?? (found.due ? null : (shared?.repeat ?? null));
      out.push({
        title,
        repeat,
        due: repeat ? null : (found.due ?? shared?.due ?? null),
        assignee: found.assignee ?? shared?.assignee ?? null,
        effort: guessEffort(title),
      });
    }
  }
  return out;
}

/** When a one-off joins the list: a week before it's due, never before today. */
export function opensOn(due: ISODate | null, today: ISODate): ISODate {
  return due && diffDays(today, due) > LEAD_DAYS ? addDays(due, -LEAD_DAYS) : today;
}

export function toTaskDraft(t: QuickTask, today: ISODate): TaskDraft {
  const r = t.repeat;
  return {
    title: t.title,
    notes: null,
    effort: t.effort,
    frequency: r?.frequency ?? 'once',
    window_kind: r?.window_kind ?? 'span',
    interval_days: r?.interval_days ?? null,
    weekday: r?.weekday ?? null,
    // monthly dates are anchored in January (31 days) so any day of the month is valid
    start_date: r ? (r.day_of_month ? `${today.slice(0, 4)}-01-${String(r.day_of_month).padStart(2, '0')}` : today) : opensOn(t.due, today),
    due_date: r ? null : t.due,
    default_assignee: t.assignee,
    remind_days_before: defaultRemindDays(t.effort),
  };
}

/** Quick picks for a one-off's date. */
export function duePresets(today: ISODate): { label: string; due: ISODate | null }[] {
  const all = [
    { label: 'No date yet', due: null },
    { label: 'Today', due: today },
    { label: 'Tomorrow', due: addDays(today, 1) },
    { label: 'This weekend', due: nextWeekday(today, 0) },
    { label: 'Next week', due: addDays(startOfWeek(today), 13) },
  ];
  // on a Saturday or Sunday "This weekend" is already Today or Tomorrow
  return all.filter((x, i) => x.due === null || all.findIndex((y) => y.due === x.due) === i);
}
