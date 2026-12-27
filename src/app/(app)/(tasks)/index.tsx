import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CalendarPanel } from '@/components/calendar-panel';
import { LogCard, PlanCard } from '@/components/dashboard-cards';
import { TaskRow } from '@/components/task-row';
import { Banner, Button, Empty, PageHeader, Screen, Section } from '@/components/ui';
import { formatShort, WEEKDAY_LONG, weekday } from '@/lib/dates';
import { todayView } from '@/lib/occurrences';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

export default function Today() {
  const p = usePalette();
  const { items, me, members, today, tasks, closeOverdue, error, household } = useHousehold();
  const [confirmClose, setConfirmClose] = useState(false);
  const [showPartner, setShowPartner] = useState(true);

  const view = useMemo(() => todayView(items, me?.user_id ?? '', today), [items, me, today]);
  const partner = members.find((m) => m.user_id !== me?.user_id);

  useEffect(() => {
    if (!confirmClose) return;
    const t = setTimeout(() => setConfirmClose(false), 4000);
    return () => clearTimeout(t);
  }, [confirmClose]);

  const overdueHint = partner ? 'Tap who did each one' : 'Swipe right if you did it';
  const openCount = view.mine.length + view.mineFlexible.length + view.available.length;

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={`${WEEKDAY_LONG[weekday(today)]} · ${formatShort(today).slice(4)}`}
          title={openCount ? `${openCount} to do today` : 'Today'}
          right={<Button small kind="secondary" title="All tasks" onPress={() => router.push('/tasks')} />}
        />
      }>
      <CalendarPanel />

      <View style={styles.dash}>
        <PlanCard />
        <LogCard />
      </View>

      {error ? <Banner tone="error" title="Sync problem" body={error} /> : null}

      {tasks.length === 0 ? (
        <Empty title="No chores set up yet" body="Add your household's recurring tasks to get started." />
      ) : null}
      {tasks.length === 0 ? <Button title="Add starter tasks" onPress={() => router.push('/library')} /> : null}

      {view.overdue.length ? (
        <Section
          title="Overdue"
          accent={p.warn}
          subtitle={
            household?.auto_close_overdue
              ? `Past their window. ${overdueHint}.`
              : `Past their window. ${overdueHint}, or close them all (auto-close is in Settings).`
          }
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
          {view.overdue.map((o) => (
            <TaskRow key={o.id} item={o} />
          ))}
        </Section>
      ) : null}

      {tasks.length > 0 ? (
        <Section
          title="My plan"
          accent={me?.color ?? p.accent}
          subtitle="Due today · swipe right when done, left to skip"
          count={view.mine.length}>
          {view.mine.length ? (
            view.mine.map((o) => <TaskRow key={o.id} item={o} />)
          ) : view.mineFlexible.length ? (
            <Empty title="Nothing due today" body="Your other picks below have more time." />
          ) : (
            <Empty title="Nothing claimed for today" body="Tap Take on anything up for grabs below." />
          )}
        </Section>
      ) : null}

      {view.mineFlexible.length ? (
        <Section
          title="Also on my plan"
          accent={me?.color ?? p.accent}
          subtitle="Picked for today, but not due yet"
          count={view.mineFlexible.length}>
          {view.mineFlexible.map((o) => (
            <TaskRow key={o.id} item={o} />
          ))}
        </Section>
      ) : null}

      {view.available.length ? (
        <Section
          title="Up for grabs"
          accent={p.skip}
          subtitle="Nobody has these yet · tap Take to make one yours"
          count={view.available.length}>
          {view.available.map((o) => (
            <TaskRow key={o.id} item={o} />
          ))}
        </Section>
      ) : null}

      {view.later.length ? (
        <Section
          title="Planned for later"
          accent={p.textFaint}
          subtitle="Already claimed for another day"
          count={view.later.length}>
          {view.later.map((o) => (
            <TaskRow key={o.id} item={o} />
          ))}
        </Section>
      ) : null}

      {partner && view.others.length ? (
        <Section
          title={`${partner.display_name}'s plan`}
          accent={partner.color}
          subtitle={`${partner.display_name} is doing these today`}
          count={view.others.length}
          action={<Button small kind="ghost" title={showPartner ? 'Hide' : 'Show'} onPress={() => setShowPartner((s) => !s)} />}>
          {showPartner ? view.others.map((o) => <TaskRow key={o.id} item={o} />) : null}
        </Section>
      ) : null}

      {view.done.length ? (
        <Section title="Done today" accent={p.done} count={view.done.length}>
          {view.done.map((o) => (
            <TaskRow key={o.id} item={o} />
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  dash: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
});
