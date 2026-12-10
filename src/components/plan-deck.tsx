import * as Haptics from 'expo-haptics';
import { useMemo } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Avatar, Button, EffortPips, Text } from '@/components/ui';
import { relativeDay, WEEKDAY_LONG, weekday } from '@/lib/dates';
import { EFFORT_LABEL } from '@/lib/defaults';
import type { Item } from '@/lib/occurrences';
import { describeRule, windowLabel } from '@/lib/recurrence';
import type { Member } from '@/lib/types';
import { radius, space, usePalette } from '@/theme';

export type Decision = 'take' | 'pass';

const SWIPE_DISTANCE = 110;
const SWIPE_VELOCITY = 900;

const tick = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
};

/**
 * Evening planning as a deck: one upcoming task at a time.
 * Swipe right (or tap ✓) = I'll do it. Swipe left (or tap ✕) = pass, leave it for someone else.
 */
export function PlanDeck({
  cards,
  date,
  today,
  total,
  owner,
  onDecide,
  onUndo,
  canUndo,
}: {
  cards: Item[];
  date: string;
  today: string;
  total: number;
  owner: (id: string | null) => Member | undefined;
  onDecide: (item: Item, decision: Decision) => void;
  onUndo: () => void;
  canUndo: boolean;
}) {
  const p = usePalette();
  const [top, next] = cards;
  const done = total - cards.length;

  return (
    <View style={styles.wrap}>
      <View style={styles.stage}>
        {next ? (
          <View style={[styles.card, styles.behind, { backgroundColor: p.surface, borderColor: p.border }]} />
        ) : null}
        {top ? (
          <SwipeCard key={top.id} item={top} date={date} today={today} owner={owner} onDecide={onDecide} />
        ) : null}
      </View>

      {top ? (
        <View style={styles.controls}>
          <Button kind="secondary" title="✕  Pass" onPress={() => onDecide(top, 'pass')} style={styles.flex} />
          <Button title="✓  I'll do it" onPress={() => onDecide(top, 'take')} style={styles.flex} />
        </View>
      ) : null}

      {/* Undo sits on the left so the floating + button never covers it */}
      <View style={styles.footer}>
        <Button small kind="ghost" title="↶ Undo" disabled={!canUndo} onPress={onUndo} />
        <Text variant="caption" color={p.textMuted} style={styles.flex}>
          {top ? `${done + 1} of ${total} · swipe right to take, left to pass` : `${total} sorted`}
        </Text>
      </View>
    </View>
  );
}

