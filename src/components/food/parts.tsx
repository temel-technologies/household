import { Image } from 'expo-image';
import { ReactNode, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, SymbolName, Text } from '@/components/ui';
import { diffDays, ISODate, relativeDay } from '@/lib/dates';
import type { Food, Idea, Lot } from '@/lib/food/types';
import { formatAmount } from '@/lib/food/plan';
import { radius, space, usePalette } from '@/theme';

/** A dinner's picture, or a plain tile when there isn't one or it won't load. */
export function DinnerImage({ uri, height, width, rounded }: { uri: string | null; height: number; width?: number; rounded?: boolean }) {
  const p = usePalette();
  const [failed, setFailed] = useState<string | null>(null);
  const box = { height, width: width ?? ('100%' as const), borderRadius: rounded ? radius.md : 0, backgroundColor: p.surfaceAlt };
  if (uri && uri !== failed) return <Image source={{ uri }} style={box} contentFit="cover" transition={150} accessibilityIgnoresInvertColors onError={() => setFailed(uri)} />;
  return (
    <View style={[box, styles.center]}>
      <Icon name={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }} size={Math.min(32, height / 2.4)} color={p.textFaint} />
    </View>
  );
}

export const ideaFacts = (i: Pick<Idea, 'calories' | 'minutes'>) =>
  [i.calories ? `${i.calories} cal` : null, i.minutes ? `${i.minutes} min` : null].filter(Boolean).join(' · ');

/** "by Friday", amber when it's close, red once it's past. */
export function DatePill({ date, today }: { date: ISODate; today: ISODate }) {
  const p = usePalette();
  const days = diffDays(today, date);
  const [bg, fg] = days < 0 ? [p.warnSoft, p.danger] : days <= 2 ? [p.warnSoft, p.warn] : [p.surfaceAlt, p.textMuted];
  const label = days < 0 ? 'Past its date' : days === 0 ? 'Use today' : `By ${relativeDay(date, today).replace('Tomorrow', 'tomorrow')}`;
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text variant="caption" color={fg} style={styles.bold}>
        {label}
      </Text>
    </View>
  );
}

export function lotName(lot: Lot, foods: Map<string, Food>) {
  return lot.food_id ? (foods.get(lot.food_id)?.name ?? 'Food') : `${lot.label} leftovers`;
}
export function lotAmount(lot: Lot, foods: Map<string, Food>) {
  if (!lot.food_id) return `${lot.amount} ${lot.amount === 1 ? 'portion' : 'portions'}`;
  const food = foods.get(lot.food_id);
  return food ? `${formatAmount(lot.amount, food)}${lot.opened_on ? ', opened' : ''}` : '';
}

type CounterProps = { label: string; value: number; onChange: (n: number) => void; step?: number; min?: number; max?: number; format?: (n: number) => string };

/** A number with a minus and a plus. */
export function Counter({ label, value, onChange, step = 1, min = 1, max = 50, format }: CounterProps) {
  const p = usePalette();
  const button = (name: SymbolName, a11y: string, next: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${a11y} ${label.toLowerCase()}`}
      disabled={next < min || next > max}
      hitSlop={6}
      onPress={() => onChange(next)}
      style={({ pressed }) => [styles.step, { borderColor: p.border, backgroundColor: p.surface }, (pressed || next < min || next > max) && { opacity: 0.45 }]}>
      <Icon name={name} size={16} />
    </Pressable>
  );
  return (
    <View style={styles.counter}>
      {button({ ios: 'minus', android: 'remove', web: 'remove' }, 'Less', value - step)}
      <Text variant="label" style={[styles.value, !format && styles.count]}>
        {format ? format(value) : String(value)}
      </Text>
      {button({ ios: 'plus', android: 'add', web: 'add' }, 'More', value + step)}
    </View>
  );
}

export function Stepper(props: CounterProps) {
  return (
    <View style={styles.row}>
      <Text variant="label" style={styles.flex}>
        {props.label}
      </Text>
      <Counter {...props} />
    </View>
  );
}

export function Tick({ on }: { on: boolean }) {
  const p = usePalette();
  return (
    <View style={[styles.tick, { borderColor: on ? p.done : p.textFaint, backgroundColor: on ? p.done : 'transparent' }]}>
      {on ? <Icon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} color={p.surface} /> : null}
    </View>
  );
}

/** One line in a card: optional leading element, title, detail, trailing element. */
export function Row({ lead, title, detail, trail, onPress, label, role = 'button', checked, first, muted }: {
  lead?: ReactNode; title: string; detail?: string; trail?: ReactNode; onPress?: () => void; label?: string;
  role?: 'button' | 'checkbox'; checked?: boolean; first?: boolean; muted?: boolean;
}) {
  const p = usePalette();
  const body = (
    <>
      {lead}
      <View style={styles.flex}>
        <Text variant="label" color={muted ? p.textMuted : p.text} style={muted && role === 'checkbox' ? styles.struck : undefined}>
          {title}
        </Text>
        {detail ? (
          <Text variant="caption" color={p.textMuted}>
            {detail}
          </Text>
        ) : null}
      </View>
    </>
  );
  return (
    <View style={[styles.row, styles.line, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border }]}>
      {onPress ? (
        <Pressable
          accessibilityRole={role}
          accessibilityLabel={label ?? title}
          accessibilityState={role === 'checkbox' ? { checked } : undefined}
          onPress={onPress}
          style={({ pressed }) => [styles.row, styles.flex, pressed && { opacity: 0.6 }]}>
          {body}
        </Pressable>
      ) : (
        <View style={[styles.row, styles.flex]}>{body}</View>
      )}
      {trail}
    </View>
  );
}

export const Chevron = () => {
  const p = usePalette();
  return <Icon name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={16} color={p.textFaint} />;
};

export const listCard = { paddingVertical: 0, gap: 0 } as const;

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
  bold: { fontWeight: '600' },
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  line: { paddingVertical: space.md, minHeight: 52 },
  struck: { textDecorationLine: 'line-through' },
  step: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  counter: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  value: { minWidth: 44, textAlign: 'center' },
  count: { minWidth: 28 },
  tick: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
