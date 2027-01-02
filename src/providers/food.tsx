import type { ImagePickerAsset } from 'expo-image-picker';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { addDays, ISODate, maxDate, minDate, startOfWeek } from '@/lib/dates';
import { cachedDetails, FoodApiError, loadDetails, readLink, readPhoto, ReadFood, ReadResult } from '@/lib/food/api';
import { lookup } from '@/lib/food/catalog';
import { isNewFood, matchIdeas, ReadyIdea, recipeIdea, SPOON, specOf } from '@/lib/food/ideas';
import { foodFinder, parseIngredients, toBase } from '@/lib/food/match';
import { preparePhoto } from '@/lib/food/photo';
import {
  cookChanges, FoodUse, formatAmount, formatPacks, handAdjust, LEFTOVER_DAYS, leftoverPortions, listPacks, PlannedDinner, planWeek, scaleNeeds, sealedUseBy,
} from '@/lib/food/plan';
import { PutAway, reconcile } from '@/lib/food/receipt';
import type { Food, FoodSpec, Idea, Lot, Meal, Need, NewLot, Recipe, ShoppingItem } from '@/lib/food/types';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

const DEFAULT_BUDGET = 5000;
/** bought things stay on the list, ticked, for this long */
const SHOWN_BOUGHT_DAYS = 3;

type Snapshot = { foods: Food[]; lots: Lot[]; recipes: Recipe[]; meals: Meal[]; items: ShoppingItem[]; budget: number };
const EMPTY: Snapshot = { foods: [], lots: [], recipes: [], meals: [], items: [], budget: DEFAULT_BUDGET };

export type GroceryRow = PutAway & {
  text: string;
  /** other things it might be, when the photo wasn't clear */
  couldBe: string[];
  /** what to undo; null when nothing was added */
  batch: string | null;
};

export type Scan =
  | { status: 'reading'; from: 'photo' | 'link'; uri: string | null }
  | { status: 'error'; message: string; code: string }
  | { status: 'groceries'; rows: GroceryRow[] }
  | { status: 'recipe'; recipeId: string; mealId: string | null };

/** where a scan started: from the planner, a recipe becomes a pick instead of getting a night of its own */
export type ScanFrom = 'home' | 'plan';

export type Cooked = { mealId: string; title: string; lines: string[] };

type FoodState = Snapshot & {
  loading: boolean;
  error: string | null;
  clearError: () => void;
  foodById: Map<string, Food>;
  recipeById: Map<string, Recipe>;
  /** a planned dinner's details; undefined while a Spoonacular one is loading or can't be looked up */
  ideaFor: (recipeId: string) => ReadyIdea | undefined;
  /** what each upcoming dinner takes from the pantry */
  uses: Map<string, FoodUse[]>;
  lockWeek: (monday: ISODate, picks: { idea: ReadyIdea; date: ISODate; eaters: number }[]) => Promise<boolean>;
  cook: (meal: Meal) => Promise<Cooked | null>;
  uncook: (mealId: string) => Promise<boolean>;
  updateMeal: (id: string, patch: Partial<Pick<Meal, 'meal_date' | 'eaters' | 'status'>>) => Promise<boolean>;
  removeMeal: (id: string) => Promise<boolean>;
  buy: (item: ShoppingItem) => Promise<boolean>;
  unbuy: (item: ShoppingItem) => Promise<boolean>;
  addItem: (text: string) => Promise<boolean>;
  removeItem: (item: ShoppingItem) => Promise<boolean>;
  /** change how many packs to buy; 0 takes it off the list */
  setPacks: (item: ShoppingItem, packs: number) => Promise<boolean>;
  /** things the dinners need that were taken off the list by hand */
  takenOff: Food[];
  putBack: (food: Food) => Promise<boolean>;
  /** save a typed-in recipe; gives back its id */
  addRecipe: (r: { title: string; servings: number; ingredients: string; method: string }) => Promise<string | null>;
  addToPantry: (text: string) => Promise<boolean>;
  openPack: (lot: Lot) => Promise<boolean>;
  updateLot: (id: string, patch: Partial<Pick<Lot, 'amount' | 'use_by'>>) => Promise<boolean>;
  updateRecipe: (id: string, patch: Partial<Pick<Recipe, 'servings'>>) => Promise<boolean>;
  setStapleOut: (food: Food, out: boolean) => Promise<boolean>;
  setBudget: (cents: number) => Promise<boolean>;
  scan: Scan | null;
  scanPhoto: (asset: ImagePickerAsset, from: ScanFrom) => Promise<string | null>;
  scanLink: (url: string, from: ScanFrom) => Promise<string | null>;
  chooseRow: (row: GroceryRow, name: string) => Promise<boolean>;
  undoScan: () => Promise<boolean>;
  /** the photo was a list of things still to buy */
  notBoughtYet: () => Promise<boolean>;
};

const FoodContext = createContext<FoodState | null>(null);

