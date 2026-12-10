import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Button, EffortPips, Empty, PageHeader, Screen, Section, Text } from '@/components/ui';
import { addDays, formatShort, relativeDayInline } from '@/lib/dates';
import { describeRule, Frequency } from '@/lib/recurrence';
import type { Task } from '@/lib/types';
import { backTo } from '@/lib/navigation';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

const GROUPS: { title: string; match: Frequency[] }[] = [
  { title: 'Daily', match: ['daily'] },
  { title: 'Every few days', match: ['every_n_days'] },
  { title: 'Weekly', match: ['weekly', 'fortnightly'] },
  { title: 'Monthly', match: ['monthly'] },
  { title: 'One-off', match: ['once'] },
];

export default function Tasks() {
  const p = usePalette();
  const { tasks, items } = useHousehold();

  // One-offs (incl. lead-up tasks) drop off once finished. Ones whose window hasn't
  // opened yet have no occurrence, so they're kept: "finished" means closed with none still open.
  const open = new Set(items.filter((o) => o.status === 'open').map((o) => o.task_id));
  const closed = new Set(items.filter((o) => o.status !== 'open').map((o) => o.task_id));
  const active = tasks.filter((t) => t.frequency !== 'once' || open.has(t.id) || !closed.has(t.id));
  const leadUps = active
    .filter((t) => t.event_id)
    .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));

  const weeklyLoad = active.reduce((sum, t) => sum + weeklyPoints(t), 0);

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={`${active.length} tasks · ~${Math.round(weeklyLoad)} pts/week`}
          title="All tasks"
          back={{ label: 'Tasks', onPress: () => backTo('/') }}
        />
      }>
      {active.length === 0 ? <Empty title="No tasks yet" body="Start from the starter list or create your own." /> : null}

      {GROUPS.map((g) => {
        const list = active.filter((t) => !t.event_id && g.match.includes(t.frequency));
        if (!list.length) return null;
        return (
          <Section key={g.title} title={g.title} count={list.length}>
            {list.map((t) => (
              <TaskCard key={t.id} task={t} />
            ))}
          </Section>
        );
      })}

      {leadUps.length ? (
        <Section title="Lead-up to events" count={leadUps.length}>
          {leadUps.map((t) => (
            <TaskCard key={t.id} task={t} />
          ))}
        </Section>
      ) : null}

      <Button kind="secondary" title="Browse starter tasks" onPress={() => router.push('/library')} />
      <Text variant="caption" color={p.textFaint} style={{ textAlign: 'center' }}>
        Points = effort (1–5). The weekly estimate assumes every task gets done.
      </Text>
    </Screen>
  );
}

function TaskCard({ task }: { task: Task }) {
  const p = usePalette();
  const { memberById, eventById, today } = useHousehold();
  const event = eventById(task.event_id);
  const tomorrow = addDays(today, 1);

  // Lead-up tasks: what it's for, when it's due, and when it joins Today
  const detail = event
    ? [
        `for ${event.title}`,
        task.due_date ? `due ${relativeDayInline(task.due_date, today)}` : null,
        task.start_date > tomorrow ? `in Today from ${formatShort(task.start_date)}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : `${describeRule(task)}${task.remind_days_before ? ` · heads-up ${task.remind_days_before}d before` : ''}`;

  return (
    <Pressable
      onPress={() =>
        event
          ? router.push({ pathname: '/event/[id]', params: { id: event.id } })
          : router.push({ pathname: '/task/[id]', params: { id: task.id } })
      }
      style={({ pressed }) => [styles.card, { backgroundColor: p.surface, borderColor: p.border }, pressed && { opacity: 0.85 }]}>
      <View style={styles.body}>
        <Text variant="label">{task.title}</Text>
        <Text variant="caption" color={p.textMuted}>
          {detail}
        </Text>
      </View>
      <EffortPips value={task.effort} />
      <Avatar member={memberById(task.default_assignee)} />
    </Pressable>
  );
}

function weeklyPoints(t: Task): number {
  switch (t.frequency) {
    case 'daily':
      return t.effort * 7;
    case 'every_n_days':
      return (t.effort * 7) / (t.interval_days ?? 2);
    case 'weekly':
      return t.effort;
    case 'fortnightly':
      return t.effort / 2;
    case 'monthly':
      return t.effort / 4.3;
    default:
      return 0;
  }
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, gap: 2 },
});
