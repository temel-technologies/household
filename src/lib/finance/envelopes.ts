/**
 * Envelopes are named pots of spending (Insurance, Gas, Parking…) with an optional monthly budget.
 * Each is backed by one or more accounts; the "primary" one is where its money comes from today.
 *
 * A transaction lands in an envelope by, in order:
 *   1. its own override (envelope_id on the transaction)
 *   2. a merchant rule ("SAMPLE AUTO INSURANCE" → Insurance)
 *   3. a category rule, when only one envelope has the category (Gas & Transport → Gas). A category
 *      can be in several envelopes (Dining → Dates, Shared dining); then spending straight from an
 *      account goes to whichever of them that account backs, and anything else waits to be sorted
 *      with those envelopes suggested (`categoryEnvelopes`)
 *   4. for spending made straight from a bank account, that account's only envelope
 */

import { isSpending, Txn } from './analysis';

export type Envelope = { id: string; name: string; purpose: string | null; monthly_budget_cents: number | null };
export type EnvelopeAccount = { envelope_id: string; account_id: string; is_primary: boolean };
export type FundRule = { rule_type: 'category' | 'merchant'; pattern: string; envelope_id: string };
/** `unsorted`: logged with "Do later" — stays out of every envelope until someone picks one. */
export type EnvTxn = Txn & { envelope_id?: string | null; unsorted?: boolean };
export type MatchSource = 'override' | 'merchant' | 'category' | 'account';

export type SplitPart = { envelopeId: string; cents: number };

export type EnvelopeContext = {
  rules: FundRule[];
  links: EnvelopeAccount[];
  cardIds: Set<string>;
  /** purchases split across envelopes, keyed by transaction id (or "pending:<id>") */
  splits?: Map<string, SplitPart[]>;
};

/**
 * How a spending transaction is shared between envelopes: its split if it has one (scaled to the
 * transaction's amount, so refunds and rounding still add up), otherwise all of it to one envelope.
 */
export function allocate(t: EnvTxn, ctx: EnvelopeContext, owed: number): { envelopeId: string | null; owed: number }[] {
  const parts = ctx.splits?.get(t.id);
  if (parts && parts.length) {
    const total = parts.reduce((s, p) => s + p.cents, 0);
    if (total > 0) {
      let given = 0;
      return parts.map((p, i) => {
        const share = i === parts.length - 1 ? owed - given : Math.round((owed * p.cents) / total);
        given += share;
        return { envelopeId: p.envelopeId, owed: share };
      });
    }
  }
  return [{ envelopeId: resolveEnvelope(t, ctx).envelopeId, owed }];
}

/** Envelopes each account backs. */
export function envelopesByAccount(links: EnvelopeAccount[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const l of links) map.set(l.account_id, [...(map.get(l.account_id) ?? []), l.envelope_id]);
  return map;
}

export function resolveEnvelope(
  t: Pick<EnvTxn, 'description' | 'category' | 'account_id' | 'envelope_id' | 'unsorted'>,
  ctx: EnvelopeContext,
): { envelopeId: string | null; source: MatchSource | null } {
  if (t.envelope_id) return { envelopeId: t.envelope_id, source: 'override' };
  if (t.unsorted) return { envelopeId: null, source: null };
  const d = t.description.toUpperCase();
  const merchant = ctx.rules
    .filter((r) => r.rule_type === 'merchant' && d.includes(r.pattern.toUpperCase()))
    .sort((a, b) => b.pattern.length - a.pattern.length)[0];
  if (merchant) return { envelopeId: merchant.envelope_id, source: 'merchant' };
  const byCategory = categoryEnvelopes(t.category, ctx);
  if (byCategory.length === 1) return { envelopeId: byCategory[0], source: 'category' };
  const own = ctx.cardIds.has(t.account_id) ? [] : (envelopesByAccount(ctx.links).get(t.account_id) ?? []);
  if (byCategory.length > 1) {
    // shared category: the account it was paid from can still settle it
    const mine = byCategory.filter((id) => own.includes(id));
    return mine.length === 1 ? { envelopeId: mine[0], source: 'account' } : { envelopeId: null, source: null };
  }
  if (own.length === 1) return { envelopeId: own[0], source: 'account' };
  return { envelopeId: null, source: null };
}

/** Envelopes a category feeds (usually one; several when it's shared, like Dining → Dates and Shared dining). */
export function categoryEnvelopes(category: string, ctx: Pick<EnvelopeContext, 'rules'>): string[] {
  return ctx.rules.filter((r) => r.rule_type === 'category' && r.pattern === category).map((r) => r.envelope_id);
}

