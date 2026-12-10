import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MonthNav } from '@/components/finance/month-nav';
import { Avatar, Button, Empty, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { addMonths, endOfMonth, formatShort } from '@/lib/dates';
import { formatMoney, monthLabel } from '@/lib/finance/analysis';
import { CheckedPayment, checkPayments, expectedPayments, IncomeSource, monthlyEquivalent, paymentDates, scheduleText } from '@/lib/finance/income';
import { backTo } from '@/lib/navigation';
import { useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { Palette, radius, space, usePalette } from '@/theme';

/** How many months ahead the forecast shows. */
const FORECAST_MONTHS = 6;

const openSource = (id: string) => router.push({ pathname: '/finances/income/[id]', params: { id } });

/**
 * Expected income: this month's payments checked against what actually arrived, a few months of
 * forecast, and the sources (paycheques, top-ups, vests) with their schedules.
 */
export default function Income() {
  const p = usePalette();
  const { today, memberById } = useHousehold();
  const { loading, incomeSources, transactions } = useFinance();
  const [month, setMonth] = useState(today.slice(0, 7));

  if (loading && !incomeSources.length) return <Loading />;

  const start = `${month}-01`;
  const checked = checkPayments(expectedPayments(incomeSources, start, endOfMonth(start)), incomeSources, transactions, today);
  const expected = checked.reduce((s, c) => s + c.cents, 0);
  const received = checked.reduce((s, c) => s + (c.actualCents ?? 0), 0);
  const toCome = checked.filter((c) => c.status === 'upcoming' || c.status === 'due').reduce((s, c) => s + c.cents, 0);
  const missing = checked.filter((c) => c.status === 'missing');
  const byId = new Map(incomeSources.map((s) => [s.id, s]));

  const thisMonth = today.slice(0, 7);
  const forecast = Array.from({ length: FORECAST_MONTHS }, (_, i) => {
    const m = addMonths(`${thisMonth}-01`, i);
    return { month: m.slice(0, 7), cents: expectedPayments(incomeSources, m, endOfMonth(m)).reduce((s, x) => s + x.cents, 0) };
  });
  const peak = Math.max(1, ...forecast.map((f) => f.cents));

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={monthLabel(month)}
          title="Income"
          back={{ label: 'Finances', onPress: () => backTo('/finances') }}
          right={
            <MonthNav
              older={addMonths(start, -1).slice(0, 7)}
              newer={month < addMonths(`${thisMonth}-01`, 12).slice(0, 7) ? addMonths(start, 1).slice(0, 7) : undefined}
              setMonth={setMonth}
            />
          }
        />
      }>
      {incomeSources.length === 0 ? (
        <>
          <Empty
            title="No expected income yet"
            body="Add each paycheque, top-up or stock vest with its schedule, and see what's coming each month and whether it arrived."
          />
          <Button title="Add income" onPress={() => openSource('new')} />
        </>
      ) : (
        <>
          <View style={styles.stats}>
            <Stat label="Expected" value={formatMoney(expected)} />
            <Stat label="Received" value={formatMoney(received)} color={p.done} />
            <Stat label="Still to come" value={formatMoney(toCome)} color={missing.length ? p.warn : undefined} />
          </View>

          <Section
            title={month === thisMonth ? 'This month' : monthLabel(month)}
            accent={p.done}
            count={checked.length}
            subtitle="Checked against deposits on uploaded statements">
            {checked.length ? (
              <View style={[styles.list, { backgroundColor: p.surface, borderColor: p.border }]}>
                {checked.map((c, i) => (
                  <PaymentRow key={`${c.sourceId}:${c.date}`} payment={c} source={byId.get(c.sourceId)} first={i === 0} />
                ))}
              </View>
            ) : (
              <Text variant="caption" color={p.textMuted}>
                Nothing expected this month.
              </Text>
            )}
          </Section>

          <Section title="Next months" accent={p.accent} subtitle="Everything expected, by month">
            <View style={[styles.list, { backgroundColor: p.surface, borderColor: p.border }]}>
              {forecast.map((f, i) => (
                <Pressable
                  key={f.month}
                  accessibilityRole="button"
                  onPress={() => setMonth(f.month)}
                  style={({ hovered }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }, hovered && { backgroundColor: p.surfaceAlt }]}>
                  <Text variant="label" style={styles.month} color={f.month === month ? p.accent : p.text}>
                    {monthLabel(f.month).split(' ')[0]}
                  </Text>
                  <View style={[styles.track, { backgroundColor: p.surfaceAlt }]}>
                    <View style={[styles.fill, { width: `${(f.cents / peak) * 100}%`, backgroundColor: p.accent }]} />
                  </View>
                  <Text variant="label" style={styles.amount}>
                    {formatMoney(f.cents)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Section>

          <Section
            title="Sources"
            count={incomeSources.length}
            action={<Button small kind="ghost" title="+ Add income" onPress={() => openSource('new')} />}>
            <View style={[styles.list, { backgroundColor: p.surface, borderColor: p.border }]}>
              {incomeSources.map((s, i) => {
                const next = paymentDates(s, today, addMonths(today, 13))[0];
                return (
                  <Pressable
                    key={s.id}
                    accessibilityRole="button"
                    onPress={() => openSource(s.id)}
                    style={({ hovered }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }, hovered && { backgroundColor: p.surfaceAlt }]}>
                    <Avatar member={memberById(s.owner_id)} size={20} />
                    <View style={styles.flex}>
                      <Text variant="label" numberOfLines={1}>
                        {s.name}
                      </Text>
                      <Text variant="caption" color={p.textMuted} numberOfLines={1}>
                        {scheduleText(s)}
                        {next ? ` · next ${formatShort(next)}` : ' · no more payments'}
                      </Text>
                    </View>
                    <View style={styles.amountCol}>
                      <Text variant="label">{formatMoney(s.amount_cents)}</Text>
                      {s.schedule !== 'once' && s.schedule !== 'monthly' ? (
                        <Text variant="caption" color={p.textFaint} style={styles.small}>
                          ≈ {formatMoney(monthlyEquivalent(s))}/mo
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </Section>
        </>
      )}
    </Screen>
  );
}

function statusLabel(p: Palette, c: CheckedPayment): { text: string; color: string } {
  switch (c.status) {
    case 'received':
      return { text: c.actualCents !== c.cents ? `received ${formatMoney(c.actualCents ?? 0)}` : 'received', color: p.done };
    case 'due':
      return { text: 'due — not on a statement yet', color: p.textMuted };
    case 'missing':
      return { text: 'not seen — check it arrived', color: p.warn };
    case 'upcoming':
      return { text: 'coming', color: p.textMuted };
  }
}

function PaymentRow({ payment, source, first }: { payment: CheckedPayment; source?: IncomeSource; first: boolean }) {
  const p = usePalette();
  const { memberById } = useHousehold();
  const status = statusLabel(p, payment);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => source && openSource(source.id)}
      style={({ hovered }) => [styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }, hovered && { backgroundColor: p.surfaceAlt }]}>
      <Text variant="caption" color={p.textMuted} style={styles.date}>
        {formatShort(payment.date)}
      </Text>
      <Avatar member={memberById(source?.owner_id)} size={20} />
      <View style={styles.flex}>
        <Text variant="label" numberOfLines={1}>
          {source?.name ?? 'Income'}
        </Text>
        <Text variant="caption" color={status.color} numberOfLines={1}>
          {status.text}
        </Text>
      </View>
      <Text variant="label" color={payment.status === 'received' ? p.done : p.text}>
        {formatMoney(payment.cents)}
      </Text>
    </Pressable>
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  stat: { flex: 1, minWidth: 100, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: 2 },
  list: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 8, minHeight: 44 },
  date: { width: 78 },
  month: { width: 90 },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  amount: { width: 100, textAlign: 'right' },
  amountCol: { alignItems: 'flex-end' },
  small: { fontSize: 11, lineHeight: 14 },
});