function SwipeCard({
  item,
  date,
  today,
  owner,
  onDecide,
}: {
  item: Item;
  date: string;
  today: string;
  owner: (id: string | null) => Member | undefined;
  onDecide: (item: Item, decision: Decision) => void;
}) {
  const p = usePalette();
  const { width } = useWindowDimensions();
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const fired = useSharedValue(false);
  const offscreen = Math.max(width, 500);

  const decide = (decision: Decision) => {
    tick();
    onDecide(item, decision);
  };

  const pan = usePanGesture(
    useMemo(
      () => ({
        activeOffsetX: [-8, 8] as [number, number],
        failOffsetY: [-30, 30] as [number, number],
        onUpdate: (e: { translationX: number; translationY: number }) => {
          'worklet';
          tx.value = e.translationX;
          ty.value = e.translationY * 0.2;
        },
        onDeactivate: (e: { translationX: number; velocityX: number }) => {
          'worklet';
          if (fired.value) return;
          const goRight = e.translationX > SWIPE_DISTANCE || e.velocityX > SWIPE_VELOCITY;
          const goLeft = e.translationX < -SWIPE_DISTANCE || e.velocityX < -SWIPE_VELOCITY;
          if (goRight || goLeft) {
            fired.value = true;
            tx.value = withTiming(goRight ? offscreen : -offscreen, { duration: 180 }, () => {
              scheduleOnRN(decide, goRight ? 'take' : 'pass');
            });
          } else {
            tx.value = withSpring(0);
            ty.value = withSpring(0);
          }
        },
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [item.id, offscreen],
    ),
  );

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { rotate: `${interpolate(tx.value, [-300, 0, 300], [-12, 0, 12], Extrapolation.CLAMP)}deg` },
    ],
  }));
  const takeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tx.value, [20, SWIPE_DISTANCE], [0, 1], Extrapolation.CLAMP),
  }));
  const passStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tx.value, [-SWIPE_DISTANCE, -20], [1, 0], Extrapolation.CLAMP),
  }));

  const startsLater = item.window_start > date;
  const overdue = item.window_end < date;
  const assigned = owner(item.planned_by);
  const when = startsLater
    ? `Starts ${relativeDay(item.window_start, today)} · ${WEEKDAY_LONG[weekday(item.window_start)]}`
    : windowLabel({ start: item.window_start, end: item.window_end }, today);

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <Animated.View
        accessibilityLabel={`${item.task.title}. ${when}. Effort ${item.effort} of 5.`}
        style={[styles.card, { backgroundColor: p.surface, borderColor: overdue ? p.warn : p.border }, cardStyle]}>
        <Animated.View style={[styles.stamp, styles.stampTake, { borderColor: p.done }, takeStyle]}>
          <Text variant="heading" color={p.done}>
            I&apos;ll do it
          </Text>
        </Animated.View>
        <Animated.View style={[styles.stamp, styles.stampPass, { borderColor: p.skip }, passStyle]}>
          <Text variant="heading" color={p.skip}>
            Pass
          </Text>
        </Animated.View>

        <View style={styles.tags}>
          {startsLater ? <Tag label="Heads up" color={p.warn} bg={p.warnSoft} /> : null}
          {overdue ? <Tag label="Still open" color={p.warn} bg={p.warnSoft} /> : null}
          {assigned ? <Tag label={`Usually ${assigned.display_name}`} color={p.textMuted} bg={p.surfaceAlt} /> : null}
        </View>

        <View style={styles.cardBody}>
          <Text variant="title" style={styles.title}>
            {item.task.title}
          </Text>
          <Text color={p.textMuted}>{when}</Text>
        </View>

        <View style={styles.cardFoot}>
          <View style={styles.effort}>
            <EffortPips value={item.effort} size={8} />
            <Text variant="caption" color={p.textMuted}>
              {EFFORT_LABEL[item.effort]} · {item.effort} pt{item.effort === 1 ? '' : 's'}
            </Text>
          </View>
          <Text variant="caption" color={p.textFaint}>
            {describeRule(item.task)}
          </Text>
        </View>
        {assigned ? (
          <View style={styles.avatar}>
            <Avatar member={assigned} />
          </View>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

function Tag({ label, color, bg }: { label: string; color: string; bg: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <Text variant="caption" color={color} style={{ fontWeight: '700' }}>
        {label}
      </Text>
    </View>
  );
}

const CARD_HEIGHT = 260;

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  flex: { flex: 1 },
  stage: { height: CARD_HEIGHT + 12 },
  card: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: CARD_HEIGHT,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.xl,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
    cursor: 'grab',
  },
  behind: { top: 12, left: 12, right: 12, opacity: 0.6, shadowOpacity: 0 },
  tags: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', minHeight: 24 },
  tag: { paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill },
  cardBody: { gap: space.xs },
  title: { fontSize: 26, lineHeight: 30 },
  cardFoot: { gap: space.xs },
  effort: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  avatar: { position: 'absolute', top: space.xl, right: space.xl },
  stamp: {
    position: 'absolute',
    top: space.xl,
    borderWidth: 2,
    borderRadius: radius.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 4,
    zIndex: 2,
  },
  stampTake: { left: space.xl, transform: [{ rotate: '-8deg' }] },
  stampPass: { right: space.xl, transform: [{ rotate: '8deg' }] },
  controls: { flexDirection: 'row', gap: space.md },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: 72 },
});