/** The account an envelope is paid from: its primary account, else its first linked account. */
export function payingAccount(envelopeId: string | null, links: EnvelopeAccount[]): string | null {
  if (!envelopeId) return null;
  const mine = links.filter((l) => l.envelope_id === envelopeId);
  return (mine.find((l) => l.is_primary) ?? mine[0])?.account_id ?? null;
}

export type EnvelopeLine = { envelopeId: string | null; cents: number; byCategory: { category: string; cents: number }[]; txnIds: string[] };
export type AccountGroup = { accountId: string | null; cents: number; envelopes: EnvelopeLine[] };
export type Settlement = { groups: AccountGroup[]; total: number; paymentsReceived: number };

const nullsLast = <T extends { cents: number }>(key: (x: T) => string | null) => (a: T, b: T) =>
  key(a) === null ? 1 : key(b) === null ? -1 : b.cents - a.cents;

/**
 * Split a credit card statement: each envelope's exact share, grouped by the account that pays it.
 * Refunds reduce their envelope; payments and transfers aren't charges.
 */
export function settleStatement(txns: EnvTxn[], ctx: EnvelopeContext): Settlement {
  const lines = new Map<string, EnvelopeLine & { cats: Map<string, number> }>();
  let total = 0;
  let paymentsReceived = 0;
  for (const t of txns) {
    if (t.kind === 'transfer' && t.amount_cents > 0) paymentsReceived += t.amount_cents;
    if (!isSpending(t)) continue;
    total += -t.amount_cents;
    for (const { envelopeId, owed } of allocate(t, ctx, -t.amount_cents)) {
      const key = envelopeId ?? '__none__';
      const line: EnvelopeLine & { cats: Map<string, number> } = lines.get(key) ?? {
        envelopeId,
        cents: 0,
        byCategory: [],
        txnIds: [],
        cats: new Map<string, number>(),
      };
      line.cents += owed;
      line.txnIds.push(t.id);
      line.cats.set(t.category, (line.cats.get(t.category) ?? 0) + owed);
      lines.set(key, line);
    }
  }

  const groups = new Map<string, AccountGroup>();
  for (const { cats, ...l } of lines.values()) {
    if (l.cents === 0) continue;
    const line: EnvelopeLine = {
      ...l,
      byCategory: [...cats.entries()].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents),
    };
    const accountId = payingAccount(l.envelopeId, ctx.links);
    const key = accountId ?? '__none__';
    const g = groups.get(key) ?? { accountId, cents: 0, envelopes: [] };
    g.cents += line.cents;
    g.envelopes.push(line);
    groups.set(key, g);
  }
  const out = [...groups.values()]
    .map((g) => ({ ...g, envelopes: g.envelopes.sort(nullsLast((x) => x.envelopeId)) }))
    .sort(nullsLast((g) => g.accountId));
  return { groups: out, total, paymentsReceived };
}

/** `pending` is the part logged at the till that isn't on a statement yet (also included in cents/viaCard). */
export type EnvelopeSpend = { envelopeId: string | null; cents: number; viaCard: number; direct: number; pending: number };

/** What each envelope spent over a set of transactions (usually a month): card charges plus direct spending. */
export function envelopeSpending(txns: EnvTxn[], ctx: EnvelopeContext): Map<string | null, EnvelopeSpend> {
  const map = new Map<string | null, EnvelopeSpend>();
  for (const t of txns) {
    if (!isSpending(t)) continue;
    for (const { envelopeId, owed } of allocate(t, ctx, -t.amount_cents)) {
      const s = map.get(envelopeId) ?? { envelopeId, cents: 0, viaCard: 0, direct: 0, pending: 0 };
      s.cents += owed;
      if (t.id.startsWith('pending:')) s.pending += owed;
      if (ctx.cardIds.has(t.account_id)) s.viaCard += owed;
      else s.direct += owed;
      map.set(envelopeId, s);
    }
  }
  return map;
}

export type BudgetStatus = { spent: number; budget: number | null; left: number | null; over: boolean; ratio: number };

export function budgetStatus(spent: number, budget: number | null): BudgetStatus {
  if (budget === null) return { spent, budget, left: null, over: false, ratio: 0 };
  return { spent, budget, left: budget - spent, over: spent > budget, ratio: budget > 0 ? spent / budget : spent > 0 ? Infinity : 0 };
}
