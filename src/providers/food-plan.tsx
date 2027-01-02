import { createContext, PropsWithChildren, useContext, useMemo, useState } from 'react';

import { addDays, ISODate, maxDate, startOfWeek } from '@/lib/dates';
import { cachedDetails, FoodApiError, IdeaFilters, searchIdeas } from '@/lib/food/api';
import { matchIdeas, ReadyIdea, recipeIdea, SPOON } from '@/lib/food/ideas';
import { assignNights, FoodUse, goingBad, PlannedDinner, planWeek, rankIdeas, scaleNeeds, Suggestion, WeekPlan } from '@/lib/food/plan';
import { STARTER_IDEAS } from '@/lib/food/starters';
import type { Food, Idea, Lot } from '@/lib/food/types';
import { useFood } from '@/providers/food';
import { useHousehold } from '@/providers/household';

export type Expiring = { food: Food; lots: Lot[]; useBy: ISODate };
export type Pick = { idea: ReadyIdea; date: ISODate };

type PlanState = {
  monday: ISODate;
  /** nights that still need a dinner */
  nights: ISODate[];
  /** things to use up, soonest first */
  expiring: Expiring[];
  /** goes off before the first free night, so this week's dinners can't save it */
  tooSoon: Expiring[];
  isUsing: (foodId: string) => boolean;
  toggleUsing: (foodId: string) => void;
  filters: IdeaFilters;
  setFilters: (f: IdeaFilters) => void;
  /** look for new ideas online; saved and built-in ones are always there */
  search: (more: boolean) => Promise<void>;
  searching: boolean;
  /** why there are no online ideas, if there's a reason */
  note: string | null;
  suggestions: Suggestion<ReadyIdea>[];
  picks: Pick[];
  toggle: (key: string) => void;
  /** pick a recipe that was just added */
  pickNew: (recipeId: string) => void;
  eaters: number;
  setEaters: (n: number) => void;
  /** the picked dinners: what each uses, what to buy, and the added cost */
  plan: WeekPlan;
  cents: number;
  uses: (key: string) => FoodUse[];
  /** one dinner in full, picked or not: what it would use and what it would add to the bill */
  preview: (key: string) => { idea: ReadyIdea; uses: FoodUse[]; cents: number } | null;
};

const PlanContext = createContext<PlanState | null>(null);

