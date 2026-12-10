import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Button, EffortPips, Empty, PageHeader, Screen, Section, Text } from '@/components/ui';
import { describeRule, Frequency } from '@/lib/recurrence';
import type { Task } from '@/lib/types';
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

  // one-offs that are finished drop off this list
  const active = useMemo(() => {
    const stillOpen = new Set(items.filter((o) => o.status === 'open').map((o) => o.task_id));
    return tasks.filter((t) => t.frequency !== 'once' || stillOpen.has(t.id));
  }, [tasks, items]);

  const weeklyLoad = useMemo(() => active.reduce((s, t) => s + weeklyPoints(t), 0), [active]);

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={`${active.length} tasks · ~${Math.round(weeklyLoad)} pts/week`}
          title="Tasks"
          right={<Button small title="New" icon={{ ios: 'plus', android: 'add', web: 'add' }} onPress={() => router.push({ pathname: '/task/[id]', params: { id: 'new' } })} />}
        />
      }>
      {active.length === 0 ? <Empty title="No tasks yet" body="Start from the starter list or create your own." /> : null}

      {GROUPS.map((g) => {
        const list = active.filter((t) => g.match.includes(t.frequency));
        if (!list.length) return null;
        return (
          <Section key={g.title} title={g.title} count={list.length}>
            {list.map((t) => (
              <TaskCard key={t.id} task={t} />
            ))}
          </Section>
        );
      })}

      <Button kind="secondary" title="Browse starter tasks" onPress={() => router.push('/library')} />
      <Text variant="caption" color={p.textFaint} style={{ textAlign: 'center' }}>
        Points = effort (1–5). The weekly estimate assumes every task gets done.
      </Text>
    </Screen>
  );
}

function TaskCard({ task }: { task: Task }) {
  const p = usePalette();
  const { memberById } = useHousehold();
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}
      style={({ pressed }) => [styles.card, { backgroundColor: p.surface, borderColor: p.border }, pressed && { opacity: 0.85 }]}>
      <View style={styles.body}>
        <Text variant="label">{task.title}</Text>
        <Text variant="caption" color={p.textMuted}>
          {describeRule(task)}
          {task.remind_days_before ? ` · heads-up ${task.remind_days_before}d before` : ''}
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
