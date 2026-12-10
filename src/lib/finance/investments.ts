/**
 * Contributions to investment accounts (TFSA, RRSP, FHSA…). A contribution is money moved into the
 * account and a withdrawal money moved out: transfers on the investment account itself, whether they
 * came from its uploaded statement or were added by hand. Registered-account room is counted per
 * calendar year, so everything is grouped by year.
 */

import type { Txn } from './analysis';

export type ContributionYear = { year: string; contributed: number; withdrawn: number; count: number };
export type Contributions = {
  years: ContributionYear[];
  contributed: number;
  withdrawn: number;
  /** dividends and interest earned inside the account */
  earned: number;
};

export function contributions(txns: Txn[], accountId: string): Contributions {
  const years = new Map<string, ContributionYear>();
  let contributed = 0;
  let withdrawn = 0;
  let earned = 0;
  for (const t of txns) {
    if (t.account_id !== accountId) continue;
    if (t.kind === 'income') earned += t.amount_cents;
    if (t.kind !== 'transfer') continue;
    const year = t.txn_date.slice(0, 4);
    const y = years.get(year) ?? { year, contributed: 0, withdrawn: 0, count: 0 };
    if (t.amount_cents > 0) {
      y.contributed += t.amount_cents;
      contributed += t.amount_cents;
    } else {
      y.withdrawn += -t.amount_cents;
      withdrawn += -t.amount_cents;
    }
    y.count += 1;
    years.set(year, y);
  }
  return { years: [...years.values()].sort((a, b) => b.year.localeCompare(a.year)), contributed, withdrawn, earned };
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
