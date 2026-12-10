import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { findTransferPairs, Txn } from '@/lib/finance/analysis';
import { CategoryRule, merchantKey } from '@/lib/finance/categories';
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
};

export type AccountDraft = Pick<FinanceAccount, 'name' | 'kind' | 'institution' | 'owner_id' | 'visible_to_household'>;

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
};

export type ImportPreview = { parsed: ParsedStatement; duplicates: number; filename: string };

type FinanceState = {
  loading: boolean;
  error: string | null;
  accounts: FinanceAccount[];
  statements: Statement[];
  transactions: Transaction[];
  rules: CategoryRule[];
  accountById: (id: string | null | undefined) => FinanceAccount | undefined;
  canEdit: (a: FinanceAccount) => boolean;
  refresh: () => Promise<void>;
  saveAccount: (draft: AccountDraft, id?: string) => Promise<string>;
  deleteAccount: (id: string) => Promise<void>;
  previewImport: (account: FinanceAccount, text: string, filename: string) => ImportPreview;
  importStatement: (account: FinanceAccount, preview: ImportPreview) => Promise<{ added: number; paired: number }>;
  deleteStatement: (id: string) => Promise<void>;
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

  const fetchAll = useCallback(async () => {
    if (!hid) return { accounts: [], transactions: [] as Transaction[] };
    const since = new Date();
    since.setMonth(since.getMonth() - HISTORY_MONTHS);
    const [a, s, t, r] = await Promise.all([
      supabase.from('finance_accounts').select('*').eq('household_id', hid).order('created_at'),
      supabase.from('finance_statements').select('*').eq('household_id', hid).order('period_start', { ascending: false }),
      supabase
        .from('finance_transactions')
        .select('id,account_id,statement_id,txn_date,posted_date,description,amount_cents,balance_cents,currency,raw_type,kind,category,transfer_pair_id,note')
        .eq('household_id', hid)
        .gte('txn_date', since.toISOString().slice(0, 10))
        .order('txn_date', { ascending: false })
        .limit(10000),
      supabase.from('finance_category_rules').select('pattern,category').eq('household_id', hid),
    ]);
    for (const x of [a, s, t, r]) if (x.error) throw x.error;
    const txns = (t.data ?? []).map((x) => ({ ...x, amount_cents: Number(x.amount_cents), balance_cents: x.balance_cents === null ? null : Number(x.balance_cents) })) as Transaction[];
    setAccounts(a.data as FinanceAccount[]);
    setStatements(s.data as Statement[]);
    setTransactions(txns);
    setRules(r.data as CategoryRule[]);
    return { accounts: a.data as FinanceAccount[], transactions: txns };
  }, [hid]);

  const refresh = useCallback(async () => {
    try {
      await fetchAll();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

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

  const value = useMemo<FinanceState>(() => {
    const canEdit = (a: FinanceAccount) => a.owner_id === null || a.owner_id === myId;

    return {
      loading,
      error,
      accounts,
      statements,
      transactions,
      rules,
      accountById: (id) => (id ? accounts.find((a) => a.id === id) : undefined),
      canEdit,
      refresh,

      saveAccount: async (draft, id) => {
        if (!hid) throw new Error('No household');
        const row = {
          ...draft,
          name: draft.name.trim(),
          institution: draft.institution?.trim() || null,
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
        if (paired) await fetchAll();
        return { added, paired };
      },

      deleteStatement: async (id) => {
        const { error: e } = await supabase.from('finance_statements').delete().eq('id', id);
        if (e) throw e;
        await refresh();
      },

      setCategory: async (t, category, applyToMerchant) => {
        if (!hid) throw new Error('No household');
        const kindFor = (x: Transaction): TxnKind =>
          category === 'Transfer' ? 'transfer' : category === 'Income' ? 'income' : x.kind === 'transfer' || x.kind === 'income' ? spendKind(x) : x.kind;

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
  }, [loading, error, accounts, statements, transactions, rules, hid, myId, refresh, fetchAll, pairTransfers]);

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
}

export function useFinance(): FinanceState {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
