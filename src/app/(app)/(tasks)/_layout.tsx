import { router, Stack } from 'expo-router';
import { View } from 'react-native';

import { Fab } from '@/components/ui';
import { usePalette } from '@/theme';

/**
 * The Tasks section: one home page (today + Plan and Log summary cards),
 * with Plan, Log and All tasks opening as pages on top of it.
 */
export default function TasksLayout() {
  const p = usePalette();
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }} />
      <Fab label="New task" onPress={() => router.push({ pathname: '/task/[id]', params: { id: 'new' } })} />
    </View>
  );
}
