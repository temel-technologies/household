import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { addDays, ISODate, toISODate } from '@/lib/dates';
import type { TaskTemplate } from '@/lib/defaults';
import { defaultRemindDays } from '@/lib/defaults';
import { enrich, Item } from '@/lib/occurrences';
import { NO_DATE, windowsBetween, windowsToGenerate } from '@/lib/recurrence';
import { supabase } from '@/lib/supabase';
import { prepWindow } from '@/lib/events';
import type { CalendarEvent, EventDraft, Household, Member, Occurrence, PrepDraft, Task, TaskDraft } from '@/lib/types';
import { useAuth } from '@/providers/auth';

/** How far back completed tasks are loaded for the log and stats. */
const HISTORY_DAYS = 120;

export type PastEdit = {
  status: 'done' | 'skipped' | 'missed';
  /** who did it (done only) */
  by: string | null;
  /** who did it with them; the points are split evenly */
  with: string[];
  day: ISODate;
  effort: number;
};

/** A timestamp on `day`: keeps the old time if it was already that day, otherwise now (today) or midday. */
function stampOn(day: ISODate, old: string | null): string {
  if (old && toISODate(new Date(old)) === day) return old;
  if (day === toISODate()) return new Date().toISOString();
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
}

type HouseholdState = {
  loading: boolean;
  error: string | null;
  household: Household | null;
  members: Member[];
  me: Member | null;
  tasks: Task[];
  items: Item[];
  events: CalendarEvent[];
  eventById: (id: string | null | undefined) => CalendarEvent | undefined;
  /** create or update an event; `prep` lead-up tasks are added with it */
  saveEvent: (draft: EventDraft, id?: string, prep?: PrepDraft[]) => Promise<string>;
  deleteEvent: (id: string) => Promise<void>;
  addPrep: (event: CalendarEvent, prep: PrepDraft) => Promise<void>;
  /** edit a lead-up task: name, when it's due, who and effort */
  updatePrep: (task: Task, prep: PrepDraft) => Promise<void>;
  today: ISODate;
  refresh: () => Promise<void>;
  memberById: (id: string | null | undefined) => Member | undefined;
  /** tick it off for whoever did it (you if left out); several people split the points evenly */
  complete: (o: Item, doneBy?: string[]) => Promise<void>;
  reopen: (o: Item) => Promise<void>;
  skip: (o: Item) => Promise<void>;
  /** fix a finished one: change it to done/skipped/missed, who did it, which day, and points */
  editPast: (o: Item, edit: PastEdit) => Promise<void>;
  plan: (o: Item, date: ISODate | null, who?: string) => Promise<void>;
  unplan: (o: Item) => Promise<void>;
  closeOverdue: () => Promise<number>;
  saveTask: (draft: TaskDraft, id?: string) => Promise<void>;
  /** add several at once; returns their ids so it can be undone */
  addTasks: (drafts: TaskDraft[]) => Promise<string[]>;
  /** undo addTasks */
  removeTasks: (ids: string[]) => Promise<void>;
  /** give a one-off a (new) last day; null = no date yet */
  setDue: (o: Item, due: ISODate | null) => Promise<void>;
  archiveTask: (id: string) => Promise<void>;
  addTemplates: (templates: TaskTemplate[]) => Promise<void>;
  updateHousehold: (patch: Partial<Pick<Household, 'name' | 'auto_close_overdue'>>) => Promise<void>;
  updateMe: (patch: Partial<Pick<Member, 'display_name' | 'reminders_enabled' | 'plan_reminder_time' | 'color'>>) => Promise<void>;
};

const HouseholdContext = createContext<HouseholdState | null>(null);