/** crypto.randomUUID needs https in browsers, which a phone on the local network doesn't have */
const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/[x8]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });

const must = <T,>(res: { data: T; error: { message: string } | null }): T => {
  if (res.error) throw new Error(res.error.message);
  return res.data;
};
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
const clampInt = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

/** What Claude read, with anything out of range pulled back in. */
const cleanSpec = (f: ReadFood): FoodSpec => ({
  name: f.name.trim().slice(0, 80) || 'Unknown food',
  unit: f.unit,
  pack_size: f.pack_size > 0 ? f.pack_size : f.unit === 'each' ? 1 : 300,
  pack_label: f.pack_label.trim().slice(0, 30) || 'pack',
  aisle: f.aisle,
  storage: f.storage,
  sealed_days: f.sealed_days === null || f.sealed_days < 1 ? null : clampInt(f.sealed_days, 1, 3650),
  open_days: clampInt(f.open_days || 4, 1, 3650),
  staple: f.staple,
  price_cents: f.price_cents === null ? null : clampInt(f.price_cents, 0, 100_000),
  g_per_ml: f.g_per_ml && f.g_per_ml > 0 ? f.g_per_ml : null,
  each_amount: f.each_amount && f.each_amount > 0 ? f.each_amount : null,
});

export function FoodProvider({ children }: PropsWithChildren) {
  const { household, members, today } = useHousehold();
  const hid = household?.id;
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  /** Spoonacular details for planned dinners, by external id */
  const [live, setLive] = useState<Record<string, Idea>>({});
  const scanRun = useRef(0);
  /** list changes run one at a time, so an older one can't land on top of a newer one */
  const listQueue = useRef<Promise<unknown>>(Promise.resolve());

  const fetchAll = useCallback(async (): Promise<Snapshot> => {
    if (!hid) return EMPTY;
    const boughtSince = new Date(Date.now() - SHOWN_BOUGHT_DAYS * 86_400_000).toISOString();
    const [foods, lots, recipes, meals, items, settings] = await Promise.all([
      supabase.from('foods').select('*').eq('household_id', hid).order('name'),
      supabase.from('pantry_lots').select('*').eq('household_id', hid).gt('amount', 0).order('created_at'),
      supabase.from('recipes').select('*').eq('household_id', hid).order('created_at', { ascending: false }),
      supabase.from('meals').select('*').eq('household_id', hid).gte('meal_date', addDays(startOfWeek(today), -7)).order('meal_date').order('created_at'),
      supabase.from('shopping_items').select('*').eq('household_id', hid).or(`bought_at.is.null,bought_at.gte.${boughtSince}`).order('created_at'),
      supabase.from('food_settings').select('weekly_budget_cents').eq('household_id', hid).maybeSingle(),
    ]);
    const next: Snapshot = {
      foods: must(foods) as Food[],
      lots: must(lots) as Lot[],
      recipes: must(recipes) as Recipe[],
      meals: must(meals) as Meal[],
      items: must(items) as ShoppingItem[],
      budget: (must(settings) as { weekly_budget_cents: number } | null)?.weekly_budget_cents ?? DEFAULT_BUDGET,
    };
    setSnap(next);
    return next;
  }, [hid, today]);

  /** Look up planned Spoonacular dinners. False when some couldn't be (offline, or out of searches today). */
  const loadPlanned = useCallback(async (s: Snapshot): Promise<boolean> => {
    const planned = new Set(s.meals.filter((m) => m.status === 'planned').map((m) => m.recipe_id));
    const keys = s.recipes.flatMap((r) => (planned.has(r.id) && r.external_id?.startsWith(SPOON) ? [r.external_id] : []));
    if (!keys.length) return true;
    let ok = true;
    try {
      await loadDetails(keys);
    } catch {
      ok = false;
    }
    setLive(Object.fromEntries(keys.flatMap((k) => (cachedDetails(k) ? [[k, cachedDetails(k)!]] : []))));
    return ok;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const s = await fetchAll();
      setError(null);
      setLoading(false);
      await loadPlanned(s);
    } catch (e) {
      setError(messageOf(e));
      setLoading(false);
    }
  }, [fetchAll, loadPlanned]);

  useEffect(() => {
    if (!hid) return;
    // refresh() only sets state after awaiting the network
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 300);
    };
    let channel = supabase.channel(`food:${hid}`);
    for (const table of ['foods', 'pantry_lots', 'recipes', 'meals', 'shopping_items']) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${hid}` }, soon);
    }
    channel.subscribe();
    const web = Platform.OS === 'web' && typeof window !== 'undefined';
    if (web) window.addEventListener('focus', soon);
    const sub = web ? null : AppState.addEventListener('change', (s) => s === 'active' && soon());
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
      if (web) window.removeEventListener('focus', soon);
      sub?.remove();
    };
  }, [hid, refresh]);

  const foodById = useMemo(() => new Map(snap.foods.map((f) => [f.id, f])), [snap.foods]);
  const recipeById = useMemo(() => new Map(snap.recipes.map((r) => [r.id, r])), [snap.recipes]);

  const ready = useMemo(() => {
    const ideas = snap.recipes.flatMap((r) => {
      if (!r.external_id?.startsWith(SPOON)) return [recipeIdea(r, foodById)];
      const idea = live[r.external_id];
      return idea ? [{ ...idea, recipeId: r.id }] : [];
    });
    const m = matchIdeas(ideas, snap.foods);
    return { byRecipe: new Map(m.ideas.map((i) => [i.recipeId!, i])), foods: m.foods };
  }, [snap.recipes, snap.foods, foodById, live]);

  const { uses, buyUntil } = useMemo(() => {
    const dinners = snap.meals
      .filter((m) => m.status === 'planned' && m.meal_date >= today)
      .flatMap((m): PlannedDinner[] => {
        const idea = ready.byRecipe.get(m.recipe_id);
        return idea ? [{ key: m.id, date: m.meal_date, needs: scaleNeeds(idea.needs, idea.servings, m.eaters) }] : [];
      });
    const plan = planWeek(dinners, snap.lots, ready.foods, today);
    const dateOf = new Map(dinners.map((d) => [d.key, d.date]));
    // the last dinner each thing to buy is for
    return { uses: plan.uses, buyUntil: new Map(plan.buy.map((b) => [b.food.id, b.forKeys.map((k) => dateOf.get(k)!).reduce(maxDate)])) };
  }, [snap.meals, snap.lots, ready, today]);

  const takenOff = useMemo(() => {
    const listed = new Set(snap.items.filter((i) => !i.bought_at).map((i) => i.food_id));
    return snap.foods.filter((f) => handAdjust(f, today) < 0 && buyUntil.has(f.id) && !listed.has(f.id));
  }, [snap.items, snap.foods, buyUntil, today]);

  const value = useMemo<FoodState>(() => {
    const need = () => {
      if (!hid) throw new Error('No household');
      return hid;
    };

    /** Run a change; problems land in the page's banner. */
    const act = async (fn: () => Promise<void>): Promise<boolean> => {
      try {
        await fn();
        setError(null);
        return true;
      } catch (e) {
        setError(messageOf(e));
        await fetchAll().catch(() => {});
        return false;
      }
    };

    /** Save foods the household hasn't used before. Returns every requested name's saved food. */
    const saveFoods = async (specs: FoodSpec[]): Promise<Map<string, Food>> => {
      const wanted = new Map(specs.map((s) => [s.name.toLowerCase(), s]));
      if (!wanted.size) return new Map();
      const load = async () => new Map((must(await supabase.from('foods').select('*').eq('household_id', need())) as Food[]).map((f) => [f.name.toLowerCase(), f]));
      let have = await load();
      for (let attempt = 0; attempt < 2; attempt++) {
        const missing = [...wanted].filter(([k]) => !have.has(k)).map(([, s]) => ({ ...s, household_id: need() }));
        if (!missing.length) break;
        const { error: e } = await supabase.from('foods').insert(missing);
        // someone else in the house may have just added the same food: look again
        if (e && (e.code !== '23505' || attempt)) throw new Error(e.message);
        have = await load();
      }
      return new Map([...wanted.keys()].map((k) => [k, have.get(k)!]));
    };

    /** Swap stand-in foods for saved ones. */
    const settle = async (needs: Need[][], foods: Map<string, Food>): Promise<{ needs: Need[][]; saved: Map<string, Food> }> => {
      const fresh = [...new Set(needs.flat().map((n) => n.food_id).filter(isNewFood))].map((id) => foods.get(id)!);
      const saved = await saveFoods(fresh.map(specOf));
      const real = (id: string) => (isNewFood(id) ? saved.get(foods.get(id)!.name.toLowerCase())!.id : id);
      return { needs: needs.map((list) => list.map((n) => ({ ...n, food_id: real(n.food_id) }))), saved };
    };

    type Extra = { date: ISODate; eaters: number; title: string; servings: number; needs: Need[] };

    /** What still has to be bought for the planned dinners, on top of anything already typed on the list. */
    const listFor = (dinners: (Extra & { key: string })[], s: Snapshot, foods: Map<string, Food>) => {
      const plan = planWeek(dinners.map((d) => ({ key: d.key, date: d.date, needs: scaleNeeds(d.needs, d.servings, d.eaters) })), s.lots, foods, today);
      const typed = new Map<string, number>();
      for (const i of s.items) if (i.food_id && i.source === 'added' && !i.bought_at) typed.set(i.food_id, (typed.get(i.food_id) ?? 0) + i.packs);
      const titles = new Map(dinners.map((d) => [d.key, d.title]));
      return plan.buy.flatMap((b) => {
        const packs = listPacks(b.packs, typed.get(b.food.id) ?? 0, b.food, today);
        if (packs <= 0) return [];
        const over = b.spare + handAdjust(b.food, today) * b.food.pack_size;
        const spare = over > 0 && !b.food.staple ? `, ${formatAmount(over, b.food)} spare` : '';
        return [{ food_id: b.food.id, packs, note: `For ${b.forKeys.map((k) => titles.get(k)).join(' and ')}${spare}`.slice(0, 300) }];
      });
    };

    /** Planned dinners from today on, ready for the pack maths. Null when some details can't be looked up. */
    const upcoming = async (s: Snapshot, except?: { from: ISODate; to: ISODate }) => {
      const meals = s.meals.filter((m) => m.status === 'planned' && m.meal_date >= today && !(except && m.meal_date >= except.from && m.meal_date <= except.to));
      const recipes = new Map(s.recipes.map((r) => [r.id, r]));
      if (meals.length && !(await loadPlanned(s))) return null;
      const saved = new Map(s.foods.map((f) => [f.id, f]));
      const ideas = meals.flatMap((m): Idea[] => {
        const r = recipes.get(m.recipe_id);
        const idea = r && (r.external_id?.startsWith(SPOON) ? cachedDetails(r.external_id) : recipeIdea(r, saved));
        return idea ? [idea] : [];
      });
      if (ideas.length !== meals.length) return null;
      const m = matchIdeas(ideas, s.foods);
      const done = await settle(m.ideas.map((i) => i.needs), m.foods);
      const foods = new Map([...saved, ...[...done.saved.values()].map((f): [string, Food] => [f.id, f])]);
      return { foods, dinners: meals.map((meal, i) => ({ key: meal.id, date: meal.meal_date, eaters: meal.eaters, title: m.ideas[i].title, servings: m.ideas[i].servings, needs: done.needs[i] })) };
    };

    const savePlan = async (from: ISODate, to: ISODate, meals: unknown[] | null, items: unknown[]) =>
      must(await supabase.rpc('food_save_plan', { p_household: need(), p_from: from, p_to: to, p_meals: meals, p_items: items }));

    /** Bring the grocery list back in line with the dinners and the pantry. */
    const rebuild = async () => {
      const s = await fetchAll();
      const up = await upcoming(s);
      if (!up) return; // keep the list as it is until the details can be looked up again
      await savePlan(today, today, null, listFor(up.dinners, s, up.foods));
      // a change made by hand ends once nothing more has to be bought for those dinners
      const wanted = new Set(planWeek(up.dinners.map((d) => ({ key: d.key, date: d.date, needs: scaleNeeds(d.needs, d.servings, d.eaters) })), s.lots, up.foods, today).buy.map((b) => b.food.id));
      const ended = s.foods.filter((f) => f.list_adjust && (!wanted.has(f.id) || !handAdjust(f, today))).map((f) => f.id);
      if (ended.length) must(await supabase.from('foods').update({ list_adjust: 0, list_adjust_until: null }).in('id', ended));
      await refresh();
    };

    /** Change the packs for something the dinners need, so it stays changed when the list is rebuilt. */
    const setPlanPacks = async (foodId: string, packs: number) => {
      const s = await fetchAll();
      const food = s.foods.find((f) => f.id === foodId);
      const row = s.items.find((i) => i.food_id === foodId && i.source === 'plan' && !i.bought_at);
      if (!food || !row) return; // bought or no longer needed in the meantime
      const needed = row.packs - handAdjust(food, today);
      await update('foods', foodId, { list_adjust: packs - needed, list_adjust_until: buyUntil.get(foodId) ?? addDays(startOfWeek(today), 13) });
      // also change the row itself, for when the dinners can't be looked up and the list isn't rebuilt
      if (packs) await update('shopping_items', row.id, { packs });
      else must(await supabase.from('shopping_items').delete().eq('id', row.id));
    };

    const queued = (fn: () => Promise<void>): Promise<boolean> => {
      const run = listQueue.current.then(() => act(fn));
      listQueue.current = run;
      return run;
    };

    const changePacks = (item: ShoppingItem, wanted: number) =>
      queued(async () => {
        const packs = clampInt(wanted, 0, 999);
        if (item.source === 'plan' && item.food_id) await setPlanPacks(item.food_id, packs);
        else if (packs) await update('shopping_items', item.id, { packs });
        else must(await supabase.from('shopping_items').delete().eq('id', item.id));
        await rebuild();
      });

    const rpc = async (fn: string, args: Record<string, unknown>) => must(await supabase.rpc(fn, args));
    const update = async (table: string, id: string, patch: Record<string, unknown>) => must(await supabase.from(table).update(patch).eq('id', id));

    /** "2 cans of black beans" → 2 × Black beans */
    const parseTyped = (text: string) => {
      const m = /^(\d{1,3})\s*x?\s+(.*)$/i.exec(text.trim());
      const packs = m ? clampInt(Number(m[1]), 1, 999) : 1;
      const name = (m ? m[2] : text.trim()).replace(/^(cans?|tins?|bags?|packs?|packets?|jars?|bottles?|cartons?|boxes|box|bunch(es)?)\s+(of\s+)?/i, '');
      return { packs, name: name.slice(0, 80), find: foodFinder(snap.foods)(name) ?? null, spec: lookup(name)?.spec ?? null };
    };
    const typedFood = async (text: string) => {
      const t = parseTyped(text);
      const food = t.find ?? (t.spec ? (await saveFoods([t.spec])).get(t.spec.name.toLowerCase())! : null);
      return { ...t, food };
    };

    // ---- photos and links -------------------------------------------------

    const settleRead = (list: { food: ReadFood; amount: number; text: string }[], foods: Food[]) => {
      const byId = new Map(foods.map((f) => [f.id, f]));
      const find = foodFinder(foods);
      return list.map((x) => {
        const spec = cleanSpec(x.food);
        const mine = byId.get(x.food.food_id ?? '') ?? find(spec.name);
        const amount = Math.max(0, x.amount);
        if (!mine) return { mine: null, spec, amount, text: x.text };
        return { mine, spec, text: x.text, amount: mine.unit === spec.unit ? amount : (toBase(amount, spec.unit === 'each' ? '' : spec.unit, mine) ?? mine.pack_size) };
      });
    };

    const putAway = async (batch: string, rows: PutAway[], priced: Set<string>) => {
      const items = rows
        .filter((r) => r.kind !== 'already' && !r.food.staple && r.amount > 0)
        .map((r) => ({
          food_id: r.food.id,
          amount: r.amount,
          bought_on: today,
          use_by: sealedUseBy(r.food, today),
          item_id: r.itemId,
          price_cents: priced.has(r.food.id) ? r.price_cents : null,
        }));
      if (items.length) await rpc('food_add_batch', { p_household: need(), p_batch: batch, p_items: items });
      for (const r of rows) {
        if (r.food.staple) {
          if (r.kind === 'list') await rpc('food_buy_item', { p_item: r.itemId, p_amount: 0, p_bought_on: today, p_use_by: null });
          else if (r.food.staple_out) await update('foods', r.food.id, { staple_out: false });
        } else if (r.kind === 'already' && priced.has(r.food.id)) await update('foods', r.food.id, { price_cents: r.price_cents });
      }
    };

    /** a line with a printed price, not one that was guessed */
    const hasPrice = (text: string) => /\d+[.,]\d{2}/.test(text);

    const takeGroceries = async (read: ReadResult) => {
      const s = await fetchAll();
      const list = settleRead(read.groceries, s.foods);
      const saved = await saveFoods(list.filter((x) => !x.mine).map((x) => x.spec));
      const lines = list.map((x, i) => ({
        food: x.mine ?? saved.get(x.spec.name.toLowerCase())!,
        amount: x.amount || (x.mine ?? x.spec).pack_size,
        price_cents: x.spec.price_cents,
        text: x.text,
        couldBe: read.groceries[i].could_be.length > 1 ? read.groceries[i].could_be.slice(0, 3) : [],
      }));
      const rows: GroceryRow[] = [];
      const priced = new Set(lines.filter((l) => hasPrice(l.text) && l.price_cents).map((l) => l.food.id));
      const infoOf = (r: PutAway) => lines.find((l) => l.food.id === r.food.id)!;
      const all = reconcile(lines, s.items, Date.now());
      const sure = all.filter((r) => !infoOf(r).couldBe.length);
      const batch = uuid();
      await putAway(batch, sure, priced);
      rows.push(...sure.map((r) => ({ ...r, text: infoOf(r).text, couldBe: [], batch: r.kind === 'already' ? null : batch })));
      // unsure ones go in as the best guess, each in its own batch so it can be swapped
      for (const r of all.filter((x) => infoOf(x).couldBe.length)) {
        const own = uuid();
        await putAway(own, [r], new Set());
        rows.push({ ...r, text: infoOf(r).text, couldBe: infoOf(r).couldBe, batch: r.kind === 'already' ? null : own });
      }
      await rebuild();
      return rows;
    };

    const takeRecipe = async (read: ReadResult, from: ScanFrom) => {
      const r = read.recipe!;
      const s = await fetchAll();
      const list = settleRead(r.ingredients, s.foods);
      const saved = await saveFoods(list.filter((x) => !x.mine).map((x) => x.spec));
      const ingredients = list.map((x): Need => ({ food_id: (x.mine ?? saved.get(x.spec.name.toLowerCase())!).id, amount: x.amount, text: x.text }));
      const row = {
        household_id: need(),
        title: r.title.trim().slice(0, 200) || 'Untitled recipe',
        image_url: read.image ?? null,
        source_url: read.url ?? null,
        source_name: read.site ?? null,
        servings: clampInt(r.servings || 2, 1, 50),
        minutes: r.minutes ? clampInt(r.minutes, 1, 2880) : null,
        calories: r.calories === null ? null : clampInt(r.calories, 0, 10_000),
        ingredients,
        steps: r.steps,
      };
      const recipeId = (must(await supabase.from('recipes').insert(row).select('id').single()) as { id: string }).id;
      let mealId: string | null = null;
      if (from === 'home') {
        // the next night without a dinner, up to the end of next week
        const taken = new Set(s.meals.filter((m) => m.status !== 'skipped').map((m) => m.meal_date));
        const end = addDays(startOfWeek(today), 13);
        let night: ISODate | null = today;
        while (night && taken.has(night)) night = night < end ? addDays(night, 1) : null;
        if (night) {
          const meal = { household_id: need(), recipe_id: recipeId, meal_date: night, eaters: Math.max(1, members.length) };
          mealId = (must(await supabase.from('meals').insert(meal).select('id').single()) as { id: string }).id;
        }
        await rebuild();
      } else await refresh();
      return { recipeId, mealId };
    };

    const runScan = async (from: 'photo' | 'link', uri: string | null, origin: ScanFrom, read: () => Promise<ReadResult>): Promise<string | null> => {
      const run = ++scanRun.current;
      const show = (s: Scan) => run === scanRun.current && setScan(s);
      show({ status: 'reading', from, uri });
      try {
        const res = await read();
        // a newer photo was started while this one was being read
        if (run !== scanRun.current) return null;
        if (res.kind === 'recipe' && res.recipe?.ingredients.length) {
          const done = await takeRecipe(res, origin);
          show({ status: 'recipe', ...done });
          return done.recipeId;
        }
        if (res.kind === 'groceries' && res.groceries.length) {
          show({ status: 'groceries', rows: await takeGroceries(res) });
          return null;
        }
        show({ status: 'error', code: 'unreadable', message: "That doesn't look like a recipe, receipt or grocery list. Try a clearer, straight-on photo." });
      } catch (e) {
        show({ status: 'error', code: e instanceof FoodApiError ? e.code : 'failed', message: messageOf(e) });
      }
      return null;
    };

    const undoBatches = async (rows: GroceryRow[]) => {
      for (const batch of new Set(rows.flatMap((r) => (r.batch ? [r.batch] : [])))) await rpc('food_undo_batch', { p_household: need(), p_batch: batch });
    };

    return {
      ...snap,
      loading,
      error,
      clearError: () => setError(null),
      foodById,
      recipeById,
      ideaFor: (recipeId) => ready.byRecipe.get(recipeId),
      uses,

      lockWeek: (monday, picks) =>
        act(async () => {
          const s = await fetchAll();
          const from = maxDate(monday, today);
          const to = addDays(monday, 6);
          const m = matchIdeas(picks.map((x) => ({ ...x.idea, needs: x.idea.recipeId && !x.idea.key.startsWith(SPOON) ? x.idea.needs : null })), s.foods);
          const done = await settle(m.ideas.map((i) => i.needs), m.foods);
          const recipeIds: string[] = [];
          for (const [i, x] of picks.entries()) {
            const { idea } = x;
            if (idea.recipeId) {
              recipeIds.push(idea.recipeId);
              continue;
            }
            // Spoonacular's terms: only the id, title and picture may be kept
            const base = { household_id: need(), external_id: idea.externalId, title: idea.title.slice(0, 200), image_url: idea.image };
            const row = idea.key.startsWith(SPOON)
              ? base
              : { ...base, servings: idea.servings, minutes: idea.minutes, calories: idea.calories, ingredients: done.needs[i], steps: idea.steps };
            const saved = must(await supabase.from('recipes').upsert(row, { onConflict: 'household_id,external_id' }).select('id').single());
            recipeIds.push((saved as { id: string }).id);
          }
          const now = await fetchAll();
          // dinners already planned that week stay unless their night was picked again
          const nights = new Set(picks.map((x) => x.date));
          const kept = now.meals.filter((x) => x.status === 'planned' && x.meal_date >= from && x.meal_date <= to && !nights.has(x.meal_date));
          const meals = [
            ...kept.map((x) => ({ recipe_id: x.recipe_id, meal_date: x.meal_date, eaters: x.eaters })),
            ...picks.map((x, i) => ({ recipe_id: recipeIds[i], meal_date: x.date, eaters: x.eaters })),
          ];
          const others = await upcoming(now);
          const keptIds = new Set(now.meals.filter((x) => x.meal_date < from || x.meal_date > to || kept.includes(x)).map((x) => x.id));
          const foods = new Map([...now.foods, ...(others?.foods.values() ?? [])].map((f): [string, Food] => [f.id, f]));
          const dinners = [
            ...(others?.dinners.filter((d) => keptIds.has(d.key)) ?? []),
            ...picks.map((x, i) => ({ key: `pick:${i}`, date: x.date, eaters: x.eaters, title: x.idea.title, servings: x.idea.servings, needs: done.needs[i] })),
          ];
          await savePlan(from, to, meals, listFor(dinners, now, foods));
          await refresh();
        }),

      cook: async (meal) => {
        let result: Cooked | null = null;
        await act(async () => {
          const s = await fetchAll();
          const fresh = s.meals.find((m) => m.id === meal.id);
          if (!fresh || fresh.status === 'cooked') return;
          const recipe = s.recipes.find((r) => r.id === fresh.recipe_id)!;
          const spoon = recipe.external_id?.startsWith(SPOON) ? recipe.external_id : null;
          if (spoon) await loadDetails([spoon]);
          const saved = new Map(s.foods.map((f) => [f.id, f]));
          const idea = matchIdeas([spoon ? cachedDetails(spoon)! : recipeIdea(recipe, saved)], s.foods);
          const { needs, servings, title } = idea.ideas[0];
          // marking yesterday's dinner today: the opened packs date from yesterday
          const day = minDate(today, fresh.meal_date);
          const { take, add } = cookChanges(scaleNeeds(needs, servings, fresh.eaters), s.lots, saved, day);
          const extra = leftoverPortions(servings, fresh.eaters);
          const leftovers: NewLot[] = extra ? [{ label: title.slice(0, 200), amount: extra, bought_on: day, opened_on: day, use_by: addDays(day, LEFTOVER_DAYS) }] : [];
          await rpc('food_cook_meal', { p_meal: fresh.id, p_take: take, p_add: [...add, ...leftovers] });
          const open = add.map((l) => `${saved.get(l.food_id!)!.name}: ${formatAmount(l.amount, saved.get(l.food_id!)!)} left open`);
          const usedUp = [...new Set(take.map((t) => s.lots.find((l) => l.id === t.lot_id)!.food_id!))].filter((id) => {
            const left = s.lots.filter((l) => l.food_id === id).reduce((t, l) => t + l.amount, 0) - take.filter((t) => s.lots.find((l) => l.id === t.lot_id)!.food_id === id).reduce((t, x) => t + x.amount, 0);
            return left < 0.01 && !add.some((l) => l.food_id === id);
          });
          result = {
            mealId: fresh.id,
            title,
            lines: [
              ...(extra ? [`${extra} ${extra === 1 ? 'portion' : 'portions'} saved for lunches`] : []),
              ...open,
              ...(usedUp.length ? [`Used up: ${usedUp.map((id) => saved.get(id)!.name.toLowerCase()).join(', ')}`] : []),
            ],
          };
          await rebuild();
        });
        return result;
      },

      uncook: (mealId) =>
        act(async () => {
          await rpc('food_uncook_meal', { p_meal: mealId });
          await rebuild();
        }),

      updateMeal: (id, patch) =>
        act(async () => {
          await update('meals', id, patch);
          await rebuild();
        }),

      removeMeal: (id) =>
        act(async () => {
          must(await supabase.from('meals').delete().eq('id', id));
          await rebuild();
        }),

      buy: (item) =>
        act(async () => {
          setSnap((s) => ({ ...s, items: s.items.map((i) => (i.id === item.id ? { ...i, bought_at: new Date().toISOString() } : i)) }));
          const food = item.food_id ? foodById.get(item.food_id) : undefined;
          await rpc('food_buy_item', {
            p_item: item.id,
            p_amount: food && !food.staple ? item.packs * food.pack_size : 0,
            p_bought_on: today,
            p_use_by: food ? sealedUseBy(food, today) : null,
          });
          await refresh();
        }),

      unbuy: (item) =>
        act(async () => {
          await rpc('food_unbuy_item', { p_item: item.id });
          await refresh();
        }),

      addItem: (text) =>
        act(async () => {
          const t = await typedFood(text);
          const row = t.food ? { food_id: t.food.id } : { label: text.trim().slice(0, 120) };
          must(await supabase.from('shopping_items').insert({ household_id: need(), source: 'added', packs: t.food ? t.packs : 1, ...row }));
          await rebuild();
        }),

      removeItem: (item) => changePacks(item, 0),
      setPacks: changePacks,
      takenOff,
      putBack: (food) =>
        queued(async () => {
          await update('foods', food.id, { list_adjust: 0, list_adjust_until: null });
          await rebuild();
        }),

      addRecipe: async (r) => {
        let id: string | null = null;
        await act(async () => {
          const s = await fetchAll();
          const typed: Idea = {
            key: 'typed', recipeId: null, externalId: null, title: r.title, image: null, sourceUrl: null, sourceName: null, servings: r.servings,
            minutes: null, calories: null, vegetarian: false, ingredients: parseIngredients(r.ingredients), needs: null, steps: [],
          };
          const m = matchIdeas([typed], s.foods);
          const { needs } = await settle([m.ideas[0].needs], m.foods);
          const row = {
            household_id: need(),
            title: r.title.trim().slice(0, 200),
            servings: clampInt(r.servings, 1, 50),
            ingredients: needs[0],
            steps: r.method.split('\n').map((l) => l.trim().replace(/^\d+[.)]\s+/, '')).filter(Boolean),
          };
          id = (must(await supabase.from('recipes').insert(row).select('id').single()) as { id: string }).id;
          await refresh();
        });
        return id;
      },

      addToPantry: (text) =>
        act(async () => {
          const t = await typedFood(text);
          if (!t.food) {
            // nothing known about it: one of it, counted
            const spec: FoodSpec = { name: t.name.charAt(0).toUpperCase() + t.name.slice(1), unit: 'each', pack_size: 1, pack_label: 'pack', aisle: 'Other', storage: 'cupboard', sealed_days: null, open_days: 4, staple: false, price_cents: null, g_per_ml: null, each_amount: null };
            t.food = (await saveFoods([spec])).get(spec.name.toLowerCase())!;
          }
          if (t.food.staple) await update('foods', t.food.id, { staple_out: false });
          else {
            const amount = t.packs * t.food.pack_size;
            must(await supabase.from('pantry_lots').insert({ household_id: need(), food_id: t.food.id, amount, start_amount: amount, bought_on: today, use_by: sealedUseBy(t.food, today) }));
          }
          await rebuild();
        }),

      openPack: (lot) =>
        act(async () => {
          const food = foodById.get(lot.food_id ?? '');
          if (!food) return;
          const opened = addDays(today, food.open_days);
          await rpc('food_open_pack', { p_lot: lot.id, p_amount: food.pack_size, p_opened_on: today, p_use_by: lot.use_by ? minDate(lot.use_by, opened) : opened });
          await rebuild();
        }),

      updateLot: (id, patch) =>
        act(async () => {
          await update('pantry_lots', id, patch);
          await rebuild();
        }),

      updateRecipe: (id, patch) =>
        act(async () => {
          await update('recipes', id, patch);
          await rebuild();
        }),

      setStapleOut: (food, out) =>
        act(async () => {
          await update('foods', food.id, { staple_out: out });
          const waiting = snap.items.filter((i) => i.food_id === food.id && !i.bought_at);
          if (out && !waiting.length) must(await supabase.from('shopping_items').insert({ household_id: need(), food_id: food.id, source: 'added', note: 'Run out' }));
          if (!out && waiting.length) must(await supabase.from('shopping_items').delete().in('id', waiting.map((i) => i.id)));
          await rebuild();
        }),

      setBudget: (cents) =>
        act(async () => {
          setSnap((s) => ({ ...s, budget: cents }));
          must(await supabase.from('food_settings').upsert({ household_id: need(), weekly_budget_cents: cents }));
        }),

      scan,
      scanPhoto: (asset, from) => runScan('photo', asset.uri, from, async () => readPhoto((await preparePhoto(asset)).base64, snap.foods)),
      scanLink: (url, from) => runScan('link', null, from, () => readLink(url, snap.foods)),

      chooseRow: (row, name) =>
        act(async () => {
          const known = foodFinder(snap.foods)(name);
          const spec: FoodSpec = lookup(name)?.spec ?? { ...specOf(row.food), name: name.trim().slice(0, 80) };
          const food = known ?? (await saveFoods([spec])).get(spec.name.toLowerCase())!;
          let next: GroceryRow = { ...row, couldBe: [] };
          if (food.id !== row.food.id) {
            if (row.batch) await undoBatches([row]);
            const s = await fetchAll();
            const amount = food.unit === row.food.unit ? row.amount : food.pack_size;
            const [placed] = reconcile([{ food, amount, price_cents: row.price_cents }], s.items, Date.now());
            const batch = uuid();
            await putAway(batch, [placed], new Set());
            next = { ...placed, text: row.text, couldBe: [], batch: placed.kind === 'already' ? null : batch };
            await rebuild();
          }
          setScan((s) => (s?.status === 'groceries' ? { ...s, rows: s.rows.map((r) => (r === row ? next : r)) } : s));
        }),

      undoScan: () =>
        act(async () => {
          if (scan?.status === 'groceries') await undoBatches(scan.rows);
          if (scan?.status === 'recipe') must(await supabase.from('recipes').delete().eq('id', scan.recipeId));
          setScan(null);
          await rebuild();
        }),

      notBoughtYet: () =>
        act(async () => {
          if (scan?.status !== 'groceries') return;
          await undoBatches(scan.rows);
          const rows = scan.rows.filter((r) => r.kind === 'new').map((r) => ({ household_id: need(), food_id: r.food.id, source: 'added', packs: Math.max(1, Math.round(r.amount / r.food.pack_size)) }));
          if (rows.length) must(await supabase.from('shopping_items').insert(rows));
          setScan(null);
          await rebuild();
        }),
    };
  }, [snap, loading, error, foodById, recipeById, ready, uses, buyUntil, takenOff, hid, members, today, scan, fetchAll, refresh, loadPlanned]);

  return <FoodContext.Provider value={value}>{children}</FoodContext.Provider>;
}

export function useFood(): FoodState {
  const ctx = useContext(FoodContext);
  if (!ctx) throw new Error('useFood must be used inside FoodProvider');
  return ctx;
}

export const packsLabel = (item: ShoppingItem, food: Food | undefined) => (food ? formatPacks(item.packs, food.pack_label) : '');
