import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { Banner, Button, Card, ChipGroup, Field, FormRow, Loading, PageHeader, Screen, Text, ToggleRow } from '@/components/ui';
import { formatShort } from '@/lib/dates';
import { formatMoney } from '@/lib/finance/analysis';
import { IncomeSchedule, monthlyEquivalent, paymentDates, SCHEDULE_LABEL } from '@/lib/finance/income';
import { toCents } from '@/lib/finance/statement';
import { closeTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

const SCHEDULES: IncomeSchedule[] = ['biweekly', 'semimonthly', 'monthly', 'quarterly', 'once'];

/** What the date field means for each schedule. */
const DATE_LABEL: Record<IncomeSchedule, { label: string; hint?: string }> = {
  biweekly: { label: 'A payday', hint: 'Any recent or upcoming payday; the rest follow every 14 days.' },
  semimonthly: { label: 'Starting from' },
  monthly: { label: 'Starting from' },
  quarterly: { label: 'A vest date', hint: 'Any recent or upcoming vest; the rest follow every 3 months on the same day.' },
  once: { label: 'Date' },
};

const toDay = (v: string) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
};

/** Waits for the source to load before building the form, so a direct link or refresh doesn't start it empty. */
export default function IncomeEditorPage() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { loading, incomeSources } = useFinance();
  if (id !== 'new' && !incomeSources.some((s) => s.id === id)) {
    return loading ? (
      <Loading />
    ) : (
      <Screen header={<PageHeader title="Income not found" back={{ label: 'Back', onPress: () => closeTo('/finances/income') }} />}>
        <Text color={p.textMuted}>It may have been deleted.</Text>
      </Screen>
    );
  }
  return <IncomeEditor key={id} />;
}

