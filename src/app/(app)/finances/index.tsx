import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DashCard } from '@/components/dashboard-cards';
import { EnvelopeList, EnvelopeSearch, matchesEnvelope } from '@/components/finance/envelope-row';
import { MonthNav, useFinanceMonth } from '@/components/finance/month-nav';
import { CategoryBars, TxnList } from '@/components/finance/parts';
import { ToSortBanner } from '@/components/finance/to-sort';
import { Banner, Button, Empty, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { categoryBreakdown, formatMoney, monthLabel, totals } from '@/lib/finance/analysis';
import { envelopeSpending } from '@/lib/finance/envelopes';
import { checkPayments, expectedPayments } from '@/lib/finance/income';
import { endOfMonth } from '@/lib/dates';
import { useHousehold } from '@/providers/household';
import { useFinance } from '@/providers/finance';
import { space, usePalette } from '@/theme';

/**
 * Finances home: two summary cards (envelopes, accounts) like the Tasks page, this month's
 * envelopes front and centre, then spending by category. Accounts live on their own page.
 */
export default function FinancesOverview() {
  const p = usePalette();
  const { today } = useHousehold();
  const { loading, error, accounts, transactions, envelopes, envelopeCtx, pendingTxns, incomeSources } = useFinance();
  const { month, older, newer, setMonth } = useFinanceMonth();
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  if (loading && !accounts.length && !envelopes.length) return <Loading />;

  const txns = transactions.filter((t) => t.txn_date.startsWith(month));
  const breakdown = categoryBreakdown(txns);
  const sums = totals(txns);
  const envSpend = envelopeSpending([...txns, ...pendingTxns.filter((t) => t.txn_date.startsWith(month))], envelopeCtx);
  const unassigned = envSpend.get(null);

  const budgeted = envelopes.filter((e) => e.monthly_budget_cents !== null);
  const budgetTotal = budgeted.reduce((s, e) => s + (e.monthly_budget_cents ?? 0), 0);
  const envelopeTotal = envelopes.reduce((s, e) => s + (envSpend.get(e.id)?.cents ?? 0), 0);
  const overCount = budgeted.filter((e) => (envSpend.get(e.id)?.cents ?? 0) > (e.monthly_budget_cents ?? 0)).length;

  const income = checkPayments(expectedPayments(incomeSources, `${month}-01`, endOfMonth(`${month}-01`)), incomeSources, transactions, today);
  const incomeExpected = income.reduce((s, c) => s + c.cents, 0);
  const incomeReceived = income.reduce((s, c) => s + (c.actualCents ?? 0), 0);
  const incomeMissing = income.filter((c) => c.status === 'missing').length;

  const newEnvelope = () => router.push({ pathname: '/finances/envelope/[id]', params: { id: 'new' } });
  const sorted = envelopes.filter((e) => matchesEnvelope(e, query)).sort((a, b) => (envSpend.get(b.id)?.cents ?? 0) - (envSpend.get(a.id)?.cents ?? 0));

  return (
    <Screen
      header={<PageHeader eyebrow="Finances" title={monthLabel(month)} right={<MonthNav older={older} newer={newer} setMonth={setMonth} />} />}>
      <View style={styles.dash}>
        <DashCard narrow title="Envelopes" cta="Manage" onPress={() => router.push('/finances/envelopes')}>
          <Text variant="title">
            {formatMoney(envelopeTotal)}
            <Text variant="caption" color={p.textMuted}>
              {' '}
              spent
            </Text>
          </Text>
          <Text variant="caption" color={overCount ? p.danger : p.textMuted}>
            {envelopes.length === 0
              ? 'Set up pots like Gas, Groceries, Insurance'
              : budgetTotal
                ? `of ${formatMoney(budgetTotal)} · ${overCount ? `${overCount} over budget` : `${formatMoney(Math.max(0, budgetTotal - envelopeTotal))} left`}`
                : `${envelopes.length} envelope${envelopes.length === 1 ? '' : 's'}`}
          </Text>
        </DashCard>
        <DashCard narrow title="Income" cta={incomeSources.length ? 'Open' : 'Add'} onPress={() => router.push('/finances/income')}>
          <Text variant="title">
            {formatMoney(incomeExpected)}
            <Text variant="caption" color={p.textMuted}>
              {' '}
              expected
            </Text>
          </Text>
          <Text variant="caption" color={incomeMissing ? p.warn : p.textMuted}>
            {incomeSources.length === 0
              ? 'Add pay, top-ups and vests to see what’s coming'
              : incomeMissing
                ? `${incomeMissing} not seen yet · ${formatMoney(incomeReceived)} in`
                : `${formatMoney(incomeReceived)} received so far`}
          </Text>
        </DashCard>
        <DashCard narrow title="Accounts" cta={accounts.length ? 'Open' : 'Add'} onPress={() => router.push('/finances/accounts')}>
          <Text variant="title">
            {formatMoney(sums.spending)}
            <Text variant="caption" color={p.textMuted}>
              {' '}
              spent
            </Text>
          </Text>
          <Text variant="caption" color={p.textMuted}>
            {accounts.length
              ? `${formatMoney(sums.income)} in · ${accounts.length} account${accounts.length === 1 ? '' : 's'}`
              : 'No accounts yet — add one to upload statements'}
          </Text>
        </DashCard>
      </View>

      {error ? <Banner tone="error" title="Couldn't load finances" body={error} /> : null}
      <ToSortBanner />

      {accounts.length ? (
        <Section
          title="Spending by category"
          accent={p.skip}
          action={<Button small kind="secondary" title="All transactions" onPress={() => router.push('/finances/transactions')} />}
          subtitle={breakdown.length ? `${formatMoney(sums.spending)} this month · tap a category for its transactions` : undefined}>
          <CategoryBars rows={breakdown} selected={category} onSelect={setCategory} />
          {category ? (
            <TxnList txns={txns.filter((t) => t.category === category && t.kind !== 'transfer' && t.kind !== 'income')} showAccount />
          ) : null}
        </Section>
      ) : null}

      <Section
        title="Envelopes"
        accent={p.accent}
        count={envelopes.length || undefined}
        subtitle={envelopes.length ? 'This month · tap one to see its transactions' : undefined}
        action={
          envelopes.length ? (
            <Button small kind="secondary" title="Log purchase" onPress={() => router.push('/finances/log')} />
          ) : undefined
        }>
        {envelopes.length ? (
          <>
            <EnvelopeSearch value={query} onChange={setQuery} />
            {sorted.length ? (
              <EnvelopeList envelopes={sorted} spend={envSpend} />
            ) : (
              <Text variant="caption" color={p.textMuted}>
                No envelopes match “{query}”.
              </Text>
            )}
            {unassigned && !query ? (
              <View style={styles.sortNote}>
                <Text variant="caption" color={p.warn} style={[styles.flex, { fontWeight: '600' }]}>
                  {formatMoney(unassigned.cents)} not in an envelope yet
                </Text>
                <Button small title="Sort" onPress={() => router.push('/finances/sort')} />
              </View>
            ) : null}
          </>
        ) : (
          <>
            <Empty
              title="No envelopes yet"
              body="Envelopes (Gas, Parking, Insurance, Groceries…) show what each pot spent this month against its budget, and split your credit card bill by the account that pays for each."
            />
            <Button title="Create an envelope" onPress={newEnvelope} />
          </>
        )}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  dash: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  sortNote: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
