import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddLine } from '@/components/food/add-line';
import { DinnerImage, ideaFacts } from '@/components/food/parts';
import { Banner, Button, Empty, PageHeader, Screen, Text } from '@/components/ui';
import { WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { formatMoney } from '@/lib/finance/analysis';
import type { ReadyIdea } from '@/lib/food/ideas';
import type { Suggestion } from '@/lib/food/plan';
import { closeTo } from '@/lib/navigation';
import { useFood } from '@/providers/food';
import { useFoodPlan } from '@/providers/food-plan';
import { MAX_WIDTH, radius, space, usePalette } from '@/theme';

export default function PickDinners() {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { budget, scan, scanLink } = useFood();
  const { nights, filters, setFilters, suggestions, picks, search, searching, note, cents, pickNew } = useFoodPlan();
  const over = cents > budget;

  const chip = (label: string, on: boolean, flip: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={flip}
      style={[styles.chip, { borderColor: on ? p.accent : p.border, backgroundColor: on ? p.accentSoft : p.surface }]}>
      <Text variant="caption" color={on ? p.accent : p.text} style={styles.bold}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View style={styles.flex}>
      <Screen header={<PageHeader eyebrow={`${nights.length} free ${nights.length === 1 ? 'night' : 'nights'}`} title="Pick your dinners" back={{ label: 'Use these up', onPress: () => closeTo('/food/plan') }} />}>
        <View style={styles.chips}>
          {chip('Under 600 cal', !!filters.maxCalories, () => setFilters({ ...filters, maxCalories: filters.maxCalories ? null : 600 }))}
          {chip('Under 30 min', !!filters.maxMinutes, () => setFilters({ ...filters, maxMinutes: filters.maxMinutes ? null : 30 }))}
          {chip('Vegetarian', filters.vegetarian, () => setFilters({ ...filters, vegetarian: !filters.vegetarian }))}
        </View>
        {searching ? (
          <Text variant="caption" color={p.textMuted}>
            Looking for more dinners that use what you have…
          </Text>
        ) : note ? (
          <Text variant="caption" color={p.textMuted}>
            {note} Your own and the built-in dinners are below.
          </Text>
        ) : null}

        {suggestions.length ? (
          <View style={styles.grid}>
            {suggestions.map((s) => (
              <DinnerCard key={s.idea.key} s={s} />
            ))}
          </View>
        ) : (
          <Empty title="No dinners match" body="Take a filter off to see more." />
        )}

        <Button kind="secondary" title="More ideas" loading={searching} onPress={() => search(true)} />
        <View style={{ gap: space.sm }}>
          <AddLine
            url
            placeholder="Paste a recipe link"
            onAdd={async (url) => {
              const id = await scanLink(url, 'plan');
              if (id) pickNew(id);
              return !!id;
            }}
          />
          {scan?.status === 'reading' && scan.from === 'link' ? (
            <Text variant="caption" color={p.textMuted}>
              Reading the recipe. This can take up to a minute.
            </Text>
          ) : scan?.status === 'error' ? (
            <Banner tone="warn" title={scan.message} />
          ) : null}
        </View>
      </Screen>

      <View style={[styles.bar, { backgroundColor: p.surface, borderTopColor: p.border, paddingBottom: insets.bottom + space.md }]}>
        <View style={styles.barInner}>
          <View style={styles.flex}>
            <Text variant="label">
              {picks.length} {picks.length === 1 ? 'dinner' : 'dinners'} picked
            </Text>
            <Text variant="caption" color={over ? p.warn : p.textMuted}>
              About {formatMoney(cents)} of {formatMoney(budget)}
            </Text>
          </View>
          <Button title="Next" disabled={!picks.length} onPress={() => router.push('/food/plan/review')} />
        </View>
      </View>
    </View>
  );
}

function DinnerCard({ s }: { s: Suggestion<ReadyIdea> }) {
  const p = usePalette();
  const { budget } = useFood();
  const { picks, toggle, cents, nights } = useFoodPlan();
  const { idea } = s;
  const pick = picks.find((x) => x.idea.key === idea.key);
  const full = !pick && picks.length >= nights.length;
  const over = !pick && cents + s.cents > budget;
  const uses = s.usesUp.slice(0, 2).map((f) => f.name.toLowerCase()).join(' and ');
  return (
    <View style={[styles.card, { backgroundColor: p.surface, borderColor: pick ? p.accent : p.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${idea.title}`}
        onPress={() => router.push({ pathname: '/food/plan/recipe', params: { key: idea.key } })}
        style={({ pressed }) => [styles.flex, pressed && { opacity: 0.6 }]}>
      <DinnerImage uri={idea.image} height={110} />
      {pick ? (
        <View style={[styles.badge, { backgroundColor: p.accent }]}>
          <Text variant="caption" color={p.onAccent} style={styles.bold}>
            {WEEKDAY_SHORT[weekday(pick.date)]}
          </Text>
        </View>
      ) : null}
      <View style={styles.cardText}>
        <Text variant="label" numberOfLines={2}>
          {idea.title}
        </Text>
        <Text variant="caption" color={p.textMuted}>
          {ideaFacts(idea)}
        </Text>
        {uses ? (
          <Text variant="caption" color={p.done} style={styles.bold}>
            Uses up your {uses}
          </Text>
        ) : null}
        <Text variant="caption" color={over ? p.warn : p.textMuted}>
          {s.cents || s.unpriced ? `Adds ${s.cents ? formatMoney(s.cents) : ''}${s.unpriced ? `${s.cents ? ' + ' : ''}${s.unpriced} without a price` : ''}` : 'Nothing to buy'}
          {over ? ', over budget' : ''}
        </Text>
        {idea.sourceName ? (
          <Text variant="caption" color={p.textFaint} numberOfLines={1}>
            {idea.sourceName}
          </Text>
        ) : null}
      </View>
      </Pressable>
      <View style={styles.cardButton}>
        <Button
          small
          kind={pick ? 'primary' : 'secondary'}
          disabled={full}
          accessibilityLabel={`${pick ? 'Remove' : 'Add'} ${idea.title}`}
          title={pick ? 'Added' : 'Add'}
          icon={pick ? { ios: 'checkmark', android: 'check', web: 'check' } : undefined}
          onPress={() => toggle(idea.key)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { paddingVertical: 7, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.md },
  card: { width: '48.5%', borderRadius: radius.lg, borderWidth: 2, overflow: 'hidden' },
  cardText: { padding: space.md, gap: 3 },
  cardButton: { paddingHorizontal: space.md, paddingBottom: space.md },
  badge: { position: 'absolute', top: space.sm, right: space.sm, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md, paddingHorizontal: space.lg, alignItems: 'center' },
  barInner: { flexDirection: 'row', alignItems: 'center', gap: space.md, width: '100%', maxWidth: MAX_WIDTH - space.lg * 2 },
});
