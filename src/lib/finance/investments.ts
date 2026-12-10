/**
 * Contributions to investment accounts (TFSA, RRSP, FHSA…). A contribution is money moved into the
 * account and a withdrawal money moved out: transfers on the investment account itself, whether they
 * came from its uploaded statement or were added by hand. Registered-account room is counted per
 * calendar year, so everything is grouped by year. The owner enters each year's limit and what was
 * contributed before tracking started; lifetime totals add what went in before the first year.
 */

import type { Txn } from './analysis';

/** What the owner can contribute in a year, and what they'd already put in before it was tracked here. */
export type YearSetting = { year: number; limit_cents: number | null; prior_cents: number };

export type ContributionYear = {
  year: string;
  /** contributed that year: `prior` (before tracking) + `tracked` (transfers in the app) */
  contributed: number;
  prior: number;
  tracked: number;
  withdrawn: number;
  count: number;
  limit: number | null;
  /** room left (negative = over the limit); null without a limit */
  left: number | null;
};

export type Contributions = {
  years: ContributionYear[];
  /** all contributions, including each year's prior amount (not the lifetime "before") */
  contributed: number;
  withdrawn: number;
  /** dividends and interest earned inside the account */
  earned: number;
  lifetime: { before: number; contributed: number; limit: number | null; left: number | null };
};

/**
 * Contributions per calendar year with the room left, and the lifetime total.
 * `currentYear` is always included so there's a row to set this year's limit on.
 */
export function contributions(
  txns: Txn[],
  accountId: string,
  opts: { years?: YearSetting[]; before?: number; lifetimeLimit?: number | null; currentYear?: string } = {},
): Contributions {
  const years = new Map<string, Omit<ContributionYear, 'contributed' | 'left'>>();
  const row = (year: string) => {
    const y = years.get(year) ?? { year, prior: 0, tracked: 0, withdrawn: 0, count: 0, limit: null };
    years.set(year, y);
    return y;
  };
  let earned = 0;
  if (opts.currentYear) row(opts.currentYear);
  for (const s of opts.years ?? []) {
    const y = row(String(s.year));
    y.prior = s.prior_cents;
    y.limit = s.limit_cents;
  }
  for (const t of txns) {
    if (t.account_id !== accountId) continue;
    if (t.kind === 'income') earned += t.amount_cents;
    if (t.kind !== 'transfer') continue;
    const y = row(t.txn_date.slice(0, 4));
    if (t.amount_cents > 0) y.tracked += t.amount_cents;
    else y.withdrawn += -t.amount_cents;
    y.count += 1;
  }
  const list: ContributionYear[] = [...years.values()]
    .map((y) => {
      const contributed = y.prior + y.tracked;
      return { ...y, contributed, left: y.limit === null ? null : y.limit - contributed };
    })
    .sort((a, b) => b.year.localeCompare(a.year));
  const contributed = list.reduce((s, y) => s + y.contributed, 0);
  const withdrawn = list.reduce((s, y) => s + y.withdrawn, 0);
  const before = opts.before ?? 0;
  const limit = opts.lifetimeLimit ?? null;
  return {
    years: list,
    contributed,
    withdrawn,
    earned,
    lifetime: { before, contributed: before + contributed, limit, left: limit === null ? null : limit - before - contributed },
  };
}

/** What a hand-entered contribution or withdrawal is stored as on the investment account. */
export function contributionRow(input: { cents: number; date: string; withdrawal: boolean; fromName?: string | null; note?: string | null }) {
  const label = input.withdrawal ? 'Withdrawal' : 'Contribution';
  const other = input.fromName ? ` ${input.withdrawal ? 'to' : 'from'} ${input.fromName}` : '';
  return {
    txn_date: input.date,
    description: `${label}${other}`,
    amount_cents: input.withdrawal ? -Math.abs(input.cents) : Math.abs(input.cents),
    kind: 'transfer' as const,
    category: 'Transfer',
    raw_type: 'MANUAL',
    note: input.note?.trim() || null,
  };
}
