import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DinnerImage, listCard, Row, Stepper } from '@/components/food/parts';
import { Banner, Button, Card, PageHeader, Screen, Section, Text } from '@/components/ui';
import { WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { formatMoney } from '@/lib/finance/analysis';
import { formatAmount, formatPacks, leftoverPortions } from '@/lib/food/plan';
import { backTo, closeTo } from '@/lib/navigation';
import { useFood } from '@/providers/food';
import { useFoodPlan } from '@/providers/food-plan';
import { usePalette } from '@/theme';

export default function ReviewPlan() {
  const p = usePalette();
  const { budget, error, clearError, lockWeek } = useFood();
  const { monday, picks, plan, cents, uses, eaters, setEaters, toggle } = useFoodPlan();
  const [busy, setBusy] = useState(false);
  if (!picks.length && !busy) return <Redirect href="/food/plan" />;

  const mine = new Set(picks.map((x) => x.idea.key));
  const titleOf = new Map(picks.map((x) => [x.idea.key, x.idea.title]));
  const buy = plan.buy.filter((b) => b.forKeys.some((k) => mine.has(k)));
  // one line per food, however many dinners use it
  const have = new Map<string, { name: string; amount: number; all: boolean; unit: { unit: 'g' | 'ml' | 'each' } }>();
  for (const key of mine)
    for (const u of uses(key)) {
      if (u.have <= 0) continue;
      const old = have.get(u.food.id);
      have.set(u.food.id, { name: u.food.name, amount: (old?.amount ?? 0) + u.have, all: u.finishes || !!old?.all, unit: u.food });
    }

  const lock = async () => {
    setBusy(true);
    const ok = await lockWeek(monday, picks.map((x) => ({ ...x, eaters })));
    if (ok) backTo('/food');
    else setBusy(false);
  };

  return (
    <Screen header={<PageHeader title="Your week" back={{ label: 'Pick your dinners', onPress: () => closeTo('/food/plan/pick') }} />}>
      {error ? <Banner tone="error" title="That didn't work" body={error} action={<Button small kind="ghost" title="OK" onPress={clearError} />} /> : null}
      <Section title="Dinners">
        <Card style={listCard}>
          {picks.map(({ idea, date }, i) => {
            const lunches = leftoverPortions(idea.servings, eaters);
            return (
              <Row
                key={idea.key}
                first={!i}
                lead={
                  <>
                    <Text variant="caption" color={p.textMuted} style={styles.day}>
                      {WEEKDAY_SHORT[weekday(date)]}
                    </Text>
                    <DinnerImage uri={idea.image} height={40} width={40} rounded />
                  </>
                }
                title={idea.title}
                label={`Open ${idea.title}`}
                onPress={() => router.push({ pathname: '/food/plan/recipe', params: { key: idea.key } })}
                detail={lunches ? `${lunches} ${lunches === 1 ? 'portion' : 'portions'} left for lunches` : undefined}
                trail={<Button small kind="ghost" title="Remove" onPress={() => toggle(idea.key)} />}
              />
            );
          })}
        </Card>
        <Card>
          <Stepper label="Eating each night" value={eaters} max={20} onChange={setEaters} />
        </Card>
      </Section>

      <Section
        title="To buy"
        action={
          <Text variant="caption" color={cents > budget ? p.warn : p.textMuted}>
            About {formatMoney(cents)} of {formatMoney(budget)}
          </Text>
        }>
        <Card style={listCard}>
          {buy.length ? (
            buy.map((b, i) => (
              <Row
                key={b.food.id}
                first={!i}
                title={b.food.name}
                detail={[
                  formatPacks(b.packs, b.food.pack_label),
                  `for ${b.forKeys.map((k) => titleOf.get(k) ?? 'a dinner already planned').join(' and ')}`,
                  b.spare > 0 ? `${formatAmount(b.spare, b.food)} spare` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trail={
                  <Text variant="caption" color={p.textMuted}>
                    {b.cents === null ? 'No price yet' : formatMoney(b.cents)}
                  </Text>
                }
              />
            ))
          ) : (
            <Row first title="Nothing to buy" />
          )}
        </Card>
      </Section>

      {have.size ? (
        <Section title="Already have">
          <Card style={listCard}>
            {[...have.entries()].map(([id, h], i) => (
              <Row key={id} first={!i} title={h.name} detail={`Uses ${h.all ? 'all ' : ''}${formatAmount(h.amount, h.unit)}`} />
            ))}
          </Card>
        </Section>
      ) : null}

      <View>
        <Button title="Lock in and make the list" loading={busy} onPress={lock} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ day: { width: 30, fontWeight: '600' } });
