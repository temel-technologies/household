import { router, Stack } from 'expo-router';
import { View } from 'react-native';

import { FabMenu } from '@/components/ui';
import { toISODate } from '@/lib/dates';
import { usePalette } from '@/theme';

/**
 * The home section: one page (today's tasks, Plan and Log cards, the calendar),
 * with Plan, Log and All tasks opening as pages on top of it.
 */
export default function TasksLayout() {
  const p = usePalette();
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
      <FabMenu
        label="Add"
        actions={[
          {
            label: 'New task',
            icon: { ios: 'checklist', android: 'checklist', web: 'checklist' },
            onPress: () => router.push({ pathname: '/task/[id]', params: { id: 'new' } }),
          },
          {
            label: 'New event',
            icon: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
            onPress: () => router.push({ pathname: '/event/[id]', params: { id: 'new', date: toISODate() } }),
          },
        ]}
      />
    </View>
  );
}
