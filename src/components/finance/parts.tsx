import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Button, ChipGroup, Icon, Text, ToggleRow } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { formatMoney, isSpending } from '@/lib/finance/analysis';
import { categoryEnvelopes, resolveEnvelope } from '@/lib/finance/envelopes';
import { CATEGORIES, categoryColor, merchantKey } from '@/lib/finance/categories';
import { FinanceAccount, Transaction, useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { EnvelopePicker } from '@/components/finance/envelope-picker';
import { SplitPanel } from '@/components/finance/split-panel';
import { radius, space, usePalette } from '@/theme';

export const ACCOUNT_KIND_LABEL: Record<FinanceAccount['kind'], string> = {
  chequing: 'Chequing',
  savings: 'Savings',
  credit_card: 'Credit card',
  investment: 'Investment',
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
  const { statements, contributionsFor } = useFinance();
  const { today } = useHousehold();
  const latest = statements.find((s) => s.account_id === account.id);
  const investment = account.kind === 'investment' ? contributionsFor(account, today.slice(0, 4)) : null;
  const thisYear = investment?.years.find((y) => y.year === today.slice(0, 4));
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/finances/[accountId]', params: { accountId: account.id } })}
      style={({ pressed, hovered }) => [styles.accountCard, { backgroundColor: p.surface, borderColor: hovered ? p.accent : p.border }, pressed && { opacity: 0.85 }]}>
      <View style={styles.accountTop}>
        <Icon
          name={
            account.kind === 'credit_card'
              ? { ios: 'creditcard', android: 'credit_card', web: 'credit_card' }
              : account.kind === 'investment'
                ? { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' }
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
      {investment ? (
        <View style={styles.inOut}>
          <Text variant="caption" color={p.done} style={{ fontWeight: '700' }}>
            {formatMoney(thisYear?.contributed ?? 0)} in {today.slice(0, 4)}
          </Text>
          {thisYear?.left != null ? (
            <Text variant="caption" color={thisYear.left < 0 ? p.danger : p.text} style={{ fontWeight: '700' }}>
              {thisYear.left < 0 ? `${formatMoney(-thisYear.left)} over` : `${formatMoney(thisYear.left)} room left`}
            </Text>
          ) : null}
          <Text variant="caption" color={p.textMuted} style={{ fontWeight: '700' }}>
            {formatMoney(investment.lifetime.contributed)} lifetime
          </Text>
        </View>
      ) : (
        <View style={styles.inOut}>
          <Text variant="caption" color={p.done} style={{ fontWeight: '700' }}>
            In {formatMoney(inCents)}
          </Text>
          <Text variant="caption" color={p.text} style={{ fontWeight: '700' }}>
            Out {formatMoney(outCents)}
          </Text>
        </View>
      )}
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

/**
 * One transaction. Tap it to sort it: spending opens on the envelope picker (tap an envelope, or
 * split it between several) and the envelope sets the category; the category itself is tucked
 * behind "Change". Transfers and income open on their category.
 */
export function TxnRow({
  txn,
  showAccount = false,
  open: openProp,
  onOpenChange,
  onSorted,
  allEnvelopes = false,
}: {
  txn: Transaction;
  showAccount?: boolean;
  envelopeOnly?: boolean;
  /** controlled open state (the Transactions page opens one row at a time) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** called after an envelope, split or category is saved, e.g. to open the next row */
  onSorted?: () => void;
  /** list every envelope in the picker (no "More") */
  allEnvelopes?: boolean;
}) {
  const p = usePalette();
  const { accountById, canEdit, setCategory, transactions, envelopeCtx, envelopeById, setTxnEnvelope, splitTxn, splitsFor, deleteTransaction } = useFinance();
  const [openLocal, setOpenLocal] = useState(false);
  const open = openProp ?? openLocal;
  const setOpen = (next: boolean | ((o: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(open) : next;
    if (onOpenChange) onOpenChange(value);
    else setOpenLocal(value);
  };
  const [category, setCat] = useState(txn.category);
  const [always, setAlways] = useState(false);
  const [remember, setRemember] = useState(false);
  const [editCategory, setEditCategory] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const account = accountById(txn.account_id);
  // spending (on a card or straight from an account) belongs to an envelope
  const spending = isSpending(txn);
  const current = spending ? resolveEnvelope(txn, envelopeCtx) : null;
  const inEnvelope = envelopeById(current?.envelopeId);
  const ruleId = spending ? resolveEnvelope({ ...txn, envelope_id: null }, envelopeCtx).envelopeId : null;
  const suggested = spending ? categoryEnvelopes(txn.category, envelopeCtx) : [];
  const editable = account ? canEdit(account) : false;
  const pair = txn.transfer_pair_id ? transactions.find((t) => t.id === txn.transfer_pair_id) : undefined;
  const pairAccount = accountById(pair?.account_id);
  const categoryOpen = editCategory || !spending;

  // Pieces of the line under the description; account names are links to that account.
  const detail: (string | { account: FinanceAccount; prefix?: string })[] = [];
  if (showAccount && account) detail.push({ account });
  if (txn.kind === 'transfer') {
    if (pairAccount) detail.push({ account: pairAccount, prefix: txn.amount_cents < 0 ? 'to ' : 'from ' });
    else if (txn.raw_type === 'MANUAL') detail.push('added by hand');
    else detail.push(txn.amount_cents < 0 ? 'to an account not uploaded' : 'from an account not uploaded');
  }
  if (txn.kind === 'refund') detail.push('refund');
  const split = splitsFor(txn.id);
  if (spending)
    detail.push(
      split
        ? `${split.map((x) => `${envelopeById(x.envelopeId)?.name ?? '?'} ${formatMoney(x.cents)}`).join(' + ')}`
        : inEnvelope
          ? inEnvelope.name
          : 'no envelope',
    );

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await work();
      setSplitting(false);
      setEditCategory(false);
      if (onSorted) onSorted();
      else setOpen(false);
    } catch (e) {
      setActionError(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const status = split
    ? 'Split between envelopes. Tap one envelope to put all of it there.'
    : inEnvelope
      ? current?.source === 'override'
        ? `In ${inEnvelope.name}, picked by hand.`
        : `In ${inEnvelope.name} automatically (from its ${current?.source === 'merchant' ? 'merchant' : current?.source === 'account' ? 'account' : 'category'}).`
      : suggested.length > 1
        ? `${txn.category} goes in ${suggested.map((id) => envelopeById(id)?.name ?? '?').join(' or ')} — pick one.`
        : 'Not in an envelope yet — pick one.';

  return (
    <View style={[styles.txn, { borderBottomColor: p.border }]}>
      <Pressable
        onPress={() => {
          setOpen((o) => !o);
          setConfirmDelete(false);
          setSplitting(false);
        }}
        style={styles.txnMain}>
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
        <View style={[styles.editor, busy && { opacity: 0.6 }]}>
          {!editable ? (
            <Text variant="caption" color={p.textMuted}>
              Only this account’s owner can change or delete it.
            </Text>
          ) : null}

          {editable && spending && splitting ? (
            <SplitPanel
              totalCents={-txn.amount_cents}
              busy={busy}
              preselect={suggested}
              onCancel={() => setSplitting(false)}
              onSave={(parts) => run(() => splitTxn(txn, parts))}
            />
          ) : null}

          {editable && spending && !splitting ? (
            <View style={styles.fundBox}>
              <Text variant="caption" color={p.textMuted} style={{ fontWeight: '600' }}>
                Envelope
              </Text>
              <Text variant="caption" color={p.textFaint}>
                {status}
              </Text>
              <EnvelopePicker
                suggested={suggested}
                suggestedFor={txn.category}
                showAll={allEnvelopes}
                selected={split ? null : (current?.envelopeId ?? null)}
                disabled={busy}
                // picking the one its rules give (without "remember") just clears a hand pick
                onPick={(id) => run(() => setTxnEnvelope(txn, id === ruleId && !remember ? null : id, remember))}
              />
              <ToggleRow
                label={`Always put ${merchantKey(txn.description)} here`}
                hint="Every transaction from this merchant goes in the envelope you tap."
                value={remember}
                onChange={setRemember}
              />
              <View style={styles.inline}>
                <Button
                  small
                  kind="secondary"
                  title="Split between envelopes…"
                  icon={{ ios: 'square.split.2x1', android: 'call_split', web: 'call_split' }}
                  onPress={() => setSplitting(true)}
                />
                {!editCategory ? <Button small kind="ghost" title={`Category: ${txn.category} · Change`} onPress={() => setEditCategory(true)} /> : null}
              </View>
            </View>
          ) : null}

          {editable && categoryOpen && !splitting ? (
            <View style={styles.fundBox}>
              <Text variant="caption" color={p.textMuted} style={{ fontWeight: '600' }}>
                Category
              </Text>
              {spending ? (
                <Text variant="caption" color={p.textFaint}>
                  Usually set by the envelope. Change it here only if it’s wrong.
                </Text>
              ) : null}
              <ChipGroup value={category} onChange={setCat} options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
              <ToggleRow
                label={`Always use this category for ${merchantKey(txn.description)}`}
                hint="Applies to past and future transactions from this merchant."
                value={always}
                onChange={setAlways}
              />
              <View style={styles.inline}>
                <View style={styles.flex} />
                {spending ? <Button small kind="ghost" title="Cancel" onPress={() => setEditCategory(false)} /> : null}
                <Button
                  small
                  title="Save category"
                  loading={busy}
                  disabled={category === txn.category && !always}
                  onPress={() => run(() => setCategory(txn, category, always).then(() => undefined))}
                />
              </View>
            </View>
          ) : null}

          {showRaw ? <RawTxn txn={txn} /> : null}
          {actionError ? (
            <Text variant="caption" color={p.danger}>
              {actionError}
            </Text>
          ) : null}
          <View style={styles.editorActions}>
            {editable ? (
              <Button
                kind="danger"
                small
                title={confirmDelete ? 'Tap again to delete' : 'Delete'}
                loading={busy && confirmDelete}
                onPress={async () => {
                  if (!confirmDelete) return setConfirmDelete(true);
                  setBusy(true);
                  setActionError(null);
                  try {
                    await deleteTransaction(txn.id);
                  } catch (e) {
                    setActionError(e instanceof Error ? e.message : String(e));
                    setBusy(false);
                    setConfirmDelete(false);
                  }
                }}
              />
            ) : null}
            <Button small kind="ghost" title={showRaw ? 'Hide raw' : 'Raw'} onPress={() => setShowRaw((r) => !r)} />
            <View style={styles.flex} />
            <Button small kind="ghost" title="Close" onPress={() => setOpen(false)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Every stored field of a transaction, plus the line from the uploaded file when it was kept. */
function RawTxn({ txn }: { txn: Transaction }) {
  const p = usePalette();
  const { accountById, statements, envelopeById } = useFinance();
  const statement = statements.find((s) => s.id === txn.statement_id);
  const money = (c: number | null) => (c === null ? '—' : `${formatMoney(c, { sign: true })}  (${c} cents)`);
  const fields: [string, string][] = [
    ['date', txn.txn_date],
    ['posted', txn.posted_date ?? '—'],
    ['description', txn.description],
    ['amount', money(txn.amount_cents)],
    ['balance', money(txn.balance_cents)],
    ['currency', txn.currency],
    ['raw type', txn.raw_type || '—'],
    ['kind', txn.kind],
    ['category', txn.category],
    ['account', accountById(txn.account_id)?.name ?? txn.account_id],
    ['statement', statement ? `${statement.filename ?? 'statement'} (${statement.period_start} – ${statement.period_end})` : txn.statement_id ?? '—'],
    ['envelope', txn.envelope_id ? `${envelopeById(txn.envelope_id)?.name ?? txn.envelope_id} (picked by hand)` : '— (from rules)'],
    ['transfer pair', txn.transfer_pair_id ?? '—'],
    ['note', txn.note ?? '—'],
    ['imported', txn.created_at ? txn.created_at.replace('T', ' ').slice(0, 19) : '—'],
    ['id', txn.id],
  ];
  return (
    <View style={[styles.raw, { backgroundColor: p.surfaceAlt, borderColor: p.border }]}>
      <Text variant="caption" color={p.textMuted} style={{ fontWeight: '600' }}>
        From the file
      </Text>
      <Text variant="mono" selectable color={txn.raw_line ? p.text : p.textFaint}>
        {txn.raw_line ?? 'Not kept for this row (imported before original lines were saved). Re-upload the statement to see it.'}
      </Text>
      <View style={styles.rawFields}>
        {fields.map(([k, v]) => (
          <View key={k} style={styles.rawRow}>
            <Text variant="mono" color={p.textMuted} style={styles.rawKey}>
              {k}
            </Text>
            <Text variant="mono" selectable style={styles.flex}>
              {v}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Transactions grouped by date, newest first. */
export function TxnList({
  txns,
  showAccount = false,
  envelopeOnly = false,
  autoNext = false,
  allEnvelopes = false,
}: {
  txns: Transaction[];
  showAccount?: boolean;
  envelopeOnly?: boolean;
  /** one row open at a time; saving a row opens the next one */
  autoNext?: boolean;
  allEnvelopes?: boolean;
}) {
  const p = usePalette();
  const [openId, setOpenId] = useState<string | null>(null);
  const ordered = [...txns].sort((a, b) => b.txn_date.localeCompare(a.txn_date));
  const groups = new Map<string, Transaction[]>();
  for (const t of ordered) {
    groups.set(t.txn_date, [...(groups.get(t.txn_date) ?? []), t]);
  }
  const nextAfter = (id: string) => ordered[ordered.findIndex((t) => t.id === id) + 1]?.id ?? null;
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
            <TxnRow
              key={t.id}
              txn={t}
              showAccount={showAccount}
              envelopeOnly={envelopeOnly}
              allEnvelopes={allEnvelopes}
              {...(autoNext
                ? {
                    open: openId === t.id,
                    onOpenChange: (o: boolean) => setOpenId(o ? t.id : null),
                    onSorted: () => setOpenId(nextAfter(t.id)),
                  }
                : {})}
            />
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
  inOut: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: 2, marginTop: 2 },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  dateHead: { paddingHorizontal: space.lg, paddingVertical: 4, fontWeight: '600' },
  txn: { borderBottomWidth: StyleSheet.hairlineWidth },
  txnMain: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  txnMeta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 3 },
  catChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1 },
  editor: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  link: { fontWeight: '700', textDecorationLine: 'underline' },
  fundBox: { gap: space.sm },
  inline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  editorActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  raw: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: space.md, gap: space.sm },
  rawFields: { gap: 2 },
  rawRow: { flexDirection: 'row', gap: space.md },
  rawKey: { width: 130 },
});
