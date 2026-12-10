import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, EffortPips, Icon, PageHeader, Screen, Section, Text } from '@/components/ui';
import { closeTo } from '@/lib/navigation';
import { STARTER_TASKS, TaskTemplate } from '@/lib/defaults';
import { describeRule } from '@/lib/recurrence';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

const GROUPS: TaskTemplate['group'][] = ['Daily', 'Every few days', 'Weekly', 'Monthly'];

export default function Library() {
  const p = usePalette();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const { tasks, today, addTemplates } = useHousehold();
  const existingTitles = useMemo(() => new Set(tasks.map((t) => t.title.toLowerCase())), [tasks]);
  const available = STARTER_TASKS.filter((t) => !existingTitles.has(t.title.toLowerCase()));
  const [selected, setSelected] = useState<Set<string>>(() => new Set(first ? available.map((t) => t.title) : []));
  const [busy, setBusy] = useState(false);

  const toggle = (title: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });

  const add = async () => {
    setBusy(true);
    await addTemplates(available.filter((t) => selected.has(t.title)));
    setBusy(false);
    closeTo('/');
  };

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={first ? 'Step 2 of 2' : 'Starter tasks'}
          title="Pick your chores"
          right={<Button small kind="secondary" title={first ? 'Skip' : 'Close'} onPress={() => closeTo('/')} />}
        />
      }>
      <Text color={p.textMuted}>Sensible defaults to start from. You can change timing and effort on any of them later.</Text>

      {GROUPS.map((g) => {
        const list = available.filter((t) => t.group === g);
        if (!list.length) return null;
        return (
          <Section key={g} title={g}>
            {list.map((t) => {
              const on = selected.has(t.title);
              return (
                <Pressable
                  key={t.title}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => toggle(t.title)}
                  style={[styles.row, { backgroundColor: on ? p.accentSoft : p.surface, borderColor: on ? p.accent : p.border }]}>
                  <View style={[styles.box, { borderColor: on ? p.accent : p.textFaint }, on && { backgroundColor: p.accent }]}>
                    {on ? <Icon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} color={p.onAccent} /> : null}
                  </View>
                  <View style={styles.body}>
                    <Text variant="label">{t.title}</Text>
                    <Text variant="caption" color={p.textMuted}>
                      {describeRule({ ...t, start_date: today })}
                    </Text>
                  </View>
                  <EffortPips value={t.effort} size={5} />
                </Pressable>
              );
            })}
          </Section>
        );
      })}

      {available.length === 0 ? <Text color={p.textMuted}>You’ve already added all the starter tasks.</Text> : null}

      <Button title={`Add ${selected.size} task${selected.size === 1 ? '' : 's'}`} disabled={!selected.size} loading={busy} onPress={add} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
});
