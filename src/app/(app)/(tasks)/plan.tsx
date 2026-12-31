import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Decision, PlanDeck } from '@/components/plan-deck';
import { Avatar, Button, EffortPips, Empty, OwnerTag, PageHeader, Screen, Section, Segmented, Text } from '@/components/ui';
import { addDays, formatShort, relativeDay, relativeDayInline } from '@/lib/dates';
import { Item, planView } from '@/lib/occurrences';
import { windowLabel } from '@/lib/recurrence';
import { backTo } from '@/lib/navigation';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

/** Tasks I passed on for a given day; kept on this device so they don't come back tonight. */
function usePasses(userId: string | undefined, date: string) {
  const key = `plan-passes:${userId ?? 'anon'}:${date}`;
  const [state, setState] = useState<{ key: string; ids: Set<string> }>({ key, ids: new Set() });

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(key).then((raw) => {
      if (alive) setState({ key, ids: new Set(raw ? (JSON.parse(raw) as string[]) : []) });
    });
    return () => {
      alive = false;
    };
  }, [key]);

  const update = useCallback(
    (fn: (ids: Set<string>) => void) =>
      setState((prev) => {
        const ids = new Set(prev.key === key ? prev.ids : []);
        fn(ids);
        AsyncStorage.setItem(key, JSON.stringify([...ids])).catch(() => {});
        return { key, ids };
      }),
    [key],
  );

  return { passed: state.key === key ? state.ids : new Set<string>(), update };
}

