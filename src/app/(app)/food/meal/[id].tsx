import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { DinnerImage, ideaFacts, listCard, Row, Stepper } from '@/components/food/parts';
import { Banner, Button, Card, Empty, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { relativeDay, startOfWeek } from '@/lib/dates';
import { formatAmount, leftoverPortions } from '@/lib/food/plan';
import { backTo } from '@/lib/navigation';
import { useFood } from '@/providers/food';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

/** One planned dinner: the recipe, what it uses, and changing its day or how many are eating. */
export default function MealPage() {
  const p = usePalette();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { today } = useHousehold();
  const { loading, error, clearError, meals, recipeById, ideaFor, uses, updateMeal, removeMeal, cook, uncook } = useFood();
  const [busy, setBusy] = useState(false);
  if (loading) return <Loading />;

  const back = { label: 'Food', onPress: () => backTo('/food') };
  const meal = meals.find((m) => m.id === id);
  const recipe = meal && recipeById.get(meal.recipe_id);
  if (!meal || !recipe)
    return (
      <Screen header={<PageHeader title="Dinner" back={back} />}>
        <Empty title="This dinner isn't planned any more" />
      </Screen>
    );

  const idea = ideaFor(recipe.id);
  const used = uses.get(meal.id);
  const link = idea?.sourceUrl ?? recipe.source_url;
  const planned = meal.status === 'planned';
  const lunches = idea ? leftoverPortions(idea.servings, meal.eaters) : 0;

  return (
    <Screen header={<PageHeader eyebrow={relativeDay(meal.meal_date, today)} title={recipe.title} back={back} />}>
      {error ? <Banner tone="error" title="That didn't work" body={error} action={<Button small kind="ghost" title="OK" onPress={clearError} />} /> : null}
      {recipe.image_url ? <DinnerImage uri={recipe.image_url} height={220} rounded /> : null}
      {idea || link ? (
      <View style={styles.facts}>
        {idea ? <Text color={p.textMuted}>{[ideaFacts(idea), `makes ${idea.servings}`].filter(Boolean).join(' · ')}</Text> : null}
        {link ? (
          <Text color={p.accent} accessibilityRole="link" onPress={() => Linking.openURL(link)}>
            Recipe from {idea?.sourceName ?? recipe.source_name ?? 'the website'}
          </Text>
        ) : null}
      </View>
      ) : null}

      {planned ? (
        <Card>
          <Stepper label="Eating" value={meal.eaters} max={20} onChange={(eaters) => updateMeal(meal.id, { eaters })} />
          {lunches ? (
            <Text variant="caption" color={p.textMuted}>
              {lunches} {lunches === 1 ? 'portion' : 'portions'} left for lunches
            </Text>
          ) : null}
          <DateField
            label="Day"
            value={meal.meal_date}
            onChange={(d) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today) updateMeal(meal.id, { meal_date: d });
            }}
          />
          <Button
            title="Mark cooked"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              const done = await cook(meal);
              setBusy(false);
              if (done) backTo('/food');
            }}
          />
        </Card>
      ) : meal.status === 'cooked' ? (
        <Banner title="Cooked" body="The pantry has been updated." action={<Button small kind="ghost" title="Undo" onPress={() => uncook(meal.id)} />} />
      ) : (
        <Banner title="Skipped" action={<Button small kind="ghost" title="Plan it again" onPress={() => updateMeal(meal.id, { status: 'planned', meal_date: meal.meal_date < today ? today : meal.meal_date })} />} />
      )}

      <Section title="Ingredients">
        {idea ? (
          <Card style={listCard}>
            {idea.needs.map((n, i) => {
              const u = used?.find((x) => x.food.id === n.food_id);
              return (
                <Row
                  key={`${n.food_id}${i}`}
                  first={!i}
                  title={n.text || 'Ingredient'}
                  detail={!u ? undefined : u.bought > 0 ? `${u.have > 0 ? `${formatAmount(u.have, u.food)} in the pantry, ` : ''}${formatAmount(u.bought, u.food)} to buy` : 'In the pantry'}
                />
              );
            })}
          </Card>
        ) : (
          <Empty title="Ingredients can't be shown right now" body="This recipe's details are looked up each time, and the lookup didn't work. Try again later or open the recipe." />
        )}
      </Section>

      {idea?.steps.length ? (
        <Section title="Method">
          <Card>
            {idea.steps.map((s, i) => (
              <View key={i} style={styles.step}>
                <Text variant="label" color={p.accent}>
                  {i + 1}
                </Text>
                <Text style={styles.flex}>{s}</Text>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      {planned ? (
        <View style={styles.buttons}>
          <Button
            kind="secondary"
            title="Pick something else"
            onPress={async () => {
              const week = startOfWeek(meal.meal_date);
              if (await removeMeal(meal.id)) router.replace({ pathname: '/food/plan', params: { week } });
            }}
          />
          <Button
            kind="danger"
            title="Take off the plan"
            onPress={async () => {
              if (await removeMeal(meal.id)) backTo('/food');
            }}
          />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  facts: { gap: 4 },
  step: { flexDirection: 'row', gap: space.md },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
