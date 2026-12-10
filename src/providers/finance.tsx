import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { findTransferPairs, isSpending, Txn } from '@/lib/finance/analysis';
import { CategoryRule, merchantKey } from '@/lib/finance/categories';
import { Envelope, EnvelopeAccount, EnvelopeContext, EnvTxn, FundRule, SplitPart } from '@/lib/finance/envelopes';
import { IncomeSource } from '@/lib/finance/income';
import { Contributions, contributionRow, contributions, YearSetting } from '@/lib/finance/investments';
import { parseStatementFilename } from '@/lib/finance/statement-name';
import { matchPending, Pending, pendingAsTxns } from '@/lib/finance/pending';
import { AccountKind, ParsedStatement, parseStatement, TxnKind } from '@/lib/finance/statement';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** How far back transactions are loaded. */
const HISTORY_MONTHS = 18;

export type FinanceAccount = {
  id: string;
  household_id: string;
  name: string;
  kind: AccountKind;
  institution: string | null;
  owner_id: string | null;
  visible_to_household: boolean;
  currency: string;
  created_by: string | null;
  created_at: string;
  /** what the account is for, e.g. "Transportation: gas, parking, insurance" */
  purpose: string | null;
  /** investment accounts: contributed before the first year tracked here */
  contributions_before_cents: number;
  /** investment accounts: lifetime contribution limit, e.g. FHSA */
  lifetime_limit_cents: number | null;
  /** the account number from its statement file names, e.g. "WK73XL931" */
  statement_ref: string | null;
};

export type AccountDraft = Pick<
  FinanceAccount,
  'name' | 'kind' | 'institution' | 'owner_id' | 'visible_to_household' | 'purpose'
>;

export type Statement = {
  id: string;
  account_id: string;
  filename: string | null;
  period_start: string;
  period_end: string;
  row_count: number;
  imported_by: string | null;
  created_at: string;
};

export type Transaction = Txn & {
  posted_date: string | null;
  balance_cents: number | null;
  currency: string;
  raw_type: string | null;
  note: string | null;
  /** put in a different envelope than its rules say */
  envelope_id: string | null;
  /** the row as it was in the uploaded CSV (null for rows imported before this was kept) */
  raw_line: string | null;
  created_at: string;
};

export type EnvelopeDraft = {
  name: string;
  purpose: string | null;
  monthly_budget_cents: number | null;
  accountIds: string[];
  primaryAccountId: string | null;
  categories: string[];
};

export type IncomeDraft = Omit<IncomeSource, 'id'>;

export type ImportPreview = { parsed: ParsedStatement; duplicates: number; filename: string };

