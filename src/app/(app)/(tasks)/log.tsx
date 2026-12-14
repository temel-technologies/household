import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PointsSplit, WeekBars } from '@/components/effort-chart';
import { PastTaskEditor } from '@/components/past-task-editor';
import { Avatar, Card, EffortPips, Empty, PageHeader, Screen, Section, Segmented, Text } from '@/components/ui';
import { addDays, relativeDay, startOfWeek, toISODate } from '@/lib/dates';
import { completedOn, creditedTo, formatPoints, Item, statsSince, weeklyPoints } from '@/lib/occurrences';
import { backTo } from '@/lib/navigation';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

type Range = 'week' | 'month' | 'all';

export default function Log() {
  const p = usePalette();
  const { items, members, today, memberById, me } = useHousehold();
  const [range, setRange] = useState<Range>('week');
  const [filter, setFilter] = useState<'done' | 'closed'>('done');
  const [openId, setOpenId] = useState<string | null>(null);

  const since = range === 'week' ? startOfWeek(today) : range === 'month' ? addDays(today, -29) : '0000-01-01';
  const stats = useMemo(() => statsSince(items, since), [items, since]);
  const weeks = useMemo(() => weeklyPoints(items, today, 6), [items, today]);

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
    <Screen header={<PageHeader eyebrow="Activity" title="Log" back={{ label: 'Home', onPress: () => backTo('/') }} />}>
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
        <PointsSplit members={members} stats={stats} />
      </Card>

      <Card>
        <Text variant="heading" color={p.textMuted}>
          Last 6 weeks
        </Text>
        <WeekBars weeks={weeks} members={members} />
      </Card>

      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'done', label: 'Completed' },
          { value: 'closed', label: 'Missed & skipped' },
        ]}
      />

      <Text variant="caption" color={p.textMuted}>
        {filter === 'done'
          ? 'Tap one to change who did it (or split it between you), the day or the points.'
          : 'Skipped and missed tasks earn no points. Tap one to mark it done.'}
      </Text>

      {log.length === 0 ? <Empty title="Nothing logged in this range" /> : null}
      {log.map(([day, rows]) => (
        <Section
          key={day}
          title={filter === 'done' ? `${relativeDay(day, today)} · ${rows.reduce((s, o) => s + o.effort, 0)} pts` : relativeDay(day, today)}>
          {rows.map((o) => {
            const who = memberById(filter === 'done' ? o.completed_by : o.planned_by);
            const credited = creditedTo(o).map((id) => memberById(id));
            const names = credited.map((m) => (m?.user_id === me?.user_id ? 'You' : (m?.display_name ?? 'Someone'))).join(' & ');
            return (
              <View key={o.id}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint="Change it"
                  onPress={() => setOpenId((id) => (id === o.id ? null : o.id))}
                  style={[styles.logRow, { borderColor: p.border }]}>
                  <View style={styles.avatars}>
                    {credited.length > 1 ? (
                      credited.map((m, i) => <Avatar key={m?.user_id ?? i} member={m} size={20} />)
                    ) : (
                      <Avatar member={who} size={20} />
                    )}
                  </View>
                  <View style={styles.flex}>
                    <Text variant="label" color={filter === 'done' ? p.text : p.textMuted}>
                      {o.task.title}
                    </Text>
                    <Text variant="caption" color={p.textMuted}>
                      {filter === 'done'
                        ? `${credited.length > 1 ? `${names} · ${formatPoints(o.effort / credited.length)} pts each` : (who?.display_name ?? 'Someone')} · ${o.completed_at ? new Date(o.completed_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}`
                        : o.status === 'missed'
                          ? 'Missed (closed as overdue)'
                          : 'Skipped'}
                    </Text>
                  </View>
                  <EffortPips value={o.effort} size={5} />
                </Pressable>
                {openId === o.id ? <PastTaskEditor item={o} onClose={() => setOpenId(null)} /> : null}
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
  avatars: { flexDirection: 'row', gap: -6 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm },
});
