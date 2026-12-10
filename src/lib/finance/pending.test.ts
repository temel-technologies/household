import { describe, expect, it } from 'vitest';

import type { Txn } from './analysis';
import { envelopeSpending } from './envelopes';
import { matchPending, parseAmount, Pending, pendingAsTxns } from './pending';

const VISA = 'visa';

const pending = (id: string, amount_cents: number, purchase_date: string, extra: Partial<Pending> = {}): Pending => ({
  id,
  envelope_id: null,
  account_id: null,
  amount_cents,
  merchant: null,
  purchase_date,
  logged_by: null,
  matched_txn_id: null,
  dismissed: false,
  created_at: '',
  ...extra,
});

const charge = (id: string, amount_cents: number, txn_date: string, description = 'X', account_id = VISA): Txn => ({
  id,
  account_id,
  statement_id: 's',
  txn_date,
  description,
  amount_cents,
  kind: 'spend',
  category: 'Other',
  transfer_pair_id: null,
});

describe('parseAmount', () => {
  it('reads what a shortcut or a person types', () => {
    expect(parseAmount('$52.30')).toBe(5230);
    expect(parseAmount('CA$1,052.30')).toBe(105230);
    expect(parseAmount('52,30')).toBe(5230);
    expect(parseAmount(' 12 ')).toBe(1200);
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
  });
});

describe('matchPending', () => {
  it('matches the same amount posted a few days later', () => {
    expect(matchPending([pending('p1', 5230, '2026-12-10')], [charge('t1', -5230, '2026-12-12')])).toEqual([['p1', 't1']]);
  });

  it('ignores different amounts, other cards and charges too far away', () => {
    const p = [pending('p1', 5230, '2026-12-10', { account_id: VISA })];
    expect(matchPending(p, [charge('t1', -5231, '2026-12-10')])).toEqual([]);
    expect(matchPending(p, [charge('t2', -5230, '2026-12-10', 'X', 'other-card')])).toEqual([]);
    expect(matchPending(p, [charge('t3', -5230, '2026-12-25')])).toEqual([]);
  });

  it('two identical purchases each get their own charge; merchant breaks ties', () => {
    const p = [
      pending('coffee', 450, '2026-12-10', { merchant: 'Sample Cafe' }),
      pending('snack', 450, '2026-12-10', { merchant: 'Corner Store' }),
    ];
    const t = [charge('t-store', -450, '2026-12-11', 'CORNER STORE 22'), charge('t-cafe', -450, '2026-12-11', 'SAMPLE CAFE #9')];
    expect(Object.fromEntries(matchPending(p, t))).toEqual({ coffee: 't-cafe', snack: 't-store' });
  });

  it('skips matched and dismissed entries, and charges already claimed', () => {
    const p = [pending('done', 100, '2026-12-10', { matched_txn_id: 'x' }), pending('gone', 100, '2026-12-10', { dismissed: true }), pending('open', 100, '2026-12-10')];
    expect(matchPending(p, [charge('t1', -100, '2026-12-10'), charge('t2', -100, '2026-12-10')], new Set(['t1']))).toEqual([['open', 't2']]);
  });
});

describe('do later', () => {
  it('keeps an unsorted purchase out of every envelope, even when a rule would match', () => {
    const ctx = { cardIds: new Set([VISA]), links: [], rules: [{ rule_type: 'category' as const, pattern: 'Dining', envelope_id: 'dates' }] };
    const [t] = pendingAsTxns([pending('p1', 1250, '2026-12-10', { merchant: 'SAMPLE CAFE' })], VISA);
    expect(t.unsorted).toBe(true);
    expect(envelopeSpending([t], ctx).get('dates')).toBeUndefined();
    expect(envelopeSpending([t], ctx).get(null)?.cents).toBe(1250);
  });
});

describe('pending in envelopes', () => {
  it('counts open pending purchases against their envelope as card spending', () => {
    const ctx = { cardIds: new Set([VISA]), links: [], rules: [] };
    const txns = pendingAsTxns(
      [pending('p1', 3800, '2026-12-10', { envelope_id: 'personal' }), pending('p2', 999, '2026-12-10', { envelope_id: 'personal', dismissed: true })],
      VISA,
    );
    expect(envelopeSpending(txns, ctx).get('personal')).toMatchObject({ cents: 3800, viaCard: 3800, pending: 3800 });
  });
});
