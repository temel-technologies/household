import { router } from 'expo-router';
import { TabList, TabListProps, TabSlot, TabTrigger, TabTriggerSlotProps, Tabs } from 'expo-router/ui';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui';
import { MAX_WIDTH, radius, space, usePalette } from '@/theme';

/** The Tasks section: one sidebar entry, with Today / Plan / Tasks / Log along the top. */
export default function TasksLayout() {
  return (
    <Tabs style={styles.flex}>
      <TabList asChild>
        <SubNav>
          <TabTrigger name="today" href="/" asChild>
            <SubNavButton>Today</SubNavButton>
          </TabTrigger>
          <TabTrigger name="plan" href="/plan" asChild>
            <SubNavButton>Plan</SubNavButton>
          </TabTrigger>
          <TabTrigger name="tasks" href="/tasks" asChild>
            <SubNavButton>All tasks</SubNavButton>
          </TabTrigger>
          <TabTrigger name="log" href="/log" asChild>
            <SubNavButton>Log</SubNavButton>
          </TabTrigger>
        </SubNav>
      </TabList>
      <TabSlot style={styles.flex} />
      <NewTaskButton />
    </Tabs>
  );
}

/** Floating + so a task can be added from any Tasks screen. */
function NewTaskButton() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="New task"
      onPress={() => router.push({ pathname: '/task/[id]', params: { id: 'new' } })}
      style={({ pressed, hovered }) => [
        styles.fab,
        { backgroundColor: p.accent, bottom: insets.bottom + space.xl },
        (pressed || hovered) && { transform: [{ scale: pressed ? 0.94 : 1.04 }] },
      ]}>
      <SymbolView name={{ ios: 'plus', android: 'add', web: 'add' }} size={26} tintColor={p.onAccent} />
    </Pressable>
  );
}

function SubNav(props: TabListProps) {
  const p = usePalette();
  return (
    <View {...props} style={[styles.bar, { borderBottomColor: p.border }]}>
      <View style={[styles.inner, { backgroundColor: p.surfaceAlt }]}>{props.children}</View>
    </View>
  );
}

type SubNavButtonProps = Omit<TabTriggerSlotProps, 'ref'> & Pick<ComponentProps<typeof Pressable>, 'ref'>;

function SubNavButton({ children, isFocused, ...props }: SubNavButtonProps) {
  const p = usePalette();
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      style={[styles.tab, isFocused && { backgroundColor: p.surface, borderColor: p.border }]}>
      <Text variant="caption" color={isFocused ? p.text : p.textMuted} style={styles.tabText}>
        {children}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: {
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inner: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: MAX_WIDTH,
    borderRadius: radius.md,
    padding: 3,
    gap: 3,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  tabText: { fontWeight: '600' },
  fab: {
    position: 'absolute',
    right: space.xl,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
