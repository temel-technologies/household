import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { calendarTasks } from '@/lib/calendar-tasks';
import { addDays, formatShort, ISODate, WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

/** Yesterday to five days out; a dot means something's on. Tap a day to open it in the calendar. */
export function WeekStrip({ onSelect }: { onSelect: (day: ISODate) => void }) {
  const p = usePalette();
  const { tasks, items, events, today } = useHousehold();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 1));
  const busy = useMemo(
    () =>
      new Set([
        ...calendarTasks(tasks, items, addDays(today, -1), addDays(today, 5), today).map((t) => t.date),
        ...events.map((e) => e.event_date),
      ]),
    [tasks, items, events, today],
  );
  return (
    <View style={[styles.strip, { backgroundColor: p.surface, borderColor: p.border }]}>
      {days.map((d) => (
        <Pressable
          key={d}
          accessibilityRole="button"
          accessibilityLabel={`${formatShort(d)}${busy.has(d) ? ', something on' : ''}. Open in calendar`}
          onPress={() => onSelect(d)}
          style={({ pressed }) => [styles.day, pressed && { opacity: 0.6 }]}>
          <Text variant="caption" color={p.textMuted} style={styles.name}>
            {WEEKDAY_SHORT[weekday(d)]}
          </Text>
          <View style={[styles.circle, d === today && { backgroundColor: p.accent }]}>
            <Text variant="label" color={d === today ? p.onAccent : p.text}>
              {Number(d.slice(8, 10))}
            </Text>
          </View>
          <View style={[styles.dot, busy.has(d) && { backgroundColor: p.accent }]} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingVertical: space.md, paddingHorizontal: space.sm },
  day: { flex: 1, alignItems: 'center', gap: 4 },
  name: { fontSize: 12 },
  circle: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
