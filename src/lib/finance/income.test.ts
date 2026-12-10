import { describe, expect, it } from 'vitest';

import type { Txn } from './analysis';
import { checkPayments, expectedPayments, IncomeSource, monthlyEquivalent, paymentDates } from './income';

const src = (over: Partial<IncomeSource>): IncomeSource => ({
  id: 'x',
  name: 'Pay',
  amount_cents: 250000,
  schedule: 'biweekly',
  start_date: '2026-01-02',
  days_of_month: null,
  end_date: null,
  owner_id: null,
  account_id: null,
  ...over,
});

const deposit = (id: string, txn_date: string, amount_cents: number, account_id = 'chq', kind: Txn['kind'] = 'income'): Txn => ({
  id,
  account_id,
  statement_id: null,
  txn_date,
  description: id,
  amount_cents,
  kind,
  category: 'Income',
  transfer_pair_id: null,
});

describe('paymentDates', () => {
  it('biweekly steps 14 days from the first payday', () => {
    expect(paymentDates(src({}), '2026-12-01', '2026-12-31')).toEqual(['2026-12-04', '2026-12-18']);
  });

  it('twice a month on the 5th and 23rd, moved off weekends to the Friday before', () => {
    // 2026-12-05 is a Saturday → Fri 4th; 23rd is a Wednesday
    expect(paymentDates(src({ schedule: 'semimonthly', days_of_month: [23, 5] }), '2026-12-01', '2026-12-31')).toEqual(['2026-12-04', '2026-12-23']);
  });

  it('monthly on the 31st falls on the last day of short months', () => {
    // 2027-02-28 is a Sunday → Fri 26th; 2027-04-30 is a Friday
    expect(paymentDates(src({ schedule: 'monthly', days_of_month: [31] }), '2027-02-01', '2027-04-30')).toEqual(['2027-02-26', '2027-03-31', '2027-04-30']);
  });

  it('quarterly vests repeat every 3 months on the first vest day', () => {
    expect(paymentDates(src({ schedule: 'quarterly', start_date: '2026-03-15' }), '2026-01-01', '2027-03-31')).toEqual([
      '2026-03-15',
      '2026-06-15',
      '2026-09-15',
      '2026-12-15',
      '2027-03-15',
    ]);
  });

  it('respects start, end and one-off dates', () => {
    expect(paymentDates(src({ start_date: '2026-12-18' }), '2026-12-01', '2026-12-31')).toEqual(['2026-12-18']);
    expect(paymentDates(src({ end_date: '2026-12-10' }), '2026-12-01', '2026-12-31')).toEqual(['2026-12-04']);
    expect(paymentDates(src({ schedule: 'once', start_date: '2026-12-20' }), '2026-12-01', '2026-12-31')).toEqual(['2026-12-20']);
    expect(paymentDates(src({ schedule: 'once', start_date: '2027-01-20' }), '2026-12-01', '2026-12-31')).toEqual([]);
  });
});

describe('checkPayments', () => {
  const pay = src({ id: 'pay' });
  const vest = src({ id: 'vest', schedule: 'quarterly', start_date: '2026-12-15', amount_cents: 400000, account_id: 'brokerage' });

  it('matches deposits by date and rough amount, and flags late ones', () => {
    const payments = expectedPayments([pay, vest], '2026-12-01', '2026-12-31');
    const checked = checkPayments(
      payments,
      [pay, vest],
      [
        deposit('dec4', '2026-12-04', 251000), // pay, a little more than expected
        deposit('vest', '2026-12-16', 350000, 'brokerage', 'transfer'), // any money into the brokerage counts
        deposit('gift', '2026-12-05', 5000), // too small to be pay
      ],
      '2026-12-24',
    );
    expect(checked.map((c) => [c.sourceId, c.date, c.status, c.txnId])).toEqual([
      ['pay', '2026-12-04', 'received', 'dec4'],
      ['vest', '2026-12-15', 'received', 'vest'],
      ['pay', '2026-12-18', 'past', undefined],
    ]);
  });

  it('a gone-by payment with no deposit is just past; a future one upcoming', () => {
    const checked = checkPayments(expectedPayments([pay], '2026-12-15', '2027-01-05'), [pay], [], '2026-12-20');
    expect(checked.map((c) => c.status)).toEqual(['past', 'upcoming']);
  });

  it('is forgiving: a few days off, a different amount, or filed as a transfer in', () => {
    const salary = src({ id: 'amzn', name: 'Jonathon Amazon Base Salary', schedule: 'monthly', days_of_month: [3], amount_cents: 420000 });
    const payments = expectedPayments([salary], '2026-12-01', '2026-12-31');
    // named in the description: counts even 60% off and 5 days late
    expect(checkPayments(payments, [salary], [{ ...deposit('a', '2026-12-08', 168000, 'chq', 'transfer'), description: 'AMAZON.COM CANADA PAYROLL' }], '2026-12-31')[0].status).toBe('received');
    // unnamed transfer in, within half the amount
    expect(checkPayments(payments, [salary], [{ ...deposit('b', '2026-12-02', 300000, 'chq', 'transfer'), description: 'Direct deposit' }], '2026-12-31')[0].txnId).toBe('b');
    // a transfer between our own accounts doesn't count
    expect(
      checkPayments(payments, [salary], [{ ...deposit('c', '2026-12-03', 420000, 'chq', 'transfer'), description: 'Transfer in', transfer_pair_id: 'x' }], '2026-12-31')[0].status,
    ).toBe('past');
  });

  it('each deposit confirms only one payment', () => {
    const twice = src({ id: 'b', schedule: 'semimonthly', days_of_month: [1, 3] });
    const checked = checkPayments(expectedPayments([twice], '2026-12-01', '2026-12-03'), [twice], [deposit('d', '2026-12-02', 250000)], '2026-12-31');
    expect(checked.filter((c) => c.status === 'received')).toHaveLength(1);
  });
});

describe('monthlyEquivalent', () => {
  it('averages every schedule to a month', () => {
    expect(monthlyEquivalent(src({ amount_cents: 120000 }))).toBe(260000);
    expect(monthlyEquivalent(src({ schedule: 'quarterly', amount_cents: 300000 }))).toBe(100000);
    expect(monthlyEquivalent(src({ schedule: 'semimonthly', days_of_month: [5, 23], amount_cents: 100000 }))).toBe(200000);
  });
});
