import { describe, expect, it } from 'vitest';

import { allocate, EnvelopeContext, envelopeSpending, EnvTxn, settleStatement } from './envelopes';
import { centsFromPercents, evenPercents, evenSplit } from './split';

describe('split helpers', () => {
  it('turns percents into cents that add up exactly', () => {
    expect(centsFromPercents(1000, [50, 50])).toEqual([500, 500]);
    const thirds = centsFromPercents(1000, [33.33, 33.33, 33.34]);
    expect(thirds.reduce((s, x) => s + x, 0)).toBe(1000);
    expect(centsFromPercents(4500, [60, 40])).toEqual([2700, 1800]);
  });

  it('splits evenly', () => {
    expect(evenSplit(1000, 3)).toEqual([334, 333, 333]);
    expect(evenPercents(3)).toEqual([33.34, 33.33, 33.33]);
    expect(evenSplit(500, 0)).toEqual([]);
  });
});

const ctx = (splits: Map<string, { envelopeId: string; cents: number }[]>): EnvelopeContext => ({
  cardIds: new Set(['visa']),
  links: [
    { envelope_id: 'gas', account_id: 'transport', is_primary: true },
    { envelope_id: 'snack', account_id: 'joint', is_primary: true },
  ],
  rules: [],
  splits,
});

const txn = (id: string, amount_cents: number, kind: EnvTxn['kind'] = 'spend'): EnvTxn => ({
  id,
  account_id: 'visa',
  statement_id: 's',
  txn_date: '2026-12-10',
  description: 'SHELL C1',
  amount_cents,
  kind,
  category: 'Gas & Transport',
  transfer_pair_id: null,
  envelope_id: null,
});

describe('split purchases in envelope maths', () => {
  const splits = new Map([['t1', [{ envelopeId: 'gas', cents: 4000 }, { envelopeId: 'snack', cents: 500 }]]]);

  it('shares a split purchase by its amounts', () => {
    expect(allocate(txn('t1', -4500), ctx(splits), 4500)).toEqual([
      { envelopeId: 'gas', owed: 4000 },
      { envelopeId: 'snack', owed: 500 },
    ]);
  });

  it('counts each part in envelope spending and on the statement split', () => {
    const spend = envelopeSpending([txn('t1', -4500)], ctx(splits));
    expect(spend.get('gas')?.cents).toBe(4000);
    expect(spend.get('snack')?.cents).toBe(500);
    const s = settleStatement([txn('t1', -4500)], ctx(splits));
    expect(s.total).toBe(4500);
    expect(s.groups.map((g) => [g.accountId, g.cents])).toEqual([
      ['transport', 4000],
      ['joint', 500],
    ]);
  });

  it('scales the split if the charge differs from what was logged', () => {
    // logged $45 split 40/5, but the card charged $46 (tip): shares scale, total still exact
    const parts = allocate(txn('t1', -4600), ctx(splits), 4600);
    expect(parts.reduce((s, p) => s + p.owed, 0)).toBe(4600);
  });
});
