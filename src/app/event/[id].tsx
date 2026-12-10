import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { usePrep } from '@/components/event-card';
import { Avatar, Banner, Button, Card, ChipGroup, Field, FormRow, Icon, PageHeader, Screen, Section, Text } from '@/components/ui';
import { formatShort, relativeDay } from '@/lib/dates';
import { assigneeLabel, formatTime, offsetLabel, PREP_OFFSETS, prepWindow } from '@/lib/events';
import { closeTo } from '@/lib/navigation';
import type { PrepDraft } from '@/lib/types';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^[0-2]\d:[0-5]\d$/;
const SUGGESTIONS = ['Buy a gift', 'Book a table', 'Pack bags', 'Clean the house', 'Grocery run', 'Confirm plans'];

export default function EventEditor() {
  const p = usePalette();
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  const { events, members, me, today, saveEvent, deleteEvent, archiveTask, memberById } = useHousehold();
  const existing = events.find((e) => e.id === id);
  const isNew = !existing;
  const partner = members.find((m) => m.user_id !== me?.user_id);

  const [title, setTitle] = useState(existing?.title ?? '');
  const [eventDate, setEventDate] = useState(existing?.event_date ?? (date && ISO_RE.test(date) ? date : today));
  const [time, setTime] = useState(existing?.event_time ?? '');
  const [who, setWho] = useState<'me' | 'partner' | 'both'>(() => {
    if (!existing || !me) return 'both';
    if (existing.assignees.length === 1) return existing.assignees[0] === me.user_id ? 'me' : 'partner';
    return 'both';
  });
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [drafts, setDrafts] = useState<PrepDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saved = usePrep(existing?.id ?? '');

  const assignees =
    who === 'me' && me ? [me.user_id] : who === 'partner' && partner ? [partner.user_id] : members.map((m) => m.user_id);
  const valid = title.trim().length > 0 && ISO_RE.test(eventDate) && (time === '' || TIME_RE.test(time));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveEvent({ title, notes, event_date: eventDate, event_time: time || null, assignees }, existing?.id, drafts);
      closeTo('/calendar');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={isNew ? 'New event' : 'Edit event'}
          title={title.trim() || 'Untitled'}
          right={<Button small kind="secondary" title="Cancel" onPress={() => closeTo('/calendar')} />}
        />
      }>
      <Field label="What's happening" value={title} onChangeText={setTitle} placeholder="e.g. Mum's birthday dinner" autoFocus={isNew} />

      <View style={styles.row}>
        <View style={styles.flex2}>
          <DateField label="Date" value={eventDate} onChange={setEventDate} />
        </View>
        <View style={styles.flex1}>
          <DateField label="Time (optional)" mode="time" value={time} onChange={setTime} />
        </View>
      </View>
      {time ? <Button small kind="ghost" title="Make it all day" onPress={() => setTime('')} style={styles.left} /> : null}

      <FormRow label="Who's it for">
        <ChipGroup
          value={who}
          onChange={setWho}
          options={[
            { value: 'me', label: 'Me' },
            ...(partner ? [{ value: 'partner' as const, label: partner.display_name }] : []),
            { value: 'both', label: partner ? 'Both of us' : 'Household' },
          ]}
        />
      </FormRow>

      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional — address, booking ref, gift ideas…" multiline />

      <Section title="Lead-up tasks" count={saved.length + drafts.length}>
        <Text variant="caption" color={p.textMuted}>
          Things to get done before the day. They show up in Today and evening planning like any other task.
        </Text>

        {saved.map(({ task, done }) => (
          <PrepRow
            key={task.id}
            title={task.title}
            detail={`${offsetLabel(task.event_offset_days ?? 0)}${task.due_date ? ` · ${relativeDay(task.due_date, today)}` : ''}`}
            assignee={memberById(task.default_assignee)}
            done={done}
            onRemove={done ? undefined : () => archiveTask(task.id)}
          />
        ))}
        {drafts.map((d, i) => (
          <PrepRow
            key={`draft-${i}`}
            title={d.title}
            detail={`${offsetLabel(d.offset_days)}${ISO_RE.test(eventDate) ? ` · ${relativeDay(prepWindow(eventDate, d.offset_days, today).due, today)}` : ''} · not saved yet`}
            assignee={memberById(d.assignee)}
            onRemove={() => setDrafts((list) => list.filter((_, j) => j !== i))}
          />
        ))}

        <AddPrep onAdd={(d) => setDrafts((list) => [...list, d])} />
      </Section>

      <Card>
        <Text variant="label">{valid ? title.trim() : 'Add a title and date'}</Text>
        {ISO_RE.test(eventDate) ? (
          <Text variant="caption" color={p.textMuted}>
            {[formatShort(eventDate), formatTime(time || null) ?? 'All day', assigneeLabel(assignees, members, me?.user_id)].join(' · ')}
          </Text>
        ) : null}
      </Card>

      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}

      <Button
        title={isNew ? (drafts.length ? `Add event + ${drafts.length} task${drafts.length === 1 ? '' : 's'}` : 'Add event') : 'Save changes'}
        onPress={save}
        disabled={!valid}
        loading={busy}
      />

      {existing ? (
        <Button
          kind="danger"
          title={confirmDelete ? 'Tap again to delete (finished tasks stay in the log)' : 'Delete event'}
          onPress={async () => {
            if (!confirmDelete) return setConfirmDelete(true);
            await deleteEvent(existing.id);
            closeTo('/calendar');
          }}
        />
      ) : null}
    </Screen>
  );
}

