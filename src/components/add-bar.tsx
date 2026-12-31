import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddSheet } from '@/components/add-sheet';
import { Icon, Text } from '@/components/ui';
import { ISODate, relativeDayInline } from '@/lib/dates';
import { useHousehold } from '@/providers/household';
import { MAX_WIDTH, space, usePalette } from '@/theme';

/** Always at the bottom of the tasks pages. With a `day` picked on the calendar, new things land on it. */
export function AddBar({ day }: { day: ISODate | null }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { today } = useHousehold();
  const [open, setOpen] = useState(false);
  const label = day ? `Add for ${relativeDayInline(day, today)}…` : 'What needs doing?';

  return (
    <View style={[styles.bar, { backgroundColor: p.bg, borderTopColor: p.border, paddingBottom: insets.bottom + space.md }]}>
      <View style={styles.inner}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={day ? label : 'Add a task'}
          onPress={() => setOpen(true)}
          style={({ pressed }) => [styles.field, { backgroundColor: p.surface, borderColor: p.accent }, pressed && { opacity: 0.8 }]}>
          <View style={[styles.plus, { backgroundColor: p.accent }]}>
            <Icon name={{ ios: 'plus', android: 'add', web: 'add' }} size={20} color={p.onAccent} />
          </View>
          <Text color={p.textMuted}>{label}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New event"
          onPress={() => router.push({ pathname: '/event/[id]', params: { id: 'new', date: day ?? today } })}
          style={({ pressed }) => [styles.event, { backgroundColor: p.surface, borderColor: p.border }, pressed && { opacity: 0.8 }]}>
          <Icon name={{ ios: 'calendar.badge.plus', android: 'edit_calendar', web: 'edit_calendar' }} size={22} color={p.accent} />
        </Pressable>
      </View>
      <AddSheet open={open} day={day} onClose={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md, paddingHorizontal: space.lg, alignItems: 'center' },
  inner: { width: '100%', maxWidth: MAX_WIDTH - 2 * space.lg, flexDirection: 'row', gap: space.sm },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, borderRadius: 26, borderWidth: 1, paddingLeft: 7, paddingRight: space.lg },
  plus: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  event: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
