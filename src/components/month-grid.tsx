import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Icon, Text } from '@/components/ui';
import { addDays, addMonths, formatShort, ISODate, startOfWeek } from '@/lib/dates';
import { space, usePalette } from '@/theme';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_HEAD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export const monthTitle = (month: ISODate) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** First and last day the grid shows for a month, including the neighbours' days that fill its weeks. */
export function gridRange(month: ISODate): { from: ISODate; to: ISODate } {
  const from = startOfWeek(month);
  return { from, to: addDays(startOfWeek(addDays(addMonths(month, 1), -1)), 6) };
}

/** ‹ Today › */
export function MonthNav({ month, onChange, onToday }: { month: ISODate; onChange: (month: ISODate) => void; onToday: () => void }) {
  return (
    <View style={styles.nav}>
      <NavButton label="Previous month" icon="left" onPress={() => onChange(addMonths(month, -1))} />
      <Button small kind="secondary" title="Today" onPress={onToday} />
      <NavButton label="Next month" icon="right" onPress={() => onChange(addMonths(month, 1))} />
    </View>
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

/** The days of a month, each with up to three coloured dots. */
export function MonthGrid({
  month,
  today,
  selected,
  min,
  dots,
  onSelect,
}: {
  month: ISODate;
  today: ISODate;
  selected: ISODate | null;
  /** earlier days can't be picked */
  min?: ISODate;
  /** colours of what's on that day */
  dots?: (day: ISODate) => string[];
  onSelect: (day: ISODate) => void;
}) {
  const p = usePalette();
  const { from, to } = gridRange(month);
  const weeks: ISODate[][] = [];
  for (let monday = from; monday <= to; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));
  }

  return (
    <View style={styles.grid}>
      <View style={styles.week}>
        {WEEKDAY_HEAD.map((d, i) => (
          <Text key={i} variant="caption" color={p.textMuted} style={styles.head}>
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((d) => {
            const inMonth = d.slice(0, 7) === month.slice(0, 7);
            const isToday = d === today;
            const isSelected = d === selected;
            const off = !!min && d < min;
            const marks = dots?.(d) ?? [];
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityLabel={`${formatShort(d)}${marks.length ? `, ${marks.length} thing${marks.length === 1 ? '' : 's'}` : ''}`}
                accessibilityState={{ selected: isSelected, disabled: off }}
                disabled={off}
                onPress={() => onSelect(d)}
                style={[styles.cell, !dots && styles.cellCompact, off && { opacity: 0.35 }]}>
                <View
                  style={[
                    styles.day,
                    isToday && { borderColor: p.accent },
                    isSelected && { backgroundColor: p.accent, borderColor: p.accent },
                  ]}>
                  <Text
                    variant="caption"
                    color={isSelected ? p.onAccent : inMonth ? p.text : p.textFaint}
                    style={{ fontWeight: isToday || isSelected ? '700' : '500' }}>
                    {Number(d.slice(8, 10))}
                  </Text>
                </View>
                {dots ? (
                  <View style={styles.dots}>
                    {marks.slice(0, 3).map((color, i) => (
                      <View key={i} style={[styles.dot, { backgroundColor: color }]} />
                    ))}
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  navButton: { width: 32, height: 32, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { gap: 2 },
  week: { flexDirection: 'row' },
  head: { flex: 1, textAlign: 'center', paddingVertical: space.xs, fontWeight: '600' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 48 },
  cellCompact: { minHeight: 40 },
  day: {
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
