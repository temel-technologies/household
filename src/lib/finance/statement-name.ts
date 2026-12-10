/**
 * Statement exports are named after the account:
 *   "❤️ Dates-monthly-statement-transactions-WK73XL931CAD-2026-10-01.csv"
 *    └ account name ┘└──── kind of export ────┘└ number ┘└┘└ date ─┘
 * From that we get the account's name, its number (to recognise it next time, even if renamed
 * here) and the currency, so an upload can go straight to the right account.
 */

import type { AccountKind } from './statement';

export type StatementFileInfo = {
  /** the account's name as the bank shows it, e.g. "❤️ Dates" */
  name: string;
  /** the account number in the file name, e.g. "WK73XL931" */
  ref: string | null;
  currency: string | null;
  /** the date in the file name (the statement's month) */
  date: string | null;
  /** a guess from the name, for creating the account */
  kind: AccountKind | null;
};

/** Words that start the "what kind of export" part of the name. */
const EXPORT_WORDS = new Set(['monthly', 'statement', 'statements', 'transactions', 'activity', 'activities', 'credit', 'account', 'export']);
const CURRENCIES = ['CAD', 'USD'];

export function parseStatementFilename(filename: string): StatementFileInfo | null {
  const base = filename.replace(/\.csv$/i, '').replace(/\s*\(\d+\)$/, ''); // drop ".csv" and a browser's " (1)"
  const parts = base.split('-');
  const cut = parts.findIndex((part, i) => i > 0 && EXPORT_WORDS.has(part.trim().toLowerCase()));
  if (cut <= 0) return null;
  const name = parts.slice(0, cut).join('-').trim();
  if (!name) return null;
  const rest = parts.slice(cut);

  const dateMatch = /(\d{4})-(\d{2})-(\d{2})$/.exec(base);
  const date = dateMatch ? `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}` : null;

  // the account number: letters and digits together, often with the currency on the end
  let ref: string | null = null;
  let currency: string | null = null;
  for (const part of rest) {
    const t = part.trim();
    if (/^[A-Z0-9]{6,}$/i.test(t) && /\d/.test(t) && /[A-Z]/i.test(t)) {
      const cur = CURRENCIES.find((c) => t.toUpperCase().endsWith(c) && t.length > c.length + 3);
      ref = (cur ? t.slice(0, -cur.length) : t).toUpperCase();
      currency = cur ?? null;
      break;
    }
  }

  const words = `${name} ${rest.join(' ')}`.toLowerCase();
  const kind: AccountKind | null = /credit|card|visa|mastercard|amex/.test(words)
    ? 'credit_card'
    : /\b(tfsa|rrsp|fhsa|resp|rrif|lira|invest|brokerage|non-registered)\b/.test(words)
      ? 'investment'
      : /saving|hisa/.test(words)
        ? 'savings'
        : /chequing|checking/.test(words)
          ? 'chequing'
          : null;

  return { name, ref, currency, date, kind };
}

/** Lower-case letters and digits only, for comparing names ("❤️ Dates" ≈ "dates"). */
export function normalizeName(name: string): string {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The account a statement file belongs to: same number first, then the same name. */
export function matchAccount<A extends { id: string; name: string; statement_ref: string | null }>(info: StatementFileInfo, accounts: A[]): A | undefined {
  if (info.ref) {
    const byRef = accounts.find((a) => a.statement_ref?.toUpperCase() === info.ref);
    if (byRef) return byRef;
  }
  const name = normalizeName(info.name);
  // a name match only counts for an account not already tied to a different number
  return accounts.find((a) => normalizeName(a.name) === name && (!a.statement_ref || !info.ref || a.statement_ref.toUpperCase() === info.ref));
}
