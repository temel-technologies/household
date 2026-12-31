import { Stack, useGlobalSearchParams, usePathname } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AddBar } from '@/components/add-bar';
import { pickedDay } from '@/lib/dates';
import { useHousehold } from '@/providers/household';
import { usePalette } from '@/theme';

/**
 * The home section: one page (list or calendar), with Plan, Log and All tasks opening
 * as pages on top of it, and the add bar under all of them.
 */
export default function TasksLayout() {
  const p = usePalette();
  const { today } = useHousehold();
  const path = usePathname();
  const { view, day } = useGlobalSearchParams<{ view?: string; day?: string }>();
  return (
    <View style={styles.flex}>
      <View style={styles.flex}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
      </View>
      <AddBar day={path === '/' && view === 'calendar' ? pickedDay(day, today) : null} />
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
