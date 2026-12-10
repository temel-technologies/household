import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AccountLink } from '@/components/finance/parts';
import { Button, Card, Text } from '@/components/ui';
import { formatMoney } from '@/lib/finance/analysis';
import { budgetStatus, envelopeSpending, settleStatement } from '@/lib/finance/envelopes';
import { Transaction, useFinance } from '@/providers/finance';
import { radius, space, usePalette } from '@/theme';

/**
 * "Pay this statement from": grouped by the account that pays, with each envelope's exact share
 * underneath, and whether the envelope is over its budget for the month the statement closes in.
 */
export function SettlementCard({ txns, title = 'Pay this statement from' }: { txns: Transaction[]; title?: string }) {
  const p = usePalette();
  const { accountById, envelopeById, envelopeCtx, transactions, pendingTxns } = useFinance();
  const s = settleStatement(txns, envelopeCtx);

  // budget check for the month the statement ends in, across every account
  const endMonth = txns.reduce((m, t) => (t.txn_date > m ? t.txn_date : m), '').slice(0, 7);
  const monthSpend = envelopeSpending(
    [...transactions, ...pendingTxns].filter((t) => t.txn_date.startsWith(endMonth)),
    envelopeCtx,
  );

  return (
    <Card>
      <View style={styles.head}>
        <Text variant="heading" color={p.textMuted} style={styles.flex}>
          {title}
        </Text>
        <Text variant="label">{formatMoney(s.total)}</Text>
      </View>

      {s.groups.length ? (
        s.groups.map((g) => {
          const account = accountById(g.accountId);
          const missing = g.accountId === null;
          return (
            <View
              key={g.accountId ?? 'none'}
              style={[styles.group, { borderColor: missing ? p.warn : p.border, backgroundColor: missing ? p.warnSoft : p.surface }]}>
              <View style={styles.groupHead}>
                <Text variant="caption" color={p.textMuted} style={styles.flex}>
                  {missing ? 'Not in an envelope yet' : 'From '}
                  {account ? <AccountLink account={account} variant="label" /> : null}
                </Text>
                <Text variant="title" style={{ fontSize: 18 }} color={missing ? p.warn : p.text}>
                  {formatMoney(g.cents)}
                </Text>
              </View>
              {g.envelopes.map((line) => {
                const envelope = envelopeById(line.envelopeId);
                const status = envelope ? budgetStatus(monthSpend.get(envelope.id)?.cents ?? 0, envelope.monthly_budget_cents) : null;
                return (
                  <View key={line.envelopeId ?? 'none'} style={styles.envLine}>
                    <View style={styles.flex}>
                      <Text variant="label">{envelope ? `✉ ${envelope.name}` : 'No envelope'}</Text>
                      <Text variant="caption" color={p.textMuted} numberOfLines={2}>
                        {line.byCategory.map((c) => `${c.category} ${formatMoney(c.cents)}`).join(' · ')}
                      </Text>
                      {status?.budget !== null && status ? (
                        <Text variant="caption" color={status.over ? p.danger : p.done} style={{ fontWeight: '600' }}>
                          {status.over
                            ? `Over budget by ${formatMoney(-(status.left ?? 0))} this month`
                            : `${formatMoney(status.left ?? 0)} left of ${formatMoney(status.budget ?? 0)} this month`}
                        </Text>
                      ) : null}
                    </View>
                    <Text variant="label">{formatMoney(line.cents)}</Text>
                  </View>
                );
              })}
            </View>
          );
        })
      ) : (
        <Text variant="caption" color={p.textMuted}>
          No charges on this statement.
        </Text>
      )}

      {s.groups.some((g) => g.accountId === null) ? (
        <Button
          small
          kind="secondary"
          title="Set up envelopes"
          onPress={() => router.push('/finances/envelopes')}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : null}
      {s.paymentsReceived ? (
        <Text variant="caption" color={p.textFaint}>
          Payments already on this statement: {formatMoney(s.paymentsReceived)} (usually last month’s bill).
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  group: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, gap: space.sm },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  envLine: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingLeft: space.md },
});
