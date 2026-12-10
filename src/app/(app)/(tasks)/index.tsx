import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TaskRow } from '@/components/task-row';
import { Banner, Button, Empty, PageHeader, Screen, Section, Text } from '@/components/ui';
import { addDays, formatShort, startOfWeek, WEEKDAY_LONG, weekday } from '@/lib/dates';
import { isPlannedBy, statsSince, todayView } from '@/lib/occurrences';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

export default function Today() {
  const p = usePalette();
  const { items, me, members, today, tasks, closeOverdue, error, household } = useHousehold();
  const [confirmClose, setConfirmClose] = useState(false);
  const [showPartner, setShowPartner] = useState(true);

  const view = useMemo(() => todayView(items, me?.user_id ?? '', today), [items, me, today]);
  const weekStats = useMemo(() => statsSince(items, startOfWeek(today)), [items, today]);
  const partner = members.find((m) => m.user_id !== me?.user_id);

  useEffect(() => {
    if (!confirmClose) return;
    const t = setTimeout(() => setConfirmClose(false), 4000);
    return () => clearTimeout(t);
  }, [confirmClose]);

  // Evening nudge: after my reminder time, if I haven't picked anything for tomorrow yet.
  const tomorrow = addDays(today, 1);
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const plannedTomorrow = items.some((o) => o.status === 'open' && o.planned_for === tomorrow && isPlannedBy(o, me?.user_id ?? '', tomorrow));
  const showPlanNudge = !!me && hhmm >= me.plan_reminder_time && !plannedTomorrow;

  const myWeek = weekStats.get(me?.user_id ?? '');
  const partnerWeek = partner ? weekStats.get(partner.user_id) : undefined;
  const openCount = view.mine.length + view.available.length;

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={`${WEEKDAY_LONG[weekday(today)]} · ${formatShort(today).slice(4)}`}
          title={openCount ? `${openCount} to do today` : 'Today'}
        />
      }>
      <View style={[styles.score, { backgroundColor: p.surface, borderColor: p.border }]}>
        <ScoreCell label="You this week" value={myWeek?.points ?? 0} sub={`${myWeek?.count ?? 0} done`} color={me?.color} />
        {partner ? (
          <ScoreCell
            label={partner.display_name}
            value={partnerWeek?.points ?? 0}
            sub={`${partnerWeek?.count ?? 0} done`}
            color={partner.color}
          />
        ) : (
          <ScoreCell label="Partner" value={0} sub="Invite from Settings" />
        )}
      </View>

      {error ? <Banner tone="error" title="Sync problem" body={error} /> : null}

      {showPlanNudge ? (
        <Banner
          title="Plan tomorrow"
          body="Pick what you'll take on so nothing falls through the cracks."
          action={<Button small title="Plan" onPress={() => router.navigate('/plan')} />}
        />
      ) : null}

      {tasks.length === 0 ? (
        <Empty title="No chores set up yet" body="Add your household's recurring tasks to get started." />
      ) : null}
      {tasks.length === 0 ? <Button title="Add starter tasks" onPress={() => router.push('/library')} /> : null}

      {view.overdue.length ? (
        <Section
          title="Overdue"
          tone="warn"
          count={view.overdue.length}
          action={
            <Button
              small
              kind={confirmClose ? 'primary' : 'secondary'}
              title={confirmClose ? `Close ${view.overdue.length} as missed?` : 'Close all'}
              onPress={async () => {
                if (!confirmClose) return setConfirmClose(true);
                setConfirmClose(false);
                await closeOverdue();
              }}
            />
          }>
          {household?.auto_close_overdue ? null : (
            <Text variant="caption" color={p.textMuted}>
              Swipe right if you did it, or close them all. You can turn on auto-close in Settings.
            </Text>
          )}
          {view.overdue.map((o) => (
            <TaskRow key={o.id} item={o} />
          ))}
        </Section>
      ) : null}

      {tasks.length > 0 ? (
        <Section title="My plan" count={view.mine.length}>
          {view.mine.length ? (
            view.mine.map((o) => <TaskRow key={o.id} item={o} showOwner={false} />)
          ) : (
            <Empty title="Nothing claimed for today" body="Pick from the list below, or tap a task → “I'll do it today”." />
          )}
          {view.mine.length ? (
            <Text variant="caption" color={p.textFaint}>
              Swipe right to finish · swipe left to skip · tap for options
            </Text>
          ) : null}
        </Section>
      ) : null}

      {view.available.length ? (
        <Section title="Up for grabs" count={view.available.length}>
          {view.available.map((o) => (
            <TaskRow key={o.id} item={o} />
          ))}
        </Section>
      ) : null}

      {view.later.length ? (
        <Section title="Planned for later" count={view.later.length}>
          {view.later.map((o) => (
            <TaskRow key={o.id} item={o} />
          ))}
        </Section>
      ) : null}

      {partner && view.others.length ? (
        <Section
          title={`${partner.display_name}'s plan`}
          count={view.others.length}
          action={<Button small kind="ghost" title={showPartner ? 'Hide' : 'Show'} onPress={() => setShowPartner((s) => !s)} />}>
          {showPartner ? view.others.map((o) => <TaskRow key={o.id} item={o} />) : null}
        </Section>
      ) : null}

      {view.done.length ? (
        <Section title="Done today" count={view.done.length}>
          {view.done.map((o) => (
            <TaskRow key={o.id} item={o} />
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}

function ScoreCell({ label, value, sub, color }: { label: string; value: number; sub: string; color?: string }) {
  const p = usePalette();
  return (
    <View style={styles.scoreCell}>
      <View style={styles.scoreLabel}>
        {color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null}
        <Text variant="caption" color={p.textMuted} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text variant="title">
        {value}
        <Text variant="caption" color={p.textMuted}>
          {' '}
          pts
        </Text>
      </Text>
      <Text variant="caption" color={p.textFaint}>
        {sub}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  score: { flexDirection: 'row', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.lg },
  scoreCell: { flex: 1, gap: 2 },
  scoreLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
