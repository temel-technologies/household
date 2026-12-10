import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { MonthNav, useFinanceMonth } from '@/components/finance/month-nav';
import { AccountCard, AccountLink } from '@/components/finance/parts';
import { Button, Empty, Icon, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { formatMoney, monthLabel, totals, transferFlows } from '@/lib/finance/analysis';
import { backTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { space, usePalette } from '@/theme';

/** Every account with this month's money in and out, plus the transfers between them. */
export default function Accounts() {
  const p = usePalette();
  const { loading, accounts, transactions } = useFinance();
  const { month, older, newer, setMonth } = useFinanceMonth();

  if (loading && !accounts.length) return <Loading />;

  const monthTxns = transactions.filter((t) => t.txn_date.startsWith(month));
  const sums = totals(monthTxns);
  const flows = transferFlows(monthTxns);
  const addAccount = () => router.push({ pathname: '/finances/edit/[id]', params: { id: 'new' } });

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={monthLabel(month)}
          title="Accounts"
          back={{ label: 'Finances', onPress: () => backTo('/finances') }}
          right={<MonthNav older={older} newer={newer} setMonth={setMonth} />}
        />
      }>
      {accounts.length === 0 ? (
        <>
          <Empty
            title="No accounts yet"
            body="Add your chequing, savings and credit cards, then upload CSV statements to see where the money goes."
          />
          <Button title="Add an account" onPress={addAccount} />
        </>
      ) : (
        <>
          <View style={styles.stats}>
            <Stat label="Money in" value={formatMoney(sums.income)} color={p.done} />
            <Stat label="Spent" value={formatMoney(sums.spending)} />
            <Stat label="Moved between" value={formatMoney(Math.max(sums.transfersIn, sums.transfersOut))} />
          </View>

          <Section
            title="Accounts"
            accent={p.accent}
            count={accounts.length}
            subtitle="Tap one for its statements and transactions"
            action={<Button small kind="ghost" title="+ Add" onPress={addAccount} />}>
            <View style={styles.cards}>
            {accounts.map((a) => {
              const mine = monthTxns.filter((t) => t.account_id === a.id);
              return (
                <AccountCard
                  key={a.id}
                  account={a}
                  inCents={mine.filter((t) => t.amount_cents > 0).reduce((s, t) => s + t.amount_cents, 0)}
                  outCents={-mine.filter((t) => t.amount_cents < 0).reduce((s, t) => s + t.amount_cents, 0)}
                />
              );
            })}
            </View>
          </Section>

          <Section title="Money moved" accent={p.skip} count={flows.length} subtitle="Transfers between accounts this month">
            {flows.length ? (
              flows.map((f) => (
                <View key={`${f.from}>${f.to}`} style={[styles.flow, { backgroundColor: p.surface, borderColor: p.border }]}>
                  <FlowEnd id={f.from} />
                  <Icon name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} size={16} color={p.textMuted} />
                  <FlowEnd id={f.to} />
                  <Text variant="label">{formatMoney(f.cents)}</Text>
                </View>
              ))
            ) : (
              <Text variant="caption" color={p.textMuted}>
                No transfers this month.
              </Text>
            )}
            {flows.some((f) => !f.from || !f.to) ? (
              <Text variant="caption" color={p.textFaint}>
                “Not uploaded” means the other account isn’t here yet. Add it and upload its statement to see both sides.
              </Text>
            ) : null}
          </Section>
        </>
      )}
    </Screen>
  );
}

/** One side of a transfer: the account as a link, or "Not uploaded". */
function FlowEnd({ id }: { id: string | null }) {
  const p = usePalette();
  const { accountById } = useFinance();
  const account = accountById(id);
  return (
    <Text variant="label" numberOfLines={1} color={account ? undefined : p.textFaint} style={styles.flex}>
      {account ? <AccountLink account={account} variant="label" /> : 'Not uploaded'}
    </Text>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  const p = usePalette();
  return (
    <View style={[styles.stat, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Text variant="caption" color={p.textMuted}>
        {label}
      </Text>
      <Text variant="title" color={color}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  stat: { flex: 1, minWidth: 100, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: 2 },
  flow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
});
