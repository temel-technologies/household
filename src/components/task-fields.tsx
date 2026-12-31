import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { MonthGrid, MonthNav, monthTitle } from '@/components/month-grid';
import { ChipGroup, Field, FormRow, Text } from '@/components/ui';
import { ISODate, relativeDay, startOfMonth, WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { defaultRemindDays, EFFORT_LABEL } from '@/lib/defaults';
import { duePresets } from '@/lib/quick-add';
import { describeRule, Frequency, WINDOW_OPTIONS, windowKindLabel } from '@/lib/recurrence';
import { dueBy, dueOf, onDayOfMonth, onlyOn, repeating, withWindowKind } from '@/lib/task-draft';
import type { TaskDraft } from '@/lib/types';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

type Pick = { draft: TaskDraft; onChange: (patch: Partial<TaskDraft>) => void };

const NONE = 'none';
const OTHER = 'other';

/** Quick dates, plus a month to pick any other day from. */
export function DuePicker({ due, onChange }: { due: ISODate | null; onChange: (due: ISODate | null) => void }) {
  const p = usePalette();
  const { today } = useHousehold();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(startOfMonth(due ?? today));
  const presets = duePresets(today);
  const known = presets.some((x) => x.due === due);

  return (
    <View style={styles.stack}>
      <ChipGroup
        value={due ?? NONE}
        onChange={(v) => {
          if (v === OTHER) return setOpen((o) => !o);
          setOpen(false);
          onChange(v === NONE ? null : v);
        }}
        options={[
          ...presets.map((x) => ({ value: x.due ?? NONE, label: x.label })),
          ...(due && !known ? [{ value: due, label: relativeDay(due, today) }] : []),
          { value: OTHER, label: open ? 'Hide calendar' : 'Pick a date…' },
        ]}
      />
      {open ? (
        <View style={[styles.calendar, { backgroundColor: p.surface, borderColor: p.border }]}>
          <View style={styles.calendarHead}>
            <Text variant="label">{monthTitle(month)}</Text>
            <MonthNav month={month} onChange={setMonth} onToday={() => setMonth(startOfMonth(today))} />
          </View>
          <MonthGrid
            month={month}
            today={today}
            selected={due}
            min={today}
            onSelect={(d) => {
              onChange(d);
              setOpen(false);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const REPEATS: { value: Frequency; label: string }[] = [
  { value: 'once', label: 'Just once' },
  { value: 'daily', label: 'Every day' },
  { value: 'every_n_days', label: 'Every few days' },
  { value: 'weekly', label: 'Every week' },
  { value: 'fortnightly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Every month' },
];

export function RepeatPicker({ draft, onChange }: Pick) {
  const { today } = useHousehold();
  return (
    <ChipGroup
      value={draft.frequency}
      onChange={(f) => f !== draft.frequency && onChange(repeating(f, today))}
      options={REPEATS}
    />
  );
}

/** The finer timing of a repeating task: which day, or any time that week. */
export function RepeatDetails({ draft, onChange }: Pick) {
  const { today } = useHousehold();
  const { frequency, window_kind } = draft;
  if (frequency === 'once' || frequency === 'daily') return null;
  return (
    <>
      {frequency === 'every_n_days' ? (
        <FormRow label="Every">
          <ChipGroup
            value={draft.interval_days ?? 3}
            onChange={(interval_days) => onChange({ interval_days })}
            options={[...new Set([2, 3, 4, 5, 7, 10, 14, draft.interval_days ?? 3])]
              .sort((a, b) => a - b)
              .map((n) => ({ value: n, label: `${n} days` }))}
          />
        </FormRow>
      ) : null}
      <FormRow label="When can it be done">
        <ChipGroup
          value={window_kind}
          onChange={(k) => onChange(withWindowKind(draft, k, today))}
          options={WINDOW_OPTIONS[frequency].map((k) => ({
            value: k,
            label: k === 'day' && frequency !== 'monthly' && frequency !== 'every_n_days' ? 'On a set day' : windowKindLabel(k, frequency),
          }))}
        />
      </FormRow>
      {window_kind === 'day' && (frequency === 'weekly' || frequency === 'fortnightly') ? (
        <FormRow label="Day">
          <ChipGroup
            value={draft.weekday ?? weekday(today)}
            onChange={(d) => onChange({ weekday: d })}
            options={[1, 2, 3, 4, 5, 6, 0].map((d) => ({ value: d, label: WEEKDAY_SHORT[d] }))}
          />
        </FormRow>
      ) : null}
      {window_kind === 'day' && frequency === 'monthly' ? (
        <Field
          label="Day of the month"
          value={String(Number(draft.start_date.slice(8, 10)))}
          keyboardType="number-pad"
          selectTextOnFocus
          onChangeText={(t) => onChange(onDayOfMonth(draft, Number(t.replace(/\D/g, '').slice(-2)), today))}
          hint="Short months use their last day."
        />
      ) : null}
    </>
  );
}

export function WhoPicker({ draft, onChange }: Pick) {
  const { members, me } = useHousehold();
  return (
    <ChipGroup
      value={draft.default_assignee ?? ''}
      onChange={(id) => onChange({ default_assignee: id || null })}
      options={[
        { value: '', label: 'Anyone' },
        ...members.map((m) => ({ value: m.user_id, label: m.user_id === me?.user_id ? 'Me' : m.display_name })),
      ]}
    />
  );
}

export function EffortPicker({ draft, onChange }: Pick) {
  return (
    <ChipGroup
      value={draft.effort}
      onChange={(effort) =>
        onChange({
          effort,
          // big jobs get an earlier heads-up, unless it was already changed
          ...(draft.remind_days_before === defaultRemindDays(draft.effort) ? { remind_days_before: defaultRemindDays(effort) } : {}),
        })
      }
      options={[1, 2, 3, 4, 5].map((e) => ({ value: e, label: EFFORT_LABEL[e] }))}
    />
  );
}

/** Everything about a task, laid out to tap. Used when adding with the form and when editing. */
export function TaskFields({ draft, onChange, onSubmit, editing }: Pick & { onSubmit?: () => void; editing?: boolean }) {
  const { today } = useHousehold();
  const once = draft.frequency === 'once';
  const due = dueOf(draft);
  return (
    <>
      <Field
        label="Task"
        value={draft.title}
        onChangeText={(title) => onChange({ title })}
        placeholder="e.g. Gift for the new baby"
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={onSubmit}
      />
      {once ? (
        <FormRow label="When">
          <DuePicker due={due} onChange={(d) => onChange(dueBy(d, today))} />
        </FormRow>
      ) : null}
      {once && due ? (
        <FormRow label="Can be done">
          <ChipGroup
            value={draft.window_kind === 'day' ? 'day' : 'span'}
            onChange={(k) => onChange(k === 'day' ? onlyOn(due) : dueBy(due, today))}
            options={[
              { value: 'span', label: 'Any time before then' },
              { value: 'day', label: 'Only on that day' },
            ]}
          />
        </FormRow>
      ) : null}
      {editing && once && due && draft.window_kind === 'span' ? (
        <DateField
          label="Show it on the list from"
          value={draft.start_date}
          onChange={(start_date) => onChange({ start_date })}
        />
      ) : null}
      <FormRow label="Repeats">
        <RepeatPicker draft={draft} onChange={onChange} />
      </FormRow>
      <RepeatDetails draft={draft} onChange={onChange} />
      <FormRow label="Who">
        <WhoPicker draft={draft} onChange={onChange} />
      </FormRow>
      <FormRow label="Effort" hint={`Counts as ${draft.effort} point${draft.effort === 1 ? '' : 's'} in the log.`}>
        <EffortPicker draft={draft} onChange={onChange} />
      </FormRow>
      {!once || due ? (
        <FormRow label="Heads-up before it starts" hint="Shows in evening planning, so big jobs don't sneak up on you.">
          <ChipGroup
            value={draft.remind_days_before}
            onChange={(remind_days_before) => onChange({ remind_days_before })}
            options={[0, 1, 2, 3, 7].map((d) => ({ value: d, label: d === 0 ? 'None' : `${d} day${d === 1 ? '' : 's'}` }))}
          />
        </FormRow>
      ) : null}
      <Field label="Notes" value={draft.notes ?? ''} onChangeText={(notes) => onChange({ notes })} placeholder="Optional" multiline />
    </>
  );
}

/** Short answers for the summary tiles. */
export function whenLabel(draft: TaskDraft, today: ISODate): string {
  const due = dueOf(draft);
  if (!due) return 'No date yet';
  const day = relativeDay(due, today);
  return draft.window_kind === 'day' || day === 'Today' || day === 'Tomorrow' ? day : `By ${day}`;
}

export const repeatLabel = (draft: TaskDraft) => (draft.frequency === 'once' ? 'Just once' : describeRule(draft));

const styles = StyleSheet.create({
  stack: { gap: space.sm },
  calendar: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.sm, gap: space.xs },
  calendarHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.sm },
});
