/**
 * Purchases logged at the till (Apple Pay shortcut or manually) before the statement arrives.
 * They count against their envelope immediately, then get matched to the real card charge.
 */

import { diffDays } from '../dates';
import type { Txn } from './analysis';
import { categorize } from './categories';
import type { EnvTxn } from './envelopes';

export type Pending = {
  id: string;
  envelope_id: string | null;
  account_id: string | null;
  amount_cents: number;
  merchant: string | null;
  purchase_date: string;
  logged_by: string | null;
  matched_txn_id: string | null;
  dismissed: boolean;
  created_at: string;
};

export const isOpen = (p: Pick<Pending, 'matched_txn_id' | 'dismissed'>) => !p.matched_txn_id && !p.dismissed;

/** Prefix that marks pending entries when they're mixed in with real transactions. */
export const PENDING_PREFIX = 'pending:';

/**
 * Amount from a shortcut or a person: "$52.30", "CA$1,052.30", "52.30", "52,30" → cents.
 * Returns null for anything that isn't a positive amount.
 */
export function parseAmount(raw: string | null | undefined): number | null {
  if (!raw) return null;
  let s = raw.trim().replace(/[^\d.,-]/g, '');
  if (!s) return null;
  // "52,30" (comma as decimal separator) vs "1,052.30" (comma as thousands)
  if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

/** Pending purchases shaped like spending transactions so envelope maths treats them the same. */
export function pendingAsTxns(pending: Pending[], fallbackCardId: string | null, splitIds: Set<string> = new Set()): EnvTxn[] {
  return pending.filter(isOpen).map((p) => ({
    id: `${PENDING_PREFIX}${p.id}`,
    account_id: p.account_id ?? fallbackCardId ?? 'pending',
    statement_id: null,
    txn_date: p.purchase_date,
    description: p.merchant ?? '',
    amount_cents: -p.amount_cents,
    kind: 'spend',
    category: categorize(p.merchant ?? '') ?? 'Other',
    transfer_pair_id: null,
    envelope_id: p.envelope_id,
    // "Do later": no envelope and no split yet — don't let rules guess
    unsorted: !p.envelope_id && !splitIds.has(p.id),
  }));
}

const words = (s: string) => new Set(s.toUpperCase().split(/[^A-Z]+/).filter((w) => w.length >= 3));

/**
 * Match open pending purchases to imported card charges: same amount, on the same card when
 * known, posted between 2 days before and 7 days after the purchase. Closest date wins, with a
 * shared merchant word as a tie-breaker. Each charge matches at most one purchase.
 */
export function matchPending(pending: Pending[], txns: Txn[], alreadyMatched: Set<string> = new Set()): [string, string][] {
  const charges = txns.filter((t) => (t.kind === 'spend' || t.kind === 'fee') && !alreadyMatched.has(t.id));
  const candidates: { p: string; t: string; score: number }[] = [];
  for (const p of pending.filter(isOpen)) {
    for (const t of charges) {
      if (-t.amount_cents !== p.amount_cents) continue;
      if (p.account_id && t.account_id !== p.account_id) continue;
      const gap = diffDays(p.purchase_date, t.txn_date);
      if (gap < -2 || gap > 7) continue;
      const shared = p.merchant ? [...words(p.merchant)].some((w) => words(t.description).has(w)) : false;
      candidates.push({ p: p.id, t: t.id, score: Math.abs(gap) - (shared ? 0.5 : 0) });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  const usedP = new Set<string>();
  const usedT = new Set<string>();
  const out: [string, string][] = [];
  for (const c of candidates) {
    if (usedP.has(c.p) || usedT.has(c.t)) continue;
    usedP.add(c.p);
    usedT.add(c.t);
    out.push([c.p, c.t]);
  }
  return out;
}
