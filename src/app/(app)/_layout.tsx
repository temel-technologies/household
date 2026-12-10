import { Slot, usePathname } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInLeft, SlideOutLeft } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sectionForPath, Sidebar } from '@/components/sidebar';
import { InShell, Text } from '@/components/ui';
import { useReminderSync } from '@/lib/use-reminder-sync';
import { space, usePalette } from '@/theme';

/** Wide enough to keep the sidebar open next to the content. */
const WIDE = 820;

/** App shell: left sidebar with the household's modules; a slide-in drawer on phones. */
export default function AppLayout() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  useReminderSync();

  const wide = width >= WIDE;

  if (wide) {
    return (
      <View style={[styles.row, { backgroundColor: p.bg, paddingTop: insets.top }]}>
        <Sidebar />
        <View style={styles.main}>
          <InShell.Provider value>
            <Slot />
          </InShell.Provider>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: p.bg, paddingTop: insets.top }]}>
      <View style={[styles.topBar, { borderBottomColor: p.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open menu"
          hitSlop={10}
          onPress={() => setDrawerOpen(true)}
          style={styles.menuButton}>
          <SymbolView name={{ ios: 'line.3.horizontal', android: 'menu', web: 'menu' }} size={22} tintColor={p.text} />
        </Pressable>
        <Text variant="label">{sectionForPath(pathname)?.label ?? 'Household'}</Text>
      </View>

      <View style={styles.main}>
        <InShell.Provider value>
          <Slot />
        </InShell.Provider>
      </View>

      {drawerOpen ? (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
            <Pressable
              accessibilityLabel="Close menu"
              onPress={() => setDrawerOpen(false)}
              style={[StyleSheet.absoluteFill, styles.backdrop]}
            />
          </Animated.View>
          <Animated.View
            entering={SlideInLeft.duration(200)}
            exiting={SlideOutLeft.duration(160)}
            style={[styles.drawer, { paddingTop: insets.top }]}>
            <Sidebar onNavigate={() => setDrawerOpen(false)} />
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    height: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  menuButton: { padding: 4 },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.45)' },
  drawer: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