type FinanceState = {
  loading: boolean;
  error: string | null;
  accounts: FinanceAccount[];
  statements: Statement[];
  transactions: Transaction[];
  rules: CategoryRule[];
  envelopes: Envelope[];
  envelopeLinks: EnvelopeAccount[];
  fundRules: FundRule[];
  /** everything needed to put a transaction in its envelope */
  envelopeCtx: EnvelopeContext;
  envelopeById: (id: string | null | undefined) => Envelope | undefined;
  /** create or update an envelope with its accounts (one primary) and the categories that go in it */
  saveEnvelope: (draft: EnvelopeDraft, id?: string) => Promise<string>;
  deleteEnvelope: (id: string) => Promise<void>;
  /** point a category or merchant at an envelope (null removes the rule) */
  setFundRule: (ruleType: FundRule['rule_type'], pattern: string, envelopeId: string | null) => Promise<void>;
  /** purchases logged at the till that aren't matched to a statement yet (plus recent history) */
  pending: Pending[];
  /** open pending purchases shaped as transactions, for envelope maths */
  pendingTxns: EnvTxn[];
  /** log a purchase now; pass `split` to share it across envelopes. Returns the new id (for undo). */
  logPurchase: (
    p: { amount_cents: number; merchant: string | null; envelope_id: string | null; account_id: string | null; purchase_date: string },
    split?: SplitPart[],
  ) => Promise<string>;
  /** put a "do later" purchase in an envelope, or split it */
  sortPending: (id: string, envelopeId: string | null, split?: SplitPart[]) => Promise<void>;
  /** undo a purchase logged by mistake */
  deletePending: (id: string) => Promise<void>;
  dismissPending: (id: string) => Promise<void>;
  /** split parts of a pending purchase ("pending:<id>") or a transaction (its id) */
  splitsFor: (key: string) => SplitPart[] | undefined;
  /** put one transaction in an envelope (null = back to the rules); optionally every one from that merchant */
  setTxnEnvelope: (t: Transaction, envelopeId: string | null, alwaysForMerchant: boolean) => Promise<void>;
  /** share one transaction between envelopes; its category becomes the biggest share's envelope's */
  splitTxn: (t: Transaction, parts: SplitPart[]) => Promise<void>;
  /** the category an envelope covers (each envelope has at most one) */
  envelopeCategory: (envelopeId: string | null | undefined) => string | null;
  accountById: (id: string | null | undefined) => FinanceAccount | undefined;
  canEdit: (a: FinanceAccount) => boolean;
  refresh: () => Promise<void>;
  saveAccount: (draft: AccountDraft, id?: string) => Promise<string>;
  deleteAccount: (id: string) => Promise<void>;
  previewImport: (account: FinanceAccount, text: string, filename: string) => ImportPreview;
  importStatement: (account: FinanceAccount, preview: ImportPreview) => Promise<{ added: number; paired: number }>;
  deleteStatement: (id: string) => Promise<void>;
  /** delete one transaction; a purchase logged at the till that matched it is dismissed too, so it doesn't count again */
  deleteTransaction: (id: string) => Promise<void>;
  /** expected income: paycheques, top-ups, vests… with their schedules */
  incomeSources: IncomeSource[];
  saveIncomeSource: (draft: IncomeDraft, id?: string) => Promise<string>;
  deleteIncomeSource: (id: string) => Promise<void>;
  /** an investment account's contributions per year with room left, and lifetime totals */
  contributionsFor: (account: FinanceAccount, currentYear: string) => Contributions;
  /** set a year's limit and what was contributed that year before tracking */
  saveContributionYear: (account: FinanceAccount, year: number, s: { limit_cents: number | null; prior_cents: number }) => Promise<void>;
  /** set what was contributed before the first tracked year, and the lifetime limit */
  saveLifetime: (account: FinanceAccount, s: { contributions_before_cents: number; lifetime_limit_cents: number | null }) => Promise<void>;
  /** add a contribution (or withdrawal) to an investment account by hand; it links to the matching transfer on `fromAccountId` if there is one */
  addContribution: (
    account: FinanceAccount,
    c: { cents: number; date: string; withdrawal: boolean; fromAccountId: string | null; note: string | null },
  ) => Promise<void>;
  setCategory: (t: Transaction, category: string, applyToMerchant: boolean) => Promise<number>;
};

const FinanceContext = createContext<FinanceState | null>(null);

/** Spend-type kind for a transaction moved out of Transfer/Income into a spending category. */
function spendKind(t: Transaction): TxnKind {
  return t.amount_cents < 0 ? 'spend' : 'refund';
}

