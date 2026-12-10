import { describe, expect, it } from 'vitest';

import { categoryBreakdown, findTransferPairs, formatMoney, totals, transferFlows, Txn } from './analysis';
import { categorize, merchantKey } from './categories';
import { detectFormat, parseCsv, parseStatement, toCents, toCsvLine } from './statement';

// Made-up sample data in the two statement layouts (not real account data).
const BANK_CSV = `"date","transaction","description","amount","balance","currency"
"2026-10-01","INT","Interest earned","2.10","102.10","CAD"
"2026-10-03","TRFINTF","Transfer in","400.0","502.10","CAD"
"2026-10-03","TRFINTF","Transfer in","400.0","902.10","CAD"
"2026-10-12","AFT_OUT","Pre-authorized Debit to BELL CANADA","-55.25","846.85","CAD"
"2026-10-20","OBP_OUT","Online bill payment for ACME PROPERTY MANAGEMENT INC, account ∙∙∙∙12 (executed at 2026-10-20)","-800.00","46.85","CAD"
`;

const CARD_CSV = `"2026-10-25","2026-10-25","Payment","From chequing account","-120.0","CAD"
"2026-10-24","2026-10-25","Purchase","SHELL C01234","45.10","CAD"
"2026-10-25","2026-10-26","Purchase","EXAMPLE APPAREL.COM","210.00","CAD"
"2026-10-26","2026-10-27","Refund","EXAMPLE APPAREL.COM","-30.00","CAD"
`;

describe('csv', () => {
  it('handles quotes, commas inside quotes and escaped quotes', () => {
    expect(parseCsv('"a","b, c","d ""e"""\n1,2,3')).toEqual([
      ['a', 'b, c', 'd "e"'],
      ['1', '2', '3'],
    ]);
  });

  it('parses money', () => {
    expect(toCents('1,898.40')).toBe(189840);
    expect(toCents('-67.8')).toBe(-6780);
    expect(toCents('(12.00)')).toBe(-1200);
    expect(toCents('')).toBeNull();
  });

  it('detects the format with or without a header', () => {
    expect(detectFormat(parseCsv(BANK_CSV))).toBe('bank');
    expect(detectFormat(parseCsv(CARD_CSV))).toBe('credit_card');
    expect(detectFormat(parseCsv(`"transaction_date","post_date","type","details","amount","currency"\n${CARD_CSV}`))).toBe('credit_card');
  });
});

describe('parseStatement', () => {
  it('reads a chequing statement', () => {
    const s = parseStatement(BANK_CSV, 'chequing');
    expect(s.format).toBe('bank');
    expect(s.period_start).toBe('2026-10-01');
    expect(s.period_end).toBe('2026-10-20');
    expect(s.rows.map((r) => [r.kind, r.category, r.amount_cents])).toEqual([
      ['income', 'Income', 210],
      ['transfer', 'Transfer', 40000],
      ['transfer', 'Transfer', 40000],
      ['spend', 'Bills & Utilities', -5525],
      ['spend', 'Housing', -80000],
    ]);
    // the two identical transfers stay separate but re-importing gives the same keys
    expect(s.rows[1].dedupe_key).not.toBe(s.rows[2].dedupe_key);
    expect(parseStatement(BANK_CSV, 'chequing').rows.map((r) => r.dedupe_key)).toEqual(s.rows.map((r) => r.dedupe_key));
  });

  it('keeps each row as it was in the file, re-quoting fields that need it', () => {
    const s = parseStatement(BANK_CSV, 'chequing');
    expect(s.rows[0].raw_line).toBe('2026-10-01,INT,Interest earned,2.10,102.10,CAD');
    expect(s.rows[4].raw_line).toContain('"Online bill payment for ACME PROPERTY MANAGEMENT INC, account');
    expect(parseCsv(s.rows[4].raw_line)[0]).toEqual(parseCsv(BANK_CSV)[5]);
    expect(toCsvLine(['a', 'b "c"', 'd'])).toBe('a,"b ""c""",d');
  });

  it('reads a credit card statement and flips signs to the holder view', () => {
    const s = parseStatement(CARD_CSV, 'credit_card');
    expect(s.format).toBe('credit_card');
    expect(s.rows.map((r) => [r.kind, r.category, r.amount_cents])).toEqual([
      ['transfer', 'Transfer', 12000], // payment received by the card
      ['spend', 'Gas & Transport', -4510],
      ['spend', 'Other', -21000],
      ['refund', 'Other', 3000],
    ]);
    expect(s.rows[1].posted_date).toBe('2026-10-25');
  });

  it('applies household rules before built-ins', () => {
    const s = parseStatement(CARD_CSV, 'credit_card', [{ pattern: 'EXAMPLE APPAREL', category: 'Gifts' }]);
    expect(s.rows[2].category).toBe('Gifts');
    expect(s.rows[3].category).toBe('Gifts');
  });

  it('rejects files it cannot read', () => {
    expect(() => parseStatement('hello,world\nfoo,bar')).toThrow();
  });
});

