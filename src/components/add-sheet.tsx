import { ComponentRef, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  DuePicker,
  EffortPicker,
  RepeatDetails,
  repeatLabel,
  RepeatPicker,
  TaskFields,
  whenLabel,
  WhoPicker,
} from '@/components/task-fields';
import { Banner, Button, Segmented, Text } from '@/components/ui';
import type { ISODate } from '@/lib/dates';
import { EFFORT_LABEL } from '@/lib/defaults';
import { parseTasks, toTaskDraft } from '@/lib/quick-add';
import { blankDraft, draftNote, dueBy, dueOf } from '@/lib/task-draft';
import type { TaskDraft } from '@/lib/types';
import { useHousehold } from '@/providers/household';
import { fonts, radius, space, usePalette } from '@/theme';

const STARTERS = ['Gift for', 'Book', 'Call', 'Return', 'Pay', 'Fix'];

type Fact = 'when' | 'repeat' | 'who' | 'effort';
type Added = { ids: string[]; titles: string[]; note: string };

/** Add tasks by typing them loosely, or by filling in the form. What's there carries over between the two. */
export function AddSheet({ open, day, onClose }: { open: boolean; day: ISODate | null; onClose: () => void }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { today, members, me, addTasks, removeTasks } = useHousehold();
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  const [mode, setMode] = useState<'type' | 'form'>('type');
  const [text, setText] = useState('');
  // what was tapped rather than typed, per task in the order they were typed
  const [picked, setPicked] = useState<Partial<TaskDraft>[]>([]);
  const [panel, setPanel] = useState<{ index: number; fact: Fact } | null>(null);
  // the form works through these one at a time
  const [queue, setQueue] = useState<TaskDraft[]>([]);
  const [edited, setEdited] = useState(false);
  const [added, setAdded] = useState<Added | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const read = (value: string) =>
    parseTasks(value, { today, members, me: me?.user_id ?? null }).map((q) => {
      const d = toTaskDraft(q, today);
      return day && !q.due && !q.repeat ? { ...d, ...dueBy(day, today) } : d;
    });

  const drafts = useMemo(
    () => read(text).map((d, i) => ({ ...d, ...picked[i] })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read only depends on these
    [text, picked, today, members, me, day],
  );
  const blank = () => blankDraft(today, day);
  const current = queue[0] ?? blank();

  const type = (value: string) => {
    setText(value);
    const count = read(value).length;
    if (picked.length > count) setPicked(picked.slice(0, count));
    if (panel && panel.index >= count) setPanel(null);
  };

  const pick = (index: number, patch: Partial<TaskDraft>) =>
    setPicked((prev) => Array.from({ length: Math.max(prev.length, index + 1) }, (_, i) => (i === index ? { ...prev[i], ...patch } : (prev[i] ?? {}))));

  const switchTo = (next: 'type' | 'form') => {
    if (next === mode) return;
    setPanel(null);
    setMode(next);
    if (next === 'form') {
      setQueue(drafts.length ? drafts : [blank()]);
      setEdited(false);
    } else if (edited) {
      const named = queue.filter((d) => d.title.trim());
      const value = named.map((d) => d.title.trim()).join('\n');
      setText(value);
      // only carry the choices over when each title still reads as one task
      const same = read(value).length === named.length;
      setPicked(same ? named.map(({ title: _, ...rest }) => rest) : []);
    }
  };

  const save = async (list: TaskDraft[], then: () => void) => {
    const ready = list.map((d) => ({ ...d, title: d.title.trim(), notes: d.notes?.trim() || null })).filter((d) => d.title);
    if (!ready.length || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ids = await addTasks(ready);
      setAdded({
        ids,
        titles: ready.map((d) => d.title),
        note: ready.length === 1 ? draftNote(ready[0], today) : ready.map((d) => d.title).join(', '),
      });
      then();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const addTyped = () =>
    save(drafts, () => {
      setText('');
      setPicked([]);
      setPanel(null);
      input.current?.focus();
    });

  const addForm = () =>
    save([current], () => {
      const rest = queue.slice(1);
      setQueue(rest.length ? rest : [blank()]);
      setEdited(true);
    });

  const undo = async () => {
    if (!added || busy) return;
    setBusy(true);
    setError(null);
    try {
      await removeTasks(added.ids);
      setAdded(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setAdded(null);
    setError(null);
    setPanel(null);
    onClose();
  };

  return (
    <Modal
      visible={open}
      transparent
      // the backdrop and sheet animate themselves, so onShow (and typing) doesn't wait
      animationType="none"
      onRequestClose={close}
      // autoFocus is lost while the modal opens on web, so focus once it's up
      onShow={() => input.current?.focus()}
      statusBarTranslucent
      navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Animated.View entering={FadeIn.duration(150)} style={StyleSheet.absoluteFill}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={[StyleSheet.absoluteFill, styles.backdrop]} />
        </Animated.View>
        <Animated.View
          // on web an entering view starts hidden, and hidden inputs can't take focus
          entering={Platform.OS === 'web' ? undefined : SlideInDown.duration(220)}
          style={[styles.sheet, { backgroundColor: p.bg, paddingBottom: insets.bottom + space.xl, marginTop: insets.top + space.xl }]}>
          <View style={styles.head}>
            <Text variant="title">What needs doing?</Text>
            <Button small kind="ghost" title="Done" onPress={close} />
          </View>

          <Segmented
            value={mode}
            onChange={switchTo}
            options={[
              { value: 'type', label: 'Just type it' },
              { value: 'form', label: 'Fill in the form' },
            ]}
          />

          {added ? (
            <View accessibilityLiveRegion="polite" style={[styles.added, { backgroundColor: p.doneSoft }]}>
              <View style={styles.flex}>
                <Text variant="label" color={p.accent} numberOfLines={2}>
                  {added.titles.length === 1 ? `Added “${added.titles[0]}”` : `Added ${added.titles.length} tasks`}
                </Text>
                <Text variant="caption" numberOfLines={3}>
                  {added.note}
                </Text>
              </View>
              <Button small kind="ghost" title="Undo" disabled={busy} onPress={undo} />
            </View>
          ) : null}
          {error ? <Banner tone="error" title="That didn't save" body={error} /> : null}

          {mode === 'type' ? (
            <>
              <View style={styles.entry}>
                <TextInput
                  ref={input}
                  autoFocus
                  multiline
                  accessibilityLabel="Tasks to add"
                  value={text}
                  onChangeText={type}
                  placeholder={added ? 'Next one…' : 'Gift for the new baby by Saturday'}
                  placeholderTextColor={p.textMuted}
                  submitBehavior="submit"
                  returnKeyType="done"
                  onSubmitEditing={Platform.OS === 'web' ? undefined : addTyped}
                  // on web Enter adds and Shift+Enter starts a new line
                  onKeyPress={(e) => {
                    const key = e.nativeEvent as { key: string; shiftKey?: boolean; isComposing?: boolean };
                    if (Platform.OS !== 'web' || key.key !== 'Enter' || key.shiftKey || key.isComposing) return;
                    e.preventDefault();
                    addTyped();
                  }}
                  style={[styles.input, growOnWeb, { color: p.text, backgroundColor: p.surface, borderColor: p.accent }]}
                />
                <Button
                  title={drafts.length > 1 ? `Add ${drafts.length}` : 'Add'}
                  disabled={!drafts.length}
                  loading={busy}
                  onPress={addTyped}
                  style={styles.addButton}
                />
              </View>
              {drafts.length ? (
                <ScrollView style={styles.shrink} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
                  {drafts.map((d, i) => (
                    <Preview
                      key={i}
                      draft={d}
                      several={drafts.length > 1}
                      open={panel?.index === i ? panel.fact : null}
                      onOpen={(fact) => setPanel(fact ? { index: i, fact } : null)}
                      onChange={(patch) => pick(i, patch)}
                    />
                  ))}
                </ScrollView>
              ) : (
                <View style={styles.list}>
                  <Text variant="caption" color={p.textMuted}>
                    Say it how you’d text it, one thing or several. Dates, repeats and names are picked up for you. Start with:
                  </Text>
                  <View style={styles.starters}>
                    {STARTERS.map((s) => (
                      <Button
                        key={s}
                        small
                        kind="secondary"
                        title={`${s}…`}
                        onPress={() => {
                          type(`${s} `);
                          input.current?.focus();
                        }}
                      />
                    ))}
                  </View>
                </View>
              )}
            </>
          ) : (
            <>
              <ScrollView style={styles.shrink} contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
                {queue.length > 1 ? (
                  <Text variant="caption" color={p.textMuted}>
                    Then: {queue.slice(1).map((d) => d.title).join(', ')}
                  </Text>
                ) : null}
                <TaskFields
                  draft={current}
                  onSubmit={addForm}
                  onChange={(patch) => {
                    setEdited(true);
                    setQueue([{ ...current, ...patch }, ...queue.slice(1)]);
                  }}
                />
              </ScrollView>
              <Button title="Add task" disabled={!current.title.trim()} loading={busy} onPress={addForm} />
            </>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** How a typed task was understood; tap any part to change it. */
function Preview({
  draft,
  several,
  open,
  onOpen,
  onChange,
}: {
  draft: TaskDraft;
  several: boolean;
  open: Fact | null;
  onOpen: (fact: Fact | null) => void;
  onChange: (patch: Partial<TaskDraft>) => void;
}) {
  const p = usePalette();
  const { today, me, memberById } = useHousehold();
  const once = draft.frequency === 'once';
  const who = draft.default_assignee === null ? 'Anyone' : draft.default_assignee === me?.user_id ? 'Me' : (memberById(draft.default_assignee)?.display_name ?? 'Anyone');
  const facts: { key: Fact; label: string; value: string }[] = [
    ...(once ? [{ key: 'when' as const, label: 'When', value: whenLabel(draft, today) }] : []),
    { key: 'repeat', label: 'Repeats', value: repeatLabel(draft) },
    { key: 'who', label: 'Who', value: who },
    { key: 'effort', label: 'Effort', value: EFFORT_LABEL[draft.effort] },
  ];
  return (
    <View style={[styles.preview, several && [styles.previewBox, { borderColor: p.border }]]}>
      <Text variant="label">{draft.title}</Text>
      <View style={styles.facts}>
        {facts.map((f) => {
          const on = open === f.key;
          return (
            <Pressable
              key={f.key}
              accessibilityRole="button"
              accessibilityLabel={`${f.label}: ${f.value}. Change`}
              accessibilityState={{ expanded: on }}
              onPress={() => onOpen(on ? null : f.key)}
              style={({ pressed }) => [
                styles.fact,
                { borderColor: on ? p.accent : p.border, backgroundColor: on ? p.accentSoft : p.surface },
                pressed && { opacity: 0.8 },
              ]}>
              <Text variant="caption" color={p.textMuted} style={styles.factLabel}>
                {f.label}
              </Text>
              <Text variant="label" numberOfLines={2}>
                {f.value}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {open === 'when' && once ? (
        <DuePicker due={dueOf(draft)} onChange={(due) => onChange(dueBy(due, today))} />
      ) : open === 'repeat' ? (
        <>
          <RepeatPicker draft={draft} onChange={onChange} />
          <RepeatDetails draft={draft} onChange={onChange} />
        </>
      ) : open === 'who' ? (
        <WhoPicker draft={draft} onChange={onChange} />
      ) : open === 'effort' ? (
        <EffortPicker draft={draft} onChange={onChange} />
      ) : null}
      {several ? null : (
        <Text variant="caption" color={p.textMuted}>
          {draftNote(draft, today)}
        </Text>
      )}
    </View>
  );
}

/** Supabase errors are plain objects with a message, not Error instances. */
function messageOf(e: unknown): string {
  const message = (e as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : 'Something went wrong. Try again.';
}

/** Native inputs grow with their text; browsers need telling (older ones scroll inside the box instead). */
const growOnWeb = Platform.OS === 'web' ? ({ fieldSizing: 'content' } as object) : null;

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  flex: { flex: 1 },
  shrink: { flexGrow: 0, flexShrink: 1 },
  backdrop: { backgroundColor: 'rgba(28,27,25,0.42)' },
  sheet: {
    width: '100%',
    maxWidth: 560,
    flexShrink: 1,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    gap: space.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  added: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderRadius: radius.md, paddingVertical: 10, paddingLeft: 14, paddingRight: 6 },
  entry: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    maxHeight: 132,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    lineHeight: 21,
    fontFamily: fonts.body,
    textAlignVertical: 'top',
  },
  addButton: { height: 52, minWidth: 68 },
  list: { gap: space.md },
  form: { gap: space.lg, paddingBottom: space.sm },
  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  preview: { gap: space.sm },
  previewBox: { borderWidth: 1, borderRadius: radius.lg, padding: space.md },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fact: { flexGrow: 1, flexBasis: '45%', minHeight: 56, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
  factLabel: { fontSize: 12, fontWeight: '600' },
});
