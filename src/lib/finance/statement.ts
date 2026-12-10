/**
 * Parse bank and credit-card CSV statements into normalised transactions.
 *
 * Bank (chequing/savings/investment): "date","transaction","description","amount","balance","currency"
 *   amount is already signed from the account's view (negative = money out).
 * Credit card:               transaction date, posted date, type, description, amount, currency
 *   (header row optional). Purchases are positive and payments negative, i.e. from the card
 *   issuer's view, so they're flipped: a purchase is money out (negative).
 */

import { categorize, CategoryRule } from './categories';

/** `trade`: buying or selling inside an investment account — neither spending nor money moving between accounts. */
export type TxnKind = 'spend' | 'income' | 'transfer' | 'refund' | 'fee' | 'trade';
export type StatementFormat = 'bank' | 'credit_card';
export type AccountKind = 'chequing' | 'savings' | 'credit_card' | 'investment' | 'other';

export type ParsedTxn = {
  txn_date: string;
  posted_date: string | null;
  description: string;
  amount_cents: number;
  balance_cents: number | null;
  currency: string;
  raw_type: string;
  kind: TxnKind;
  category: string;
  dedupe_key: string;
  /** the row as it was in the file */
  raw_line: string;
};

export type ParsedStatement = {
  format: StatementFormat;
  rows: ParsedTxn[];
  period_start: string;
  period_end: string;
  skipped: string[];
};

/** RFC-4180-ish CSV: quoted fields, "" escapes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((f) => f.trim()));
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "1,234.56", "$12", "(45.00)" → cents */
export function toCents(value: string): number | null {
  const v = value.replace(/[$,\s]/g, '');
  if (v === '') return null;
  const negative = /^\(.*\)$/.test(v);
  const n = Number(v.replace(/[()]/g, ''));
  if (!Number.isFinite(n)) return null;
  return Math.round((negative ? -n : n) * 100);
}

export function detectFormat(rows: string[][], accountKind?: AccountKind): StatementFormat | null {
  const first = rows[0]?.map((c) => c.toLowerCase()) ?? [];
  if (first.includes('balance') && first.includes('amount')) return 'bank';
  if (first.includes('type') && first.includes('amount') && first.length >= 5) return 'credit_card';
  const sample = rows.find((r) => DATE_RE.test(r[0] ?? ''));
  if (!sample) return null;
  if (DATE_RE.test(sample[1] ?? '') && sample.length >= 5) return 'credit_card';
  if (sample.length >= 5 && toCents(sample[4] ?? '') !== null && toCents(sample[3] ?? '') !== null) return 'bank';
  return accountKind === 'credit_card' ? 'credit_card' : accountKind ? 'bank' : null;
}

function bankKind(code: string, description: string, cents: number): { kind: TxnKind; category: string | null } {
  const c = code.toUpperCase();
  const d = description.toLowerCase();
  if (c === 'INT' || d.startsWith('interest earned')) return { kind: 'income', category: 'Income' };
  if (c.startsWith('TRF') || c.includes('E_TRF') || d.includes('transfer')) return { kind: 'transfer', category: 'Transfer' };
  if (c.includes('FEE') || d.includes('service fee')) return { kind: 'fee', category: 'Fees & Interest' };
  if (c.includes('PAYROLL') || d.includes('payroll') || d.includes('direct deposit')) return { kind: 'income', category: 'Income' };
  return cents < 0 ? { kind: 'spend', category: null } : { kind: 'income', category: 'Income' };
}

/**
 * Rows in an investment account: money in is a contribution and money out a withdrawal (transfers),
 * dividends and interest are income, fees are fees, and buys/sells are trades.
 */
