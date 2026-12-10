/** Breakdowns, monthly totals and transfer matching over imported transactions. */

import { diffDays } from '../dates';
import type { TxnKind } from './statement';

export type Txn = {
  id: string;
  account_id: string;
  statement_id: string | null;
  txn_date: string;
  description: string;
  amount_cents: number;
  kind: TxnKind;
  category: string;
  transfer_pair_id: string | null;
};

/** Months (YYYY-MM) that have transactions, newest first. */
export function monthsWithData(txns: Pick<Txn, 'txn_date'>[]): string[] {
  return [...new Set(txns.map((t) => t.txn_date.slice(0, 7)))].sort().reverse();
}

export const isSpending = (t: Pick<Txn, 'kind'>) => t.kind === 'spend' || t.kind === 'fee' || t.kind === 'refund';

/** Net spending per category (refunds reduce their category), largest first. Transfers and income excluded. */
export function categoryBreakdown(txns: Txn[]): { category: string; cents: number; count: number }[] {
  const map = new Map<string, { cents: number; count: number }>();
  for (const t of txns) {
    if (!isSpending(t)) continue;
    const row = map.get(t.category) ?? { cents: 0, count: 0 };
    row.cents += -t.amount_cents;
    row.count += 1;
    map.set(t.category, row);
  }
  return [...map.entries()]
    .map(([category, v]) => ({ category, ...v }))
    .filter((r) => r.cents !== 0)
    .sort((a, b) => b.cents - a.cents);
}

export type Totals = { income: number; spending: number; transfersIn: number; transfersOut: number; net: number };

export function totals(txns: Txn[]): Totals {
  const t: Totals = { income: 0, spending: 0, transfersIn: 0, transfersOut: 0, net: 0 };
  for (const x of txns) {
    if (x.kind === 'income') t.income += x.amount_cents;
    else if (x.kind === 'transfer') {
      if (x.amount_cents > 0) t.transfersIn += x.amount_cents;
      else t.transfersOut += -x.amount_cents;
    } else if (x.kind !== 'trade') t.spending += -x.amount_cents;
    t.net += x.amount_cents;
  }
  return t;
}

/**
 * Find money that moved between two of our own accounts: an outflow on one account and an
 * equal inflow on another within 3 days, where at least one side looks like a transfer
 * (a card payment, "Transfer in", …). Closest dates are paired first; each row pairs once.
 */
export function findTransferPairs(txns: Txn[], maxDays = 3): [string, string][] {
  const open = txns.filter((t) => !t.transfer_pair_id);
  const outs = open.filter((t) => t.amount_cents < 0);
  const ins = open.filter((t) => t.amount_cents > 0);
  const candidates: { out: Txn; in: Txn; gap: number }[] = [];
  for (const o of outs) {
    for (const i of ins) {
      if (i.account_id === o.account_id || i.amount_cents !== -o.amount_cents) continue;
      if (o.kind !== 'transfer' && i.kind !== 'transfer') continue;
      const gap = Math.abs(diffDays(o.txn_date, i.txn_date));
      if (gap <= maxDays) candidates.push({ out: o, in: i, gap });
    }
  }
  candidates.sort((a, b) => a.gap - b.gap || a.out.txn_date.localeCompare(b.out.txn_date));
  const used = new Set<string>();
  const pairs: [string, string][] = [];
  for (const c of candidates) {
    if (used.has(c.out.id) || used.has(c.in.id)) continue;
    used.add(c.out.id);
    used.add(c.in.id);
    pairs.push([c.out.id, c.in.id]);
  }
  return pairs;
}

export type Flow = { from: string | null; to: string | null; cents: number; count: number };

/**
 * Where transferred money went, as account → account totals. Unpaired transfers have an unknown
 * side (null): "Transfer in" from an account that hasn't been uploaded, for example.
 */
export function transferFlows(txns: Txn[]): Flow[] {
  const byId = new Map(txns.map((t) => [t.id, t]));
  const flows = new Map<string, Flow>();
  const add = (from: string | null, to: string | null, cents: number) => {
    const key = `${from}>${to}`;
    const f = flows.get(key) ?? { from, to, cents: 0, count: 0 };
    f.cents += cents;
    f.count += 1;
    flows.set(key, f);
  };
  for (const t of txns) {
    if (t.kind !== 'transfer') continue;
    const pair = t.transfer_pair_id ? byId.get(t.transfer_pair_id) : undefined;
    if (pair) {
      if (t.amount_cents < 0) add(t.account_id, pair.account_id, -t.amount_cents); // count each pair once
    } else if (t.amount_cents < 0) add(t.account_id, null, -t.amount_cents);
    else add(null, t.account_id, t.amount_cents);
  }
  return [...flows.values()].sort((a, b) => b.cents - a.cents);
}

export function formatMoney(cents: number, opts: { sign?: boolean; currency?: string } = {}): string {
  const abs = Math.abs(cents) / 100;
  const s = abs.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sign = cents < 0 ? '−' : opts.sign && cents > 0 ? '+' : '';
  return `${sign}$${s}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
