import { router, usePathname } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Text } from '@/components/ui';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

type Section = {
  key: string;
  label: string;
  icon: SymbolName;
  /** Where the section lives; placeholders have none. */
  href?: '/' | '/finances' | '/food' | '/receipts' | '/settings';
  /** Paths that belong to this section, for highlighting. */
  paths?: string[];
  /** Any path under this prefix also belongs to the section. */
  prefix?: string;
};

/** Modules of the household app. Entries without an href are placeholders. */
export const SECTIONS: Section[] = [
  {
    key: 'home',
    label: 'Home',
    icon: { ios: 'house', android: 'home', web: 'home' },
    href: '/',
    paths: ['/', '/plan', '/tasks', '/log', '/calendar'],
  },
  {
    key: 'finances',
    label: 'Finances',
    icon: { ios: 'creditcard', android: 'account_balance_wallet', web: 'account_balance_wallet' },
    href: '/finances',
    paths: ['/finances'],
    prefix: '/finances',
  },
  {
    key: 'food',
    label: 'Food',
    icon: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
    href: '/food',
    paths: ['/food'],
    prefix: '/food',
  },
  {
    key: 'receipts',
    label: 'Receipts',
    icon: { ios: 'doc.text', android: 'receipt_long', web: 'receipt_long' },
    href: '/receipts',
    paths: ['/receipts'],
    prefix: '/receipts',
  },
];

const SETTINGS: Section = {
  key: 'settings',
  label: 'Settings',
  icon: { ios: 'gearshape', android: 'settings', web: 'settings' },
  href: '/settings',
  paths: ['/settings'],
};

function inSection(s: Section, pathname: string): boolean {
  return !!s.paths?.includes(pathname) || (!!s.prefix && pathname.startsWith(s.prefix));
}

export function sectionForPath(pathname: string): Section | undefined {
  return [...SECTIONS, SETTINGS].find((s) => inSection(s, pathname));
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const p = usePalette();
  const pathname = usePathname();
  const { household, me } = useHousehold();

  return (
    <View style={[styles.sidebar, { backgroundColor: p.surface, borderRightColor: p.border }]}>
      <View style={styles.brand}>
        <Text variant="heading" color={p.accent}>
          Household
        </Text>
        <Text variant="label" numberOfLines={1}>
          {household?.name}
        </Text>
      </View>

      <View style={styles.nav}>
        {SECTIONS.map((s) => (
          <NavItem key={s.key} section={s} active={inSection(s, pathname)} onNavigate={onNavigate} />
        ))}
      </View>

      <View style={styles.bottom}>
        <NavItem section={SETTINGS} active={pathname === '/settings'} onNavigate={onNavigate} />
        {me ? (
          <View style={styles.me}>
            <Avatar member={me} size={26} />
            <Text variant="caption" color={p.textMuted} numberOfLines={1}>
              {me.display_name}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function NavItem({ section, active, onNavigate }: { section: Section; active: boolean; onNavigate?: () => void }) {
  const p = usePalette();
  const placeholder = !section.href;
  const color = active ? p.accent : placeholder ? p.textFaint : p.text;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityState={{ selected: active, disabled: placeholder }}
      accessibilityLabel={placeholder ? `${section.label}, coming soon` : section.label}
      disabled={placeholder}
      onPress={() => {
        if (!section.href) return;
        router.navigate(section.href);
        onNavigate?.();
      }}
      style={({ pressed, hovered }) => [
        styles.item,
        active && { backgroundColor: p.accentSoft },
        !active && !placeholder && (pressed || hovered) && { backgroundColor: p.surfaceAlt },
      ]}>
      <SymbolView name={section.icon} size={20} tintColor={color} />
      <Text variant="label" color={color} style={styles.itemLabel}>
        {section.label}
      </Text>
      {placeholder ? (
        <View style={[styles.soon, { borderColor: p.border }]}>
          <Text variant="caption" color={p.textFaint} style={{ fontSize: 11 }}>
            Soon
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export const SIDEBAR_WIDTH = 240;

const styles = StyleSheet.create({
  sidebar: {
    width: SIDEBAR_WIDTH,
    height: '100%',
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space.md,
    paddingVertical: space.xl,
    gap: space.xl,
  },
  brand: { paddingHorizontal: space.sm, gap: 2 },
  nav: { gap: 2 },
  bottom: { marginTop: 'auto', gap: space.md },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.sm,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  itemLabel: { flex: 1 },
  soon: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 1 },
  me: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm },
});
