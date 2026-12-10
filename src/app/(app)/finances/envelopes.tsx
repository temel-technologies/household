import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EnvelopeList, EnvelopeSearch, matchesEnvelope } from '@/components/finance/envelope-row';
import { ToSortBanner } from '@/components/finance/to-sort';
import { AccountLink } from '@/components/finance/parts';
import { Button, Card, Empty, Icon, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { formatMoney, monthLabel, monthsWithData } from '@/lib/finance/analysis';
import { CATEGORIES, NON_SPEND_CATEGORIES } from '@/lib/finance/categories';
import { envelopeSpending, payingAccount } from '@/lib/finance/envelopes';
import { formatShort } from '@/lib/dates';
import { isOpen } from '@/lib/finance/pending';
import { backTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

/**
 * Envelopes, grouped by the account that pays for them, with this month's spending vs budget.
 * Merchant exceptions (a merchant that goes somewhere other than its category's envelope) are listed below.
 */
export default function Envelopes() {
  const p = usePalette();
  const { today } = useHousehold();
  const [monthPick, setMonth] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const { loading, accounts, transactions, pending, pendingTxns, dismissPending, splitsFor, envelopes, envelopeLinks, envelopeCtx, fundRules, setFundRule, accountById, envelopeById } = useFinance();

  if (loading && !accounts.length) return <Loading />;

  const months = monthsWithData(transactions);
  const month = monthPick ?? months[0] ?? today.slice(0, 7);
  const idx = months.indexOf(month);
  const older = idx >= 0 ? months[idx + 1] : undefined;
  const newer = idx > 0 ? months[idx - 1] : undefined;
  const spend = envelopeSpending(
    [...transactions, ...pendingTxns].filter((t) => t.txn_date.startsWith(month)),
    envelopeCtx,
  );
  const openPending = pending.filter((x) => isOpen(x));
  const unassigned = spend.get(null);

  // group envelopes under the account they're paid from
  const groups = new Map<string | null, typeof envelopes>();
  for (const e of envelopes.filter((x) => matchesEnvelope(x, query))) {
    const acct = payingAccount(e.id, envelopeLinks);
    groups.set(acct, [...(groups.get(acct) ?? []), e]);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : (accountById(a)?.name ?? '').localeCompare(accountById(b)?.name ?? '')));

  const merchantRules = fundRules.filter((r) => r.rule_type === 'merchant').sort((a, b) => a.pattern.localeCompare(b.pattern));
  const coveredCategories = new Set(fundRules.filter((r) => r.rule_type === 'category').map((r) => r.pattern));
  const openCategories = CATEGORIES.filter((c) => !NON_SPEND_CATEGORIES.has(c) && !coveredCategories.has(c));

  return (
    <Screen
      header={<PageHeader eyebrow={monthLabel(month)} title="Envelopes" back={{ label: 'Finances', onPress: () => backTo('/finances') }} />}>
      {/* own row so the title never has to squeeze next to the buttons on a phone */}
      <View style={styles.toolbar}>
        <MonthButton label="Older month" dir="left" disabled={!older} onPress={() => older && setMonth(older)} />
        <MonthButton label="Newer month" dir="right" disabled={!newer} onPress={() => newer && setMonth(newer)} />
        <View style={styles.flex} />
        <Button small kind="secondary" title="+ New envelope" onPress={() => router.push({ pathname: '/finances/envelope/[id]', params: { id: 'new' } })} />
        <Button small title="Log purchase" onPress={() => router.push('/finances/log')} />
      </View>

      <ToSortBanner />

      {envelopes.length === 0 ? (
        <>
          <Empty
            title="No envelopes yet"
            body="Make one per thing you budget for — Gas, Parking, Insurance, Groceries, Dates — and pick which account(s) pay for it."
          />
          <Button title="Create your first envelope" onPress={() => router.push({ pathname: '/finances/envelope/[id]', params: { id: 'new' } })} />
        </>
      ) : (
        <EnvelopeSearch value={query} onChange={setQuery} />
      )}
      {envelopes.length && query && !ordered.length ? (
        <Text variant="caption" color={p.textMuted}>
          No envelopes match “{query}”.
        </Text>
      ) : null}
      {ordered.map(([accountId, list]) => {
          const account = accountById(accountId);
          const total = list.reduce((s, e) => s + (spend.get(e.id)?.cents ?? 0), 0);
          const budget = list.reduce((s, e) => s + (e.monthly_budget_cents ?? 0), 0);
          return (
            <Section
              key={accountId ?? 'none'}
              title={account ? `From ${account.name}` : 'No account linked'}
              action={
                <Text variant="caption" color={p.textMuted}>
                  {formatMoney(total)}
                  {budget ? ` of ${formatMoney(budget)}` : ''}
                </Text>
              }>
              {account?.purpose ? (
                <Text variant="caption" color={p.textMuted}>
                  {account.purpose}
                </Text>
              ) : null}
              <EnvelopeList envelopes={list} spend={spend} />
            </Section>
          );
        })}

      {unassigned && !query ? (
        <Card style={{ borderColor: p.warn }}>
          <View style={styles.sortHead}>
            <Text variant="label" color={p.warn} style={styles.flex}>
              {formatMoney(unassigned.cents)} not in an envelope this month
            </Text>
            <Button small title="Sort" onPress={() => router.push('/finances/sort')} />
          </View>
          <Text variant="caption" color={p.textMuted}>
            Sort them one tap each. Categories in no envelope yet: {openCategories.length ? openCategories.join(', ') : 'none'} — add them to an
            envelope (or several) and they’ll be sorted or suggested for you.
          </Text>
        </Card>
      ) : null}

      {openPending.length ? (
        <Section title="Pending — not on a statement yet" count={openPending.length}>
          <Text variant="caption" color={p.textMuted}>
            Logged at the till. They count against their envelope now and are matched automatically when the card statement is uploaded.
          </Text>
          {openPending.map((x) => (
            <View key={x.id} style={[styles.merchant, { backgroundColor: p.surface, borderColor: p.border }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Change envelope for ${x.merchant ?? 'purchase'}`}
                style={styles.flex}
                onPress={() => router.push({ pathname: '/finances/log', params: { pending: x.id } })}>
                <Text variant="label" numberOfLines={1}>
                  {x.merchant || 'Purchase'}
                </Text>
                <Text variant="caption" color={!x.envelope_id && !splitsFor(`pending:${x.id}`) ? p.warn : p.textMuted}>
                  {formatShort(x.purchase_date)} ·{' '}
                  {splitsFor(`pending:${x.id}`)
                    ? `split: ${splitsFor(`pending:${x.id}`)!.map((s) => `${envelopeById(s.envelopeId)?.name ?? '?'} ${formatMoney(s.cents)}`).join(' + ')}`
                    : envelopeById(x.envelope_id)
                      ? envelopeById(x.envelope_id)!.name
                      : 'to sort — tap to pick an envelope'}
                </Text>
              </Pressable>
              <Text variant="label">{formatMoney(x.amount_cents)}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove pending ${x.merchant ?? 'purchase'}`}
                hitSlop={8}
                onPress={() => dismissPending(x.id)}>
                <Icon name={{ ios: 'xmark', android: 'close', web: 'close' }} size={16} color={p.textMuted} />
              </Pressable>
            </View>
          ))}
        </Section>
      ) : null}

      <Section title="Merchant exceptions" count={merchantRules.length}>
        <Text variant="caption" color={p.textMuted}>
          When a merchant should go somewhere other than its category’s envelope — e.g. parking is “Gas & Transport” but has its own envelope. Add one
          from any transaction: tap it → Envelope → “Always for this merchant”.
        </Text>
        {merchantRules.map((r) => (
          <View key={r.pattern} style={[styles.merchant, { backgroundColor: p.surface, borderColor: p.border }]}>
            <Text variant="label" style={styles.flex} numberOfLines={1}>
              {r.pattern}
            </Text>
            <Icon name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} size={14} color={p.textMuted} />
            <Text variant="label" color={p.accent} numberOfLines={1} style={styles.flex}>
              {envelopeById(r.envelope_id)?.name ?? 'Deleted envelope'}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove rule for ${r.pattern}`} hitSlop={8} onPress={() => setFundRule('merchant', r.pattern, null)}>
              <Icon name={{ ios: 'xmark', android: 'close', web: 'close' }} size={16} color={p.textMuted} />
            </Pressable>
          </View>
        ))}
      </Section>

      {accounts.some((a) => a.kind !== 'credit_card' && a.kind !== 'investment' && !envelopeLinks.some((l) => l.account_id === a.id)) ? (
        <Text variant="caption" color={p.textFaint}>
          Accounts not behind any envelope yet:{' '}
          {accounts
            .filter((a) => a.kind !== 'credit_card' && a.kind !== 'investment' && !envelopeLinks.some((l) => l.account_id === a.id))
            .map((a, i) => (
              <Text key={a.id} variant="caption" color={p.textFaint}>
                {i ? ', ' : ''}
                <AccountLink account={a} />
              </Text>
            ))}
        </Text>
      ) : null}
    </Screen>
  );
}

function MonthButton({ label, dir, disabled, onPress }: { label: string; dir: 'left' | 'right'; disabled?: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.monthButton, { borderColor: p.border, backgroundColor: p.surface, opacity: disabled ? 0.35 : 1 }]}>
      <Icon
        name={
          dir === 'left'
            ? { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }
            : { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }
        }
        size={16}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sortHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: -space.md },
  monthButton: { width: 30, height: 30, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  merchant: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
