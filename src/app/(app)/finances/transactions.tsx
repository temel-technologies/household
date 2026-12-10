import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EnvelopeSearch } from '@/components/finance/envelope-row';
import { MonthNav, useFinanceMonth } from '@/components/finance/month-nav';
import { TxnList } from '@/components/finance/parts';
import { Button, ChipGroup, Loading, PageHeader, Screen, Text } from '@/components/ui';
import { formatMoney, isSpending, monthLabel } from '@/lib/finance/analysis';
import { resolveEnvelope } from '@/lib/finance/envelopes';
import { closeTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { space, usePalette } from '@/theme';

type Show = 'all' | 'unsorted' | 'spending' | 'in';

/**
 * Every transaction across every account, a month at a time or all of them. Tap one to pick its
 * envelope (or split it); saving opens the next one, so you can work straight down the list.
 */
export default function Transactions() {
  const p = usePalette();
  const { loading, transactions, accounts, envelopeCtx, splitsFor } = useFinance();
  const { month, older, newer, setMonth } = useFinanceMonth();
  const [allMonths, setAllMonths] = useState(false);
  const [show, setShow] = useState<Show>('unsorted');
  const [query, setQuery] = useState('');
  const [account, setAccount] = useState('');

  if (loading && !transactions.length) return <Loading />;

  const unsorted = (t: (typeof transactions)[number]) => isSpending(t) && !splitsFor(t.id) && !resolveEnvelope(t, envelopeCtx).envelopeId;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = transactions.filter(
    (t) =>
      (allMonths || t.txn_date.startsWith(month)) &&
      (!account || t.account_id === account) &&
      (show === 'all' || (show === 'unsorted' ? unsorted(t) : show === 'spending' ? isSpending(t) : t.amount_cents > 0)) &&
      words.every((w) => `${t.description} ${t.category}`.toLowerCase().includes(w)),
  );
  const net = list.reduce((s, t) => s + t.amount_cents, 0);

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={allMonths ? 'All months' : monthLabel(month)}
          title="Transactions"
          back={{ label: 'Back', onPress: () => closeTo('/finances') }}
          right={allMonths ? undefined : <MonthNav older={older} newer={newer} setMonth={setMonth} />}
        />
      }>
      <View style={styles.filters}>
        <EnvelopeSearch value={query} onChange={setQuery} placeholder="Search transactions" />
        <ChipGroup
          value={show}
          onChange={setShow}
          options={[
            { value: 'unsorted', label: 'To sort' },
            { value: 'spending', label: 'Spending' },
            { value: 'in', label: 'Money in' },
            { value: 'all', label: 'Everything' },
          ]}
        />
        {accounts.length > 1 ? (
          <ChipGroup value={account} onChange={setAccount} options={[{ value: '', label: 'All accounts' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]} />
        ) : null}
        <View style={styles.summary}>
          <Text variant="caption" color={p.textMuted} style={styles.flex}>
            {list.length} transaction{list.length === 1 ? '' : 's'} · {formatMoney(net, { sign: true })}
            {show === 'unsorted' && list.length ? ' · tap one, pick an envelope, the next one opens' : ''}
          </Text>
          <Button small kind="ghost" title={allMonths ? 'One month' : 'All months'} onPress={() => setAllMonths((a) => !a)} />
        </View>
      </View>

      {list.length ? (
        <TxnList txns={list} showAccount autoNext allEnvelopes />
      ) : (
        <Text color={p.textMuted}>{show === 'unsorted' ? 'Nothing to sort here — every transaction is in an envelope.' : 'No transactions match.'}</Text>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  filters: { gap: space.sm },
  summary: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
