import { describe, expect, it } from 'vitest';

import type { Txn } from './analysis';
import { totals } from './analysis';
import { contributionRow, contributions } from './investments';
import { parseStatement } from './statement';

const txn = (id: string, account_id: string, txn_date: string, amount_cents: number, kind: Txn['kind']): Txn => ({
  id,
  account_id,
  statement_id: null,
  txn_date,
  description: id,
  amount_cents,
  kind,
  category: 'Transfer',
  transfer_pair_id: null,
});

// Made-up sample data (not real account data).
const TFSA_CSV = `"date","transaction","description","amount","balance","currency"
"2026-01-05","CONT","Contribution","7000.00","7000.00","CAD"
"2026-01-06","BUY","Bought 20 shares of XEQT","-6950.00","50.00","CAD"
"2026-03-31","DIV","Dividend XEQT","42.10","92.10","CAD"
"2026-06-01","WD","Withdrawal","-500.00","-407.90","CAD"
"2026-06-02","FEE","Account fee","-1.50","-409.40","CAD"
`;

describe('investment statements', () => {
  it('reads contributions, trades, dividends and fees', () => {
    const s = parseStatement(TFSA_CSV, 'investment');
    expect(s.rows.map((r) => [r.kind, r.category, r.amount_cents])).toEqual([
      ['transfer', 'Transfer', 700000],
      ['trade', 'Investing', -695000],
      ['income', 'Income', 4210],
      ['transfer', 'Transfer', -50000],
      ['fee', 'Fees & Interest', -150],
    ]);
  });

  it('does not count trades as spending', () => {
    const s = parseStatement(TFSA_CSV, 'investment');
    const t = totals(s.rows.map((r, i) => ({ ...r, id: String(i), account_id: 'tfsa', statement_id: null, transfer_pair_id: null })));
    expect(t.spending).toBe(150);
  });
});

describe('contributions', () => {
  it('totals money in and out of one account by calendar year', () => {
    const c = contributions(
      [
        txn('a', 'tfsa', '2025-02-01', 600000, 'transfer'),
        txn('b', 'tfsa', '2026-01-05', 700000, 'transfer'),
        txn('c', 'tfsa', '2026-06-01', -50000, 'transfer'),
        txn('d', 'tfsa', '2026-01-06', -695000, 'trade'),
        txn('e', 'tfsa', '2026-03-31', 4210, 'income'),
        txn('f', 'chq', '2026-01-05', -700000, 'transfer'),
      ],
      'tfsa',
    );
    expect(c.years.map((y) => [y.year, y.contributed, y.withdrawn, y.count])).toEqual([
      ['2026', 700000, 50000, 2],
      ['2025', 600000, 0, 1],
    ]);
    expect(c.contributed).toBe(1300000);
    expect(c.withdrawn).toBe(50000);
    expect(c.earned).toBe(4210);
  });

  it('adds amounts from before tracking and works out the room left each year and lifetime', () => {
    const c = contributions([txn('a', 'fhsa', '2026-03-01', 300000, 'transfer')], 'fhsa', {
      years: [
        { year: 2026, limit_cents: 800000, prior_cents: 200000 },
        { year: 2025, limit_cents: 800000, prior_cents: 900000 },
      ],
      before: 1000000,
      lifetimeLimit: 4000000,
      currentYear: '2026',
    });
    expect(c.years.map((y) => [y.year, y.prior, y.tracked, y.contributed, y.left])).toEqual([
      ['2026', 200000, 300000, 500000, 300000],
      ['2025', 900000, 0, 900000, -100000],
    ]);
    expect(c.lifetime).toEqual({ before: 1000000, contributed: 2400000, limit: 4000000, left: 1600000 });
  });

  it('always has a row for the current year, with no limit until one is set', () => {
    const c = contributions([], 'tfsa', { currentYear: '2026' });
    expect(c.years).toEqual([{ year: '2026', prior: 0, tracked: 0, withdrawn: 0, count: 0, limit: null, contributed: 0, left: null }]);
  });

  it('stores a hand-entered withdrawal as money out', () => {
    expect(contributionRow({ cents: 25000, date: '2026-12-01', withdrawal: true, fromName: 'Joint chequing' })).toMatchObject({
      description: 'Withdrawal to Joint chequing',
      amount_cents: -25000,
      kind: 'transfer',
    });
    expect(contributionRow({ cents: 25000, date: '2026-12-01', withdrawal: false }).description).toBe('Contribution');
  });
});
