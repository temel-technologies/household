import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { Banner, Button, Card, ChipGroup, Field, Text } from '@/components/ui';
import { formatMoney } from '@/lib/finance/analysis';
import { ContributionYear } from '@/lib/finance/investments';
import { toCents } from '@/lib/finance/statement';
import { FinanceAccount, useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

type Editing = { kind: 'add' } | { kind: 'year'; year: number | null } | { kind: 'lifetime' } | null;

/**
 * Contribution room for an investment account: this year's limit and what's left, each earlier
 * year, and lifetime totals. Limits and amounts from before tracking are entered by hand.
 */
export function ContributionsCard({ account, editable }: { account: FinanceAccount; editable: boolean }) {
  const p = usePalette();
  const { today } = useHousehold();
  const { contributionsFor } = useFinance();
  const [editing, setEditing] = useState<Editing>(null);
  const year = today.slice(0, 4);
  const c = contributionsFor(account, year);
  const thisYear = c.years.find((y) => y.year === year)!;
  const earlier = c.years.filter((y) => y.year !== year);
  const close = () => setEditing(null);

  return (
    <Card>
      <View style={styles.head}>
        <Text variant="heading" color={p.textMuted} style={styles.flex}>
          Contributions
        </Text>
        {editable && !editing ? <Button small kind="secondary" title="+ Add" onPress={() => setEditing({ kind: 'add' })} /> : null}
      </View>

      <YearRoom y={thisYear} large onEdit={editable ? () => setEditing({ kind: 'year', year: Number(year) }) : undefined} />
      {editing?.kind === 'year' && editing.year === Number(year) ? <YearForm account={account} year={thisYear} onDone={close} /> : null}

      {earlier.map((y) => (
        <View key={y.year}>
          <YearRoom y={y} onEdit={editable ? () => setEditing({ kind: 'year', year: Number(y.year) }) : undefined} />
          {editing?.kind === 'year' && editing.year === Number(y.year) ? <YearForm account={account} year={y} onDone={close} /> : null}
        </View>
      ))}

      <Pressable
        accessibilityRole="button"
        disabled={!editable}
        onPress={() => setEditing({ kind: 'lifetime' })}
        style={({ hovered }) => [styles.lifetime, { borderTopColor: p.border }, hovered && editable && { opacity: 0.8 }]}>
        <View style={styles.flex}>
          <Text variant="label">Lifetime</Text>
          <Text variant="caption" color={p.textMuted}>
            {c.lifetime.before ? `incl. ${formatMoney(c.lifetime.before)} before ${earlier.at(-1)?.year ?? year}` : 'Everything contributed so far'}
            {c.withdrawn ? ` · ${formatMoney(c.withdrawn)} withdrawn` : ''}
          </Text>
        </View>
        <View style={styles.right}>
          <Text variant="label">{formatMoney(c.lifetime.contributed)}</Text>
          {c.lifetime.limit !== null ? (
            <Text variant="caption" color={(c.lifetime.left ?? 0) < 0 ? p.danger : p.textMuted} style={styles.small}>
              {(c.lifetime.left ?? 0) < 0 ? `over by ${formatMoney(-(c.lifetime.left ?? 0))}` : `${formatMoney(c.lifetime.left ?? 0)} left of ${formatMoney(c.lifetime.limit)}`}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {editing?.kind === 'lifetime' ? <LifetimeForm account={account} onDone={close} /> : null}

      {editable && !editing ? (
        <Button small kind="ghost" title="+ Add an earlier year" onPress={() => setEditing({ kind: 'year', year: null })} style={{ alignSelf: 'flex-start' }} />
      ) : null}
      {editing?.kind === 'year' && editing.year === null ? <YearForm account={account} onDone={close} /> : null}

      {c.earned ? (
        <Text variant="caption" color={p.textMuted}>
          Dividends and interest earned: {formatMoney(c.earned)}
        </Text>
      ) : null}

      {editing?.kind === 'add' ? <ContributionForm account={account} onDone={close} /> : null}
    </Card>
  );
}

/** One year: what went in against that year's limit. Tap to set the limit or the amount from before tracking. */
function YearRoom({ y, large = false, onEdit }: { y: ContributionYear; large?: boolean; onEdit?: () => void }) {
  const p = usePalette();
  const over = y.left !== null && y.left < 0;
  const ratio = y.limit ? Math.min(1, y.contributed / y.limit) : 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${y.year} contribution limit`}
      disabled={!onEdit}
      onPress={onEdit}
      style={({ hovered }) => [styles.year, !large && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }, hovered && onEdit && { opacity: 0.8 }]}>
      <View style={styles.yearHead}>
        <Text variant={large ? 'heading' : 'label'} color={large ? p.textMuted : p.text} style={styles.flex}>
          {y.year}
        </Text>
        {y.limit === null ? (
          <Text variant="caption" color={onEdit ? p.accent : p.textFaint} style={{ fontWeight: '700' }}>
            {onEdit ? 'Set limit' : 'No limit set'}
          </Text>
        ) : (
          <Text variant={large ? 'title' : 'label'} color={over ? p.danger : p.done} style={!large && { fontSize: 15 }}>
            {formatMoney(Math.abs(y.left ?? 0))}
            <Text variant="caption" color={over ? p.danger : p.textMuted} style={{ fontWeight: '700' }}>
              {over ? ' over' : ' room left'}
            </Text>
          </Text>
        )}
      </View>
      {y.limit !== null ? (
        <View style={[styles.track, large && styles.trackLarge, { backgroundColor: p.surfaceAlt }]}>
          <View style={[styles.fill, large && styles.trackLarge, { width: `${ratio * 100}%`, backgroundColor: over ? p.danger : p.accent }]} />
        </View>
      ) : null}
      <Text variant="caption" color={p.textMuted}>
        {formatMoney(y.contributed)} contributed{y.limit !== null ? ` of ${formatMoney(y.limit)}` : ''}
        {y.prior ? ` · ${formatMoney(y.prior)} from before tracking` : ''}
        {y.withdrawn ? ` · ${formatMoney(y.withdrawn)} withdrawn` : ''}
      </Text>
    </Pressable>
  );
}

const money = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2));

/** Set a year's limit and what went in that year before tracking. With no `year`, asks which year. */
function YearForm({ account, year, onDone }: { account: FinanceAccount; year?: ContributionYear; onDone: () => void }) {
  const p = usePalette();
  const { today } = useHousehold();
  const { saveContributionYear } = useFinance();
  const [yearText, setYearText] = useState(year?.year ?? String(Number(today.slice(0, 4)) - 1));
  const [limit, setLimit] = useState(money(year?.limit ?? null));
  const [prior, setPrior] = useState(year?.prior ? money(year.prior) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const y = Number(yearText);
  const limitCents = limit.trim() === '' ? null : toCents(limit);
  const priorCents = prior.trim() === '' ? 0 : toCents(prior);
  const valid = Number.isInteger(y) && y >= 1990 && y <= 2100 && (limit.trim() === '' || (limitCents ?? -1) >= 0) && (priorCents ?? -1) >= 0;

  return (
    <View style={[styles.form, { borderTopColor: p.border }]}>
      {year ? null : <Field label="Year" value={yearText} onChangeText={setYearText} keyboardType="number-pad" placeholder="e.g. 2025" />}
      <Field
        label={`Contribution limit for ${yearText || 'the year'}`}
        value={limit}
        onChangeText={setLimit}
        keyboardType="decimal-pad"
        placeholder="e.g. 7000"
        hint="The room this person has that year (from CRA My Account or your notice of assessment). Leave empty if you don't know it."
      />
      <Field
        label={`Already contributed in ${yearText || 'that year'} before tracking here`}
        value={prior}
        onChangeText={setPrior}
        keyboardType="decimal-pad"
        placeholder="0"
        hint="Contributions that aren't in this account's transactions. Ones added here or from statements count on top."
      />
      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}
      <View style={styles.actions}>
        <Button kind="ghost" title="Cancel" onPress={onDone} />
        <Button
          title="Save"
          disabled={!valid}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              await saveContributionYear(account, y, { limit_cents: limitCents, prior_cents: priorCents ?? 0 });
              onDone();
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
              setBusy(false);
            }
          }}
        />
      </View>
    </View>
  );
}

/** Set what was contributed before the first tracked year, and an optional lifetime limit. */
function LifetimeForm({ account, onDone }: { account: FinanceAccount; onDone: () => void }) {
  const p = usePalette();
  const { saveLifetime } = useFinance();
  const [before, setBefore] = useState(account.contributions_before_cents ? money(account.contributions_before_cents) : '');
  const [limit, setLimit] = useState(money(account.lifetime_limit_cents));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const beforeCents = before.trim() === '' ? 0 : toCents(before);
  const limitCents = limit.trim() === '' ? null : toCents(limit);
  const valid = (beforeCents ?? -1) >= 0 && (limit.trim() === '' || (limitCents ?? -1) >= 0);

  return (
    <View style={[styles.form, { borderTopColor: p.border }]}>
      <Field
        label="Contributed in earlier years"
        value={before}
        onChangeText={setBefore}
        keyboardType="decimal-pad"
        placeholder="0"
        hint="Everything put in before the years listed above, e.g. your RRSP total to date."
      />
      <Field
        label="Lifetime limit (optional)"
        value={limit}
        onChangeText={setLimit}
        keyboardType="decimal-pad"
        placeholder="e.g. 40000 for an FHSA"
      />
      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}
      <View style={styles.actions}>
        <Button kind="ghost" title="Cancel" onPress={onDone} />
        <Button
          title="Save"
          disabled={!valid}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            setError(null);
            try {
              await saveLifetime(account, { contributions_before_cents: beforeCents ?? 0, lifetime_limit_cents: limitCents });
              onDone();
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
              setBusy(false);
            }
          }}
        />
      </View>
    </View>
  );
}

/** Add a contribution or withdrawal by hand. */
function ContributionForm({ account, onDone }: { account: FinanceAccount; onDone: () => void }) {
  const p = usePalette();
  const { today } = useHousehold();
  const { accounts, addContribution } = useFinance();
  const [type, setType] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [from, setFrom] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cents = toCents(amount);
  const others = accounts.filter((a) => a.id !== account.id && a.kind !== 'credit_card');
  const valid = cents !== null && cents > 0 && !!date;

  return (
    <View style={[styles.form, { borderTopColor: p.border }]}>
      <ChipGroup
        value={type}
        onChange={setType}
        options={[
          { value: 'in', label: 'Contribution' },
          { value: 'out', label: 'Withdrawal' },
        ]}
      />
      <Field label="Amount" value={amount} onChangeText={setAmount} placeholder="e.g. 7000" keyboardType="decimal-pad" autoFocus />
      <DateField label="Date" value={date} onChange={setDate} />
      {others.length ? (
        <View style={styles.from}>
          <Text variant="caption" color={p.textMuted} style={{ fontWeight: '600' }}>
            {type === 'in' ? 'Paid from (optional)' : 'Paid into (optional)'}
          </Text>
          <ChipGroup value={from} onChange={setFrom} options={[{ value: '', label: 'Not listed' }, ...others.map((a) => ({ value: a.id, label: a.name }))]} />
        </View>
      ) : null}
      <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. 2026 TFSA room" />
      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}
      <View style={styles.actions}>
        <Button kind="ghost" title="Cancel" onPress={onDone} />
        <Button
          title={type === 'in' ? 'Add contribution' : 'Add withdrawal'}
          disabled={!valid}
          loading={busy}
          onPress={async () => {
            if (!valid) return;
            setBusy(true);
            setError(null);
            try {
              await addContribution(account, { cents: cents!, date, withdrawal: type === 'out', fromAccountId: from || null, note: note || null });
              onDone();
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
              setBusy(false);
            }
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  year: { gap: 6, paddingVertical: space.sm },
  yearHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  trackLarge: { height: 10, borderRadius: 5 },
  fill: { height: 6, borderRadius: 3 },
  lifetime: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  right: { alignItems: 'flex-end' },
  small: { fontSize: 12 },
  form: { gap: space.md, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  from: { gap: 6 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
