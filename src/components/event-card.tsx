import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Text } from '@/components/ui';
import { formatShort, relativeDay, relativeDayInline } from '@/lib/dates';
import { assigneeLabel, formatTime } from '@/lib/events';
import type { CalendarEvent } from '@/lib/types';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

/** Lead-up tasks of an event with whether each is finished. */
export function usePrep(eventId: string) {
  const { tasks, items } = useHousehold();
  return tasks
    .filter((t) => t.event_id === eventId)
    .map((task) => {
      const occ = items.find((o) => o.task_id === task.id);
      return { task, done: occ?.status === 'done', occ };
    })
    .sort((a, b) => (b.task.event_offset_days ?? 0) - (a.task.event_offset_days ?? 0));
}

export function EventCard({ event, showDate = true }: { event: CalendarEvent; showDate?: boolean }) {
  const p = usePalette();
  const { members, me, today } = useHousehold();
  const prep = usePrep(event.id);
  const doneCount = prep.filter((x) => x.done).length;
  const next = prep.find((x) => !x.done);
  const people = event.assignees.length ? members.filter((m) => event.assignees.includes(m.user_id)) : members;
  const past = event.event_date < today;
  const time = formatTime(event.event_time);

  const when = [
    showDate ? `${relativeDay(event.event_date, today)}${relativeDay(event.event_date, today) === formatShort(event.event_date) ? '' : ` · ${formatShort(event.event_date)}`}` : null,
    time,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: p.surface, borderColor: p.border, opacity: past ? 0.6 : 1 },
        pressed && { opacity: 0.85 },
      ]}>
      <View style={[styles.stripe, { backgroundColor: people.length === 1 ? people[0].color : p.accent }]} />
      <View style={styles.body}>
        <Text variant="label" numberOfLines={2}>
          {event.title}
        </Text>
        <Text variant="caption" color={p.textMuted}>
          {[when || 'All day', assigneeLabel(event.assignees, members, me?.user_id)].join(' · ')}
        </Text>
        {prep.length ? (
          <Text variant="caption" color={doneCount === prep.length ? p.done : p.textMuted}>
            {doneCount === prep.length
              ? `Lead-up done (${prep.length}/${prep.length})`
              : `Lead-up ${doneCount}/${prep.length}${next ? ` · next: ${next.task.title}${next.task.due_date ? ` by ${relativeDayInline(next.task.due_date, today)}` : ''}` : ''}`}
          </Text>
        ) : null}
      </View>
      <View style={styles.avatars}>
        {people.map((m) => (
          <Avatar key={m.user_id} member={m} size={22} />
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingRight: space.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  stripe: { width: 4, alignSelf: 'stretch' },
  body: { flex: 1, gap: 3 },
  avatars: { flexDirection: 'row', gap: -6 },
});
