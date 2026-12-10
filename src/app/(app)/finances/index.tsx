import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EnvelopeRow } from '@/components/finance/envelope-row';
import { ToSortBanner } from '@/components/finance/to-sort';
import { AccountCard, AccountLink, CategoryBars, TxnList } from '@/components/finance/parts';
import { Banner, Button, Card, Empty, Icon, Loading, PageHeader, Screen, Section, Segmented, Text } from '@/components/ui';
import { categoryBreakdown, formatMoney, monthLabel, monthsWithData, totals, transferFlows } from '@/lib/finance/analysis';
import { envelopeSpending } from '@/lib/finance/envelopes';
import { useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

type Scope = 'all' | 'shared' | 'mine' | 'partner';

export default function FinancesOverview() {
  const p = usePalette();
  const { today, me, members } = useHousehold();
  const { loading, error, accounts, transactions, envelopes, envelopeCtx, pendingTxns } = useFinance();
  const partner = members.find((m) => m.user_id !== me?.user_id);

  const months = monthsWithData(transactions);
  const [monthPick, setMonth] = useState<string | null>(null);
  const month = monthPick ?? months[0] ?? today.slice(0, 7);
  const [scope, setScope] = useState<Scope>('all');
  const [category, setCategory] = useState<string | null>(null);

  if (loading && !accounts.length) return <Loading />;

  const inScope = accounts.filter((a) =>
    scope === 'all' ? true : scope === 'shared' ? a.owner_id === null : scope === 'mine' ? a.owner_id === me?.user_id : a.owner_id === partner?.user_id,
  );
  const scopeIds = new Set(inScope.map((a) => a.id));
  const monthTxns = transactions.filter((t) => t.txn_date.startsWith(month));
  const txns = monthTxns.filter((t) => scopeIds.has(t.account_id));
  const breakdown = categoryBreakdown(txns);
  const sums = totals(txns);
  // flows use every visible account so a transfer's other side resolves even outside the scope
  // envelopes use every visible account so card charges and direct spending both count
  const envSpend = envelopeSpending([...monthTxns, ...pendingTxns.filter((t) => t.txn_date.startsWith(month))], envelopeCtx);
  const flows = transferFlows(monthTxns).filter((f) => (f.from && scopeIds.has(f.from)) || (f.to && scopeIds.has(f.to)));

  const idx = months.indexOf(month);
  const older = idx >= 0 ? months[idx + 1] : months[0];
  const newer = idx > 0 ? months[idx - 1] : undefined;

  return (
    <Screen
      header={
        <PageHeader
          eyebrow="Finances"
          title={monthLabel(month)}
          right={
            <View style={styles.monthNav}>
              <NavButton label="Older month" dir="left" disabled={!older} onPress={() => older && setMonth(older)} />
              <NavButton label="Newer month" dir="right" disabled={!newer} onPress={() => newer && setMonth(newer)} />
            </View>
          }
        />
      }>
      {error ? <Banner tone="error" title="Couldn't load finances" body={error} /> : null}
      <ToSortBanner />

      {accounts.length === 0 ? (
        <>
          <Empty
            title="No accounts yet"
            body="Add your chequing, savings and credit cards, then upload CSV statements to see where the money goes."
          />
          <Button title="Add an account" onPress={() => router.push({ pathname: '/finances/edit/[id]', params: { id: 'new' } })} />
        </>
      ) : (
        <>
          <Segmented
            value={scope}
            onChange={(s) => {
              setScope(s);
              setCategory(null);
            }}
            options={[
              { value: 'all', label: 'Everything' },
              { value: 'shared', label: 'Shared' },
              { value: 'mine', label: 'Mine' },
              ...(partner ? [{ value: 'partner' as const, label: partner.display_name }] : []),
            ]}
          />

          <View style={styles.stats}>
            <Stat label="Spent" value={formatMoney(sums.spending)} />
            <Stat label="Income" value={formatMoney(sums.income)} color={p.done} />
            <Stat label="Moved between accounts" value={formatMoney(Math.max(sums.transfersIn, sums.transfersOut))} />
          </View>

          <Card>
            <Text variant="heading" color={p.textMuted}>
              Spending by category
            </Text>
            <CategoryBars rows={breakdown} selected={category} onSelect={setCategory} />
            {category ? (
              <TxnList txns={txns.filter((t) => t.category === category && t.kind !== 'transfer' && t.kind !== 'income')} showAccount />
            ) : breakdown.length ? (
              <Text variant="caption" color={p.textFaint}>
                Tap a category to see its transactions.
              </Text>
            ) : null}
          </Card>

          <Card>
            <View style={styles.cardHead}>
              <Text variant="heading" color={p.textMuted} style={styles.flex}>
                Envelopes
              </Text>
              {envelopes.length ? <Button small kind="secondary" title="Log purchase" onPress={() => router.push('/finances/log')} /> : null}
              <Button small kind="ghost" title={envelopes.length ? 'All envelopes' : 'Set up envelopes'} onPress={() => router.push('/finances/envelopes')} />
            </View>
            {envelopes.length ? (
              <>
                {[...envelopes]
                  .sort((a, b) => (envSpend.get(b.id)?.cents ?? 0) - (envSpend.get(a.id)?.cents ?? 0))
                  .map((e) => (
                    <EnvelopeRow key={e.id} envelope={e} spend={envSpend.get(e.id)} />
                  ))}
                {envSpend.get(null) ? (
                  <Text variant="caption" color={p.warn} style={{ fontWeight: '600' }}>
                    {formatMoney(envSpend.get(null)!.cents)} not in an envelope yet
                  </Text>
                ) : null}
              </>
            ) : (
              <Text variant="caption" color={p.textMuted}>
                Envelopes (Gas, Parking, Insurance, Groceries…) show what each pot spent this month against its budget, and split your credit card bill
                by the account that pays for each.
              </Text>
            )}
          </Card>

          <Card>
            <Text variant="heading" color={p.textMuted}>
              Money moved
            </Text>
            {flows.length ? (
              flows.map((f) => (
                <View key={`${f.from}>${f.to}`} style={styles.flow}>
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
          </Card>

          <Section
            title="Accounts"
            count={accounts.length}
            action={
              <Button small kind="ghost" title="+ Add account" onPress={() => router.push({ pathname: '/finances/edit/[id]', params: { id: 'new' } })} />
            }>
            <View style={styles.accounts}>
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

function NavButton({ label, dir, disabled, onPress }: { label: string; dir: 'left' | 'right'; disabled?: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.navButton, { borderColor: p.border, backgroundColor: p.surface, opacity: disabled ? 0.35 : 1 }]}>
      <Icon
        name={
          dir === 'left'
            ? { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }
            : { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }
        }
        size={18}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  monthNav: { flexDirection: 'row', gap: space.xs },
  navButton: { width: 32, height: 32, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  stat: { flex: 1, minWidth: 150, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: 2 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  accounts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
});
