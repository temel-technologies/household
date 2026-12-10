import { describe, expect, it } from 'vitest';

import { budgetStatus, categoryEnvelopes, EnvelopeContext, envelopeSpending, EnvTxn, payingAccount, resolveEnvelope, settleStatement } from './envelopes';

// Made-up setup: a Transportation account backs three envelopes; Dates is backed by an old and a new account.
const VISA = 'visa';
const TRANSPORT_ACCT = 'transport-acct';
const JOINT_ACCT = 'joint-acct';
const DATES_OLD = 'dates-old';
const DATES_NEW = 'dates-new';

const ctx: EnvelopeContext = {
  cardIds: new Set([VISA]),
  links: [
    { envelope_id: 'gas', account_id: TRANSPORT_ACCT, is_primary: true },
    { envelope_id: 'parking', account_id: TRANSPORT_ACCT, is_primary: true },
    { envelope_id: 'insurance', account_id: TRANSPORT_ACCT, is_primary: true },
    { envelope_id: 'groceries', account_id: JOINT_ACCT, is_primary: true },
    { envelope_id: 'dates', account_id: DATES_OLD, is_primary: false },
    { envelope_id: 'dates', account_id: DATES_NEW, is_primary: true },
  ],
  rules: [
    { rule_type: 'category', pattern: 'Gas & Transport', envelope_id: 'gas' },
    { rule_type: 'merchant', pattern: 'PARKING', envelope_id: 'parking' },
    { rule_type: 'merchant', pattern: 'SAMPLE AUTO INSURANCE', envelope_id: 'insurance' },
    { rule_type: 'category', pattern: 'Groceries', envelope_id: 'groceries' },
    { rule_type: 'category', pattern: 'Dining', envelope_id: 'dates' },
  ],
};

let n = 0;
const txn = (account_id: string, description: string, category: string, amount_cents: number, kind: EnvTxn['kind'] = 'spend', extra: Partial<EnvTxn> = {}): EnvTxn => ({
  id: `t${n++}`,
  account_id,
  statement_id: 's1',
  txn_date: '2026-11-10',
  description,
  amount_cents,
  kind,
  category,
  transfer_pair_id: null,
  envelope_id: null,
  ...extra,
});

describe('resolveEnvelope', () => {
  it('matches override, then merchant, then category, then the account’s only envelope', () => {
    expect(resolveEnvelope(txn(VISA, 'SHELL C1', 'Gas & Transport', -1), ctx)).toEqual({ envelopeId: 'gas', source: 'category' });
    // merchant beats category: parking is categorised Gas & Transport but has its own envelope
    expect(resolveEnvelope(txn(VISA, 'SAMPLE CITY PARKING', 'Gas & Transport', -1), ctx)).toEqual({ envelopeId: 'parking', source: 'merchant' });
    expect(resolveEnvelope(txn(VISA, 'SHELL C1', 'Gas & Transport', -1, 'spend', { envelope_id: 'dates' }), ctx)).toEqual({
      envelopeId: 'dates',
      source: 'override',
    });
    // a bill paid straight from the old Dates account: that account only backs Dates
    expect(resolveEnvelope(txn(DATES_OLD, 'SOMETHING', 'Other', -1), ctx)).toEqual({ envelopeId: 'dates', source: 'account' });
    // the Transportation account backs three envelopes, so an unknown direct charge can't be guessed
    expect(resolveEnvelope(txn(TRANSPORT_ACCT, 'SOMETHING', 'Other', -1), ctx)).toEqual({ envelopeId: null, source: null });
  });

  it('pays an envelope from its primary account', () => {
    expect(payingAccount('dates', ctx.links)).toBe(DATES_NEW);
    expect(payingAccount('gas', ctx.links)).toBe(TRANSPORT_ACCT);
    expect(payingAccount(null, ctx.links)).toBeNull();
  });
});

describe('shared categories', () => {
  const shared: EnvelopeContext = {
    ...ctx,
    rules: [...ctx.rules, { rule_type: 'category', pattern: 'Dining', envelope_id: 'shared-dining' }],
  };

  it('waits to be sorted when several envelopes have the category', () => {
    expect(categoryEnvelopes('Dining', shared)).toEqual(['dates', 'shared-dining']);
    expect(resolveEnvelope(txn(VISA, 'SAMPLE BISTRO', 'Dining', -1), shared)).toEqual({ envelopeId: null, source: null });
  });

  it('is settled by the paying account, a merchant rule or a hand pick', () => {
    // paid straight from the Dates account → Dates
    expect(resolveEnvelope(txn(DATES_OLD, 'SAMPLE BISTRO', 'Dining', -1), shared)).toEqual({ envelopeId: 'dates', source: 'account' });
    expect(resolveEnvelope(txn(VISA, 'SAMPLE BISTRO', 'Dining', -1, 'spend', { envelope_id: 'shared-dining' }), shared).envelopeId).toBe('shared-dining');
  });
});

describe('settleStatement', () => {
  it('gives each envelope’s exact share, grouped by the account that pays it', () => {
    const s = settleStatement(
      [
        txn(VISA, 'SHELL C1', 'Gas & Transport', -5230),
        txn(VISA, 'SAMPLE CITY PARKING', 'Gas & Transport', -1200),
        txn(VISA, 'SAMPLE AUTO INSURANCE CO', 'Bills & Utilities', -15000),
        txn(VISA, 'SAMPLE GROCER', 'Groceries', -20000),
        txn(VISA, 'SAMPLE GROCER', 'Groceries', 2500, 'refund'),
        txn(VISA, 'SAMPLE BISTRO', 'Dining', -8000),
        txn(VISA, 'MYSTERY SHOP', 'Shopping', -3000),
        txn(VISA, 'From chequing account', 'Transfer', 40000, 'transfer'),
      ],
      ctx,
    );
    expect(s.total).toBe(5230 + 1200 + 15000 + 20000 - 2500 + 8000 + 3000);
    expect(s.paymentsReceived).toBe(40000);
    expect(s.groups.map((g) => [g.accountId, g.cents, g.envelopes.map((e) => [e.envelopeId, e.cents])])).toEqual([
      [TRANSPORT_ACCT, 21430, [['insurance', 15000], ['gas', 5230], ['parking', 1200]]],
      [JOINT_ACCT, 17500, [['groceries', 17500]]],
      [DATES_NEW, 8000, [['dates', 8000]]],
      [null, 3000, [[null, 3000]]], // no envelope yet: last
    ]);
  });
});

describe('envelopeSpending + budgets', () => {
  it('adds card charges and direct spending per envelope', () => {
    const spend = envelopeSpending(
      [
        txn(VISA, 'SAMPLE BISTRO', 'Dining', -8000),
        txn(DATES_OLD, 'Pre-authorized Debit to SAMPLE THEATRE', 'Entertainment', -4500), // old account still counts as Dates
        txn(DATES_NEW, 'Transfer in', 'Transfer', 30000, 'transfer'),
      ],
      ctx,
    );
    expect(spend.get('dates')).toEqual({ envelopeId: 'dates', cents: 12500, viaCard: 8000, direct: 4500, pending: 0 });
  });

  it('says whether an envelope is over or under', () => {
    expect(budgetStatus(12500, 15000)).toMatchObject({ left: 2500, over: false });
    expect(budgetStatus(17500, 15000)).toMatchObject({ left: -2500, over: true });
    expect(budgetStatus(500, null)).toMatchObject({ left: null, over: false });
  });
});
