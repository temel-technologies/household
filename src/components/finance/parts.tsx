import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Button, ChipGroup, Icon, Text, ToggleRow } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { formatMoney, isSpending } from '@/lib/finance/analysis';
import { resolveEnvelope } from '@/lib/finance/envelopes';
import { CATEGORIES, categoryColor, merchantKey } from '@/lib/finance/categories';
import { FinanceAccount, Transaction, useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

export const ACCOUNT_KIND_LABEL: Record<FinanceAccount['kind'], string> = {
  chequing: 'Chequing',
  savings: 'Savings',
  credit_card: 'Credit card',
  other: 'Account',
};

/** "Shared", "You" or the partner's name. */
export function useOwnerLabel() {
  const { me, members } = useHousehold();
  return (a: FinanceAccount) =>
    a.owner_id === null ? 'Shared' : a.owner_id === me?.user_id ? 'You' : (members.find((m) => m.user_id === a.owner_id)?.display_name ?? 'Partner');
}

export function OwnerBadge({ account }: { account: FinanceAccount }) {
  const p = usePalette();
  const { members } = useHousehold();
  const label = useOwnerLabel()(account);
  const member = members.find((m) => m.user_id === account.owner_id);
  return (
    <View style={[styles.badge, { borderColor: member?.color ?? p.accent }]}>
      {member ? <Avatar member={member} size={16} /> : <Icon name={{ ios: 'person.2', android: 'group', web: 'group' }} size={14} color={p.accent} />}
      <Text variant="caption" style={{ fontWeight: '600' }}>
        {label}
      </Text>
      {account.owner_id && !account.visible_to_household ? (
        <Icon name={{ ios: 'lock', android: 'lock', web: 'lock' }} size={12} color={p.textMuted} />
      ) : null}
    </View>
  );
}

/** Horizontal bars, one per category, with amount and share. Tap a bar to select it. */
export function CategoryBars({
  rows,
  selected,
  onSelect,
}: {
  rows: { category: string; cents: number; count: number }[];
  selected?: string | null;
  onSelect?: (category: string | null) => void;
}) {
  const p = usePalette();
  const total = rows.reduce((s, r) => s + Math.max(0, r.cents), 0);
  const max = Math.max(1, ...rows.map((r) => r.cents));
  if (!rows.length) {
    return (
      <Text variant="caption" color={p.textMuted}>
        No spending in this period.
      </Text>
    );
  }
  return (
    <View style={{ gap: space.sm }}>
      {rows.map((r) => {
        const active = selected === r.category;
        return (
          <Pressable
            key={r.category}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect?.(active ? null : r.category)}
            style={[styles.barRow, active && { backgroundColor: p.surfaceAlt }]}>
            <View style={styles.barLabel}>
              <View style={[styles.dot, { backgroundColor: categoryColor(r.category) }]} />
              <Text variant="label" style={styles.flex} numberOfLines={1}>
                {r.category}
              </Text>
              <Text variant="label">{formatMoney(r.cents)}</Text>
              <Text variant="caption" color={p.textMuted} style={styles.pct}>
                {total ? Math.round((Math.max(0, r.cents) / total) * 100) : 0}%
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: p.surfaceAlt }]}>
              <View style={[styles.fill, { width: `${(Math.max(0, r.cents) / max) * 100}%`, backgroundColor: categoryColor(r.category) }]} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function AccountCard({ account, inCents, outCents }: { account: FinanceAccount; inCents: number; outCents: number }) {
  const p = usePalette();
  const { statements } = useFinance();
  const latest = statements.find((s) => s.account_id === account.id);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/finances/[accountId]', params: { accountId: account.id } })}
      style={({ pressed, hovered }) => [styles.accountCard, { backgroundColor: p.surface, borderColor: hovered ? p.accent : p.border }, pressed && { opacity: 0.85 }]}>
      <View style={styles.accountTop}>
        <Icon
          name={
            account.kind === 'credit_card'
              ? { ios: 'creditcard', android: 'credit_card', web: 'credit_card' }
              : { ios: 'building.columns', android: 'account_balance', web: 'account_balance' }
          }
          size={18}
          color={p.textMuted}
        />
        <Text variant="label" style={styles.flex} numberOfLines={1}>
          {account.name}
        </Text>
        <OwnerBadge account={account} />
      </View>
      <Text variant="caption" color={p.textMuted}>
        {ACCOUNT_KIND_LABEL[account.kind]}
        {account.institution ? ` · ${account.institution}` : ''}
        {latest ? ` · last statement to ${formatShort(latest.period_end)}` : ' · no statements yet'}
      </Text>
      {account.purpose ? (
        <Text variant="caption" color={p.text} numberOfLines={2}>
          {account.purpose}
        </Text>
      ) : null}
      <BacksEnvelopes account={account} />
      <View style={styles.inOut}>
        <Text variant="caption" color={p.done} style={{ fontWeight: '700' }}>
          In {formatMoney(inCents)}
        </Text>
        <Text variant="caption" color={p.text} style={{ fontWeight: '700' }}>
          Out {formatMoney(outCents)}
        </Text>
      </View>
    </Pressable>
  );
}

/** An account name shown as a highlighted link to that account's page. */
export function AccountLink({ account, variant = 'caption' }: { account: FinanceAccount; variant?: 'caption' | 'label' }) {
  const p = usePalette();
  return (
    <Text
      variant={variant}
      color={p.accent}
      style={styles.link}
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/finances/[accountId]', params: { accountId: account.id } })}>
      {account.name}
    </Text>
  );
}

/** "Backs: Gas, Parking, Insurance" for an account behind one or more envelopes. */
export function BacksEnvelopes({ account }: { account: FinanceAccount }) {
  const p = usePalette();
  const { envelopes, envelopeLinks } = useFinance();
  const names = envelopeLinks
    .filter((l) => l.account_id === account.id)
    .map((l) => envelopes.find((e) => e.id === l.envelope_id)?.name)
    .filter(Boolean);
  if (!names.length) return null;
  return (
    <Text variant="caption" color={p.textMuted} numberOfLines={2}>
      Envelopes: <Text variant="caption" color={p.text} style={{ fontWeight: '600' }}>{names.join(', ')}</Text>
    </Text>
  );
}

/** One transaction; tap to change its category (optionally for every purchase from that merchant). */
export function TxnRow({ txn, showAccount = false }: { txn: Transaction; showAccount?: boolean }) {
  const p = usePalette();
  const { accountById, canEdit, setCategory, transactions, envelopes, envelopeCtx, envelopeById, setTxnEnvelope, splitsFor } = useFinance();
  const [open, setOpen] = useState(false);
  const [category, setCat] = useState(txn.category);
  const [always, setAlways] = useState(false);
  const [envelope, setEnvelope] = useState<string>(txn.envelope_id ?? '');
  const [alwaysEnvelope, setAlwaysEnvelope] = useState(false);
  const [busy, setBusy] = useState(false);
  const account = accountById(txn.account_id);
  // spending (on a card or straight from an account) belongs to an envelope
  const spending = isSpending(txn);
  const current = spending ? resolveEnvelope(txn, envelopeCtx) : null;
  const inEnvelope = envelopeById(current?.envelopeId);
  const byRules = spending ? envelopeById(resolveEnvelope({ ...txn, category, envelope_id: null }, envelopeCtx).envelopeId) : undefined;
  const editable = account ? canEdit(account) : false;
  const pair = txn.transfer_pair_id ? transactions.find((t) => t.id === txn.transfer_pair_id) : undefined;
  const pairAccount = accountById(pair?.account_id);

  // Pieces of the line under the description; account names are links to that account.
  const detail: (string | { account: FinanceAccount; prefix?: string })[] = [];
  if (showAccount && account) detail.push({ account });
  if (txn.kind === 'transfer') {
    if (pairAccount) detail.push({ account: pairAccount, prefix: txn.amount_cents < 0 ? 'to ' : 'from ' });
    else detail.push(txn.amount_cents < 0 ? 'to an account not uploaded' : 'from an account not uploaded');
  }
  if (txn.kind === 'refund') detail.push('refund');
  const split = splitsFor(txn.id);
  if (spending)
    detail.push(
      split
        ? `✉ ${split.map((x) => `${envelopeById(x.envelopeId)?.name ?? '?'} ${formatMoney(x.cents)}`).join(' + ')}`
        : inEnvelope
          ? `✉ ${inEnvelope.name}`
          : 'no envelope',
    );

  return (
    <View style={[styles.txn, { borderBottomColor: p.border }]}>
      <Pressable disabled={!editable} onPress={() => setOpen((o) => !o)} style={styles.txnMain}>
        <View style={styles.flex}>
          <Text variant="label" numberOfLines={1}>
            {txn.description}
          </Text>
          <View style={styles.txnMeta}>
            <View style={[styles.catChip, { backgroundColor: `${categoryColor(txn.category)}22` }]}>
              <View style={[styles.dotSm, { backgroundColor: categoryColor(txn.category) }]} />
              <Text variant="caption" color={p.text} style={{ fontSize: 12 }}>
                {txn.category}
              </Text>
            </View>
            {detail.length ? (
              <Text variant="caption" color={p.textMuted} numberOfLines={1} style={styles.flex}>
                {detail.map((d, i) => (
                  <Text key={i} variant="caption" color={p.textMuted}>
                    {i ? ' · ' : ''}
                    {typeof d === 'string' ? (
                      d
                    ) : (
                      <>
                        {d.prefix}
                        <AccountLink account={d.account} />
                      </>
                    )}
                  </Text>
                ))}
              </Text>
            ) : null}
          </View>
        </View>
        <Text variant="label" color={txn.amount_cents > 0 ? p.done : p.text}>
          {formatMoney(txn.amount_cents, { sign: true })}
        </Text>
      </Pressable>
      {open ? (
        <View style={styles.editor}>
          <ChipGroup value={category} onChange={setCat} options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
          <ToggleRow
            label={`Always use for ${merchantKey(txn.description)}`}
            hint="Applies to past and future transactions from this merchant."
            value={always}
            onChange={setAlways}
          />
          {spending ? (
            <View style={styles.fundBox}>
              <Text variant="caption" color={p.textMuted} style={{ fontWeight: '600' }}>
                Envelope
              </Text>
              <ChipGroup
                value={envelope}
                onChange={setEnvelope}
                options={[
                  { value: '', label: byRules ? `Automatic (${byRules.name})` : 'Automatic (none)' },
                  ...envelopes.map((e) => ({ value: e.id, label: e.name })),
                ]}
              />
              {envelope ? (
                <ToggleRow
                  label={`Always for ${merchantKey(txn.description)}`}
                  hint="Every transaction from this merchant goes in this envelope."
                  value={alwaysEnvelope}
                  onChange={setAlwaysEnvelope}
                />
              ) : null}
              {current?.source === 'merchant' && !envelope ? (
                <Text variant="caption" color={p.textFaint}>
                  A merchant rule decides this one. Manage rules on the Envelopes page.
                </Text>
              ) : null}
            </View>
          ) : null}
          <View style={styles.editorActions}>
            <Button kind="ghost" title="Cancel" onPress={() => setOpen(false)} />
            <Button
              title="Save"
              loading={busy}
              disabled={category === txn.category && !always && envelope === (txn.envelope_id ?? '') && !alwaysEnvelope}
              onPress={async () => {
                setBusy(true);
                if (category !== txn.category || always) await setCategory(txn, category, always);
                if (envelope !== (txn.envelope_id ?? '') || alwaysEnvelope) await setTxnEnvelope(txn, envelope || null, alwaysEnvelope);
                setBusy(false);
                setOpen(false);
              }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Transactions grouped by date, newest first. */
export function TxnList({ txns, showAccount = false }: { txns: Transaction[]; showAccount?: boolean }) {
  const p = usePalette();
  const groups = new Map<string, Transaction[]>();
  for (const t of [...txns].sort((a, b) => b.txn_date.localeCompare(a.txn_date))) {
    groups.set(t.txn_date, [...(groups.get(t.txn_date) ?? []), t]);
  }
  if (!txns.length) {
    return (
      <Text variant="caption" color={p.textMuted}>
        No transactions.
      </Text>
    );
  }
  return (
    <View style={[styles.list, { backgroundColor: p.surface, borderColor: p.border }]}>
      {[...groups.entries()].map(([date, rows]) => (
        <View key={date}>
          <Text variant="caption" color={p.textMuted} style={[styles.dateHead, { backgroundColor: p.surfaceAlt }]}>
            {formatShort(date)}
          </Text>
          {rows.map((t) => (
            <TxnRow key={t.id} txn={t} showAccount={showAccount} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingLeft: 3,
    paddingRight: space.sm,
    paddingVertical: 2,
  },
  barRow: { gap: 6, padding: 6, borderRadius: radius.sm },
  barLabel: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pct: { width: 36, textAlign: 'right' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotSm: { width: 7, height: 7, borderRadius: 4 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  accountCard: { flex: 1, minWidth: 260, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: 6 },
  accountTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  inOut: { flexDirection: 'row', gap: space.lg, marginTop: 2 },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  dateHead: { paddingHorizontal: space.lg, paddingVertical: 4, fontWeight: '600' },
  txn: { borderBottomWidth: StyleSheet.hairlineWidth },
  txnMain: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  txnMeta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 3 },
  catChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1 },
  editor: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  link: { fontWeight: '700', textDecorationLine: 'underline' },
  fundBox: { gap: space.sm },
  editorActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