/** Evening planning: swipe through what's coming up and claim what you'll do. */
export default function Plan() {
  const p = usePalette();
  const { items, today, me, members, plan, unplan, memberById } = useHousehold();
  const [which, setWhich] = useState<'tomorrow' | 'today'>('tomorrow');
  const [showList, setShowList] = useState(false);
  const [history, setHistory] = useState<{ item: Item; decision: Decision; date: string }[]>([]);
  const tomorrow = addDays(today, 1);
  const date = which === 'tomorrow' ? tomorrow : today;
  const tomorrowPasses = usePasses(me?.user_id, tomorrow);
  const todayPasses = usePasses(me?.user_id, today);
  const { passed, update: updatePasses } = which === 'tomorrow' ? tomorrowPasses : todayPasses;

  const view = useMemo(() => planView(items, date), [items, date]);

  // Cards still to decide on each day, for the badges on the switch.
  const remaining = useMemo(() => {
    const left = (d: string, skip: Set<string>) => planView(items, d).options.filter((o) => !o.planned_by && !skip.has(o.id)).length;
    return { tomorrow: left(tomorrow, tomorrowPasses.passed), today: left(today, todayPasses.passed) };
  }, [items, tomorrow, today, tomorrowPasses.passed, todayPasses.passed]);

  // Only the chosen day: tasks open on that day that nobody has claimed and I haven't passed on.
  // Overdue leftovers live in Today's Overdue section; big jobs coming later get a heads-up line.
  const cards = useMemo(
    () => view.options.filter((o) => !o.planned_by && !passed.has(o.id)),
    [view, passed],
  );
  const decidedToday = history.filter((h) => h.date === date).length;

  const decide = (item: Item, decision: Decision) => {
    // a card can only be decided once per day (guards double taps / double gesture ends)
    if (history.some((h) => h.item.id === item.id && h.date === date)) return;
    setHistory((h) => [...h, { item, decision, date }]);
    if (decision === 'take') plan(item, item.window_start > date ? item.window_start : date);
    else updatePasses((ids) => ids.add(item.id));
  };

  const undo = () => {
    const last = [...history].reverse().find((h) => h.date === date);
    if (!last) return;
    setHistory((h) => {
      const i = h.lastIndexOf(last);
      return [...h.slice(0, i), ...h.slice(i + 1)];
    });
    if (last.decision === 'take') unplan(last.item);
    else updatePasses((ids) => ids.delete(last.item.id));
  };

  const all = view.options;
  const unclaimed = all.filter((o) => !o.planned_by).length;
  const mine = all.filter((o) => o.planned_by === me?.user_id && (o.planned_for === null || o.planned_for === date));

  // Workload split for the chosen day
  const load = members.map((m) => {
    const theirs = all.filter((o) => o.planned_by === m.user_id && (o.planned_for === null || o.planned_for === date));
    return { member: m, count: theirs.length, points: theirs.reduce((s, o) => s + o.effort, 0) };
  });

  return (
    <Screen header={<PageHeader eyebrow={formatShort(date)} title={`Plan ${which}`} back={{ label: 'Home', onPress: () => backTo('/') }} />}>
      <Segmented
        value={which}
        onChange={setWhich}
        options={[
          { value: 'tomorrow', label: 'Tomorrow', badge: remaining.tomorrow },
          { value: 'today', label: 'Today', badge: remaining.today },
        ]}
      />

      <View style={[styles.load, { backgroundColor: p.surface, borderColor: p.border }]}>
        {load.map(({ member, count, points }) => (
          <View key={member.user_id} style={styles.loadCell}>
            <View style={styles.loadName}>
              <Avatar member={member} size={18} />
              <Text variant="caption" color={p.textMuted}>
                {member.user_id === me?.user_id ? 'You' : member.display_name}
              </Text>
            </View>
            <Text variant="label">
              {count} task{count === 1 ? '' : 's'} · {points} pts
            </Text>
          </View>
        ))}
      </View>

      {view.headsUp.length ? (
        <Text variant="caption" color={p.warn}>
          Heads up:{' '}
          {view.headsUp
            .map((o) => `${o.task.title} (${relativeDayInline(o.window_start, today)})`)
            .join(', ')}
        </Text>
      ) : null}

      {cards.length || decidedToday ? (
        <PlanDeck
          cards={cards}
          date={date}
          today={today}
          total={cards.length + decidedToday}
          owner={(id) => memberById(id)}
          onDecide={decide}
          onUndo={undo}
          canUndo={decidedToday > 0}
        />
      ) : (
        <Empty
          title={!all.length ? 'Nothing coming up' : unclaimed ? 'All sorted' : 'Everything is spoken for'}
          body={
            !all.length
              ? 'Add something with the bar below.'
              : unclaimed
                ? `You passed on ${unclaimed} — still up for grabs for ${members.find((m) => m.user_id !== me?.user_id)?.display_name ?? 'your partner'}.`
                : 'Every open task has someone on it.'
          }
        />
      )}

      {!cards.length && (cards.length || decidedToday) ? (
        <Text variant="caption" color={p.textMuted} style={styles.center}>
          All sorted. Anything you passed on is still up for grabs for {members.find((m) => m.user_id !== me?.user_id)?.display_name ?? 'your partner'}.
        </Text>
      ) : null}

      <Section title={`Your picks for ${which}`} count={mine.length}>
        {mine.length ? (
          mine.map((o) => <PlanRow key={o.id} item={o} date={date} />)
        ) : (
          <Text variant="caption" color={p.textMuted}>
            Swipe right on a card to add it here.
          </Text>
        )}
      </Section>

      <Button
        kind="ghost"
        title={showList ? 'Hide full list' : `Show all ${all.length} open ${which}`}
        onPress={() => setShowList((v) => !v)}
      />
      {showList ? (
        <Section title={`Everything open ${which}`} count={all.length}>
          {all.map((o) => (
            <PlanRow key={o.id} item={o} date={date} />
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}

function PlanRow({ item, date }: { item: Item; date: string }) {
  const p = usePalette();
  const { me, memberById, plan, unplan, today } = useHousehold();
  const owner = memberById(item.planned_by);
  const mineHere = !!me && item.planned_by === me.user_id && (item.planned_for === null || item.planned_for === date);
  const label = owner
    ? `${owner.user_id === me?.user_id ? 'You' : owner.display_name}${
        item.planned_for && item.planned_for !== date ? ` · ${relativeDay(item.planned_for, today)}` : ''
      }`
    : null;

  return (
    <View style={[styles.row, { backgroundColor: p.surface, borderColor: p.border }]}>
      <View style={styles.body}>
        <Text variant="label" numberOfLines={2}>
          {item.task.title}
        </Text>
        <View style={styles.meta}>
          <Text variant="caption" color={p.textMuted}>
            {windowLabel({ start: item.window_start, end: item.window_end }, today)}
          </Text>
          <EffortPips value={item.effort} size={5} />
        </View>
      </View>
      {owner && label ? (
        <OwnerTag member={owner} label={label} onRemove={mineHere ? () => unplan(item) : undefined} />
      ) : (
        <Button small kind="secondary" title="Take" onPress={() => plan(item, date)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  load: { flexDirection: 'row', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.lg },
  loadCell: { flex: 1, gap: 4 },
  loadName: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, gap: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
});
