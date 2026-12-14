import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { DateField } from '@/components/date-field';
import { Button, ChipGroup, Text } from '@/components/ui';
import { toISODate } from '@/lib/dates';
import { completedOn, creditedTo, Item } from '@/lib/occurrences';
import { PastEdit, useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

const STATUS: { value: PastEdit['status']; label: string }[] = [
  { value: 'done', label: 'Done' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'missed', label: 'Missed' },
];

const POINTS = [1, 2, 3, 4, 5].map((n) => ({
  value: n,
  label: `${n} pt${n === 1 ? '' : 's'}`,
}));

/** Fix a task that's already finished: done or skipped, who did it, which day, points. */
export function PastTaskEditor({ item, onClose }: { item: Item; onClose: () => void }) {
  const p = usePalette();
  const { members, me, today, editPast, reopen } = useHousehold();
  const [status, setStatus] = useState<PastEdit['status']>(item.status === 'open' ? 'done' : item.status);
  // a member's id, or 'together' for everyone in the household
  const [who, setWho] = useState<string>(
    creditedTo(item).length > 1 ? 'together' : (item.completed_by ?? item.planned_by ?? me?.user_id ?? ''),
  );
  const [day, setDay] = useState(
    completedOn(item) ??
      (item.closed_at ? toISODate(new Date(item.closed_at)) : item.window_end > today ? today : item.window_end),
  );
  const [effort, setEffort] = useState(item.effort);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const together = who === 'together';
    const by = together ? (item.completed_by ?? me?.user_id ?? null) : who || null;
    await editPast(item, {
      status,
      by,
      with: together ? members.map((m) => m.user_id).filter((id) => id !== by) : [],
      day: day > today ? today : day,
      effort,
    });
    setBusy(false);
    onClose();
  };

  return (
    <Animated.View entering={FadeIn.duration(150)} style={[styles.box, { backgroundColor: p.surface, borderColor: p.border }]}>
      <ChipGroup options={STATUS} value={status} onChange={setStatus} />

      {status === 'done' && members.length > 1 ? (
        <View style={styles.group}>
          <Text variant="caption" color={p.textMuted} style={styles.label}>
            Who did it
          </Text>
          <ChipGroup
            options={[
              ...members.map((m) => ({ value: m.user_id, label: m.user_id === me?.user_id ? 'You' : m.display_name })),
              { value: 'together', label: 'Together (split the points)' },
            ]}
            value={who}
            onChange={setWho}
          />
        </View>
      ) : null}

      <DateField
        label={status === 'done' ? 'Done on' : status === 'skipped' ? 'Skipped on' : 'Closed on'}
        value={day}
        onChange={setDay}
      />

      <View style={styles.group}>
        <Text variant="caption" color={p.textMuted} style={styles.label}>
          Points {status === 'done' ? '' : '(only done tasks earn points)'}
        </Text>
        <ChipGroup options={POINTS} value={effort} onChange={setEffort} />
      </View>

      <View style={styles.buttons}>
        <Button small title="Save" loading={busy} disabled={!day} onPress={save} />
        <Button
          small
          kind="secondary"
          title="Put back on the list"
          onPress={async () => {
            await reopen(item);
            onClose();
          }}
        />
        <Button small kind="ghost" title="Cancel" onPress={onClose} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: space.sm,
  },
  group: { gap: 6 },
  label: { fontWeight: '600' },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
  },
});
