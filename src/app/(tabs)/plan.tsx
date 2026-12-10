import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Banner, EffortPips, Empty, Icon, PageHeader, Screen, Section, Segmented, Text } from '@/components/ui';
import { addDays, formatShort, relativeDay } from '@/lib/dates';
import { Item, planView } from '@/lib/occurrences';
import { windowLabel } from '@/lib/recurrence';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

/** Evening planning: claim what you'll do tomorrow (or today). */
export default function Plan() {
  const p = usePalette();
  const { items, today, me, members } = useHousehold();
  const [which, setWhich] = useState<'tomorrow' | 'today'>('tomorrow');
  const date = which === 'tomorrow' ? addDays(today, 1) : today;

  const view = useMemo(() => planView(items, date), [items, date]);

  // Workload split for the chosen day
  const load = useMemo(() => {
    const all = [...view.options, ...view.carryOver];
    return members.map((m) => {
      const mine = all.filter((o) => o.planned_by === m.user_id && (o.planned_for === null || o.planned_for === date));
      return { member: m, count: mine.length, points: mine.reduce((s, o) => s + o.effort, 0) };
    });
  }, [view, members, date]);

  return (
    <Screen header={<PageHeader eyebrow={formatShort(date)} title={`Plan ${which}`} />}>
      <Segmented
        value={which}
        onChange={setWhich}
        options={[
          { value: 'tomorrow', label: 'Tomorrow' },
          { value: 'today', label: 'Today' },
        ]}
      />

      <View style={[styles.load, { backgroundColor: p.surface, borderColor: p.border }]}>
        {load.map(({ member, count, points }) => (
          <View key={member.user_id} style={styles.loadCell}>
            <View style={styles.loadName}>
              <Avatar member={member} size={18} />
              <Text variant="caption" color={p.textMuted}>
                {member.user_id === me?.user_id ? 'You' : member.display_name}
              </Text>
            </View>
            <Text variant="label">
              {count} task{count === 1 ? '' : 's'} · {points} pts
            </Text>
          </View>
        ))}
      </View>

      {view.headsUp.length ? (
        <Section title="Heads up — big jobs coming">
          {view.headsUp.map((o) => (
            <Banner
              key={o.id}
              tone="warn"
              title={o.task.title}
              body={`${windowLabel({ start: o.window_start, end: o.window_end }, today)} · starts ${relativeDay(o.window_start, today).toLowerCase()} · effort ${o.effort}/5`}
            />
          ))}
        </Section>
      ) : null}

      <Section title={`Open ${which}`} count={view.options.length}>
        {view.options.length ? (
          view.options.map((o) => <PlanRow key={o.id} item={o} date={date} />)
        ) : (
          <Empty title="Nothing scheduled" body="Add tasks in the Tasks tab." />
        )}
      </Section>

      {view.carryOver.length ? (
        <Section title="Still open from before" count={view.carryOver.length}>
          {view.carryOver.map((o) => (
            <PlanRow key={o.id} item={o} date={date} />
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}

function PlanRow({ item, date }: { item: Item; date: string }) {
  const p = usePalette();
  const { me, memberById, plan, unplan, today } = useHousehold();
  const owner = memberById(item.planned_by);
  const mine = !!me && item.planned_by === me.user_id && (item.planned_for === null || item.planned_for === date);
  const takenByOther = !!item.planned_by && item.planned_by !== me?.user_id;

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: mine }}
      onPress={() => (mine ? unplan(item) : plan(item, date))}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: mine ? p.accentSoft : p.surface, borderColor: mine ? p.accent : p.border },
        pressed && { opacity: 0.85 },
      ]}>
      <View style={[styles.box, { borderColor: mine ? p.accent : p.textFaint }, mine && { backgroundColor: p.accent }]}>
        {mine ? <Icon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} color={p.onAccent} /> : null}
      </View>
      <View style={styles.body}>
        <Text variant="label" numberOfLines={2}>
          {item.task.title}
        </Text>
        <View style={styles.meta}>
          <Text variant="caption" color={p.textMuted}>
            {windowLabel({ start: item.window_start, end: item.window_end }, today)}
            {takenByOther && owner ? ` · ${owner.display_name}${item.planned_for ? ` ${relativeDay(item.planned_for, today).toLowerCase()}` : ''}` : ''}
          </Text>
          <EffortPips value={item.effort} size={5} />
        </View>
      </View>
      {takenByOther ? <Avatar member={owner} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  load: { flexDirection: 'row', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.lg },
  loadCell: { flex: 1, gap: 4 },
  loadName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
});
