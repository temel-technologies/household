import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { Banner, Button, Card, ChipGroup, Field, Text } from '@/components/ui';
import { formatMoney } from '@/lib/finance/analysis';
import { contributions } from '@/lib/finance/investments';
import { toCents } from '@/lib/finance/statement';
import { FinanceAccount, useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

/** Contributions and withdrawals for an investment account, this year first, then each earlier year. */
export function ContributionsCard({ account, editable }: { account: FinanceAccount; editable: boolean }) {
  const p = usePalette();
  const { today } = useHousehold();
  const { transactions } = useFinance();
  const [adding, setAdding] = useState(false);
  const c = contributions(transactions, account.id);
  const year = today.slice(0, 4);
  const thisYear = c.years.find((y) => y.year === year);
  const earlier = c.years.filter((y) => y.year !== year);

  return (
    <Card>
      <View style={styles.head}>
        <Text variant="heading" color={p.textMuted} style={styles.flex}>
          Contributions
        </Text>
        {editable && !adding ? <Button small kind="secondary" title="+ Add" onPress={() => setAdding(true)} /> : null}
      </View>

      <View style={styles.stats}>
        <Stat label={`Contributed in ${year}`} value={formatMoney(thisYear?.contributed ?? 0)} color={p.done} />
        <Stat label={`Withdrawn in ${year}`} value={formatMoney(thisYear?.withdrawn ?? 0)} />
        <Stat label="Net, all time" value={formatMoney(c.contributed - c.withdrawn)} />
      </View>

      {earlier.length ? (
        <View style={styles.years}>
          {earlier.map((y) => (
            <View key={y.year} style={[styles.yearRow, { borderTopColor: p.border }]}>
              <Text variant="label" style={styles.flex}>
                {y.year}
              </Text>
              <Text variant="caption" color={p.done} style={{ fontWeight: '700' }}>
                +{formatMoney(y.contributed)}
              </Text>
              {y.withdrawn ? (
                <Text variant="caption" color={p.textMuted} style={{ fontWeight: '700' }}>
                  −{formatMoney(y.withdrawn)}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {c.earned ? (
        <Text variant="caption" color={p.textMuted}>
          Dividends and interest earned: {formatMoney(c.earned)}
        </Text>
      ) : null}
      {!c.years.length && !adding ? (
        <Text variant="caption" color={p.textMuted}>
          Upload this account’s statement, or add contributions by hand. A transfer out of chequing that matches one is linked to it.
        </Text>
      ) : null}

      {adding ? <ContributionForm account={account} onDone={() => setAdding(false)} /> : null}
    </Card>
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

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  const p = usePalette();
  return (
    <View style={[styles.stat, { backgroundColor: p.surfaceAlt }]}>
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
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { flex: 1, minWidth: 120, borderRadius: 12, padding: space.md, gap: 2 },
  years: { gap: 0 },
  yearRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  form: { gap: space.md, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  from: { gap: 6 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
