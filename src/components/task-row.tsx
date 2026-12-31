import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, { SwipeableMethods, SwipeDirection } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { PastTaskEditor } from '@/components/past-task-editor';
import { DuePicker } from '@/components/task-fields';
import { Button, EffortPips, Icon, OwnerTag, Text } from '@/components/ui';
import { formatShort, relativeDay, relativeDayInline } from '@/lib/dates';
import { completedOn, creditedTo, isUndated, Item } from '@/lib/occurrences';
import { NO_DATE, windowLabel } from '@/lib/recurrence';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

const haptic = () => {
  if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
};

/**
 * One occurrence. Swipe right → done, swipe left → skip. Tap the circle to complete,
 * tap the row for more actions (credit someone else, plan, hand to partner, edit).
 * Overdue rows always show who-did-it buttons, so the list can be cleared for everyone.
 */
export function TaskRow({ item }: { item: Item }) {
  const p = usePalette();
  const { today, complete, reopen, skip, plan, unplan, setDue, memberById, members, me, eventById } = useHousehold();
  const event = eventById(item.task.event_id);
  const swipeRef = useRef<SwipeableMethods>(null);
  const [expanded, setExpanded] = useState(false);
  // a swipe ends with a click on web; ignore taps right after a drag
  const lastDrag = useRef(0);

  const done = item.status === 'done';
  const overdue = item.status === 'open' && item.window_end < today;
  const undated = isUndated(item);
  const owner = memberById(done ? item.completed_by : item.planned_by);
  const partner = members.find((m) => m.user_id !== me?.user_id);

  const markDone = (doneBy?: string[]) => {
    haptic();
    complete(item, doneBy);
  };

  const onOpen = (direction: SwipeDirection) => {
    if (direction === SwipeDirection.RIGHT) {
      markDone();
    } else {
      skip(item);
    }
    swipeRef.current?.reset();
  };

  const meta = done
    ? `Done ${relativeDayInline(completedOn(item) ?? today, today)}`
    : windowLabel({ start: item.window_start, end: item.window_end }, today);

  // Who has it, shown the same way in every section: "You", "You · Tomorrow", "Sam", or a Take button.
  const nameOf = (id: string) => (id === me?.user_id ? 'You' : (memberById(id)?.display_name ?? 'Someone'));
  const credited = done ? creditedTo(item) : [];
  const ownerLabel =
    credited.length > 1
      ? credited.map(nameOf).join(' & ')
      : owner
        ? `${nameOf(owner.user_id)}${
            !done && item.planned_for && item.planned_for > today ? ` · ${relativeDay(item.planned_for, today)}` : ''
          }`
        : null;

  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} layout={LinearTransition.duration(200)}>
      <ReanimatedSwipeable
        ref={swipeRef}
        enabled={!done}
        friction={1.6}
        leftThreshold={72}
        rightThreshold={72}
        overshootLeft={false}
        overshootRight={false}
        onSwipeableOpen={onOpen}
        onSwipeableOpenStartDrag={() => (lastDrag.current = Date.now())}
        renderLeftActions={() => (
          <View style={[styles.action, styles.actionLeft, { backgroundColor: p.done }]}>
            <Icon name={{ ios: 'checkmark', android: 'check', web: 'check' }} color="#fff" />
            <Text variant="label" color="#fff">
              Done
            </Text>
          </View>
        )}
        renderRightActions={() => (
          <View style={[styles.action, styles.actionRight, { backgroundColor: p.skip }]}>
            <Text variant="label" color="#fff">
              Skip
            </Text>
            <Icon name={{ ios: 'forward.end', android: 'skip_next', web: 'skip_next' }} color="#fff" />
          </View>
        )}>
        <Pressable
          onPress={() => Date.now() - lastDrag.current > 500 && setExpanded((e) => !e)}
          style={[
            styles.row,
            { backgroundColor: p.surface, borderColor: overdue ? p.warn : p.border },
            done && { backgroundColor: p.doneSoft, borderColor: 'transparent' },
          ]}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={done ? `Mark ${item.task.title} not done` : `Mark ${item.task.title} done`}
            hitSlop={10}
            onPress={() => {
              if (done) reopen(item);
              else markDone();
            }}
            style={[
              styles.check,
              { borderColor: done ? p.done : overdue ? p.warn : p.textFaint },
              done && { backgroundColor: p.done },
            ]}>
            {done ? <Icon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} color="#fff" /> : null}
          </Pressable>

          <View style={styles.body}>
            <Text
              variant="label"
              numberOfLines={2}
              color={done ? p.textMuted : p.text}
              style={done && { textDecorationLine: 'line-through' }}>
              {item.task.title}
            </Text>
            <View style={styles.meta}>
              <Text variant="caption" color={overdue ? p.warn : p.textMuted} style={overdue && { fontWeight: '600' }}>
                {meta}
                {event ? ` · for ${event.title}` : ''}
              </Text>
              <EffortPips value={item.effort} size={5} />
            </View>
          </View>

          {owner && ownerLabel ? (
            <OwnerTag member={owner} label={ownerLabel} />
          ) : undated ? (
            <Button small kind="secondary" title="Set a date" onPress={() => setExpanded((e) => !e)} />
          ) : !done ? (
            <Button small kind="secondary" title="Take" onPress={() => plan(item, today)} />
          ) : null}
        </Pressable>
      </ReanimatedSwipeable>

      {expanded && done ? <PastTaskEditor item={item} onClose={() => setExpanded(false)} /> : null}

      {undated && expanded ? (
        <View style={styles.dates}>
          <DuePicker
            due={null}
            onChange={(due) => {
              setExpanded(false);
              if (due) setDue(item, due);
            }}
          />
        </View>
      ) : null}

      {partner && !done && (overdue || expanded) ? (
        <View style={styles.actions}>
          <Text variant="caption" color={p.textMuted}>
            Who did it?
          </Text>
          {[...members]
            .sort((a, b) => Number(b.user_id === me?.user_id) - Number(a.user_id === me?.user_id))
            .map((m) => (
              <Button
                key={m.user_id}
                small
                kind="secondary"
                title={m.user_id === me?.user_id ? 'Me' : m.display_name}
                onPress={() => markDone([m.user_id])}
              />
            ))}
          <Button small kind="secondary" title="Together" onPress={() => markDone(members.map((m) => m.user_id))} />
        </View>
      ) : null}

      {expanded && !done ? (
        <Animated.View entering={FadeIn.duration(150)} style={styles.actions}>
          {item.planned_by !== me?.user_id || (item.planned_for && item.planned_for !== today) ? (
            <Button small kind="secondary" title="I'll do it today" onPress={() => plan(item, today)} />
          ) : (
            <Button small kind="secondary" title="Unassign" onPress={() => unplan(item)} />
          )}
          {partner && item.planned_by !== partner.user_id ? (
            <Button
              small
              kind="secondary"
              title={`Give to ${partner.display_name}`}
              onPress={() => plan(item, item.planned_for, partner.user_id)}
            />
          ) : null}
          <Button small kind="secondary" title="Skip" onPress={() => skip(item)} />
          <Button
            small
            kind="ghost"
            title={event ? 'Open event' : 'Edit task'}
            onPress={() =>
              event
                ? router.push({ pathname: '/event/[id]', params: { id: event.id } })
                : router.push({ pathname: '/task/[id]', params: { id: item.task_id } })
            }
          />
          <Text variant="caption" color={p.textFaint} style={styles.windowNote}>
            {item.window_end === NO_DATE ? 'Added' : 'Open'} {formatShort(item.window_start)}
            {item.window_end !== item.window_start && item.window_end !== NO_DATE ? ` – ${formatShort(item.window_end)}` : ''}
          </Text>
        </Animated.View>
      ) : null}
    </Animated.View>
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
    borderWidth: StyleSheet.hairlineWidth,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  action: {
    width: 120,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xl,
    borderRadius: radius.md,
  },
  actionLeft: { justifyContent: 'flex-start', marginRight: 'auto' },
  actionRight: { justifyContent: 'flex-end', marginLeft: 'auto' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, paddingTop: space.sm, paddingLeft: 36 },
  dates: { paddingTop: space.sm, paddingLeft: 36 },
  windowNote: { width: '100%' },
});