function useToday(): ISODate {
  const [today, setToday] = useState(toISODate());
  useEffect(() => {
    const tick = () => setToday(toISODate());
    const timer = setInterval(tick, 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && tick());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return today;
}

/** Remounts per signed-in user so no state leaks between accounts. */
export function HouseholdProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  return (
    <HouseholdStore key={userId ?? 'signed-out'} userId={userId}>
      {children}
    </HouseholdStore>
  );
}

function HouseholdStore({ userId, children }: PropsWithChildren<{ userId: string | null }>) {
  const today = useToday();

  const [loading, setLoading] = useState(!!userId);
  const [error, setError] = useState<string | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [occurrences, setOccurrences] = useState<Occurrence[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const syncing = useRef(false);

  const fetchAll = useCallback(async (): Promise<{ household: Household | null; tasks: Task[]; occurrences: Occurrence[] }> => {
    if (!userId) return { household: null, tasks: [], occurrences: [] };
    const { data: membership, error: mErr } = await supabase
      .from('household_members')
      .select('household_id')
      .eq('user_id', userId)
      .maybeSingle();
    if (mErr) throw mErr;
    if (!membership) {
      setHousehold(null);
      setMembers([]);
      setTasks([]);
      setOccurrences([]);
      setEvents([]);
      return { household: null, tasks: [], occurrences: [] };
    }
    const hid = membership.household_id as string;
    const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
    const eventsSince = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
    const [h, m, t, o, ev] = await Promise.all([
      supabase.from('households').select('*').eq('id', hid).single(),
      supabase.from('household_members').select('*').eq('household_id', hid).order('joined_at'),
      supabase.from('tasks').select('*').eq('household_id', hid).eq('active', true).order('created_at'),
      supabase
        .from('task_occurrences')
        .select('*')
        .eq('household_id', hid)
        .or(`status.eq.open,completed_at.gte.${since},closed_at.gte.${since}`),
      supabase.from('events').select('*').eq('household_id', hid).gte('event_date', eventsSince).order('event_date'),
    ]);
    for (const r of [h, m, t, o, ev]) if (r.error) throw r.error;
    setHousehold(h.data as Household);
    setMembers(m.data as Member[]);
    setTasks(t.data as Task[]);
    setOccurrences(o.data as Occurrence[]);
    setEvents(ev.data as CalendarEvent[]);
    return { household: h.data as Household, tasks: t.data as Task[], occurrences: o.data as Occurrence[] };
  }, [userId]);

  /** Create any missing occurrences and auto-close overdue ones if the household opted in. */
  const sync = useCallback(
    async (snapshot: { household: Household | null; tasks: Task[]; occurrences: Occurrence[] }) => {
      const { household: h, tasks: ts, occurrences: os } = snapshot;
      if (!h || syncing.current) return false;
      syncing.current = true;
      try {
        let changed = false;
        const existing = new Set(os.map((o) => `${o.task_id}|${o.window_start}`));
        const rows = ts.flatMap((t) =>
          windowsToGenerate(t, today, t.remind_days_before)
            .filter((w) => !existing.has(`${t.id}|${w.start}`))
            .map((w) => ({
              household_id: h.id,
              task_id: t.id,
              window_start: w.start,
              window_end: w.end,
              effort: t.effort,
              planned_by: t.default_assignee,
            })),
        );
        if (rows.length) {
          const { error: e } = await supabase
            .from('task_occurrences')
            .upsert(rows, { onConflict: 'task_id,window_start', ignoreDuplicates: true });
          if (e) throw e;
          changed = true;
        }
        if (h.auto_close_overdue && os.some((o) => o.status === 'open' && o.window_end < today)) {
          const { error: e } = await supabase
            .from('task_occurrences')
            .update({ status: 'missed', closed_at: new Date().toISOString() })
            .eq('household_id', h.id)
            .eq('status', 'open')
            .lt('window_end', today);
          if (e) throw e;
          changed = true;
        }
        return changed;
      } finally {
        syncing.current = false;
      }
    },
    [today],
  );

  const refresh = useCallback(async () => {
    try {
      const snap = await fetchAll();
      if (await sync(snap)) await fetchAll();
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [fetchAll, sync]);

  // initial load, and again whenever the user or the day changes
  useEffect(() => {
    if (!userId) return;
    // refresh() only sets state after awaiting the network, so this doesn't cascade renders
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [userId, today, refresh]);

  // refetch when the tab/app comes back to the foreground
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onFocus = () => refresh();
      window.addEventListener('focus', onFocus);
      return () => window.removeEventListener('focus', onFocus);
    }
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  // live updates from the partner
  const householdId = household?.id;
  useEffect(() => {
    if (!householdId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const debounced = () => {
      clearTimeout(timer);
      timer = setTimeout(() => fetchAll().catch(() => {}), 300);
    };
    const channel = supabase
      .channel(`household:${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_occurrences', filter: `household_id=eq.${householdId}` }, debounced)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `household_id=eq.${householdId}` }, debounced)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `household_id=eq.${householdId}` }, debounced)
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [householdId, fetchAll]);

  /** Apply a change locally right away, then persist; on failure reload from the server. */
  const patchOccurrence = useCallback(
    async (id: string, patch: Partial<Occurrence>) => {
      setOccurrences((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
      const { error: e } = await supabase.from('task_occurrences').update(patch).eq('id', id);
      if (e) {
        setError(e.message);
        await fetchAll();
      }
    },
    [fetchAll],
  );

  const value = useMemo<HouseholdState>(() => {
    const me = members.find((m) => m.user_id === userId) ?? null;
    const items = enrich(occurrences, tasks);

    const prepRow = (event: { id: string; event_date: string }, prep: PrepDraft) => {
      const w = prepWindow(event.event_date, prep.offset_days, today);
      return {
        household_id: household!.id,
        title: prep.title.trim(),
        effort: prep.effort,
        frequency: 'once' as const,
        window_kind: 'span' as const,
        start_date: w.start,
        due_date: w.due,
        default_assignee: prep.assignee,
        remind_days_before: 0,
        event_id: event.id,
        event_offset_days: prep.offset_days,
      };
    };

    return {
      loading,
      error,
      household,
      members,
      me,
      tasks,
      items,
      today,
      refresh,
      memberById: (id) => members.find((m) => m.user_id === id),
      events,
      eventById: (id) => (id ? events.find((e) => e.id === id) : undefined),

      saveEvent: async (draft, id, prep = []) => {
        if (!household) throw new Error('No household');
        const row = { ...draft, title: draft.title.trim(), notes: draft.notes?.trim() || null };
        if (id) {
          const before = events.find((e) => e.id === id);
          const { error: e } = await supabase.from('events').update(row).eq('id', id);
          if (e) throw e;
          // Date moved: move the lead-up tasks with it (claims are kept).
          if (before && before.event_date !== draft.event_date) {
            for (const t of tasks.filter((x) => x.event_id === id && x.event_offset_days !== null)) {
              const w = prepWindow(draft.event_date, t.event_offset_days!, today);
              const { error: te } = await supabase.from('tasks').update({ start_date: w.start, due_date: w.due }).eq('id', t.id);
              if (te) throw te;
              await supabase
                .from('task_occurrences')
                .update({ window_start: w.start, window_end: w.due })
                .eq('task_id', t.id)
                .eq('status', 'open');
            }
          }
          if (prep.length) {
            const { error: pe } = await supabase.from('tasks').insert(prep.map((x) => prepRow({ id, event_date: draft.event_date }, x)));
            if (pe) throw pe;
          }
          await refresh();
          return id;
        }
        const { data, error: e } = await supabase
          .from('events')
          .insert({ ...row, household_id: household.id })
          .select('id')
          .single();
        if (e) throw e;
        const newId = data.id as string;
        if (prep.length) {
          const { error: pe } = await supabase.from('tasks').insert(prep.map((x) => prepRow({ id: newId, event_date: draft.event_date }, x)));
          if (pe) throw pe;
        }
        await refresh();
        return newId;
      },

      deleteEvent: async (id) => {
        // Stop any unfinished lead-up tasks; finished ones stay in the log.
        const linked = tasks.filter((t) => t.event_id === id).map((t) => t.id);
        if (linked.length) {
          await supabase.from('tasks').update({ active: false }).in('id', linked);
          await supabase.from('task_occurrences').delete().in('task_id', linked).eq('status', 'open');
        }
        const { error: e } = await supabase.from('events').delete().eq('id', id);
        if (e) throw e;
        await refresh();
      },

      addPrep: async (event, prep) => {
        const { error: e } = await supabase.from('tasks').insert(prepRow(event, prep));
        if (e) throw e;
        await refresh();
      },

      updatePrep: async (task, prep) => {
        const event = events.find((x) => x.id === task.event_id);
        if (!event) throw new Error('This task is no longer linked to an event');
        const w = prepWindow(event.event_date, prep.offset_days, today);
        const { error: e } = await supabase
          .from('tasks')
          .update({
            title: prep.title.trim(),
            effort: prep.effort,
            default_assignee: prep.assignee,
            event_offset_days: prep.offset_days,
            start_date: w.start,
            due_date: w.due,
          })
          .eq('id', task.id);
        if (e) throw e;
        // Keep its to-do entry in step; a new "who" reassigns it.
        const occurrencePatch: Partial<Occurrence> = { window_start: w.start, window_end: w.due, effort: prep.effort };
        if (prep.assignee !== task.default_assignee) {
          occurrencePatch.planned_by = prep.assignee;
          occurrencePatch.planned_for = null;
        }
        const { error: oe } = await supabase
          .from('task_occurrences')
          .update(occurrencePatch)
          .eq('task_id', task.id)
          .eq('status', 'open');
        if (oe) throw oe;
        await refresh();
      },

      complete: (o, doneBy = []) => {
        const by = doneBy[0] ?? userId;
        return patchOccurrence(o.id, {
          status: 'done',
          completed_by: by,
          completed_with: doneBy.filter((id) => id !== by),
          completed_at: new Date().toISOString(),
          effort: o.task.effort,
          planned_by: o.planned_by ?? by,
        });
      },

      reopen: (o) =>
        patchOccurrence(o.id, { status: 'open', completed_by: null, completed_with: [], completed_at: null, closed_at: null }),

      skip: (o) => patchOccurrence(o.id, { status: 'skipped', closed_at: new Date().toISOString() }),

      editPast: (o, e) =>
        patchOccurrence(
          o.id,
          e.status === 'done'
            ? {
                status: 'done',
                completed_by: e.by ?? userId,
                completed_with: e.with.filter((id) => id !== (e.by ?? userId)),
                completed_at: stampOn(e.day, o.completed_at),
                closed_at: null,
                effort: e.effort,
                planned_by: o.planned_by ?? e.by ?? userId,
              }
            : {
                status: e.status,
                completed_by: null,
                completed_with: [],
                completed_at: null,
                closed_at: stampOn(e.day, o.closed_at),
                effort: e.effort,
              },
        ),

      plan: (o, date, who) => patchOccurrence(o.id, { planned_by: who ?? userId, planned_for: date }),

      unplan: (o) => patchOccurrence(o.id, { planned_by: null, planned_for: null }),

      closeOverdue: async () => {
        if (!household) return 0;
        const overdue = occurrences.filter((o) => o.status === 'open' && o.window_end < today);
        if (!overdue.length) return 0;
        const closed_at = new Date().toISOString();
        setOccurrences((prev) =>
          prev.map((o) => (o.status === 'open' && o.window_end < today ? { ...o, status: 'missed', closed_at } : o)),
        );
        const { error: e } = await supabase
          .from('task_occurrences')
          .update({ status: 'missed', closed_at })
          .eq('household_id', household.id)
          .eq('status', 'open')
          .lt('window_end', today);
        if (e) {
          setError(e.message);
          await fetchAll();
        }
        return overdue.length;
      },

      saveTask: async (draft, id) => {
        if (!household) return;
        if (id) {
          const { error: e } = await supabase.from('tasks').update(draft).eq('id', id);
          if (e) throw e;
          // Regenerate upcoming occurrences nobody has picked up yet so the new rule applies.
          const { error: d } = await supabase
            .from('task_occurrences')
            .delete()
            .eq('task_id', id)
            .eq('status', 'open')
            .is('planned_by', null)
            .gte('window_end', today);
          if (d) throw d;
          const open: Partial<Occurrence> = { effort: draft.effort };
          // a one-off someone already has keeps its owner but moves to its new dates
          if (draft.frequency === 'once') {
            const [w] = windowsBetween(draft, draft.start_date, NO_DATE);
            if (w) Object.assign(open, { window_start: w.start, window_end: w.end });
          }
          const { error: o } = await supabase.from('task_occurrences').update(open).eq('task_id', id).eq('status', 'open');
          if (o) throw o;
        } else {
          const { error: e } = await supabase.from('tasks').insert({ ...draft, household_id: household.id });
          if (e) throw e;
        }
        await refresh();
      },

      addTasks: async (drafts) => {
        if (!household || !drafts.length) return [];
        const { data, error: e } = await supabase
          .from('tasks')
          .insert(drafts.map((d) => ({ ...d, household_id: household.id })))
          .select('id');
        if (e) throw e;
        await refresh();
        return (data as { id: string }[]).map((r) => r.id);
      },

      removeTasks: async (ids) => {
        if (!ids.length) return;
        const { error: e } = await supabase.from('tasks').update({ active: false }).in('id', ids);
        if (e) throw e;
        const { error: o } = await supabase.from('task_occurrences').delete().in('task_id', ids).eq('status', 'open');
        if (o) throw o;
        await refresh();
      },

      setDue: async (o, due) => {
        const { error: e } = await supabase.from('tasks').update({ due_date: due }).eq('id', o.task_id);
        if (e) {
          setError(e.message);
          return;
        }
        setTasks((prev) => prev.map((t) => (t.id === o.task_id ? { ...t, due_date: due } : t)));
        await patchOccurrence(o.id, { window_end: due ?? NO_DATE });
      },

      archiveTask: async (id) => {
        const { error: e } = await supabase.from('tasks').update({ active: false }).eq('id', id);
        if (e) throw e;
        await supabase.from('task_occurrences').delete().eq('task_id', id).eq('status', 'open');
        await refresh();
      },

      addTemplates: async (templates) => {
        if (!household || !templates.length) return;
        const rows = templates.map((t) => ({
          household_id: household.id,
          title: t.title,
          effort: t.effort,
          frequency: t.frequency,
          window_kind: t.window_kind,
          interval_days: t.interval_days ?? null,
          weekday: t.weekday ?? null,
          start_date: today,
          remind_days_before: t.remind_days_before ?? defaultRemindDays(t.effort),
        }));
        const { error: e } = await supabase.from('tasks').insert(rows);
        if (e) throw e;
        await refresh();
      },

      updateHousehold: async (patch) => {
        if (!household) return;
        setHousehold({ ...household, ...patch });
        const { error: e } = await supabase.from('households').update(patch).eq('id', household.id);
        if (e) {
          setError(e.message);
          await fetchAll();
          return;
        }
        if (patch.auto_close_overdue) await refresh();
      },

      updateMe: async (patch) => {
        if (!me) return;
        setMembers((prev) => prev.map((m) => (m.user_id === me.user_id ? { ...m, ...patch } : m)));
        const { error: e } = await supabase
          .from('household_members')
          .update(patch)
          .eq('household_id', me.household_id)
          .eq('user_id', me.user_id);
        if (e) {
          setError(e.message);
          await fetchAll();
        }
      },
    };
  }, [loading, error, household, members, tasks, occurrences, events, today, userId, refresh, patchOccurrence, fetchAll]);

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHousehold(): HouseholdState {
  const ctx = useContext(HouseholdContext);
  if (!ctx) throw new Error('useHousehold must be used inside HouseholdProvider');
  return ctx;
}

export const tomorrowOf = (d: ISODate) => addDays(d, 1);