export function FinanceProvider({ children }: PropsWithChildren) {
  const { household, me } = useHousehold();
  const hid = household?.id;
  const myId = me?.user_id;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [statements, setStatements] = useState<Statement[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [rules, setRules] = useState<CategoryRule[]>([]);
  const [fundRules, setFundRules] = useState<FundRule[]>([]);
  const [envelopes, setEnvelopes] = useState<Envelope[]>([]);
  const [envelopeLinks, setEnvelopeLinks] = useState<EnvelopeAccount[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [contributionYears, setContributionYears] = useState<(YearSetting & { account_id: string })[]>([]);
  const [incomeSources, setIncomeSources] = useState<IncomeSource[]>([]);
  const [splitRows, setSplitRows] = useState<{ pending_id: string | null; txn_id: string | null; envelope_id: string; amount_cents: number }[]>([]);

  const fetchAll = useCallback(async () => {
    if (!hid) return { accounts: [], transactions: [] as Transaction[], pending: [] as Pending[], splits: [] as { pending_id: string | null; txn_id: string | null; envelope_id: string; amount_cents: number }[] };
    const since = new Date();
    since.setMonth(since.getMonth() - HISTORY_MONTHS);
    const [a, s, t, r, fr, en, el, pe, sp, inc, cy] = await Promise.all([
      supabase.from('finance_accounts').select('*').eq('household_id', hid).order('created_at'),
      supabase.from('finance_statements').select('*').eq('household_id', hid).order('period_start', { ascending: false }),
      supabase
        .from('finance_transactions')
        .select('id,account_id,statement_id,txn_date,posted_date,description,amount_cents,balance_cents,currency,raw_type,kind,category,transfer_pair_id,note,envelope_id,raw_line,created_at')
        .eq('household_id', hid)
        .gte('txn_date', since.toISOString().slice(0, 10))
        .order('txn_date', { ascending: false })
        .limit(10000),
      supabase.from('finance_category_rules').select('pattern,category').eq('household_id', hid),
      supabase.from('finance_fund_rules').select('rule_type,pattern,envelope_id').eq('household_id', hid),
      supabase.from('finance_envelopes').select('id,name,purpose,monthly_budget_cents').eq('household_id', hid).order('name'),
      supabase.from('finance_envelope_accounts').select('envelope_id,account_id,is_primary'),
      supabase
        .from('finance_pending')
        .select('id,envelope_id,account_id,amount_cents,merchant,purchase_date,logged_by,matched_txn_id,dismissed,created_at')
        .eq('household_id', hid)
        .gte('purchase_date', since.toISOString().slice(0, 10))
        .order('created_at', { ascending: false }),
      supabase.from('finance_splits').select('pending_id,txn_id,envelope_id,amount_cents').eq('household_id', hid),
      supabase
        .from('finance_income_sources')
        .select('id,name,amount_cents,schedule,start_date,days_of_month,end_date,owner_id,account_id')
        .eq('household_id', hid)
        .order('name'),
      supabase.from('finance_contribution_years').select('account_id,year,limit_cents,prior_cents').eq('household_id', hid),
    ]);
    for (const x of [a, s, t, r, fr, en, el, pe, sp, inc, cy]) if (x.error) throw x.error;
    setContributionYears(
      (cy.data ?? []).map((x) => ({ ...x, limit_cents: x.limit_cents === null ? null : Number(x.limit_cents), prior_cents: Number(x.prior_cents) })),
    );
    setIncomeSources((inc.data ?? []).map((x) => ({ ...x, amount_cents: Number(x.amount_cents) })) as IncomeSource[]);
    const txns = (t.data ?? []).map((x) => ({ ...x, amount_cents: Number(x.amount_cents), balance_cents: x.balance_cents === null ? null : Number(x.balance_cents) })) as Transaction[];
    const accountRows = (a.data ?? []).map((x) => ({
      ...x,
      contributions_before_cents: Number(x.contributions_before_cents ?? 0),
      lifetime_limit_cents: x.lifetime_limit_cents == null ? null : Number(x.lifetime_limit_cents),
    })) as FinanceAccount[];
    setAccounts(accountRows);
    setStatements(s.data as Statement[]);
    setTransactions(txns);
    setRules(r.data as CategoryRule[]);
    setFundRules(fr.data as FundRule[]);
    setEnvelopes(
      (en.data ?? []).map((x) => ({ ...x, monthly_budget_cents: x.monthly_budget_cents === null ? null : Number(x.monthly_budget_cents) })) as Envelope[],
    );
    setEnvelopeLinks(el.data as EnvelopeAccount[]);
    const pendingRows = (pe.data ?? []).map((x) => ({ ...x, amount_cents: Number(x.amount_cents) })) as Pending[];
    setPending(pendingRows);
    const splitData = (sp.data ?? []).map((x) => ({ ...x, amount_cents: Number(x.amount_cents) }));
    setSplitRows(splitData);
    return { accounts: accountRows, transactions: txns, pending: pendingRows, splits: splitData };
  }, [hid]);

  /**
   * Match open pending purchases to imported card charges. The charge takes the envelope chosen
   * at the till (unless it already has one), and the pending entry stops counting.
   */
  const reconcilePending = useCallback(async (snap: { transactions: Transaction[]; pending: Pending[]; splits: { pending_id: string | null; envelope_id: string; amount_cents: number }[] }) => {
    const claimed = new Set(snap.pending.map((p) => p.matched_txn_id).filter(Boolean) as string[]);
    const pairs = matchPending(snap.pending, snap.transactions, claimed);
    for (const [pid, tid] of pairs) {
      const { error: e } = await supabase.from('finance_pending').update({ matched_txn_id: tid }).eq('id', pid);
      if (e) throw e;
      const p = snap.pending.find((x) => x.id === pid);
      const t = snap.transactions.find((x) => x.id === tid);
      // a split logged at the till carries over to the real charge
      const parts = snap.splits.filter((x) => x.pending_id === pid);
      if (parts.length && t) {
        await supabase
          .from('finance_splits')
          .insert(parts.map((x) => ({ household_id: hid, txn_id: tid, envelope_id: x.envelope_id, amount_cents: x.amount_cents })));
      }
      if (p?.envelope_id && t && !t.envelope_id) {
        // may be refused on a partner's account we can only see; the match itself still counts
        await supabase.from('finance_transactions').update({ envelope_id: p.envelope_id }).eq('id', tid);
      }
    }
    return pairs.length;
  }, [hid]);

  const refresh = useCallback(async () => {
    try {
      const snap = await fetchAll();
      if (await reconcilePending(snap)) await fetchAll();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [fetchAll, reconcilePending]);

  // partners' purchases logged at the till show up live
  useEffect(() => {
    if (!hid) return;
    const channel = supabase
      .channel(`finance-pending:${hid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_pending', filter: `household_id=eq.${hid}` }, () => {
        fetchAll().catch(() => {});
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_splits', filter: `household_id=eq.${hid}` }, () => {
        fetchAll().catch(() => {});
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [hid, fetchAll]);

  useEffect(() => {
    if (!hid) return;
    // refresh() only sets state after awaiting the network
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [hid, refresh]);

  /** Link outflows and inflows that are the same money moving between our accounts. */
  const pairTransfers = useCallback(async (txns: Transaction[]) => {
    const pairs = findTransferPairs(txns);
    for (const [a, b] of pairs) {
      const { error: e } = await supabase.rpc('pair_finance_transfer', { a, b });
      if (e) throw e;
    }
    return pairs.length;
  }, []);

  /** A merchant goes to one envelope: replace any rule it already has. */
  const putMerchantRule = useCallback(
    async (pattern: string, envelopeId: string) => {
      const { error: de } = await supabase.from('finance_fund_rules').delete().eq('household_id', hid).eq('rule_type', 'merchant').eq('pattern', pattern);
      if (de) throw de;
      const { error: ie } = await supabase.from('finance_fund_rules').insert({ household_id: hid, rule_type: 'merchant', pattern, envelope_id: envelopeId });
      if (ie) throw ie;
    },
    [hid],
  );

  const value = useMemo<FinanceState>(() => {
    const splitMap = new Map<string, SplitPart[]>();
    for (const x of splitRows) {
      const key = x.txn_id ?? `pending:${x.pending_id}`;
      splitMap.set(key, [...(splitMap.get(key) ?? []), { envelopeId: x.envelope_id, cents: x.amount_cents }]);
    }
    const canEdit = (a: FinanceAccount) => a.owner_id === null || a.owner_id === myId;
    const categoryOf = (envelopeId: string | null | undefined) =>
      envelopeId ? (fundRules.find((r) => r.rule_type === 'category' && r.envelope_id === envelopeId)?.pattern ?? null) : null;
    /** remember a merchant's category and apply it to its other spending on accounts we can edit */
    const recategorizeMerchant = async (pattern: string, category: string, exceptId: string) => {
      const { error: re } = await supabase
        .from('finance_category_rules')
        .upsert({ household_id: hid, pattern, category }, { onConflict: 'household_id,pattern' });
      if (re) throw re;
      const editable = new Set(accounts.filter(canEdit).map((a) => a.id));
      const others = transactions.filter(
        (x) => x.id !== exceptId && editable.has(x.account_id) && isSpending(x) && x.category !== category && x.description.toUpperCase().includes(pattern),
      );
      if (others.length) {
        const { error: ue } = await supabase
          .from('finance_transactions')
          .update({ category })
          .in(
            'id',
            others.map((x) => x.id),
          );
        if (ue) throw ue;
      }
    };

    return {
      loading,
      error,
      accounts,
      statements,
      transactions,
      rules,
      fundRules,

      envelopes,
      envelopeLinks,
      envelopeCtx: {
        rules: fundRules,
        links: envelopeLinks,
        cardIds: new Set(accounts.filter((a) => a.kind === 'credit_card').map((a) => a.id)),
        splits: splitMap,
      },
      splitsFor: (key) => splitMap.get(key),
      envelopeById: (id) => (id ? envelopes.find((e) => e.id === id) : undefined),

      saveEnvelope: async (draft, id) => {
        if (!hid) throw new Error('No household');
        const row = { name: draft.name.trim(), purpose: draft.purpose?.trim() || null, monthly_budget_cents: draft.monthly_budget_cents };
        let envelopeId = id;
        if (id) {
          const { error: e } = await supabase.from('finance_envelopes').update(row).eq('id', id);
          if (e) throw e;
        } else {
          const { data, error: e } = await supabase
            .from('finance_envelopes')
            .insert({ ...row, household_id: hid })
            .select('id')
            .single();
          if (e) throw e;
          envelopeId = data.id as string;
        }
        // accounts behind it: replace the set, one of them primary
        const { error: de } = await supabase.from('finance_envelope_accounts').delete().eq('envelope_id', envelopeId!);
        if (de) throw de;
        if (draft.accountIds.length) {
          const primary = draft.primaryAccountId && draft.accountIds.includes(draft.primaryAccountId) ? draft.primaryAccountId : draft.accountIds[0];
          const { error: le } = await supabase
            .from('finance_envelope_accounts')
            .insert(draft.accountIds.map((account_id) => ({ envelope_id: envelopeId, account_id, is_primary: account_id === primary })));
          if (le) throw le;
        }
        // categories this envelope takes; other envelopes can take the same ones (Dining → Dates and Shared dining)
        const before = fundRules.filter((r) => r.rule_type === 'category' && r.envelope_id === envelopeId).map((r) => r.pattern);
        const removed = before.filter((c) => !draft.categories.includes(c));
        const added = draft.categories.filter((c) => !before.includes(c));
        if (removed.length) {
          const { error: re } = await supabase
            .from('finance_fund_rules')
            .delete()
            .eq('household_id', hid)
            .eq('rule_type', 'category')
            .eq('envelope_id', envelopeId)
            .in('pattern', removed);
          if (re) throw re;
        }
        if (added.length) {
          const { error: ue } = await supabase
            .from('finance_fund_rules')
            .insert(added.map((pattern) => ({ household_id: hid, rule_type: 'category', pattern, envelope_id: envelopeId })));
          if (ue) throw ue;
        }
        await refresh();
        return envelopeId!;
      },

      deleteEnvelope: async (id) => {
        const { error: e } = await supabase.from('finance_envelopes').delete().eq('id', id);
        if (e) throw e;
        await refresh();
      },

      setFundRule: async (ruleType, pattern, envelopeId) => {
        if (!hid) throw new Error('No household');
        if (envelopeId === null) {
          const { error: e } = await supabase
            .from('finance_fund_rules')
            .delete()
            .eq('household_id', hid)
            .eq('rule_type', ruleType)
            .eq('pattern', pattern);
          if (e) throw e;
        } else if (ruleType === 'merchant') {
          await putMerchantRule(pattern, envelopeId);
        } else if (!fundRules.some((r) => r.rule_type === 'category' && r.pattern === pattern && r.envelope_id === envelopeId)) {
          const { error: e } = await supabase.from('finance_fund_rules').insert({ household_id: hid, rule_type: 'category', pattern, envelope_id: envelopeId });
          if (e) throw e;
        }
        await refresh();
      },

      pending,
      pendingTxns: pendingAsTxns(
        pending,
        accounts.find((a) => a.kind === 'credit_card')?.id ?? null,
        new Set(splitRows.filter((x) => x.pending_id).map((x) => x.pending_id!)),
      ),

      logPurchase: async (p, split) => {
        if (!hid) throw new Error('No household');
        const { data, error: e } = await supabase
          .from('finance_pending')
          .insert({ ...p, envelope_id: split?.length ? null : p.envelope_id, household_id: hid })
          .select('id')
          .single();
        if (e) throw e;
        const id = data.id as string;
        if (split?.length) {
          const { error: se } = await supabase
            .from('finance_splits')
            .insert(split.map((x) => ({ household_id: hid, pending_id: id, envelope_id: x.envelopeId, amount_cents: x.cents })));
          if (se) throw se;
        }
        await refresh();
        return id;
      },

      sortPending: async (id, envelopeId, split) => {
        if (!hid) throw new Error('No household');
        const { error: de } = await supabase.from('finance_splits').delete().eq('pending_id', id);
        if (de) throw de;
        const { error: e } = await supabase
          .from('finance_pending')
          .update({ envelope_id: split?.length ? null : envelopeId })
          .eq('id', id);
        if (e) throw e;
        if (split?.length) {
          const { error: se } = await supabase
            .from('finance_splits')
            .insert(split.map((x) => ({ household_id: hid, pending_id: id, envelope_id: x.envelopeId, amount_cents: x.cents })));
          if (se) throw se;
        }
        await refresh();
      },

      deletePending: async (id) => {
        const { error: e } = await supabase.from('finance_pending').delete().eq('id', id);
        if (e) throw e;
        await refresh();
      },

      dismissPending: async (id) => {
        const { error: e } = await supabase.from('finance_pending').update({ dismissed: true }).eq('id', id);
        if (e) throw e;
        await refresh();
      },

      setTxnEnvelope: async (t, envelopeId, alwaysForMerchant) => {
        if (!hid) throw new Error('No household');
        // the envelope decides the category: you only ever pick the envelope
        const category = categoryOf(envelopeId);
        if (alwaysForMerchant && envelopeId) {
          // a merchant rule covers this one and every other transaction from the same place
          const pattern = merchantKey(t.description);
          await putMerchantRule(pattern, envelopeId);
          if (category && pattern.length >= 2) await recategorizeMerchant(pattern, category, t.id);
          envelopeId = null;
        }
        const { error: e } = await supabase
          .from('finance_transactions')
          .update(category ? { envelope_id: envelopeId, category } : { envelope_id: envelopeId })
          .eq('id', t.id);
        if (e) throw e;
        // one envelope chosen for this charge replaces any split it had
        await supabase.from('finance_splits').delete().eq('txn_id', t.id);
        await refresh();
      },

      splitTxn: async (t, parts) => {
        if (!hid) throw new Error('No household');
        const biggest = [...parts].sort((a, b) => b.cents - a.cents)[0];
        const category = categoryOf(biggest?.envelopeId);
        const { error: de } = await supabase.from('finance_splits').delete().eq('txn_id', t.id);
        if (de) throw de;
        const { error: e } = await supabase
          .from('finance_transactions')
          .update(category ? { envelope_id: null, category } : { envelope_id: null })
          .eq('id', t.id);
        if (e) throw e;
        const { error: se } = await supabase
          .from('finance_splits')
          .insert(parts.map((x) => ({ household_id: hid, txn_id: t.id, envelope_id: x.envelopeId, amount_cents: x.cents })));
        if (se) throw se;
        await refresh();
      },

      envelopeCategory: categoryOf,

      accountById: (id) => (id ? accounts.find((a) => a.id === id) : undefined),
      canEdit,
      refresh,

      saveAccount: async (draft, id) => {
        if (!hid) throw new Error('No household');
        const row = {
          ...draft,
          name: draft.name.trim(),
          institution: draft.institution?.trim() || null,
          purpose: draft.purpose?.trim() || null,
          // shared accounts are always visible
          visible_to_household: draft.owner_id === null ? true : draft.visible_to_household,
        };
        if (id) {
          const { error: e } = await supabase.from('finance_accounts').update(row).eq('id', id);
          if (e) throw e;
          await refresh();
          return id;
        }
        const { data, error: e } = await supabase
          .from('finance_accounts')
          .insert({ ...row, household_id: hid })
          .select('id')
          .single();
        if (e) throw e;
        await refresh();
        return data.id as string;
      },

      deleteAccount: async (id) => {
        const { error: e } = await supabase.from('finance_accounts').delete().eq('id', id);
        if (e) throw e;
        await refresh();
      },

      previewImport: (account, text, filename) => {
        const parsed = parseStatement(text, account.kind, rules);
        const existing = new Set(
          transactions
            .filter((t) => t.account_id === account.id)
            .map((t) => `${t.txn_date}|${t.description}|${t.amount_cents}`),
        );
        // rough count for the preview; the database's unique key is the real guard
        const duplicates = parsed.rows.filter((r) => existing.has(r.dedupe_key.split('|').slice(0, 3).join('|'))).length;
        return { parsed, duplicates, filename };
      },

      importStatement: async (account, { parsed, filename }) => {
        if (!hid) throw new Error('No household');
        // remember the account number from the file name, so the next upload finds this account by itself
        const ref = parseStatementFilename(filename)?.ref;
        if (ref && !account.statement_ref) {
          const { error: re } = await supabase.from('finance_accounts').update({ statement_ref: ref }).eq('id', account.id);
          if (re && re.code !== '23505') throw re; // another account already has this number: leave it
        }
        const { data: st, error: se } = await supabase
          .from('finance_statements')
          .insert({
            household_id: hid,
            account_id: account.id,
            filename,
            period_start: parsed.period_start,
            period_end: parsed.period_end,
            row_count: parsed.rows.length,
          })
          .select('id')
          .single();
        if (se) throw se;
        const rows = parsed.rows.map((r) => ({ ...r, household_id: hid, account_id: account.id, statement_id: st.id }));
        const { data: inserted, error: te } = await supabase
          .from('finance_transactions')
          .upsert(rows, { onConflict: 'account_id,dedupe_key', ignoreDuplicates: true })
          .select('id');
        if (te) {
          await supabase.from('finance_statements').delete().eq('id', st.id);
          throw te;
        }
        const added = inserted?.length ?? 0;
        if (added === 0) {
          // nothing new: drop the empty statement record
          await supabase.from('finance_statements').delete().eq('id', st.id);
        } else {
          await supabase.from('finance_statements').update({ row_count: added }).eq('id', st.id);
        }
        const fresh = await fetchAll();
        const paired = await pairTransfers(fresh.transactions);
        const matched = await reconcilePending(paired ? await fetchAll() : fresh);
        if (paired || matched) await fetchAll();
        return { added, paired };
      },

      deleteStatement: async (id) => {
        const { error: e } = await supabase.from('finance_statements').delete().eq('id', id);
        if (e) throw e;
        await refresh();
      },

      incomeSources,

      saveIncomeSource: async (draft, id) => {
        if (!hid) throw new Error('No household');
        const row = {
          ...draft,
          name: draft.name.trim(),
          days_of_month: draft.schedule === 'semimonthly' || draft.schedule === 'monthly' ? draft.days_of_month : null,
        };
        const q = id
          ? supabase.from('finance_income_sources').update(row).eq('id', id).select('id').single()
          : supabase.from('finance_income_sources').insert({ ...row, household_id: hid }).select('id').single();
        const { data, error: e } = await q;
        if (e) throw e;
        await refresh();
        return data.id as string;
      },

      deleteIncomeSource: async (id) => {
        const { error: e } = await supabase.from('finance_income_sources').delete().eq('id', id);
        if (e) throw e;
        await refresh();
      },

      contributionsFor: (account, currentYear) =>
        contributions(transactions, account.id, {
          years: contributionYears.filter((y) => y.account_id === account.id),
          before: account.contributions_before_cents,
          lifetimeLimit: account.lifetime_limit_cents,
          currentYear,
        }),

      saveContributionYear: async (account, year, s) => {
        if (!hid) throw new Error('No household');
        const { error: e } = await supabase
          .from('finance_contribution_years')
          .upsert({ account_id: account.id, household_id: hid, year, ...s }, { onConflict: 'account_id,year' });
        if (e) throw e;
        await refresh();
      },

      saveLifetime: async (account, s) => {
        const { error: e } = await supabase.from('finance_accounts').update(s).eq('id', account.id);
        if (e) throw e;
        await refresh();
      },

      addContribution: async (account, c) => {
        if (!hid) throw new Error('No household');
        const from = accounts.find((a) => a.id === c.fromAccountId);
        const { error: e } = await supabase.from('finance_transactions').insert({
          ...contributionRow({ cents: c.cents, date: c.date, withdrawal: c.withdrawal, fromName: from?.name, note: c.note }),
          household_id: hid,
          account_id: account.id,
          statement_id: null,
          currency: account.currency,
          dedupe_key: `manual:${Date.now()}:${Math.random().toString(36).slice(2)}`,
        });
        if (e) throw e;
        // link it to the transfer out of (or into) the other account when that's already uploaded
        const fresh = await fetchAll();
        if (await pairTransfers(fresh.transactions)) await fetchAll();
      },

      deleteTransaction: async (id) => {
        // the matched pending purchase would otherwise reopen (matched_txn_id → null) and count twice
        const { error: pe } = await supabase.from('finance_pending').update({ dismissed: true }).eq('matched_txn_id', id);
        if (pe) throw pe;
        const { error: e } = await supabase.from('finance_transactions').delete().eq('id', id);
        if (e) throw e;
        await refresh();
      },

      setCategory: async (t, category, applyToMerchant) => {
        if (!hid) throw new Error('No household');
        const kindFor = (x: Transaction): TxnKind =>
          category === 'Transfer'
            ? 'transfer'
            : category === 'Income'
              ? 'income'
              : category === 'Investing'
                ? 'trade'
                : x.kind === 'transfer' || x.kind === 'income' || x.kind === 'trade'
                  ? spendKind(x)
                  : x.kind;

        const { error: e } = await supabase
          .from('finance_transactions')
          .update({ category, kind: kindFor(t) })
          .eq('id', t.id);
        if (e) throw e;
        let changed = 1;

        if (applyToMerchant) {
          const pattern = merchantKey(t.description);
          if (pattern.length >= 2) {
            const { error: re } = await supabase
              .from('finance_category_rules')
              .upsert({ household_id: hid, pattern, category }, { onConflict: 'household_id,pattern' });
            if (re) throw re;
            // recategorise other spending from the same merchant on accounts we can edit
            const editable = new Set(accounts.filter(canEdit).map((a) => a.id));
            const others = transactions.filter(
              (x) =>
                x.id !== t.id &&
                editable.has(x.account_id) &&
                (x.kind === 'spend' || x.kind === 'refund' || x.kind === 'fee') &&
                x.description.toUpperCase().includes(pattern),
            );
            if (others.length) {
              const { error: ue } = await supabase
                .from('finance_transactions')
                .update({ category })
                .in(
                  'id',
                  others.map((x) => x.id),
                );
              if (ue) throw ue;
              changed += others.length;
            }
          }
        }
        await refresh();
        return changed;
      },
    };
  }, [loading, error, accounts, statements, transactions, rules, fundRules, envelopes, envelopeLinks, pending, splitRows, incomeSources, contributionYears, hid, myId, refresh, fetchAll, pairTransfers, reconcilePending, putMerchantRule]);

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceState {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
