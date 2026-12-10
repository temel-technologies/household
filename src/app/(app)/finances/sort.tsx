import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MonthNav, useFinanceMonth } from '@/components/finance/month-nav';
import { AccountLink } from '@/components/finance/parts';
import { ToSortBanner } from '@/components/finance/to-sort';
import { Button, Empty, Loading, PageHeader, Screen, Text, ToggleRow } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { formatMoney, isSpending, monthLabel } from '@/lib/finance/analysis';
import { categoryColor, merchantKey } from '@/lib/finance/categories';
import { categoryEnvelopes, Envelope, resolveEnvelope } from '@/lib/finance/envelopes';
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
      {unsorted.length ? (
        <>
          <Text color={p.textMuted}>
            {formatMoney(total)} in {unsorted.length} transaction{unsorted.length === 1 ? '' : 's'} isn’t in an envelope. Tap an envelope to put it there.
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
  const { envelopes, envelopeCtx, envelopeById, accountById, setTxnEnvelope } = useFinance();
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggested = categoryEnvelopes(txn.category, envelopeCtx)
    .map((id) => envelopeById(id))
    .filter((e): e is Envelope => !!e);
  const rest = envelopes.filter((e) => !suggested.some((s) => s.id === e.id));
  const shown = showAll || !suggested.length ? [...suggested, ...rest] : suggested;
  const account = accountById(txn.account_id);

  const pick = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await setTxnEnvelope(txn, id, remember);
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
      <View style={styles.meta}>
        <View style={[styles.cat, { backgroundColor: `${categoryColor(txn.category)}22` }]}>
          <View style={[styles.dot, { backgroundColor: categoryColor(txn.category) }]} />
          <Text variant="caption" style={{ fontSize: 12 }}>
            {txn.category}
          </Text>
        </View>
        <Text variant="caption" color={p.textFaint} style={styles.flex} numberOfLines={1}>
          {suggested.length > 1
            ? `${txn.category} is in ${suggested.length} envelopes`
            : suggested.length
              ? ''
              : `${txn.category} isn’t in any envelope yet`}
        </Text>
      </View>
      <View style={styles.chips}>
        {shown.map((e) => {
          const isSuggested = suggested.some((s) => s.id === e.id);
          return (
            <Pressable
              key={e.id}
              accessibilityRole="button"
              accessibilityLabel={`Put ${txn.description} in ${e.name}${remember ? `, and always for ${merchantKey(txn.description)}` : ''}`}
              disabled={busy}
              onPress={() => pick(e.id)}
              style={({ hovered, pressed }) => [
                styles.chip,
                {
                  borderColor: isSuggested ? p.accent : p.border,
                  backgroundColor: isSuggested ? p.accentSoft : p.surface,
                },
                (hovered || pressed) && { opacity: 0.8 },
              ]}>
              <Text variant="caption" color={isSuggested ? p.accent : p.text} style={{ fontWeight: '600' }}>
                {e.name}
              </Text>
            </Pressable>
          );
        })}
        {!showAll && suggested.length && rest.length ? <Button small kind="ghost" title={`Other envelopes (${rest.length})`} onPress={() => setShowAll(true)} /> : null}
      </View>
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
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  cat: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  dot: { width: 7, height: 7, borderRadius: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
});
