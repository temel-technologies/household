import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AddLine } from '@/components/food/add-line';
import { Chevron, Counter, DatePill, DinnerImage, ideaFacts, listCard, lotAmount, lotName, Row, Tick } from '@/components/food/parts';
import { Banner, Button, Card, Empty, Icon, Loading, PageHeader, Screen, Section, Text } from '@/components/ui';
import { addDays, formatDayMonth, relativeDay, startOfWeek, WEEKDAY_SHORT, weekday } from '@/lib/dates';
import { formatMoney } from '@/lib/finance/analysis';
import { goingBad } from '@/lib/food/plan';
import { pictureOf } from '@/lib/food/starters';
import type { Meal, ShoppingItem } from '@/lib/food/types';
import { Cooked, packsLabel, useFood } from '@/providers/food';
import { useHousehold } from '@/providers/household';
import { space, usePalette } from '@/theme';

const openMeal = (id: string) => router.push({ pathname: '/food/meal/[id]', params: { id } });
const openPlanner = (week: string) => router.push({ pathname: '/food/plan', params: { week } });

/** Everything about food on one page: this week's dinners, the grocery list and what's going off first. */
export default function FoodHome() {
  const p = usePalette();
  const { today } = useHousehold();
  const { loading, error, clearError, meals, items, cook, uncook, updateMeal } = useFood();
  const [cooked, setCooked] = useState<Cooked | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (loading) return <Loading />;

  const monday = startOfWeek(today);
  const nextMonday = addDays(monday, 7);
  const active = meals.filter((m) => m.status !== 'skipped');
  const week = active.filter((m) => m.meal_date >= monday && m.meal_date < nextMonday);
  const next = active.filter((m) => m.meal_date >= nextMonday && m.meal_date < addDays(nextMonday, 7));
  const tonight = week.find((m) => m.meal_date === today && m.status === 'planned') ?? week.find((m) => m.meal_date === today);
  const unmarked = active.filter((m) => m.status === 'planned' && m.meal_date < today).slice(-1)[0];
  const upcoming = week.some((m) => m.meal_date >= today && m.status === 'planned');
  const taken = new Set(active.map((m) => m.meal_date));
  const freeNight = (from: string, to: string) => {
    for (let d = from; d <= to; d = addDays(d, 1)) if (!taken.has(d)) return true;
    return false;
  };
  const canAddThisWeek = freeNight(today, addDays(monday, 6));
  const canAddNextWeek = freeNight(nextMonday, addDays(nextMonday, 6));
  const shopping = items.some((i) => !i.bought_at);

  const markCooked = async (m: Meal) => {
    setBusy(m.id);
    const done = await cook(m);
    if (done) setCooked(done);
    setBusy(null);
  };

  const pantry = <GoingBad key="pantry" />;
  const list = <GroceryList key="list" planned={active.some((m) => m.status === 'planned' && m.meal_date >= today)} />;

  return (
    <Screen header={<PageHeader eyebrow={`${formatDayMonth(monday)} to ${formatDayMonth(addDays(monday, 6))}`} title="Food" />}>
      {error ? <Banner tone="error" title="That didn't work" body={error} action={<Button small kind="ghost" title="OK" onPress={clearError} />} /> : null}

      {cooked ? (
        <Card style={{ backgroundColor: p.doneSoft, borderColor: p.doneSoft }}>
          <View style={styles.between}>
            <View style={styles.flex}>
              <Text variant="label" color={p.done}>
                Cooked, pantry updated
              </Text>
              <Text variant="caption">{cooked.title}</Text>
              {cooked.lines.map((l) => (
                <Text key={l} variant="caption">
                  {l}
                </Text>
              ))}
            </View>
            <Button
              small
              kind="ghost"
              title="Undo"
              onPress={async () => {
                if (await uncook(cooked.mealId)) setCooked(null);
              }}
            />
          </View>
        </Card>
      ) : null}

      {unmarked ? (
        <Card>
          <MealTitle meal={unmarked} prefix={`Did you make this ${relativeDay(unmarked.meal_date, today).toLowerCase() === 'yesterday' ? 'yesterday' : `on ${relativeDay(unmarked.meal_date, today)}`}?`} />
          <View style={styles.buttons}>
            <Button small title="Yes, cooked" loading={busy === unmarked.id} onPress={() => markCooked(unmarked)} />
            <Button small kind="secondary" title="No, skipped" onPress={() => updateMeal(unmarked.id, { status: 'skipped' })} />
          </View>
        </Card>
      ) : null}

      <Section title="This week" action={upcoming && canAddThisWeek ? <Button small kind="ghost" title="Add dinners" onPress={() => openPlanner(monday)} /> : undefined}>
        {tonight ? <Tonight meal={tonight} busy={busy === tonight.id} onCook={() => markCooked(tonight)} /> : null}
        {week.some((m) => m !== tonight) ? <MealRows meals={week.filter((m) => m !== tonight)} /> : null}
        {!week.length ? <Empty title="No dinners planned this week" /> : null}
        {!upcoming && canAddThisWeek ? <Button kind="secondary" title="Plan the rest of this week" onPress={() => openPlanner(monday)} /> : null}
      </Section>

      {next.length ? (
        <Section title="Next week" action={canAddNextWeek ? <Button small kind="ghost" title="Add dinners" onPress={() => openPlanner(nextMonday)} /> : undefined}>
          <MealRows meals={next} />
        </Section>
      ) : (
        <Card>
          <View style={{ gap: 2 }}>
            <Text variant="label">Next week isn&apos;t planned yet</Text>
            <Text variant="caption" color={p.textMuted}>
              Start with what needs using, then pick dinners that fit the budget.
            </Text>
          </View>
          <Button title="Plan next week" onPress={() => openPlanner(nextMonday)} />
        </Card>
      )}

      {/* while there's shopping to do the list comes first */}
      {shopping ? [list, pantry] : [pantry, list]}
    </Screen>
  );
}