export function investmentKind(code: string, description: string): { kind: TxnKind; category: string } {
  const c = code.toUpperCase();
  const d = description.toLowerCase();
  if (c.includes('FEE') || d.includes(' fee')) return { kind: 'fee', category: 'Fees & Interest' };
  if (c.startsWith('DIV') || c === 'INT' || d.includes('dividend') || d.startsWith('interest')) return { kind: 'income', category: 'Income' };
  if (
    c.startsWith('CONT') ||
    c.startsWith('DEP') ||
    c.startsWith('TRF') ||
    c.includes('E_TRF') ||
    c.startsWith('WD') ||
    c.startsWith('WITHDR') ||
    /contribution|deposit|transfer|withdrawal/.test(d)
  )
    return { kind: 'transfer', category: 'Transfer' };
  return { kind: 'trade', category: 'Investing' };
}

function cardKind(type: string, description: string, cents: number): { kind: TxnKind; category: string | null } {
  const t = type.toLowerCase();
  const d = description.toLowerCase();
  if (t.includes('payment')) return { kind: 'transfer', category: 'Transfer' };
  if (t.includes('refund') || t.includes('return') || t.includes('credit')) return { kind: 'refund', category: null };
  if (t.includes('interest') || t.includes('fee') || d.includes('interest charge') || d.includes('annual fee'))
    return { kind: 'fee', category: 'Fees & Interest' };
  return cents < 0 ? { kind: 'spend', category: null } : { kind: 'refund', category: null };
}

/** Write fields back as one CSV line, quoting the ones that need it. */
export function toCsvLine(fields: string[]): string {
  return fields.map((f) => (/[",\r\n]/.test(f) ? `"${f.replace(/"/g, '""')}"` : f)).join(',');
}

export function parseStatement(text: string, accountKind?: AccountKind, rules: CategoryRule[] = []): ParsedStatement {
  const rows = parseCsv(text);
  const format = detectFormat(rows, accountKind);
  if (!format) throw new Error("Couldn't recognise this file. Expected a bank or credit card statement CSV.");

  const out: ParsedTxn[] = [];
  const skipped: string[] = [];
  const seen = new Map<string, number>();

  for (const r of rows) {
    if (!DATE_RE.test(r[0] ?? '')) {
      // header or junk line
      if (out.length || !/date/i.test(r[0] ?? '')) skipped.push(r.join(','));
      continue;
    }
    let txn: Omit<ParsedTxn, 'dedupe_key' | 'raw_line'>;
    if (format === 'bank') {
      const [date, code, description, amount, balance, currency] = r;
      const cents = toCents(amount ?? '');
      if (cents === null) {
        skipped.push(r.join(','));
        continue;
      }
      const k = accountKind === 'investment' ? investmentKind(code ?? '', description ?? '') : bankKind(code ?? '', description ?? '', cents);
      txn = {
        txn_date: date,
        posted_date: null,
        description: description || code || 'Transaction',
        amount_cents: cents,
        balance_cents: toCents(balance ?? ''),
        currency: currency || 'CAD',
        raw_type: code ?? '',
        kind: k.kind,
        category: k.category ?? categorize(description ?? '', rules) ?? 'Other',
      };
    } else {
      const [date, posted, type, description, amount, currency] = r;
      const raw = toCents(amount ?? '');
      if (raw === null) {
        skipped.push(r.join(','));
        continue;
      }
      const cents = -raw; // issuer's view → account holder's view
      const k = cardKind(type ?? '', description ?? '', cents);
      txn = {
        txn_date: date,
        posted_date: DATE_RE.test(posted ?? '') ? posted : null,
        description: description || type || 'Transaction',
        amount_cents: cents,
        balance_cents: null,
        currency: currency || 'CAD',
        raw_type: type ?? '',
        kind: k.kind,
        category: k.category ?? categorize(description ?? '', rules) ?? 'Other',
      };
    }
    // Identical rows (two $550 transfers on one day) are told apart by their order in the file,
    // so re-importing the same statement yields the same keys and nothing is duplicated.
    const base = `${txn.txn_date}|${txn.description}|${txn.amount_cents}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.push({ ...txn, dedupe_key: `${base}|${n}`, raw_line: toCsvLine(r) });
  }

  if (!out.length) throw new Error('No transactions found in this file.');
  const dates = out.map((t) => t.txn_date).sort();
  return { format, rows: out, period_start: dates[0], period_end: dates[dates.length - 1], skipped };
}
