import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EnvelopePicker } from '@/components/finance/envelope-picker';
import { MonthNav, useFinanceMonth } from '@/components/finance/month-nav';
import { AccountLink } from '@/components/finance/parts';
import { SplitPanel } from '@/components/finance/split-panel';
import { ToSortBanner } from '@/components/finance/to-sort';
import { Button, Empty, Loading, PageHeader, Screen, Text, ToggleRow } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { formatMoney, isSpending, monthLabel } from '@/lib/finance/analysis';
import { merchantKey } from '@/lib/finance/categories';
import { categoryEnvelopes, resolveEnvelope } from '@/lib/finance/envelopes';
import { closeTo } from '@/lib/navigation';
import { Transaction, useFinance } from '@/providers/finance';
import { radius, space, usePalette } from '@/theme';

/**
 * Spending that isn't in an envelope yet, one tap each to put it in one. Envelopes that cover the
 * transaction's category are offered first (a shared category like Dining suggests Dates and
 * Shared dining); the rest are a tap away.
 */
export default function Sort() {
  const p = usePalette();
  const { loading, transactions, envelopeCtx, splitsFor, accountById, canEdit } = useFinance();
  const { month, older, newer, setMonth } = useFinanceMonth();
  const [remember, setRemember] = useState(false);

  if (loading && !transactions.length) return <Loading />;

  const unsorted = transactions
    .filter((t) => t.txn_date.startsWith(month) && isSpending(t) && !splitsFor(t.id) && !resolveEnvelope(t, envelopeCtx).envelopeId)
    .sort((a, b) => b.txn_date.localeCompare(a.txn_date));
  const mine = unsorted.filter((t) => {
    const a = accountById(t.account_id);
    return a ? canEdit(a) : false;
  });
  const total = unsorted.reduce((s, t) => s - t.amount_cents, 0);

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={monthLabel(month)}
          title="To sort"
          back={{ label: 'Back', onPress: () => closeTo('/finances') }}
          right={<MonthNav older={older} newer={newer} setMonth={setMonth} />}
        />
      }>
      <ToSortBanner />
      <Button
        small
        kind="ghost"
        title="See all transactions"
        onPress={() => router.push('/finances/transactions')}
        style={{ alignSelf: 'flex-start', marginTop: -space.md }}
      />
      {unsorted.length ? (
        <>
          <Text color={p.textMuted}>
            {formatMoney(total)} in {unsorted.length} transaction{unsorted.length === 1 ? '' : 's'} isn’t in an envelope. Tap an envelope (or split one) — its category is set for you.
          </Text>
          <ToggleRow
            label="Remember the merchant"
            hint="On: every transaction from that merchant goes to the envelope you tap, now and later."
            value={remember}
            onChange={setRemember}
          />
          <View style={styles.list}>
            {mine.map((t) => (
              <SortRow key={t.id} txn={t} remember={remember} />
            ))}
          </View>
          {unsorted.length > mine.length ? (
            <Text variant="caption" color={p.textFaint}>
              {unsorted.length - mine.length} more on accounts only their owner can sort.
            </Text>
          ) : null}
        </>
      ) : (
        <Empty title="Everything’s sorted" body="All of this month’s spending is in an envelope." />
      )}
    </Screen>
  );
}

function SortRow({ txn, remember }: { txn: Transaction; remember: boolean }) {
  const p = usePalette();
  const { envelopeCtx, envelopeById, accountById, setTxnEnvelope, splitTxn } = useFinance();
  const [splitting, setSplitting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggested = categoryEnvelopes(txn.category, envelopeCtx).filter((id) => envelopeById(id));
  const account = accountById(txn.account_id);

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <View style={[styles.row, { backgroundColor: p.surface, borderColor: p.border, opacity: busy ? 0.5 : 1 }]}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text variant="label" numberOfLines={1}>
            {txn.description}
          </Text>
          <Text variant="caption" color={p.textMuted} numberOfLines={1}>
            {formatShort(txn.txn_date)}
            {account ? ' · ' : ''}
            {account ? <AccountLink account={account} /> : null}
          </Text>
        </View>
        <Text variant="label">{formatMoney(txn.amount_cents, { sign: true })}</Text>
      </View>
      {splitting ? (
        <SplitPanel
          totalCents={-txn.amount_cents}
          busy={busy}
          preselect={suggested}
          onCancel={() => setSplitting(false)}
          onSave={(parts) => run(() => splitTxn(txn, parts))}
        />
      ) : (
        <>
          <EnvelopePicker
            suggested={suggested}
            suggestedFor={txn.category}
            disabled={busy}
            onPick={(id) => run(() => setTxnEnvelope(txn, id, remember))}
            labelFor={(name) => `Put ${txn.description} in ${name}${remember ? `, and always for ${merchantKey(txn.description)}` : ''}`}
          />
          <Button
            small
            kind="ghost"
            title="Split between envelopes…"
            icon={{ ios: 'square.split.2x1', android: 'call_split', web: 'call_split' }}
            onPress={() => setSplitting(true)}
            style={{ alignSelf: 'flex-start' }}
          />
        </>
      )}
      {error ? (
        <Text variant="caption" color={p.danger}>
          Couldn’t save: {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: space.sm },
  row: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: space.md, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
});
