import { router } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { PointsSplit, WeekBars } from '@/components/effort-chart';
import { Icon, Text } from '@/components/ui';
import { addDays, startOfWeek, WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { planView, statsSince, weeklyPoints } from '@/lib/occurrences';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

/** Tappable summary card that opens a full page. */
export function DashCard({
  title,
  cta,
  highlight,
  narrow,
  onPress,
  children,
}: PropsWithChildren<{ title: string; cta: string; highlight?: boolean; /** fits two side by side on a phone */ narrow?: boolean; onPress: () => void }>) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${cta}`}
      onPress={onPress}
      style={({ pressed, hovered }) => [
        styles.card,
        narrow && { minWidth: 150 },
        { backgroundColor: highlight ? p.accentSoft : p.surface, borderColor: highlight ? p.accent : p.border },
        (pressed || hovered) && { opacity: 0.9 },
      ]}>
      <View style={styles.head}>
        <Text variant="heading" color={highlight ? p.accent : p.textMuted}>
          {title}
        </Text>
        <View style={styles.cta}>
          <Text variant="caption" color={p.accent} style={{ fontWeight: '700' }}>
            {cta}
          </Text>
          <Icon name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={14} color={p.accent} />
        </View>
      </View>
      {children}
    </Pressable>
  );
}

/** Tomorrow's open tasks, and how many of them someone has. */
function useTomorrow() {
  const { items, today, me } = useHousehold();
  const tomorrow = addDays(today, 1);
  const view = useMemo(() => planView(items, tomorrow), [items, tomorrow]);
  const upcoming = [...view.options, ...view.headsUp];
  const open = upcoming.filter((o) => !o.planned_by).length;
  const claimedBy = (id: string) => upcoming.filter((o) => o.planned_by === id && (o.planned_for === null || o.planned_for === tomorrow)).length;
  return { view, open, claimedBy, mine: me ? claimedBy(me.user_id) : 0 };
}

/** It's past your planning time and you haven't picked anything for tomorrow. */
export function useTimeToPlan(): boolean {
  const { me } = useHousehold();
  const { open, mine } = useTomorrow();
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return !!me && hhmm >= me.plan_reminder_time && mine === 0 && open > 0;
}

/** Evening planning at a glance: what's open tomorrow, what's claimed, big jobs coming. */
export function PlanCard() {
  const p = usePalette();
  const { me, members } = useHousehold();
  const { view, open, claimedBy, mine } = useTomorrow();
  const timeToPlan = useTimeToPlan();
  const partner = members.find((m) => m.user_id !== me?.user_id);

  return (
    <DashCard
      title={timeToPlan ? 'Time to plan tomorrow' : 'Plan tomorrow'}
      cta="Plan"
      highlight={timeToPlan}
      onPress={() => router.push('/plan')}>
      <Text variant="title">
        {open}
        <Text variant="caption" color={p.textMuted}>
          {' '}
          up for grabs
        </Text>
      </Text>
      <Text variant="caption" color={p.textMuted}>
        You {mine}
        {partner ? ` · ${partner.display_name} ${claimedBy(partner.user_id)}` : ''} picked for tomorrow
      </Text>
      {view.headsUp.length ? (
        <Text variant="caption" color={p.warn} numberOfLines={1}>
          Heads up: {view.headsUp[0].task.title} ({WEEKDAY_SHORT[weekday(view.headsUp[0].window_start)]})
          {view.headsUp.length > 1 ? ` +${view.headsUp.length - 1}` : ''}
        </Text>
      ) : null}
    </DashCard>
  );
}

/** This week's effort split plus a 6-week mini chart; opens the full log. */
export function LogCard() {
  const { items, today, members } = useHousehold();
  const stats = useMemo(() => statsSince(items, startOfWeek(today)), [items, today]);
  const weeks = useMemo(() => weeklyPoints(items, today, 6), [items, today]);

  return (
    <DashCard title="This week" cta="Log" onPress={() => router.push('/log')}>
      <PointsSplit members={members} stats={stats} compact />
      <WeekBars weeks={weeks} members={members} height={44} labels={false} />
    </DashCard>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 240,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space.lg,
    gap: space.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
