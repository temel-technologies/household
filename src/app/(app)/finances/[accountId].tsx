import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ACCOUNT_KIND_LABEL, BacksEnvelopes, CategoryBars, OwnerBadge, TxnList } from '@/components/finance/parts';
import { ContributionsCard } from '@/components/finance/investments';
import { SettlementCard } from '@/components/finance/settlement';
import { StatementUploader } from '@/components/finance/statement-uploader';
import { Button, Card, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { categoryBreakdown, formatMoney, totals } from '@/lib/finance/analysis';
import { backTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { radius, space, usePalette } from '@/theme';

export default function AccountPage() {
  const p = usePalette();
  const { accountId } = useLocalSearchParams<{ accountId: string }>();
  const { loading, accountById, statements, transactions, canEdit, deleteStatement } = useFinance();
  const account = accountById(accountId);

  // null = default view: a credit card opens on its latest statement, other accounts on everything
  const [statementPick, setStatementId] = useState<string | 'all' | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!account) {
    return loading ? (
      <Loading />
    ) : (
      <Screen header={<PageHeader title="Account not found" back={{ label: 'Accounts', onPress: () => backTo('/finances/accounts') }} />}>
        <Text color={p.textMuted}>It may have been deleted, or it’s a personal account you can’t see.</Text>
      </Screen>
    );
  }

  const editable = canEdit(account);
  const mine = statements.filter((s) => s.account_id === account.id);
  const isCard = account.kind === 'credit_card';
  const isInvestment = account.kind === 'investment';
  const statementId = statementPick ?? (isCard && mine[0] ? mine[0].id : 'all');
  const selected = mine.find((s) => s.id === statementId);
  const txns = transactions.filter((t) => t.account_id === account.id && (statementId === 'all' || t.statement_id === statementId));
  const breakdown = categoryBreakdown(txns);
  const sums = totals(txns);
  const shown = category ? txns.filter((t) => t.category === category && t.kind !== 'transfer' && t.kind !== 'income') : txns;

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={`${ACCOUNT_KIND_LABEL[account.kind]}${account.institution ? ` · ${account.institution}` : ''}`}
          title={account.name}
          back={{ label: 'Accounts', onPress: () => backTo('/finances/accounts') }}
          right={
            editable ? (
              <Button small kind="secondary" title="Edit" onPress={() => router.push({ pathname: '/finances/edit/[id]', params: { id: account.id } })} />
            ) : undefined
          }
        />
      }>
      {account.purpose ? <Text color={p.textMuted}>{account.purpose}</Text> : null}
      <BacksEnvelopes account={account} />
      <View style={styles.row}>
        <OwnerBadge account={account} />
        {account.owner_id && !account.visible_to_household ? (
          <Text variant="caption" color={p.textMuted}>
            Only you can see this account
          </Text>
        ) : null}
      </View>

      {isInvestment ? <ContributionsCard account={account} editable={editable} /> : null}

      {editable ? <StatementUploader account={account} onImported={() => setStatementId('all')} /> : null}

      {mine.length ? (
        <Section title="Statements" count={mine.length}>
          <View style={styles.chips}>
            <StatementChip label="All" active={statementId === 'all'} onPress={() => setStatementId('all')} />
            {mine.map((s) => (
              <StatementChip
                key={s.id}
                label={`${formatShort(s.period_start)} – ${formatShort(s.period_end)}`}
                active={statementId === s.id}
                onPress={() => {
                  setStatementId(s.id);
                  setCategory(null);
                  setConfirmDelete(false);
                }}
              />
            ))}
          </View>
        </Section>
      ) : null}

      {txns.length ? (
        <>
          {isInvestment ? null : (
          <View style={styles.stats}>
            <Mini label="Spent" value={formatMoney(sums.spending)} />
            <Mini label="Money in" value={formatMoney(sums.income + sums.transfersIn)} color={p.done} />
            <Mini label="Transferred out" value={formatMoney(sums.transfersOut)} />
          </View>
          )}

          {isCard ? (
            selected ? (
              <SettlementCard txns={txns} />
            ) : (
              <Text variant="caption" color={p.textMuted}>
                Pick a statement above to see how much to pay from each account.
              </Text>
            )
          ) : null}

          {isInvestment ? null : (
          <Card>
            <Text variant="heading" color={p.textMuted}>
              {selected ? 'Statement breakdown' : 'Spending by category'}
            </Text>
            <CategoryBars rows={breakdown} selected={category} onSelect={setCategory} />
          </Card>
          )}

          <Section
            title={category ? `${category} transactions` : 'Transactions'}
            count={shown.length}
            action={category ? <Button small kind="ghost" title="Show all" onPress={() => setCategory(null)} /> : undefined}>
            <TxnList txns={shown} />
          </Section>

          {selected && editable ? (
            <Button
              kind="danger"
              title={confirmDelete ? 'Tap again: removes this statement’s transactions' : 'Delete this statement'}
              onPress={async () => {
                if (!confirmDelete) return setConfirmDelete(true);
                await deleteStatement(selected.id);
                setStatementId('all');
                setConfirmDelete(false);
              }}
            />
          ) : null}
        </>
      ) : (
        <Text variant="caption" color={p.textMuted}>
          No transactions yet{editable ? ' — upload a statement above.' : '.'}
        </Text>
      )}
    </Screen>
  );
}

function StatementChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, { borderColor: active ? p.accent : p.border, backgroundColor: active ? p.accentSoft : p.surface }]}>
      <Text variant="caption" color={active ? p.accent : p.text} style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Mini({ label, value, color }: { label: string; value: string; color?: string }) {
  const p = usePalette();
  return (
    <View style={[styles.mini, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Text variant="caption" color={p.textMuted}>
        {label}
      </Text>
      <Text variant="label" color={color} style={{ fontSize: 18 }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  preview: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 6 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  mini: { flex: 1, minWidth: 120, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.md, gap: 2 },
});