function PrepRow({
  title,
  detail,
  assignee,
  done,
  onRemove,
}: {
  title: string;
  detail: string;
  assignee?: ReturnType<ReturnType<typeof useHousehold>['memberById']>;
  done?: boolean;
  onRemove?: () => void;
}) {
  const p = usePalette();
  return (
    <View style={[styles.prepRow, { backgroundColor: done ? p.doneSoft : p.surface, borderColor: p.border }]}>
      <View style={[styles.check, { borderColor: done ? p.done : p.textFaint }, done && { backgroundColor: p.done }]}>
        {done ? <Icon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={12} color="#fff" /> : null}
      </View>
      <View style={styles.flex1}>
        <Text variant="label" color={done ? p.textMuted : p.text} style={done && { textDecorationLine: 'line-through' }}>
          {title}
        </Text>
        <Text variant="caption" color={p.textMuted}>
          {detail}
        </Text>
      </View>
      <Avatar member={assignee} />
      {onRemove ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${title}`} hitSlop={8} onPress={onRemove}>
          <Icon name={{ ios: 'xmark', android: 'close', web: 'close' }} size={16} color={p.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

function AddPrep({ onAdd }: { onAdd: (d: PrepDraft) => void }) {
  const p = usePalette();
  const { members, me } = useHousehold();
  const [title, setTitle] = useState('');
  const [offset, setOffset] = useState<number>(1);
  const [assignee, setAssignee] = useState<string>('');
  const [effort, setEffort] = useState(2);

  const add = () => {
    if (!title.trim()) return;
    onAdd({ title: title.trim(), offset_days: offset, effort, assignee: assignee || null });
    setTitle('');
  };

  return (
    <View style={[styles.addBox, { borderColor: p.border }]}>
      <Field
        label="Add a lead-up task"
        value={title}
        onChangeText={setTitle}
        placeholder="e.g. Buy a gift"
        returnKeyType="done"
        onSubmitEditing={add}
      />
      <View style={styles.suggestions}>
        {SUGGESTIONS.map((s) => (
          <Pressable key={s} onPress={() => setTitle(s)} style={[styles.suggestion, { backgroundColor: p.surfaceAlt }]}>
            <Text variant="caption" color={p.textMuted}>
              {s}
            </Text>
          </Pressable>
        ))}
      </View>
      <FormRow label="Due">
        <ChipGroup value={offset} onChange={setOffset} options={PREP_OFFSETS.map((d) => ({ value: d, label: offsetLabel(d) }))} />
      </FormRow>
      <FormRow label="Who">
        <ChipGroup
          value={assignee}
          onChange={setAssignee}
          options={[
            { value: '', label: 'Anyone' },
            ...members.map((m) => ({ value: m.user_id, label: m.user_id === me?.user_id ? 'Me' : m.display_name })),
          ]}
        />
      </FormRow>
      <FormRow label="Effort">
        <ChipGroup value={effort} onChange={setEffort} options={[1, 2, 3, 4, 5].map((e) => ({ value: e, label: String(e) }))} />
      </FormRow>
      <Button kind="secondary" title="Add to lead-up" icon={{ ios: 'plus', android: 'add', web: 'add' }} disabled={!title.trim()} onPress={add} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  left: { alignSelf: 'flex-start', marginTop: -space.md },
  prepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  check: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  addBox: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.lg, padding: space.lg, gap: space.md },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -space.xs },
  suggestion: { paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill },
});
