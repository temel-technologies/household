import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui';
import { monthsWithData } from '@/lib/finance/analysis';
import { useFinance } from '@/providers/finance';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

/** The month a finance page shows (latest with data by default) and its neighbours. */
export function useFinanceMonth() {
  const { today } = useHousehold();
  const { transactions } = useFinance();
  const months = monthsWithData(transactions);
  const [pick, setMonth] = useState<string | null>(null);
  const month = pick ?? months[0] ?? today.slice(0, 7);
  const idx = months.indexOf(month);
  const older = idx >= 0 ? months[idx + 1] : months[0];
  const newer = idx > 0 ? months[idx - 1] : undefined;
  return { month, older, newer, setMonth };
}

/** ‹ › buttons that step between months with data. */
export function MonthNav({ older, newer, setMonth }: { older?: string; newer?: string; setMonth: (month: string) => void }) {
  return (
    <View style={styles.nav}>
      <NavButton label="Older month" dir="left" disabled={!older} onPress={() => older && setMonth(older)} />
      <NavButton label="Newer month" dir="right" disabled={!newer} onPress={() => newer && setMonth(newer)} />
    </View>
  );
}

function NavButton({ label, dir, disabled, onPress }: { label: string; dir: 'left' | 'right'; disabled?: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, { borderColor: p.border, backgroundColor: p.surface, opacity: disabled ? 0.35 : 1 }]}>
      <Icon
        name={
          dir === 'left'
            ? { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }
            : { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }
        }
        size={18}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', gap: space.xs },
  button: { width: 32, height: 32, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
