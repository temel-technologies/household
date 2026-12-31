import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { DatePill, listCard, Row, Stepper } from '@/components/food/parts';
import { Banner, Button, Card, ChipGroup, PageHeader, Screen, Section, Text } from '@/components/ui';
import { relativeDay } from '@/lib/dates';
import { formatAmount, leftoverPortions, sealedUseBy } from '@/lib/food/plan';
import { backTo } from '@/lib/navigation';
import { GroceryRow, Scan, useFood } from '@/providers/food';
import { useHousehold } from '@/providers/household';
import { radius, space, usePalette } from '@/theme';

/** What a photo turned into. Everything is already saved; this page is for checking and undoing. */
export default function ScanResult() {
  const p = usePalette();
  const { scan, error, clearError } = useFood();
  const back = { label: 'Food', onPress: () => backTo('/food') };
  if (!scan) return <Redirect href="/food" />;

  const problem = error ? <Banner tone="error" title="That didn't work" body={error} action={<Button small kind="ghost" title="OK" onPress={clearError} />} /> : null;

  if (scan.status === 'reading')
    return (
      <Screen header={<PageHeader title={scan.from === 'photo' ? 'Reading your photo' : 'Reading the recipe'} back={back} />}>
        {scan.uri ? <Image accessibilityLabel="Your photo" source={{ uri: scan.uri }} style={[styles.photo, { backgroundColor: p.surfaceAlt }]} resizeMode="contain" /> : null}
        <View style={styles.reading}>
          <ActivityIndicator color={p.accent} />
          <Text color={p.textMuted}>This can take up to a minute. You can leave this page.</Text>
        </View>
      </Screen>
    );
  if (scan.status === 'error')
    return (
      <Screen header={<PageHeader title="Nothing was added" back={back} />}>
        <Banner tone="warn" title={scan.message} />
        <Button title="Back to Food" onPress={back.onPress} />
      </Screen>
    );
  return scan.status === 'groceries' ? <Groceries rows={scan.rows} problem={problem} /> : <RecipeResult scan={scan} problem={problem} />;
}

function Footer({ extra }: { extra?: React.ReactNode }) {
  const { undoScan } = useFood();
  const [busy, setBusy] = useState(false);
  return (
    <View style={styles.footer}>
      <Button title="Done" onPress={() => backTo('/food')} style={styles.flex} />
      {extra}
      <Button
        kind="secondary"
        title="Undo"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          const ok = await undoScan();
          setBusy(false);
          if (ok) backTo('/food');
        }}
      />
    </View>
  );
}

function Groceries({ rows, problem }: { rows: GroceryRow[]; problem: React.ReactNode }) {
  const { today } = useHousehold();
  const { chooseRow, notBoughtYet } = useFood();
  const added = rows.filter((r) => r.kind !== 'already');
  const already = rows.filter((r) => r.kind === 'already');
  const unsure = rows.filter((r) => r.couldBe.length);
  const cold = added.filter((r) => r.food.storage !== 'cupboard');
  const dry = added.filter((r) => r.food.storage === 'cupboard');
  const fromList = added.some((r) => r.kind === 'list');

  const list = (title: string, xs: GroceryRow[]) =>
    xs.length ? (
      <Section title={title}>
        <Card style={listCard}>
          {xs.map((r, i) => {
            const useBy = sealedUseBy(r.food, today);
            return (
              <Row
                key={r.food.id}
                first={!i}
                title={r.food.name}
                detail={[r.food.staple ? 'Always in the house' : formatAmount(r.amount, r.food), r.kind === 'list' ? 'ticked off your list' : null].filter(Boolean).join(' · ')}
                trail={useBy && !r.food.staple ? <DatePill date={useBy} today={today} /> : undefined}
              />
            );
          })}
        </Card>
      </Section>
    ) : null;

  return (
    <Screen header={<PageHeader title={`${added.length} ${added.length === 1 ? 'item' : 'items'} put away`} back={{ label: 'Food', onPress: () => backTo('/food') }} />}>
      {problem}
      {unsure.map((r) => (
        <Card key={r.food.id}>
          <View style={{ gap: 2 }}>
            <Text variant="label">What is “{r.text}”?</Text>
            <Text variant="caption">Added as {r.food.name.toLowerCase()} for now.</Text>
          </View>
          <ChipGroup options={r.couldBe.map((n) => ({ value: n, label: n }))} value="" onChange={(n) => chooseRow(r, n)} />
        </Card>
      ))}
      {list('Fridge and freezer', cold)}
      {list('Cupboard', dry)}
      {already.length ? (
        <Section title="Already ticked off, not counted twice">
          <Card style={listCard}>
            {already.map((r, i) => (
              <Row key={r.food.id} first={!i} muted title={r.food.name} />
            ))}
          </Card>
        </Section>
      ) : null}
      <Footer />
      {!fromList && !already.length ? <NotBought onPress={notBoughtYet} /> : null}
    </Screen>
  );
}

