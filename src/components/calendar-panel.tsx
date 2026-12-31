import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EventCard } from '@/components/event-card';
import { gridRange, MonthGrid, MonthNav, monthTitle } from '@/components/month-grid';
import { TaskRow } from '@/components/task-row';
import { Avatar, OwnerTag, Section, Text } from '@/components/ui';
import { CalendarTask, calendarTasks } from '@/lib/calendar-tasks';
import { formatShort, ISODate, relativeDay, relativeDayInline, startOfMonth, WEEKDAY_LONG, weekday } from '@/lib/dates';
import { eventsOn, formatTime, upcomingEvents } from '@/lib/events';
import { describeRule } from '@/lib/recurrence';
import type { CalendarEvent } from '@/lib/types';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

/** Month grid of events and tasks, the picked day, and what's coming up. */
export function CalendarPanel({ selected, onSelect }: { selected: ISODate; onSelect: (day: ISODate) => void }) {
  const p = usePalette();
  const { events, tasks, items, members, me, today } = useHousehold();
  const [month, setMonth] = useState(startOfMonth(selected));

  const range = gridRange(month);
  const inGrid = useMemo(() => calendarTasks(tasks, items, range.from, range.to, today), [tasks, items, range.from, range.to, today]);
  // the picked day can be in another month than the one showing
  const dayTasks = useMemo(() => calendarTasks(tasks, items, selected, selected, today), [tasks, items, selected, today]);
  const dayEvents = eventsOn(events, selected);
  const upcoming = useMemo(() => upcomingEvents(events, today).slice(0, 5), [events, today]);

  const dots = useMemo(() => {
    const map = new Map<ISODate, string[]>();
    const add = (day: ISODate, color: string) => map.set(day, [...(map.get(day) ?? []), color]);
    for (const e of events) add(e.event_date, p.accent);
    for (const t of inGrid) add(t.date, members.find((m) => m.user_id === t.owner)?.color ?? p.skip);
    return map;
  }, [events, inGrid, members, p]);

  const dayTitle = relativeDay(selected, today);
  const legend = [
    ...members.map((m) => ({ label: m.user_id === me?.user_id ? 'You' : m.display_name, color: m.color })),
    { label: 'Nobody yet', color: p.skip },
    { label: 'Event', color: p.accent },
  ];

  return (
    <>
      <Section
        title={monthTitle(month)}
        action={
          <MonthNav
            month={month}
            onChange={setMonth}
            onToday={() => {
              setMonth(startOfMonth(today));
              onSelect(today);
            }}
          />
        }>
        <View style={[styles.grid, { backgroundColor: p.surface, borderColor: p.border }]}>
          <MonthGrid month={month} today={today} selected={selected} dots={(d) => dots.get(d) ?? []} onSelect={onSelect} />
          <View style={styles.legend}>
            {legend.map((l) => (
              <View key={l.label} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: l.color }]} />
                <Text variant="caption" color={p.textMuted}>
                  {l.label}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </Section>

      <Section title={`${dayTitle}${dayTitle === formatShort(selected) ? '' : ` · ${WEEKDAY_LONG[weekday(selected)]}`}`}>
        {dayEvents.map((e) => (
          <EventCard key={e.id} event={e} showDate={false} />
        ))}
        {dayTasks.map((t) => (t.item ? <TaskRow key={t.key} item={t.item} /> : <UpcomingTask key={t.key} entry={t} />))}
        {!dayEvents.length && !dayTasks.length ? (
          <Text variant="caption" color={p.textMuted}>
            Nothing on. Daily chores are left off the calendar so it stays readable.
          </Text>
        ) : null}
      </Section>

      <Section title="Coming up" count={upcoming.length}>
        {upcoming.length ? (
          <View style={[styles.upcoming, { backgroundColor: p.surface, borderColor: p.border }]}>
            {upcoming.map((e, i) => (
              <UpcomingRow key={e.id} event={e} today={today} last={i === upcoming.length - 1} />
            ))}
          </View>
        ) : (
          <Text variant="caption" color={p.textMuted}>
            No events yet. Add birthdays, appointments and trips with the calendar button below.
          </Text>
        )}
      </Section>
    </>
  );
}

/** A task that's still to come, so it can be opened but not ticked off. */
function UpcomingTask({ entry }: { entry: CalendarTask }) {
  const p = usePalette();
  const { me, memberById, eventById, today } = useHousehold();
  const { task } = entry;
  const event = eventById(task.event_id);
  const owner = memberById(entry.owner);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        event
          ? router.push({ pathname: '/event/[id]', params: { id: event.id } })
          : router.push({ pathname: '/task/[id]', params: { id: task.id } })
      }
      style={({ pressed }) => [styles.task, { backgroundColor: p.surface, borderColor: p.border }, pressed && { opacity: 0.8 }]}>
      <View style={styles.taskBody}>
        <Text variant="label" numberOfLines={2}>
          {task.title}
        </Text>
        <Text variant="caption" color={p.textMuted}>
          {event ? `For ${event.title}` : task.frequency === 'once' ? `Due ${relativeDayInline(entry.window.end, today)}` : describeRule(task)}
        </Text>
      </View>
      {owner ? (
        <OwnerTag member={owner} label={owner.user_id === me?.user_id ? 'You' : owner.display_name} />
      ) : (
        <Text variant="caption" color={p.textMuted}>
          Nobody yet
        </Text>
      )}
    </Pressable>
  );
}

/** One line per upcoming date: when, what, who. */
function UpcomingRow({ event, today, last }: { event: CalendarEvent; today: ISODate; last: boolean }) {
  const p = usePalette();
  const { members } = useHousehold();
  const people = event.assignees.length ? members.filter((m) => event.assignees.includes(m.user_id)) : [];
  const time = formatTime(event.event_time);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}
      style={({ pressed }) => [
        styles.upcomingRow,
        !last && { borderBottomColor: p.border, borderBottomWidth: StyleSheet.hairlineWidth },
        pressed && { opacity: 0.7 },
      ]}>
      <Text variant="caption" color={p.textMuted} style={styles.upcomingWhen}>
        {relativeDay(event.event_date, today)}
        {time ? ` · ${time}` : ''}
      </Text>
      <Text variant="caption" numberOfLines={1} style={styles.upcomingTitle}>
        {event.title}
      </Text>
      <View style={styles.upcomingPeople}>
        {people.map((m) => (
          <Avatar key={m.user_id} member={m} size={16} />
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  upcoming: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.md },
  upcomingRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8 },
  upcomingWhen: { width: 110 },
  upcomingTitle: { flex: 1, fontWeight: '600' },
  upcomingPeople: { flexDirection: 'row', gap: -4 },
  grid: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.sm, gap: space.xs },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.md, rowGap: 2, paddingBottom: space.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  task: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  taskBody: { flex: 1, gap: 3 },
});
