import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { TaskFields } from '@/components/task-fields';
import { Banner, Button, Card, PageHeader, Screen, Text } from '@/components/ui';
import { addDays, ISODate } from '@/lib/dates';
import { closeTo } from '@/lib/navigation';
import { describeRule, NO_DATE, windowLabel, windowsBetween } from '@/lib/recurrence';
import { blankDraft } from '@/lib/task-draft';
import type { Task, TaskDraft } from '@/lib/types';
import { useHousehold } from '@/providers/household';
import { usePalette } from '@/theme';

function draftOf(task: Task): TaskDraft {
  return {
    title: task.title,
    notes: task.notes,
    effort: task.effort,
    frequency: task.frequency,
    window_kind: task.window_kind,
    interval_days: task.interval_days,
    weekday: task.weekday,
    start_date: task.start_date,
    due_date: task.due_date,
    default_assignee: task.default_assignee,
    remind_days_before: task.remind_days_before,
  };
}

/** A real calendar date: not half-typed, and not 31 February. */
const isDate = (s: ISODate) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && addDays(s, 0) === s;

/** Change or remove a task. New ones are added from the bar on the tasks pages. */
export default function TaskEditor() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { tasks, today, saveTask, archiveTask } = useHousehold();
  const existing = tasks.find((t) => t.id === id);

  const [draft, setDraft] = useState<TaskDraft>(() => (existing ? draftOf(existing) : blankDraft(today)));
  const [busy, setBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const datesValid = isDate(draft.start_date) && (!draft.due_date || draft.due_date >= draft.start_date);
  const next = datesValid ? (windowsBetween(draft, today, addDays(today, 62))[0] ?? null) : null;
  const ready = !!draft.title.trim() && datesValid;

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
      closeTo('/tasks');
    } catch (e) {
      const message = (e as { message?: unknown } | null)?.message;
      setError(typeof message === 'string' && message ? message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  };
  const save = () => {
    if (ready) run(() => saveTask({ ...draft, title: draft.title.trim(), notes: draft.notes?.trim() || null }, existing?.id));
  };

  return (
    <Screen
      header={
        <PageHeader
          eyebrow={existing ? 'Edit task' : 'New task'}
          title={draft.title.trim() || 'Untitled'}
          right={<Button small kind="secondary" title="Cancel" onPress={() => closeTo('/tasks')} />}
        />
      }>
      <TaskFields draft={draft} editing onSubmit={save} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />

      <Card>
        <Text variant="label">{datesValid ? describeRule(draft) : 'Check the date it shows from'}</Text>
        <Text variant="caption" color={p.textMuted}>
          {!datesValid
            ? 'It needs to be a real date, on or before the due date.'
            : !next
              ? 'Nothing coming up in the next two months.'
              : next.end === NO_DATE
                ? 'It stays under “No date yet” until you pick one.'
                : `Next: ${windowLabel(next, today)}`}
        </Text>
      </Card>

      {error ? <Banner tone="error" title="Couldn't save" body={error} /> : null}

      <Button title={existing ? 'Save changes' : 'Add task'} onPress={save} disabled={!ready} loading={busy} />

      {existing ? (
        <Button
          kind="danger"
          title={confirmArchive ? 'Tap again to remove (history is kept)' : 'Remove task'}
          onPress={() => (confirmArchive ? run(() => archiveTask(existing.id)) : setConfirmArchive(true))}
        />
      ) : null}
    </Screen>
  );
}
