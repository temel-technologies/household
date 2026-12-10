import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, Button, Card, ChipGroup, Field, FormRow, PageHeader, Screen, Text } from '@/components/ui';
import { closeTo } from '@/lib/navigation';
import { addDays, ISODate, WEEKDAY_SHORT } from '@/lib/dates';
import { defaultRemindDays, EFFORT_LABEL } from '@/lib/defaults';
import {
  describeRule,
  Frequency,
  FREQUENCY_LABEL,
  RecurrenceRule,
  WINDOW_OPTIONS,
  windowKindLabel,
  windowLabel,
  WindowKind,
  windowsBetween,
} from '@/lib/recurrence';
import type { TaskDraft } from '@/lib/types';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function TaskEditor() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { tasks, today, members, me, saveTask, archiveTask } = useHousehold();
  const existing = tasks.find((t) => t.id === id);
  const isNew = !existing;

  const [title, setTitle] = useState(existing?.title ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [effort, setEffort] = useState(existing?.effort ?? 2);
  const [frequency, setFrequency] = useState<Frequency>(existing?.frequency ?? 'weekly');
  const [windowKind, setWindowKind] = useState<WindowKind>(existing?.window_kind ?? 'week');
  const [intervalDays, setIntervalDays] = useState(existing?.interval_days ?? 3);
  const [weekdayValue, setWeekdayValue] = useState(existing?.weekday ?? 6);
  const [startDate, setStartDate] = useState<ISODate>(existing?.start_date ?? today);
  const [dueDate, setDueDate] = useState<ISODate>(existing?.due_date ?? addDays(today, 6));
  const [remind, setRemind] = useState(existing?.remind_days_before ?? defaultRemindDays(existing?.effort ?? 2));
  const [remindTouched, setRemindTouched] = useState(!isNew);
  const [assignee, setAssignee] = useState<string>(existing?.default_assignee ?? '');
  const [busy, setBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // titles added in this visit; the form stays open after each one so you can keep going
  const [added, setAdded] = useState<string[]>([]);

  const chooseFrequency = (f: Frequency) => {
    setFrequency(f);
    if (!WINDOW_OPTIONS[f].includes(windowKind)) setWindowKind(WINDOW_OPTIONS[f][0]);
  };

  const chooseEffort = (e: number) => {
    setEffort(e);
    if (!remindTouched) setRemind(defaultRemindDays(e));
  };

  const rule: RecurrenceRule = {
    frequency,
    window_kind: windowKind,
    interval_days: frequency === 'every_n_days' ? intervalDays : null,
    weekday: (frequency === 'weekly' || frequency === 'fortnightly') && windowKind === 'day' ? weekdayValue : null,
    start_date: startDate,
    due_date: frequency === 'once' && windowKind === 'span' ? dueDate : null,
  };

  const datesValid = ISO_RE.test(startDate) && (rule.due_date == null || (ISO_RE.test(rule.due_date) && rule.due_date >= startDate));

  const nextWindow = datesValid ? (windowsBetween(rule, today, addDays(today, 62))[0] ?? null) : null;

  const save = async () => {
    setBusy(true);
    setError(null);
    const draft: TaskDraft = {
      title: title.trim(),
      notes: notes.trim() || null,
      effort,
      ...rule,
      interval_days: rule.interval_days ?? null,
      weekday: rule.weekday ?? null,
      due_date: rule.due_date ?? null,
      remind_days_before: remind,
      default_assignee: assignee || null,
    };
    try {
      await saveTask(draft, existing?.id);
      if (!isNew) {
        closeTo('/tasks');
        return;
      }
      // keep timing, effort and assignee (handy for similar chores); clear the text
      setAdded((prev) => [...prev, draft.title]);
      setTitle('');
      setNotes('');
      setBusy(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const showWeekday = (frequency === 'weekly' || frequency === 'fortnightly') && windowKind === 'day';
  const showDayOfMonth = frequency === 'monthly' && windowKind === 'day';

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={isNew ? (added.length ? `New task · ${added.length} added` : 'New task') : 'Edit task'}
          title={title.trim() || (added.length ? 'Next task' : 'Untitled')}
          right={
            <Button
              small
              kind={added.length ? 'primary' : 'secondary'}
              title={added.length ? 'Done' : 'Cancel'}
              onPress={() => closeTo('/tasks')}
            />
          }
        />
      }>
      {added.length ? (
        <Banner
          title={`Added “${added[added.length - 1]}”`}
          body={
            added.length > 1
              ? `Also added: ${added.slice(0, -1).join(', ')}. Type the next one, or tap Done.`
              : 'Type the next one, or tap Done. Timing and effort are kept from the last task.'
          }
        />
      ) : null}
      <Field
        key={`title-${added.length}`}
        label="Task"
        value={title}
        onChangeText={setTitle}
        placeholder={added.length ? 'Next task…' : 'e.g. Change bed sheets'}
        autoFocus={isNew}
        returnKeyType="done"
        onSubmitEditing={title.trim() && datesValid && !busy ? save : undefined}
      />

      <FormRow label="Effort" hint={`${EFFORT_LABEL[effort]} — counts as ${effort} point${effort === 1 ? '' : 's'} in the log.`}>
        <ChipGroup value={effort} onChange={chooseEffort} options={[1, 2, 3, 4, 5].map((e) => ({ value: e, label: `${e} · ${EFFORT_LABEL[e]}` }))} />
      </FormRow>

      <FormRow label="How often">
        <ChipGroup
          value={frequency}
          onChange={chooseFrequency}
          options={(Object.keys(FREQUENCY_LABEL) as Frequency[]).map((f) => ({ value: f, label: FREQUENCY_LABEL[f] }))}
        />
      </FormRow>

      {frequency === 'every_n_days' ? (
        <FormRow label="Every">
          <ChipGroup value={intervalDays} onChange={setIntervalDays} options={[2, 3, 4, 5, 7, 10, 14].map((n) => ({ value: n, label: `${n} days` }))} />
        </FormRow>
      ) : null}

      {WINDOW_OPTIONS[frequency].length > 1 ? (
        <FormRow label="When can it be done" hint="Vague is fine — it stays on the list until the window closes.">
          <ChipGroup
            value={windowKind}
            onChange={setWindowKind}
            options={WINDOW_OPTIONS[frequency].map((k) => ({ value: k, label: windowKindLabel(k, frequency, weekdayValue) }))}
          />
        </FormRow>
      ) : null}

      {showWeekday ? (
        <FormRow label="Day">
          <ChipGroup value={weekdayValue} onChange={setWeekdayValue} options={[1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: d, label: WEEKDAY_SHORT[d] }))} />
        </FormRow>
      ) : null}

      {frequency === 'once' ? (
        <View style={styles.row}>
          <View style={styles.flex}>
            <Field label={windowKind === 'span' ? 'From' : 'Date'} value={startDate} onChangeText={setStartDate} placeholder="YYYY-MM-DD" />
          </View>
          {windowKind === 'span' ? (
            <View style={styles.flex}>
              <Field label="Due by" value={dueDate} onChangeText={setDueDate} placeholder="YYYY-MM-DD" />
            </View>
          ) : null}
        </View>
      ) : null}

      {showDayOfMonth ? (
        <Field
          label="Day of month"
          value={String(Number(startDate.slice(8, 10)))}
          keyboardType="number-pad"
          onChangeText={(t) => {
            const n = Math.min(31, Math.max(1, Number(t.replace(/\D/g, '')) || 1));
            // anchor in January (31 days) so any day of month is a valid date; past start dates are fine for monthly
            setStartDate(`${today.slice(0, 4)}-01-${String(n).padStart(2, '0')}`);
          }}
          hint="Short months use their last day."
        />
      ) : null}

      <FormRow label="Heads-up before it starts" hint="Shows in evening planning and the reminder, so big jobs don't sneak up on you.">
        <ChipGroup
          value={remind}
          onChange={(v) => {
            setRemind(v);
            setRemindTouched(true);
          }}
          options={[0, 1, 2, 3, 7].map((d) => ({ value: d, label: d === 0 ? 'None' : `${d} day${d === 1 ? '' : 's'}` }))}
        />
      </FormRow>

      <FormRow label="Usually done by">
        <ChipGroup
          value={assignee}
          onChange={setAssignee}
          options={[
            { value: '', label: 'Anyone' },
            ...members.map((m) => ({ value: m.user_id, label: m.user_id === me?.user_id ? 'Me' : m.display_name })),
          ]}
        />
      </FormRow>

      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional" multiline />

      <Card>
        <Text variant="label">{datesValid ? describeRule(rule) : 'Check the dates (YYYY-MM-DD)'}</Text>
        <Text variant="caption" color={p.textMuted}>
          {nextWindow
            ? `Next: ${windowLabel(nextWindow, today)} (${nextWindow.start}${nextWindow.end !== nextWindow.start ? ` → ${nextWindow.end}` : ''})`
            : 'No upcoming occurrence.'}
        </Text>
      </Card>

      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}

      <Button title={isNew ? 'Add task' : 'Save changes'} onPress={save} disabled={!title.trim() || !datesValid} loading={busy} />

      {existing ? (
        <Button
          kind="danger"
          title={confirmArchive ? 'Tap again to remove (history is kept)' : 'Remove task'}
          onPress={async () => {
            if (!confirmArchive) return setConfirmArchive(true);
            await archiveTask(existing.id);
            closeTo('/tasks');
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
});
