import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EventCard } from '@/components/event-card';
import { Avatar, Button, Icon, Section, Text } from '@/components/ui';
import {
  addDays,
  addMonths,
  formatShort,
  ISODate,
  relativeDay,
  startOfMonth,
  startOfWeek,
  WEEKDAY_LONG,
  weekday,
} from '@/lib/dates';
import { eventsOn, formatTime, upcomingEvents } from '@/lib/events';
import type { CalendarEvent } from '@/lib/types';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_HEAD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Month grid, the picked day's events and what's coming up; lives on the home page. */
export function CalendarPanel() {
  const p = usePalette();
  const { events, today } = useHousehold();
  const [month, setMonth] = useState(startOfMonth(today));
  const [selected, setSelected] = useState<ISODate>(today);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of events) map.set(e.event_date, [...(map.get(e.event_date) ?? []), e]);
    return map;
  }, [events]);

  const upcoming = useMemo(() => upcomingEvents(events, today).slice(0, 5), [events, today]);
  const dayEvents = eventsOn(events, selected);
  const [y, m] = month.split('-').map(Number);
  const dayTitle = relativeDay(selected, today);

  const goToday = () => {
    setMonth(startOfMonth(today));
    setSelected(today);
  };

  return (
    <>
      <Section
        title={`${MONTHS[m - 1]} ${y}`}
        action={
          <View style={styles.monthNav}>
            <NavButton label="Previous month" icon="left" onPress={() => setMonth(addMonths(month, -1))} />
            <Button small kind="secondary" title="Today" onPress={goToday} />
            <NavButton label="Next month" icon="right" onPress={() => setMonth(addMonths(month, 1))} />
          </View>
        }>
        <MonthGrid month={month} today={today} selected={selected} byDate={byDate} onSelect={setSelected} />
      </Section>

      <Section
        title={`${dayTitle}${dayTitle === formatShort(selected) ? '' : ` · ${WEEKDAY_LONG[weekday(selected)]}`}`}
        action={
          <Button
            small
            kind="ghost"
            title="+ Add on this day"
            onPress={() => router.push({ pathname: '/event/[id]', params: { id: 'new', date: selected } })}
          />
        }>
        {dayEvents.length ? (
          dayEvents.map((e) => <EventCard key={e.id} event={e} showDate={false} />)
        ) : (
          <Text variant="caption" color={p.textMuted}>
            Nothing on.
          </Text>
        )}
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
            No dates yet. Add birthdays, appointments and trips with the + button.
          </Text>
        )}
      </Section>
    </>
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

function NavButton({ label, icon, onPress }: { label: string; icon: 'left' | 'right'; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.navButton, { borderColor: p.border, backgroundColor: p.surface }, pressed && { opacity: 0.7 }]}>
      <Icon
        name={
          icon === 'left'
            ? { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }
            : { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }
        }
        size={18}
      />
    </Pressable>
  );
}

function MonthGrid({
  month,
  today,
  selected,
  byDate,
  onSelect,
}: {
  month: ISODate;
  today: ISODate;
  selected: ISODate;
  byDate: Map<string, CalendarEvent[]>;
  onSelect: (d: ISODate) => void;
}) {
  const p = usePalette();
  const { members } = useHousehold();
  const first = startOfWeek(month);
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(first, w * 7 + d)));
  // drop a trailing week that's entirely next month
  const visible = weeks.filter((week, i) => i < 5 || week[0].slice(0, 7) === month.slice(0, 7));

  const dotColor = (e: CalendarEvent) => {
    const people = e.assignees.length ? e.assignees : members.map((m) => m.user_id);
    return people.length === 1 ? (members.find((m) => m.user_id === people[0])?.color ?? p.accent) : p.accent;
  };

  return (
    <View style={[styles.grid, { backgroundColor: p.surface, borderColor: p.border }]}>
      <View style={styles.week}>
        {WEEKDAY_HEAD.map((d, i) => (
          <Text key={i} variant="caption" color={p.textFaint} style={styles.head}>
            {d}
          </Text>
        ))}
      </View>
      {visible.map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((d) => {
            const inMonth = d.slice(0, 7) === month.slice(0, 7);
            const isToday = d === today;
            const isSelected = d === selected;
            const dayEvents = byDate.get(d) ?? [];
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={`${formatShort(d)}${dayEvents.length ? `, ${dayEvents.length} event${dayEvents.length === 1 ? '' : 's'}` : ''}`}
                accessibilityState={{ selected: isSelected }}
                onPress={() => onSelect(d)}
                style={styles.cell}>
                <View
                  style={[
                    styles.dayCircle,
                    isToday && { borderColor: p.accent, borderWidth: 1.5 },
                    isSelected && { backgroundColor: p.accent, borderColor: p.accent },
                  ]}>
                  <Text
                    variant="caption"
                    color={isSelected ? p.onAccent : inMonth ? p.text : p.textFaint}
                    style={{ fontWeight: isToday || isSelected ? '700' : '500' }}>
                    {Number(d.slice(8, 10))}
                  </Text>
                </View>
                <View style={styles.dots}>
                  {dayEvents.slice(0, 3).map((e) => (
                    <View key={e.id} style={[styles.dot, { backgroundColor: dotColor(e) }]} />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  upcoming: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.md },
  upcomingRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8 },
  upcomingWhen: { width: 110 },
  upcomingTitle: { flex: 1, fontWeight: '600' },
  upcomingPeople: { flexDirection: 'row', gap: -4 },
  monthNav: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  navButton: { width: 32, height: 32, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.sm, gap: 2 },
  week: { flexDirection: 'row' },
  head: { flex: 1, textAlign: 'center', paddingVertical: space.xs, fontWeight: '600' },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 4, gap: 3, minHeight: 48 },
  dayCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  dots: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