function NotBought({ onPress }: { onPress: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      kind="ghost"
      title="Not bought yet? Put these on the list instead"
      loading={busy}
      onPress={async () => {
        setBusy(true);
        const ok = await onPress();
        setBusy(false);
        if (ok) backTo('/food');
      }}
    />
  );
}

function RecipeResult({ scan, problem }: { scan: Extract<Scan, { status: 'recipe' }>; problem: React.ReactNode }) {
  const p = usePalette();
  const { today } = useHousehold();
  const { recipeById, meals, uses, foodById, updateMeal, updateRecipe } = useFood();
  const [changing, setChanging] = useState(false);
  const recipe = recipeById.get(scan.recipeId);
  const meal = meals.find((m) => m.id === scan.mealId);
  if (!recipe) return <Redirect href="/food" />;

  const servings = recipe.servings ?? 2;
  const lunches = meal ? leftoverPortions(servings, meal.eaters) : 0;
  const used = meal ? (uses.get(meal.id) ?? []) : [];
  const buy = used.filter((u) => u.bought > 0);
  const have = used.filter((u) => u.bought <= 0);
  const staples = recipe.ingredients.map((n) => foodById.get(n.food_id)).filter((f) => f?.staple && !f.staple_out);

  return (
    <Screen
      header={<PageHeader eyebrow={meal ? relativeDay(meal.meal_date, today) : 'Saved for later'} title={recipe.title} back={{ label: 'Food', onPress: () => backTo('/food') }} />}>
      {problem}
      <Card>
        <Stepper label="Recipe makes" value={servings} max={50} onChange={(n) => updateRecipe(recipe.id, { servings: n })} />
        {meal ? <Stepper label="Eating" value={meal.eaters} max={20} onChange={(eaters) => updateMeal(meal.id, { eaters })} /> : null}
        {lunches ? (
          <Text variant="caption" color={p.textMuted}>
            {lunches} {lunches === 1 ? 'portion' : 'portions'} left for lunches
          </Text>
        ) : null}
        {changing && meal ? (
          <DateField
            label="Day"
            value={meal.meal_date}
            onChange={(d) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today) updateMeal(meal.id, { meal_date: d });
            }}
          />
        ) : null}
      </Card>
      {!meal ? <Banner title="Every night already has a dinner" body="The recipe is saved, so it can be picked next time you plan." /> : null}
      {buy.length ? (
        <Section title="Added to the list">
          <Card style={listCard}>
            {buy.map((u, i) => (
              <Row key={u.food.id} first={!i} title={u.food.name} detail={`Needs ${formatAmount(u.amount, u.food)}${u.have > 0 ? `, you have ${formatAmount(u.have, u.food)}` : ''}`} />
            ))}
          </Card>
        </Section>
      ) : null}
      {have.length || staples.length ? (
        <Section title="Already have">
          <Card style={listCard}>
            {have.map((u, i) => (
              <Row key={u.food.id} first={!i} title={u.food.name} detail={`Uses ${u.finishes ? 'all ' : ''}${formatAmount(u.amount, u.food)}`} />
            ))}
            {staples.length ? <Row first={!have.length} muted title={[...new Set(staples.map((f) => f!.name))].join(', ')} /> : null}
          </Card>
        </Section>
      ) : null}
      <Footer extra={meal && !changing ? <Button kind="secondary" title="Change day" onPress={() => setChanging(true)} /> : undefined} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  photo: { width: '100%', height: 320, borderRadius: radius.lg },
  reading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.md },
  footer: { flexDirection: 'row', gap: space.sm },
});