export function FoodPlanProvider({ week, children }: PropsWithChildren<{ week?: string }>) {
  const { today, members } = useHousehold();
  const { foods, lots, recipes, meals, budget, ideaFor } = useFood();
  const [monday] = useState(() => {
    const asked = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? startOfWeek(week) : null;
    return asked && asked >= startOfWeek(today) ? asked : addDays(startOfWeek(today), 7);
  });
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<IdeaFilters>({ maxCalories: null, maxMinutes: null, vegetarian: false });
  const [online, setOnline] = useState<Idea[]>([]);
  const [page, setPage] = useState(0);
  const [searching, setSearching] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [eaters, setEaters] = useState(Math.max(1, members.length));

  const from = maxDate(monday, today);
  const end = addDays(monday, 6);

  const nights = useMemo(() => {
    const taken = new Set(meals.filter((m) => m.status !== 'skipped').map((m) => m.meal_date));
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => d >= from && !taken.has(d));
  }, [meals, monday, from]);

  const first = nights[0] ?? from;

  const { expiring, tooSoon } = useMemo(() => {
    const byFood = new Map<string, Expiring>();
    // anything opened, or going off by the end of that week
    for (const l of goingBad(lots, end, 0)) {
      const food = foods.find((f) => f.id === l.food_id);
      if (!food || l.use_by! < today) continue;
      const old = byFood.get(food.id);
      byFood.set(food.id, old ? { ...old, lots: [...old.lots, l] } : { food, lots: [l], useBy: l.use_by! });
    }
    const list = [...byFood.values()];
    return { expiring: list.filter((e) => e.useBy >= first), tooSoon: list.filter((e) => e.useBy < first) };
  }, [lots, foods, end, today, first]);
  const useUp = useMemo(() => new Set(expiring.map((e) => e.food.id).filter((id) => !skipped.has(id))), [expiring, skipped]);

  const all = useMemo(() => {
    const byKey = new Map<string, Idea>();
    const foodMap = new Map(foods.map((f) => [f.id, f]));
    for (const r of recipes) {
      if (!r.external_id?.startsWith(SPOON)) byKey.set(r.external_id ?? `recipe:${r.id}`, recipeIdea(r, foodMap));
      else {
        const idea = cachedDetails(r.external_id);
        if (idea) byKey.set(r.external_id, { ...idea, recipeId: r.id });
      }
    }
    for (const i of [...online, ...STARTER_IDEAS]) if (!byKey.has(i.key)) byKey.set(i.key, i);
    return matchIdeas([...byKey.values()], foods);
  }, [recipes, online, foods]);

  /** dinners already planned take their share of the pantry first */
  const before = useMemo(
    () =>
      meals
        .filter((m) => m.status === 'planned' && m.meal_date >= today)
        .flatMap((m): PlannedDinner[] => {
          const idea = ideaFor(m.recipe_id);
          return idea ? [{ key: `meal:${m.id}`, date: m.meal_date, needs: scaleNeeds(idea.needs, idea.servings, m.eaters) }] : [];
        }),
    [meals, today, ideaFor],
  );

  // the order stays put while picking, so cards don't jump under your thumb; only the prices move
  const order = useMemo(() => {
    const scaled = all.ideas.map((i) => ({ ...i, needs: scaleNeeds(i.needs, i.servings, eaters) }));
    const recent = new Set(meals.filter((m) => m.status !== 'skipped' && m.meal_date >= addDays(monday, -7)).map((m) => m.recipe_id));
    const ranked = rankIdeas(scaled, { useUp, lots, foods: all.foods, date: first, picked: before, budgetCents: budget }).map((s) => s.idea.key);
    const idOf = new Map(all.ideas.map((i) => [i.key, i.recipeId]));
    // had it this week or last: still there, just further down
    return [...ranked.filter((k) => !recent.has(idOf.get(k) ?? '')), ...ranked.filter((k) => recent.has(idOf.get(k) ?? ''))];
  }, [all, eaters, meals, monday, useUp, lots, first, before, budget]);

  const picks = useMemo(() => {
    const byKey = new Map(all.ideas.map((i) => [i.key, i]));
    return assignNights(picked.flatMap((k) => byKey.get(k) ?? []), nights, lots)
      .map(({ pick, date }) => ({ idea: pick, date }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [picked, all, nights, lots]);

  const dinners = useMemo(
    () => [...before, ...picks.map((x) => ({ key: x.idea.key, date: x.date, needs: scaleNeeds(x.idea.needs, x.idea.servings, eaters) }))],
    [before, picks, eaters],
  );
  const plan = useMemo(() => planWeek(dinners, lots, all.foods, today), [dinners, lots, all, today]);
  const baseCents = useMemo(() => planWeek(before, lots, all.foods, today).cents, [before, lots, all, today]);

  const suggestions = useMemo(() => {
    const on = new Set(picked);
    const shown = all.ideas.filter(
      (i) =>
        on.has(i.key) ||
        ((!filters.maxCalories || (i.calories !== null && i.calories <= filters.maxCalories)) &&
          (!filters.maxMinutes || (i.minutes !== null && i.minutes <= filters.maxMinutes)) &&
          (!filters.vegetarian || i.vegetarian)),
    );
    const scaled = shown.map((i) => ({ ...i, needs: scaleNeeds(i.needs, i.servings, eaters) }));
    const priced = new Map(rankIdeas(scaled, { useUp, lots, foods: all.foods, date: first, picked: dinners, budgetCents: budget }).map((s) => [s.idea.key, s]));
    const original = new Map(shown.map((i) => [i.key, i]));
    return order.flatMap((k) => {
      const s = priced.get(k);
      return s ? [{ ...s, idea: original.get(k)! }] : [];
    });
  }, [all, picked, filters, eaters, useUp, lots, first, dinners, budget, order]);

  const value: PlanState = {
    monday,
    nights,
    expiring,
    tooSoon,
    isUsing: (id) => !skipped.has(id),
    toggleUsing: (id) =>
      setSkipped((s) => {
        const next = new Set(s);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    filters,
    setFilters,
    search: async (more) => {
      if (searching) return;
      const at = more ? page + 1 : 0;
      setSearching(true);
      setNote(null);
      try {
        const found = await searchIdeas(expiring.filter((e) => useUp.has(e.food.id)).map((e) => e.food.name), filters, at);
        setPage(at);
        setOnline((old) => [...old.filter((o) => !found.some((f) => f.key === o.key)), ...found]);
        if (!found.length) setNote('No new recipes found. Try fewer filters.');
      } catch (e) {
        setNote(e instanceof FoodApiError ? e.message : "Couldn't look for new recipes.");
      } finally {
        setSearching(false);
      }
    },
    searching,
    note,
    suggestions,
    picks,
    toggle: (key) => setPicked((s) => (s.includes(key) ? s.filter((k) => k !== key) : s.length < nights.length ? [...s, key] : s)),
    pickNew: (recipeId) => setPicked((s) => (s.length < nights.length ? [...s, `recipe:${recipeId}`] : s)),
    eaters,
    setEaters,
    plan,
    cents: Math.max(0, plan.cents - baseCents),
    uses: (key) => plan.uses.get(key) ?? [],
    preview: (key) => {
      const idea = all.ideas.find((i) => i.key === key);
      if (!idea) return null;
      const others = dinners.filter((d) => d.key !== key);
      const mine = dinners.find((d) => d.key === key) ?? { key, date: first, needs: scaleNeeds(idea.needs, idea.servings, eaters) };
      const withIt = planWeek([...others, mine], lots, all.foods, today);
      return { idea, uses: withIt.uses.get(key) ?? [], cents: Math.max(0, withIt.cents - planWeek(others, lots, all.foods, today).cents) };
    },
  };
  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function useFoodPlan(): PlanState {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error('useFoodPlan must be used inside FoodPlanProvider');
  return ctx;
}
