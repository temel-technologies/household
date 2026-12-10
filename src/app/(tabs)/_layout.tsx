import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { useReminderSync } from '@/lib/use-reminder-sync';
import { fonts, usePalette } from '@/theme';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

const tab = (title: string, name: SymbolName) => ({
  title,
  tabBarIcon: ({ color }: { color: ColorValue }) => <SymbolView name={name} size={22} tintColor={color} />,
});

export default function TabsLayout() {
  const p = usePalette();
  useReminderSync();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.accent,
        tabBarInactiveTintColor: p.textFaint,
        tabBarStyle: { backgroundColor: p.surface, borderTopColor: p.border },
        tabBarLabelStyle: { fontFamily: fonts.body, fontWeight: '600' },
        sceneStyle: { backgroundColor: p.bg },
      }}>
      <Tabs.Screen name="index" options={tab('Today', { ios: 'checklist', android: 'checklist', web: 'checklist' })} />
      <Tabs.Screen name="plan" options={tab('Plan', { ios: 'moon.stars', android: 'bedtime', web: 'bedtime' })} />
      <Tabs.Screen name="tasks" options={tab('Tasks', { ios: 'square.stack', android: 'stacks', web: 'stacks' })} />
      <Tabs.Screen name="log" options={tab('Log', { ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' })} />
      <Tabs.Screen name="settings" options={tab('Settings', { ios: 'gearshape', android: 'settings', web: 'settings' })} />
    </Tabs>
  );
}
