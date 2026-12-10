import { describe, expect, it } from 'vitest';

import { matchAccount, normalizeName, parseStatementFilename } from './statement-name';

describe('parseStatementFilename', () => {
  it('reads the account name, number, currency and date', () => {
    expect(parseStatementFilename('❤️ Dates-monthly-statement-transactions-WK73XL931CAD-2026-10-01.csv')).toEqual({
      name: '❤️ Dates',
      ref: 'WK73XL931',
      currency: 'CAD',
      date: '2026-10-01',
      kind: null,
    });
  });

  it('keeps dashes in the account name and ignores a browser download suffix', () => {
    expect(parseStatementFilename('Joint - Chequing-monthly-statement-transactions-AB12CD345USD-2026-11-01 (1).csv')).toMatchObject({
      name: 'Joint - Chequing',
      ref: 'AB12CD345',
      currency: 'USD',
      kind: 'chequing',
    });
  });

  it('guesses card, investment and savings accounts from the name', () => {
    expect(parseStatementFilename('Jonathon VIP Credit Card-monthly-statement-transactions-XY98ZZ765CAD-2026-10-01.csv')?.kind).toBe('credit_card');
    expect(parseStatementFilename('TFSA-monthly-statement-transactions-QQ11RR223CAD-2026-10-01.csv')?.kind).toBe('investment');
    expect(parseStatementFilename('Emergency Savings-monthly-statement-transactions-QQ11RR224CAD-2026-10-01.csv')?.kind).toBe('savings');
  });

  it('gives up on names it does not recognise', () => {
    expect(parseStatementFilename('export.csv')).toBeNull();
    expect(parseStatementFilename('statement-2026-10.csv')).toBeNull();
  });
});

describe('matchAccount', () => {
  const accounts = [
    { id: 'dates', name: 'Dates', statement_ref: null },
    { id: 'chq', name: 'Joint chequing', statement_ref: 'AB12CD345' },
  ];

  it('matches by account number first, even after a rename here', () => {
    expect(matchAccount({ name: 'Old name', ref: 'AB12CD345', currency: 'CAD', date: null, kind: null }, accounts)?.id).toBe('chq');
  });

  it('falls back to the name, ignoring emoji, case and punctuation', () => {
    expect(normalizeName('❤️ Dates')).toBe('dates');
    expect(matchAccount({ name: '❤️ Dates', ref: 'WK73XL931', currency: 'CAD', date: null, kind: null }, accounts)?.id).toBe('dates');
  });

  it('does not match a same-named account tied to another number', () => {
    expect(matchAccount({ name: 'Joint chequing', ref: 'ZZ99ZZ999', currency: 'CAD', date: null, kind: null }, accounts)).toBeUndefined();
  });
});