/** Create or edit an expected income source: amount, schedule, whose it is and where it lands. */
function IncomeEditor() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { today, me, members } = useHousehold();
  const { incomeSources, accounts, saveIncomeSource, deleteIncomeSource } = useFinance();
  const existing = incomeSources.find((s) => s.id === id);
  const partner = members.find((m) => m.user_id !== me?.user_id);

  const [name, setName] = useState(existing?.name ?? '');
  const [amount, setAmount] = useState(existing ? (existing.amount_cents / 100).toFixed(2) : '');
  const [schedule, setSchedule] = useState<IncomeSchedule>(existing?.schedule ?? 'biweekly');
  const [date, setDate] = useState(existing?.start_date ?? today);
  const [day1, setDay1] = useState(String(existing?.days_of_month?.[0] ?? 15));
  const [day2, setDay2] = useState(String(existing?.days_of_month?.[1] ?? 31));
  const [owner, setOwner] = useState<string>(existing ? (existing.owner_id ?? '') : (me?.user_id ?? ''));
  const [account, setAccount] = useState(existing?.account_id ?? '');
  const [hasEnd, setHasEnd] = useState(!!existing?.end_date);
  const [end, setEnd] = useState(existing?.end_date ?? today);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cents = toCents(amount);
  const days =
    schedule === 'semimonthly' ? [toDay(day1), toDay(day2)] : schedule === 'monthly' ? [toDay(day1)] : null;
  const valid =
    name.trim().length > 0 &&
    cents !== null &&
    cents > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    (!days || days.every((d) => d !== null)) &&
    (!hasEnd || /^\d{4}-\d{2}-\d{2}$/.test(end));

  const draft = {
    name,
    amount_cents: cents ?? 0,
    schedule,
    start_date: date,
    days_of_month: days ? (days as number[]) : null,
    end_date: hasEnd && schedule !== 'once' ? end : null,
    owner_id: owner || null,
    account_id: account || null,
  };
  const preview = valid ? paymentDates(draft, today, `${Number(today.slice(0, 4)) + 2}-12-31`).slice(0, 4) : [];
  const depositAccounts = accounts.filter((a) => a.kind !== 'credit_card');

  const back = () => closeTo('/finances/income');

  return (
    <Screen
      header={<PageHeader eyebrow={existing ? 'Edit income' : 'New income'} title={name.trim() || 'Untitled'} back={{ label: 'Back', onPress: back }} />}>
      <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. My pay, Monthly top-up, Stock vest" autoFocus={!existing} />
      <Field
        label="Amount each time"
        value={amount}
        onChangeText={setAmount}
        placeholder="e.g. 2450.00"
        keyboardType="decimal-pad"
        hint="Take-home, after tax. For a stock vest, your best estimate — update it as the price moves."
      />

      <FormRow label="How often">
        <ChipGroup value={schedule} onChange={setSchedule} options={SCHEDULES.map((s) => ({ value: s, label: SCHEDULE_LABEL[s] }))} />
      </FormRow>

      {schedule === 'semimonthly' || schedule === 'monthly' ? (
        <View style={styles.days}>
          <View style={styles.flex}>
            <Field label={schedule === 'monthly' ? 'Day of the month' : 'First day'} value={day1} onChangeText={setDay1} keyboardType="number-pad" placeholder="e.g. 5" />
          </View>
          {schedule === 'semimonthly' ? (
            <View style={styles.flex}>
              <Field label="Second day" value={day2} onChangeText={setDay2} keyboardType="number-pad" placeholder="e.g. 23" />
            </View>
          ) : null}
        </View>
      ) : null}
      {schedule === 'semimonthly' || schedule === 'monthly' ? (
        <Text variant="caption" color={p.textFaint} style={{ marginTop: -space.md }}>
          31 means the last day of the month. A payday on a weekend is expected the Friday before.
        </Text>
      ) : null}

      <DateField label={DATE_LABEL[schedule].label} value={date} onChange={setDate} hint={DATE_LABEL[schedule].hint} />

      {schedule !== 'once' ? (
        <>
          <ToggleRow label="Stops on a date" hint="e.g. a contract ending, or the last vest." value={hasEnd} onChange={setHasEnd} />
          {hasEnd ? <DateField label="Last payment on or before" value={end} onChange={setEnd} /> : null}
        </>
      ) : null}

      <Card>
        <FormRow label="Whose income">
          <ChipGroup
            value={owner}
            onChange={setOwner}
            options={[
              ...(me ? [{ value: me.user_id, label: 'Mine' }] : []),
              ...(partner ? [{ value: partner.user_id, label: partner.display_name }] : []),
              { value: '', label: 'Shared' },
            ]}
          />
        </FormRow>
        {depositAccounts.length ? (
          <FormRow
            label="Paid into (optional)"
            hint="With an account picked, any money into it around the payday confirms it arrived. Otherwise income on any account does.">
            <ChipGroup value={account} onChange={setAccount} options={[{ value: '', label: 'Not set' }, ...depositAccounts.map((a) => ({ value: a.id, label: a.name }))]} />
          </FormRow>
        ) : null}
      </Card>

      {preview.length ? (
        <Card>
          <Text variant="heading" color={p.textMuted}>
            Next payments
          </Text>
          {preview.map((d) => (
            <View key={d} style={styles.preview}>
              <Text variant="label" style={styles.flex}>
                {formatShort(d)}
              </Text>
              <Text variant="label">{formatMoney(draft.amount_cents)}</Text>
            </View>
          ))}
          {schedule !== 'once' ? (
            <Text variant="caption" color={p.textMuted}>
              About {formatMoney(monthlyEquivalent(draft))} a month
            </Text>
          ) : null}
        </Card>
      ) : null}

      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}
      <Button
        title={existing ? 'Save' : 'Add income'}
        disabled={!valid}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          setError(null);
          try {
            await saveIncomeSource(draft, existing?.id);
            back();
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
            setBusy(false);
          }
        }}
      />
      {existing ? (
        <Button
          kind="danger"
          title={confirmDelete ? 'Tap again to delete' : 'Delete'}
          onPress={async () => {
            if (!confirmDelete) return setConfirmDelete(true);
            await deleteIncomeSource(existing.id);
            back();
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  days: { flexDirection: 'row', gap: space.md },
  preview: { flexDirection: 'row', alignItems: 'center' },
});
