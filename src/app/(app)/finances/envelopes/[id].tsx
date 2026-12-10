import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EnvelopeMeter, spendBreakdown } from '@/components/finance/envelope-row';
import { MonthNav, useFinanceMonth } from '@/components/finance/month-nav';
import { TxnList } from '@/components/finance/parts';
import { Button, Card, Empty, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { formatMoney, isSpending, monthLabel } from '@/lib/finance/analysis';
import { allocate, envelopeSpending } from '@/lib/finance/envelopes';
import { isOpen } from '@/lib/finance/pending';
import { closeTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { radius, space, usePalette } from '@/theme';

/** Every transaction that lands in one envelope, a month at a time or all of them. */
export default function EnvelopeTransactions() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { loading, transactions, pending, pendingTxns, envelopeCtx, envelopeById, accountById, splitsFor } = useFinance();
  const { month, older, newer, setMonth } = useFinanceMonth();
  const [allMonths, setAllMonths] = useState(false);
  const envelope = envelopeById(id);

  if (!envelope) {
    return loading ? (
      <Loading />
    ) : (
      <Screen header={<PageHeader title="Envelope not found" back={{ label: 'Back', onPress: () => closeTo('/finances') }} />}>
        <Text color={p.textMuted}>It may have been deleted.</Text>
      </Screen>
    );
  }

  const inRange = (date: string) => allMonths || date.startsWith(month);
  const share = (t: Parameters<typeof allocate>[0]) =>
    isSpending(t) ? allocate(t, envelopeCtx, -t.amount_cents).find((a) => a.envelopeId === envelope.id)?.owed : undefined;

  const txns = transactions.filter((t) => inRange(t.txn_date) && share(t) !== undefined);
  const pendingHere = pendingTxns.filter((t) => inRange(t.txn_date) && share(t) !== undefined);
  const spend = envelopeSpending([...txns, ...pendingHere], envelopeCtx).get(envelope.id);
  const breakdown = spendBreakdown(spend);
  const count = txns.length + pendingHere.length;
  const pendingById = new Map(pending.filter((x) => isOpen(x)).map((x) => [`pending:${x.id}`, x]));

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={allMonths ? 'All months' : monthLabel(month)}
          title={envelope.name}
          back={{ label: 'Back', onPress: () => closeTo('/finances') }}
          right={
            <Button
              small
              kind="secondary"
              title="Edit"
              onPress={() => router.push({ pathname: '/finances/envelope/[id]', params: { id: envelope.id } })}
            />
          }
        />
      }>
      {envelope.purpose ? <Text color={p.textMuted}>{envelope.purpose}</Text> : null}

      <View style={styles.toolbar}>
        {allMonths ? null : <MonthNav older={older} newer={newer} setMonth={setMonth} />}
        <View style={styles.flex} />
        <Button small kind="ghost" title={allMonths ? 'One month at a time' : 'Show all months'} onPress={() => setAllMonths((a) => !a)} />
      </View>

      <Card>
        {allMonths ? (
          <Text variant="title">
            {formatMoney(spend?.cents ?? 0)}
            <Text variant="caption" color={p.textMuted}>
              {' '}
              spent in total
            </Text>
          </Text>
        ) : (
          <EnvelopeMeter spent={spend?.cents ?? 0} budget={envelope.monthly_budget_cents} large />
        )}
        <Text variant="caption" color={p.textMuted}>
          {count} transaction{count === 1 ? '' : 's'}
          {breakdown ? ` · ${breakdown}` : ''}
        </Text>
      </Card>

      {pendingHere.length ? (
        <Section title="Pending — not on a statement yet" accent={p.warn} count={pendingHere.length}>
          {pendingHere.map((t) => {
            const x = pendingById.get(t.id);
            const split = splitsFor(t.id);
            return (
              <Pressable
                key={t.id}
                accessibilityRole="button"
                accessibilityLabel={`Change envelope for ${t.description}`}
                disabled={!x}
                onPress={() => x && router.push({ pathname: '/finances/log', params: { pending: x.id } })}
                style={[styles.pending, { backgroundColor: p.surface, borderColor: p.border }]}>
                <View style={styles.flex}>
                  <Text variant="label" numberOfLines={1}>
                    {t.description || 'Purchase'}
                  </Text>
                  <Text variant="caption" color={p.textMuted}>
                    {formatShort(t.txn_date)}
                    {accountById(t.account_id) ? ` · ${accountById(t.account_id)!.name}` : ''}
                    {split ? ` · ${formatMoney(share(t) ?? 0)} of ${formatMoney(-t.amount_cents)} (split)` : ''}
                  </Text>
                </View>
                <Text variant="label">{formatMoney(t.amount_cents, { sign: true })}</Text>
              </Pressable>
            );
          })}
        </Section>
      ) : null}

      {txns.length ? (
        <Section title="Transactions" count={txns.length}>
          <TxnList txns={txns} showAccount envelopeOnly />
        </Section>
      ) : pendingHere.length ? null : (
        <Empty
          title={allMonths ? 'Nothing in this envelope yet' : 'Nothing this month'}
          body="Transactions land here from the envelope's categories and merchant rules, or when you pick it on a transaction or a logged purchase."
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: -space.md },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
