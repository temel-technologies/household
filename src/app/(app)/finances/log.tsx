import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Banner, Button, Card, ChipGroup, Field, Icon, Loading, PageHeader, Screen, Segmented, Text } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { formatMoney } from '@/lib/finance/analysis';
import { categorize } from '@/lib/finance/categories';
import { budgetStatus, categoryEnvelopes, envelopeSpending, resolveEnvelope, SplitPart } from '@/lib/finance/envelopes';
import { parseAmount } from '@/lib/finance/pending';
import { centsFromPercents, evenPercents, evenSplit } from '@/lib/finance/split';
import { backTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { fonts, radius, space, usePalette } from '@/theme';

type Done = { id: string; cents: number; lines: { name: string; cents: number; left: number | null }[]; later: boolean };

/**
 * Log a purchase the moment it happens — one tap on an envelope saves it.
 * The Apple Pay shortcut opens this with ?amount=$52.30&merchant=SHELL.
 * With ?pending=<id> it sorts a purchase saved with "Do later".
 */
export default function LogPurchase() {
  const p = usePalette();
  const params = useLocalSearchParams<{ amount?: string; merchant?: string; card?: string; pending?: string }>();
  const { today } = useHousehold();
  const { loading, accounts, envelopes, envelopeCtx, transactions, pendingTxns, pending, logPurchase, sortPending, deletePending } = useFinance();

  const sorting = params.pending ? pending.find((x) => x.id === params.pending) : undefined;
  const fromShortcut = !!params.amount;

  const [amountText, setAmount] = useState<string | null>(null);
  const [merchantText, setMerchant] = useState<string | null>(null);
  const [editing, setEditing] = useState(!params.amount && !params.pending);
  const [pickedCard, setCardId] = useState<string | null>(null);
  const [mode, setMode] = useState<'pick' | 'split'>('pick');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  if ((loading && !accounts.length) || (params.pending && !sorting && loading)) return <Loading />;

  // values come from the purchase being sorted, the shortcut's link, or what was typed
  const amount = amountText ?? (sorting ? (sorting.amount_cents / 100).toFixed(2) : (params.amount ?? ''));
  const merchant = merchantText ?? (sorting ? (sorting.merchant ?? '') : (params.merchant ?? '').trim());
  const cents = parseAmount(amount);
  const cards = accounts.filter((a) => a.kind === 'credit_card');
  const cardFromParam = params.card ? cards.find((c) => c.name.toLowerCase().includes(params.card!.toLowerCase())) : undefined;
  // decided at render time, not in useState: when the shortcut opens this page the accounts may still be loading
  const cardId = pickedCard ?? sorting?.account_id ?? cardFromParam?.id ?? cards[0]?.id ?? '';

  const suggestion = merchant
    ? resolveEnvelope({ description: merchant, category: categorize(merchant) ?? 'Other', account_id: cardId, envelope_id: null }, envelopeCtx).envelopeId
    : null;
  // the suggestion first, then other envelopes that cover the merchant's category (a shared category like Dining)
  const likely = merchant ? categoryEnvelopes(categorize(merchant) ?? 'Other', envelopeCtx) : [];
  const rank = (id: string) => (id === suggestion ? 0 : likely.includes(id) ? 1 : 2);
  const ordered = [...envelopes].sort((a, b) => rank(a.id) - rank(b.id));

  // this month's spending, leaving out the purchase being sorted (it's about to be re-counted)
  const month = today.slice(0, 7);
  const spend = envelopeSpending(
    [...transactions, ...pendingTxns.filter((t) => t.id !== `pending:${sorting?.id}`)].filter((t) => t.txn_date.startsWith(month)),
    envelopeCtx,
  );
  const leftAfter = (envelopeId: string, extra: number) => {
    const e = envelopes.find((x) => x.id === envelopeId);
    return budgetStatus((spend.get(envelopeId)?.cents ?? 0) + extra, e?.monthly_budget_cents ?? null).left;
  };

  const save = async (target: { envelopeId: string | null } | { split: SplitPart[] }) => {
    if (!cents) return setError('Enter the amount first.');
    setBusy(true);
    setError(null);
    try {
      const split = 'split' in target ? target.split : undefined;
      const envelopeId = 'envelopeId' in target ? target.envelopeId : null;
      let id = sorting?.id;
      if (sorting) await sortPending(sorting.id, envelopeId, split);
      else
        id = await logPurchase(
          { amount_cents: cents, merchant: merchant || null, envelope_id: envelopeId, account_id: cardId || null, purchase_date: today },
          split,
        );
      const lines = (split ?? (envelopeId ? [{ envelopeId, cents }] : [])).map((x) => ({
        name: envelopes.find((e) => e.id === x.envelopeId)?.name ?? '?',
        cents: x.cents,
        left: leftAfter(x.envelopeId, x.cents),
      }));
      setDone({ id: id!, cents, lines, later: !envelopeId && !split });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };

  if (done) {
    return (
      <Screen
        header={
          <PageHeader eyebrow={done.later ? 'Saved for later' : 'Logged'} title={formatMoney(done.cents)} back={{ label: 'Finances', onPress: () => backTo('/finances') }} />
        }>
        <Card>
          <View style={styles.doneHead}>
            <Icon name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} size={26} color={p.done} />
            <Text variant="label" style={styles.flex}>
              {merchant || 'Purchase'}
            </Text>
          </View>
          {done.later ? (
            <Text color={p.textMuted}>No envelope yet — it’s waiting under “To sort” on the Finances and Envelopes pages.</Text>
          ) : (
            done.lines.map((l) => (
              <View key={l.name} style={styles.doneLine}>
                <Text variant="label" style={styles.flex}>
                  {l.name}
                  {done.lines.length > 1 ? <Text color={p.textMuted}> · {formatMoney(l.cents)}</Text> : null}
                </Text>
                {l.left !== null ? (
                  <Text variant="title" style={{ fontSize: 20 }} color={l.left < 0 ? p.danger : p.done}>
                    {l.left < 0 ? `over by ${formatMoney(-l.left)}` : `${formatMoney(l.left)} left`}
                  </Text>
                ) : null}
              </View>
            ))
          )}
          <Text variant="caption" color={p.textFaint}>
            Pending until the card statement is uploaded — it’ll be matched automatically.
          </Text>
        </Card>
        <View style={styles.doneActions}>
          <Button
            kind="secondary"
            title="Undo"
            style={styles.flex}
            onPress={async () => {
              if (sorting) await sortPending(done.id, null);
              else await deletePending(done.id);
              setDone(null);
              setMode('pick');
            }}
          />
          <Button title="Done" style={styles.flex} onPress={() => router.replace('/finances/envelopes')} />
        </View>
        {!sorting ? (
          <Button
            kind="ghost"
            title="Log another"
            onPress={() => {
              setDone(null);
              setAmount('');
              setMerchant('');
              setEditing(true);
              setMode('pick');
            }}
          />
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={sorting ? `To sort · ${formatShort(sorting.purchase_date)}` : fromShortcut ? `Apple Pay · ${formatShort(today)}` : formatShort(today)}
          title={sorting ? 'Sort a purchase' : 'Log a purchase'}
          back={{ label: 'Finances', onPress: () => backTo('/finances') }}
        />
      }>
      {/* the purchase */}
      {editing ? (
        <View style={styles.row}>
          <View style={styles.amountField}>
            <Field label="Amount" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" autoFocus />
          </View>
          <View style={styles.flex}>
            <Field label="Where" value={merchant} onChangeText={setMerchant} placeholder="e.g. Shell" />
          </View>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit amount and place"
          onPress={() => setEditing(true)}
          style={[styles.summary, { backgroundColor: p.surface, borderColor: p.border }]}>
          <Text variant="display">{cents ? formatMoney(cents) : '—'}</Text>
          <View style={styles.flex}>
            <Text variant="label" numberOfLines={1}>
              {merchant || 'Purchase'}
            </Text>
            <Text variant="caption" color={p.accent}>
              Edit
            </Text>
          </View>
        </Pressable>
      )}
      {amount && !cents ? (
        <Text variant="caption" color={p.danger}>
          Enter an amount like 12.50
        </Text>
      ) : null}
      {cards.length > 1 && !sorting ? <ChipGroup value={cardId} onChange={setCardId} options={cards.map((c) => ({ value: c.id, label: c.name }))} /> : null}

      {envelopes.length === 0 ? (
        <Banner tone="warn" title="No envelopes yet" body="Create envelopes on the Envelopes page so purchases can count against them." />
      ) : mode === 'pick' ? (
        <>
          <Text variant="heading" color={p.textMuted}>
            Tap an envelope to log it
          </Text>
          <View style={styles.grid}>
            {ordered.map((e) => {
              const left = leftAfter(e.id, cents ?? 0);
              const suggested = e.id === suggestion;
              return (
                <Pressable
                  key={e.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Log to ${e.name}`}
                  disabled={busy || !cents}
                  onPress={() => save({ envelopeId: e.id })}
                  style={({ pressed }) => [
                    styles.tile,
                    { backgroundColor: suggested ? p.accentSoft : p.surface, borderColor: suggested ? p.accent : p.border, opacity: cents ? 1 : 0.5 },
                    pressed && { transform: [{ scale: 0.97 }] },
                  ]}>
                  <Text variant="title" style={styles.tileName} color={suggested ? p.accent : p.text} numberOfLines={2}>
                    {e.name}
                  </Text>
                  {suggested ? (
                    <Text variant="caption" color={p.accent} style={{ fontWeight: '700' }}>
                      suggested
                    </Text>
                  ) : null}
                  <Text variant="caption" color={left !== null && left < 0 ? p.danger : p.textMuted}>
                    {left === null ? 'no budget' : left < 0 ? `over by ${formatMoney(-left)}` : `${formatMoney(left)} left${cents ? ' after' : ''}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.row}>
            <Button
              kind="secondary"
              title="Split…"
              icon={{ ios: 'square.split.2x1', android: 'call_split', web: 'call_split' }}
              style={styles.flex}
              disabled={!cents}
              onPress={() => setMode('split')}
            />
            {!sorting ? (
              <Button
                kind="secondary"
                title="Do later"
                icon={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
                style={styles.flex}
                disabled={!cents || busy}
                onPress={() => save({ envelopeId: null })}
              />
            ) : null}
          </View>
        </>
      ) : (
        <SplitPanel totalCents={cents ?? 0} busy={busy} onCancel={() => setMode('pick')} onSave={(split) => save({ split })} preselect={suggestion} />
      )}

      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}
      {!fromShortcut && !sorting ? <Button small kind="ghost" title="Set up Apple Pay logging" onPress={() => router.push('/finances/apple-pay')} /> : null}
    </Screen>
  );
}

/** Pick envelopes and share the purchase between them by dollars or percent. */
function SplitPanel({
  totalCents,
  busy,
  preselect,
  onCancel,
  onSave,
}: {
  totalCents: number;
  busy: boolean;
  preselect: string | null;
  onCancel: () => void;
  onSave: (split: SplitPart[]) => void;
}) {
  const p = usePalette();
  const { envelopes } = useFinance();
  const [by, setBy] = useState<'amount' | 'percent'>('amount');
  const [chosen, setChosen] = useState<string[]>(preselect ? [preselect] : []);
  const [values, setValues] = useState<Record<string, string>>(() =>
    preselect ? { [preselect]: (totalCents / 100).toFixed(2) } : {},
  );

  const evenValues = (ids: string[], mode: 'amount' | 'percent') => {
    const shares = mode === 'amount' ? evenSplit(totalCents, ids.length).map((c) => (c / 100).toFixed(2)) : evenPercents(ids.length).map(String);
    return Object.fromEntries(ids.map((id, i) => [id, shares[i]]));
  };
  // choosing envelopes resets to an even split between them
  const choose = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    setChosen(next);
    setValues(evenValues(next, by));
  };

  const nums = chosen.map((id) => Number((values[id] ?? '').replace(/[^\d.]/g, '')) || 0);
  const parts: SplitPart[] =
    by === 'amount'
      ? chosen.map((id, i) => ({ envelopeId: id, cents: Math.round(nums[i] * 100) }))
      : centsFromPercents(totalCents, nums).map((c, i) => ({ envelopeId: chosen[i], cents: c }));
  const remaining =
    by === 'amount' ? totalCents - parts.reduce((s, x) => s + x.cents, 0) : Math.round((100 - nums.reduce((s, x) => s + x, 0)) * 100) / 100;
  const valid = chosen.length >= 2 && remaining === 0 && parts.every((x) => x.cents > 0);

  return (
    <Card>
      <View style={styles.row}>
        <Text variant="label" style={styles.flex}>
          Split {formatMoney(totalCents)}
        </Text>
        <View style={{ width: 140 }}>
          <Segmented
            value={by}
            onChange={(m) => {
              setBy(m);
              setValues(evenValues(chosen, m));
            }}
            options={[
              { value: 'amount', label: '$' },
              { value: 'percent', label: '%' },
            ]}
          />
        </View>
      </View>
      {envelopes.map((e) => {
        const on = chosen.includes(e.id);
        return (
          <View key={e.id} style={[styles.splitRow, { borderColor: on ? p.accent : p.border, backgroundColor: on ? p.accentSoft : p.surface }]}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Split into ${e.name}`}
              onPress={() => choose(e.id)}
              style={styles.splitName}>
              <View style={[styles.box, { borderColor: on ? p.accent : p.textFaint }, on && { backgroundColor: p.accent }]}>
                {on ? <Icon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={12} color={p.onAccent} /> : null}
              </View>
              <Text variant="label">{e.name}</Text>
            </Pressable>
            {on ? (
              <View style={[styles.valueBox, { borderColor: p.border, backgroundColor: p.bg }]}>
                {by === 'amount' ? <Text color={p.textMuted}>$</Text> : null}
                <TextInput
                  accessibilityLabel={`${e.name} share`}
                  value={values[e.id] ?? ''}
                  onChangeText={(v) => setValues({ ...values, [e.id]: v })}
                  keyboardType="decimal-pad"
                  style={[styles.valueInput, { color: p.text }]}
                />
                {by === 'percent' ? <Text color={p.textMuted}>%</Text> : null}
              </View>
            ) : null}
          </View>
        );
      })}
      <Text variant="label" color={remaining === 0 && chosen.length >= 2 ? p.done : p.warn}>
        {chosen.length < 2
          ? 'Pick at least two envelopes'
          : remaining === 0
            ? 'All assigned'
            : by === 'amount'
              ? remaining > 0
                ? `${formatMoney(remaining)} left to assign`
                : `${formatMoney(-remaining)} too much`
              : remaining > 0
                ? `${remaining}% left to assign`
                : `${-remaining}% too much`}
      </Text>
      <View style={styles.row}>
        <Button kind="ghost" title="Back" onPress={onCancel} />
        <Button title="Save split" style={styles.flex} disabled={!valid} loading={busy} onPress={() => onSave(parts)} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  amountField: { width: 130 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 104,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    justifyContent: 'space-between',
    gap: 4,
  },
  tileName: { fontSize: 20 },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1 },
  splitName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  valueBox: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.sm, width: 110 },
  valueInput: { flex: 1, paddingVertical: 8, fontSize: 16, fontFamily: fonts.body, minWidth: 0 },
  doneHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  doneLine: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  doneActions: { flexDirection: 'row', gap: space.md },
});