function MealTitle({ meal, prefix }: { meal: Meal; prefix: string }) {
  const p = usePalette();
  const { recipeById } = useFood();
  return (
    <View style={{ gap: 2 }}>
      <Text variant="caption" color={p.textMuted}>
        {prefix}
      </Text>
      <Text variant="label">{recipeById.get(meal.recipe_id)?.title}</Text>
    </View>
  );
}

function Tonight({ meal, busy, onCook }: { meal: Meal; busy: boolean; onCook: () => void }) {
  const p = usePalette();
  const { recipeById, ideaFor, uncook } = useFood();
  const recipe = recipeById.get(meal.recipe_id);
  const idea = ideaFor(meal.recipe_id);
  const facts = idea ? ideaFacts(idea) : '';
  const photo = pictureOf(recipe);
  return (
    <Card style={styles.tonight}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${recipe?.title}`} onPress={() => openMeal(meal.id)}>
        <DinnerImage uri={photo} height={photo ? 180 : 96} />
        <View style={styles.tonightText}>
          <Text variant="heading" color={p.accent}>
            Tonight
          </Text>
          <Text variant="title">{recipe?.title}</Text>
          {facts ? (
            <Text variant="caption" color={p.textMuted}>
              {facts}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <View style={styles.tonightButton}>
        {meal.status === 'cooked' ? (
          <View style={styles.between}>
            <Text variant="label" color={p.done}>
              Cooked
            </Text>
            <Button small kind="ghost" title="Undo" onPress={() => uncook(meal.id)} />
          </View>
        ) : (
          <Button title="Mark cooked" loading={busy} onPress={onCook} icon={{ ios: 'checkmark', android: 'check', web: 'check' }} />
        )}
      </View>
    </Card>
  );
}

function MealRows({ meals }: { meals: Meal[] }) {
  const p = usePalette();
  const { today } = useHousehold();
  const { recipeById } = useFood();
  return (
    <Card style={listCard}>
      {meals.map((m, i) => {
        const recipe = recipeById.get(m.recipe_id);
        return (
          <Row
            key={m.id}
            first={!i}
            onPress={() => openMeal(m.id)}
            muted={m.meal_date < today}
            lead={
              <>
                <Text variant="caption" color={p.textMuted} style={styles.day}>
                  {WEEKDAY_SHORT[weekday(m.meal_date)]}
                </Text>
                <DinnerImage uri={pictureOf(recipe)} height={40} width={40} rounded />
              </>
            }
            title={recipe?.title ?? 'Dinner'}
            trail={m.status === 'cooked' ? <Tick on /> : <Chevron />}
          />
        );
      })}
    </Card>
  );
}

function GoingBad() {
  const { today } = useHousehold();
  const { lots, foodById, uses, meals, recipeById, updateLot } = useFood();
  const soon = goingBad(lots, today).slice(0, 6);
  /** the first planned dinner that uses a food */
  const dinnerFor = (foodId: string | null) => {
    const meal = foodId ? meals.find((m) => uses.get(m.id)?.some((u) => u.food.id === foodId && u.have > 0)) : undefined;
    return meal ? `For ${recipeById.get(meal.recipe_id)?.title} (${relativeDay(meal.meal_date, today)})` : null;
  };
  // something will go off before next week, no dinner uses it, and there's a free night to fix that
  const sunday = addDays(startOfWeek(today), 6);
  const taken = new Set(meals.filter((m) => m.status !== 'skipped').map((m) => m.meal_date));
  const rescue = soon.filter((l) => {
    if (!l.food_id || l.use_by! < today || l.use_by! > sunday || dinnerFor(l.food_id)) return false;
    for (let d = today; d <= l.use_by!; d = addDays(d, 1)) if (!taken.has(d)) return true;
    return false;
  });
  return (
    <Section title="Going bad first" action={lots.length ? <Button small kind="ghost" title="See the whole pantry" onPress={() => router.push('/food/pantry')} /> : undefined}>
      {soon.length ? (
        <>
          <Card style={listCard}>
          {soon.map((l, i) => (
            <Row
              key={l.id}
              first={!i}
              title={lotName(l, foodById)}
              detail={[lotAmount(l, foodById), dinnerFor(l.food_id)].filter(Boolean).join(' · ')}
              trail={
                <View style={styles.trail}>
                  <DatePill date={l.use_by!} today={today} />
                  {l.label ? <Button small kind="secondary" title="Ate one" onPress={() => updateLot(l.id, { amount: Math.max(0, l.amount - 1) })} /> : null}
                </View>
              }
            />
          ))}
          </Card>
          {rescue.length ? <Button kind="secondary" title="Find a dinner that uses these" onPress={() => openPlanner(startOfWeek(today))} /> : null}
        </>
      ) : lots.length ? (
        <Empty title="Nothing needs using soon" />
      ) : (
        <>
          <Empty title="Your pantry is empty" body="Tap the camera to add a receipt, or type things in." />
          <Button kind="secondary" title="Open the pantry" onPress={() => router.push('/food/pantry')} />
        </>
      )}
    </Section>
  );
}

function GroceryList({ planned }: { planned: boolean }) {
  const p = usePalette();
  const { items, foodById, buy, unbuy, addItem, takenOff, putBack } = useFood();
  const [editing, setEditing] = useState(false);
  const aisle = (i: ShoppingItem) => (i.food_id ? (foodById.get(i.food_id)?.aisle ?? 'Other') : 'Other');
  const nameOf = (i: ShoppingItem) => foodById.get(i.food_id ?? '')?.name ?? i.label ?? '';
  const open = items.filter((i) => !i.bought_at).sort((a, b) => aisle(a).localeCompare(aisle(b)) || nameOf(a).localeCompare(nameOf(b)));
  const edit = editing && (open.length > 0 || takenOff.length > 0);
  const bought = items.filter((i) => i.bought_at);
  const cents = open.reduce((t, i) => t + (foodById.get(i.food_id ?? '')?.price_cents ?? 0) * i.packs, 0);

  const row = (i: ShoppingItem, first: boolean) => {
    const food = i.food_id ? foodById.get(i.food_id) : undefined;
    return (
      <Row
        key={i.id}
        first={first}
        role="checkbox"
        checked={!!i.bought_at}
        muted={!!i.bought_at}
        lead={<Tick on={!!i.bought_at} />}
        title={nameOf(i)}
        detail={[packsLabel(i, food), i.bought_at ? null : i.note].filter(Boolean).join(' · ')}
        onPress={() => (i.bought_at ? unbuy(i) : buy(i))}
        trail={
          !i.bought_at && food?.price_cents ? (
            <Text variant="caption" color={p.textMuted}>
              {formatMoney(food.price_cents * i.packs)}
            </Text>
          ) : undefined
        }
      />
    );
  };

  return (
    <Section
      title="Grocery list"
      count={open.length || undefined}
      action={open.length || takenOff.length ? <Button small kind="ghost" title={edit ? 'Done' : 'Edit'} accessibilityLabel={edit ? 'Done editing the list' : 'Edit the list'} onPress={() => setEditing(!edit)} /> : undefined}>
      {open.length ? (
        <Card style={listCard}>
          {open.map((i, n) => (
            // rebuilding the list gives dinner items new ids, so those go by their food
            <View key={i.source === 'plan' ? i.food_id : i.id}>
              {!n || aisle(i) !== aisle(open[n - 1]) ? (
                <Text variant="caption" color={p.textMuted} style={styles.aisle}>
                  {aisle(i)}
                </Text>
              ) : null}
              {edit ? <EditRow item={i} name={nameOf(i)} first={!n || aisle(i) !== aisle(open[n - 1])} /> : row(i, !n || aisle(i) !== aisle(open[n - 1]))}
            </View>
          ))}
        </Card>
      ) : (
        <Empty
          title={bought.length ? 'Everything is bought' : takenOff.length ? 'Nothing left to buy' : planned ? 'You have everything you need' : 'Your list builds itself'}
          body={bought.length || planned ? undefined : 'Pick dinners for the week and what you need to buy shows up here.'}
        />
      )}
      {open.length ? (
        <Text variant="caption" color={p.textMuted}>
          About {formatMoney(cents)}. {edit ? 'Changes here stay when your dinners change.' : 'Ticking something puts it in the pantry.'}
        </Text>
      ) : null}
      {edit && takenOff.length ? (
        <Card style={listCard}>
          {takenOff.map((f, n) => (
            <Row
              key={f.id}
              first={!n}
              muted
              title={f.name}
              detail="Taken off, but a dinner needs it"
              trail={<Button small kind="ghost" title="Put back" accessibilityLabel={`Put back ${f.name}`} onPress={() => putBack(f)} />}
            />
          ))}
        </Card>
      ) : null}
      {bought.length ? <Card style={listCard}>{bought.map((i, n) => row(i, !n))}</Card> : null}
      <AddLine placeholder="Add something else" onAdd={addItem} />
    </Section>
  );
}

/** One grocery item while the list is being changed. */
function EditRow({ item, name, first }: { item: ShoppingItem; name: string; first: boolean }) {
  const p = usePalette();
  const { foodById, setPacks, removeItem } = useFood();
  const [draft, setDraft] = useState<number | null>(null);
  const [removing, setRemoving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const food = item.food_id ? foodById.get(item.food_id) : undefined;
  const packs = draft ?? item.packs;
  // several quick taps are saved as one change; leaving the page doesn't lose it
  const change = (n: number) => {
    setDraft(n);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      await setPacks(item, n);
      setDraft((d) => (d === n ? null : d));
    }, 500);
  };
  const remove = async () => {
    clearTimeout(timer.current);
    setRemoving(true);
    await removeItem(item);
    setRemoving(false);
  };
  return (
    <View style={removing && styles.removing}>
      <Row
        first={first}
        title={name}
        detail={[packsLabel({ ...item, packs }, food), item.note].filter(Boolean).join(' · ')}
        trail={
          <View style={styles.edit}>
            {food ? <Counter label={name} value={packs} max={99} onChange={change} /> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${name}`} disabled={removing} hitSlop={10} onPress={remove}>
              <Icon name={{ ios: 'xmark', android: 'close', web: 'close' }} size={18} color={p.textMuted} />
            </Pressable>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  edit: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  removing: { opacity: 0.4 },
  flex: { flex: 1, minWidth: 0 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  buttons: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  tonight: { padding: 0, gap: 0, overflow: 'hidden' },
  tonightText: { padding: space.lg, gap: 2 },
  tonightButton: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  day: { width: 30, fontWeight: '600' },
  aisle: { paddingTop: space.md, fontWeight: '600' },
  trail: { alignItems: 'flex-end', gap: 6 },
});