describe('categories', () => {
  it('categorises common merchants', () => {
    expect(categorize('UBER EATS TORONTO')).toBe('Dining');
    expect(categorize('UBER TRIP')).toBe('Gas & Transport');
    expect(categorize('Pre-authorized Debit to BELL CANADA')).toBe('Bills & Utilities');
    expect(categorize('PET VALU #1234 TORONTO')).toBe('Pets');
    expect(categorize('BLOOR ANIMAL CLINIC')).toBe('Pets');
    expect(categorize('DOWNTOWN DENTAL CLINIC')).toBe('Health');
    expect(categorize('Something unknown')).toBeNull();
  });

  it('extracts a merchant key for rules', () => {
    expect(merchantKey('SHELL C01234')).toBe('SHELL');
    expect(merchantKey('Pre-authorized Debit to BELL CANADA')).toBe('BELL CANADA');
    expect(merchantKey('Online bill payment for ACME PROPERTY MANAGEMENT INC, account ∙∙∙∙12 (executed at 2026-10-20)')).toBe(
      'ACME PROPERTY MANAGEMENT INC',
    );
  });
});

describe('analysis', () => {
  const txn = (id: string, account_id: string, txn_date: string, amount_cents: number, kind: Txn['kind'], category = 'Other'): Txn => ({
    id,
    account_id,
    statement_id: null,
    txn_date,
    description: id,
    amount_cents,
    kind,
    category,
    transfer_pair_id: null,
  });

  it('pairs a card payment with the matching chequing withdrawal', () => {
    const txns = [
      txn('chq-out', 'chequing', '2026-10-24', -12000, 'spend'), // bill payment to the card
      txn('card-in', 'card', '2026-10-25', 12000, 'transfer'),
      txn('coffee', 'card', '2026-10-25', -12000, 'spend'), // same amount, but not a transfer on either side… with card-in already used
      txn('far', 'chequing', '2026-10-01', -12000, 'transfer'), // too far away in time
    ];
    expect(findTransferPairs(txns)).toEqual([['chq-out', 'card-in']]);
  });

  it('never pairs two ordinary purchases', () => {
    expect(findTransferPairs([txn('a', 'x', '2026-10-01', -500, 'spend'), txn('b', 'y', '2026-10-01', 500, 'refund')])).toEqual([]);
  });

  it('breaks spending down by category with refunds netted', () => {
    const txns = [
      txn('1', 'card', '2026-10-01', -21000, 'spend', 'Shopping'),
      txn('2', 'card', '2026-10-02', 3000, 'refund', 'Shopping'),
      txn('3', 'card', '2026-10-02', -4510, 'spend', 'Gas & Transport'),
      txn('4', 'card', '2026-10-03', 12000, 'transfer', 'Transfer'),
      txn('5', 'chq', '2026-10-03', 210, 'income', 'Income'),
    ];
    expect(categoryBreakdown(txns)).toEqual([
      { category: 'Shopping', cents: 18000, count: 2 },
      { category: 'Gas & Transport', cents: 4510, count: 1 },
    ]);
    expect(totals(txns)).toMatchObject({ income: 210, spending: 22510, transfersIn: 12000, transfersOut: 0 });
  });

  it('summarises transfer flows, including unknown sources', () => {
    const a = { ...txn('a', 'chequing', '2026-10-24', -12000, 'transfer'), transfer_pair_id: 'b' };
    const b = { ...txn('b', 'card', '2026-10-25', 12000, 'transfer'), transfer_pair_id: 'a' };
    const c = txn('c', 'joint', '2026-10-03', 40000, 'transfer');
    expect(transferFlows([a, b, c])).toEqual([
      { from: null, to: 'joint', cents: 40000, count: 1 },
      { from: 'chequing', to: 'card', cents: 12000, count: 1 },
    ]);
  });

  it('formats money', () => {
    expect(formatMoney(189840)).toBe('$1,898.40');
    expect(formatMoney(-6780)).toBe('−$67.80');
    expect(formatMoney(55000, { sign: true })).toBe('+$550.00');
  });
});
