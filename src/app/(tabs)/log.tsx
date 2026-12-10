import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar, Card, EffortPips, Empty, PageHeader, Screen, Section, Segmented, Text } from '@/components/ui';
import { addDays, formatDayMonth, relativeDay, startOfWeek, toISODate } from '@/lib/dates';
import { completedOn, Item, statsSince, weeklyPoints } from '@/lib/occurrences';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

type Range = 'week' | 'month' | 'all';

export default function Log() {
  const p = usePalette();
  const { items, members, today, memberById } = useHousehold();
  const [range, setRange] = useState<Range>('week');
  const [filter, setFilter] = useState<'done' | 'closed'>('done');

  const since = range === 'week' ? startOfWeek(today) : range === 'month' ? addDays(today, -29) : '0000-01-01';
  const stats = useMemo(() => statsSince(items, since), [items, since]);
  const weeks = useMemo(() => weeklyPoints(items, today, 6), [items, today]);
  const maxWeek = Math.max(1, ...weeks.map((w) => [...w.byMember.values()].reduce((a, b) => a + b, 0)));
  const totalPoints = [...stats.values()].reduce((s, x) => s + x.points, 0);

  const log = useMemo(() => {
    const rows = items.filter((o) =>
      filter === 'done' ? o.status === 'done' : o.status === 'missed' || o.status === 'skipped',
    );
    const dayOf = (o: Item) => (filter === 'done' ? completedOn(o) : o.closed_at ? toISODate(new Date(o.closed_at)) : o.window_end) ?? '';
    rows.sort((a, b) => (filter === 'done' ? (b.completed_at ?? '') : (b.closed_at ?? '')).localeCompare(filter === 'done' ? (a.completed_at ?? '') : (a.closed_at ?? '')));
    const groups = new Map<string, Item[]>();
    for (const o of rows) {
      const d = dayOf(o);
      if (d < since) continue;
      groups.set(d, [...(groups.get(d) ?? []), o]);
    }
    return [...groups.entries()];
  }, [items, filter, since]);

  return (
    <Screen header={<PageHeader eyebrow="Activity" title="Log" />}>
      <Segmented
        value={range}
        onChange={setRange}
        options={[
          { value: 'week', label: 'This week' },
          { value: 'month', label: '30 days' },
          { value: 'all', label: 'All' },
        ]}
      />

      <Card>
        <Text variant="heading" color={p.textMuted}>
          Effort points
        </Text>
        {members.map((m) => {
          const s = stats.get(m.user_id) ?? { points: 0, count: 0 };
          const share = totalPoints ? s.points / totalPoints : 0;
          return (
            <View key={m.user_id} style={styles.statRow}>
              <Avatar member={m} />
              <View style={styles.flex}>
                <View style={styles.statLabel}>
                  <Text variant="label">{m.display_name}</Text>
                  <Text variant="label">
                    {s.points} pts{' '}
                    <Text variant="caption" color={p.textMuted}>
                      · {s.count} tasks · {Math.round(share * 100)}%
                    </Text>
                  </Text>
                </View>
                <View style={[styles.track, { backgroundColor: p.surfaceAlt }]}>
                  <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: m.color }]} />
                </View>
              </View>
            </View>
          );
        })}
      </Card>

      <Card>
        <Text variant="heading" color={p.textMuted}>
          Last 6 weeks
        </Text>
        <View style={styles.chart}>
          {weeks.map((w) => (
            <View key={w.week} style={styles.barCol}>
              <View style={styles.barStack}>
                {members.map((m) => {
                  const v = w.byMember.get(m.user_id) ?? 0;
                  if (!v) return null;
                  return <View key={m.user_id} style={{ height: `${(v / maxWeek) * 100}%`, backgroundColor: m.color, borderRadius: 3 }} />;
                })}
              </View>
              <Text variant="caption" color={p.textFaint}>
                {formatDayMonth(w.week)}
              </Text>
            </View>
          ))}
        </View>
      </Card>

      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'done', label: 'Completed' },
          { value: 'closed', label: 'Missed & skipped' },
        ]}
      />

      {log.length === 0 ? <Empty title="Nothing logged in this range" /> : null}
      {log.map(([day, rows]) => (
        <Section key={day} title={`${relativeDay(day, today)} · ${rows.reduce((s, o) => s + o.effort, 0)} pts`}>
          {rows.map((o) => {
            const who = memberById(filter === 'done' ? o.completed_by : o.planned_by);
            return (
              <View key={o.id} style={[styles.logRow, { borderColor: p.border }]}>
                <Avatar member={who} size={20} />
                <View style={styles.flex}>
                  <Text variant="label" color={filter === 'done' ? p.text : p.textMuted}>
                    {o.task.title}
                  </Text>
                  <Text variant="caption" color={p.textMuted}>
                    {filter === 'done'
                      ? `${who?.display_name ?? 'Someone'} · ${o.completed_at ? new Date(o.completed_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}`
                      : o.status === 'missed'
                        ? 'Missed (closed as overdue)'
                        : 'Skipped'}
                  </Text>
                </View>
                <EffortPips value={o.effort} size={5} />
              </View>
            );
          })}
        </Section>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  statLabel: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm, height: 140 },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barStack: { flex: 1, width: '70%', justifyContent: 'flex-end', gap: 2 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm },
});
