/**
 * The portion and pack maths. A week of dinners is played through in date order: each one uses the
 * food that goes off first, opens packs as it needs them (what's left in an opened pack gets a new
 * use-by date), and anything missing is bought in whole packs. So 250 g of beans from 200 g cans is
 * 2 cans with 150 g spare, and a dinner 3 days later uses that 150 g before asking for more.
 */
import { addDays, ISODate } from '../dates';
import type { Food, Lot, Need, NewLot, Take } from './types';

export const LEFTOVER_DAYS = 4;

const round = (n: number) => Math.round(n * 100) / 100;
/** less than this isn't worth tracking (or buying another pack for) */
const DUST: Record<string, number> = { g: 3, ml: 3, each: 0.05 };
const isDust = (n: number, unit: string) => n < (DUST[unit] ?? 0.05);

export type PlannedDinner = { key: string; date: ISODate; needs: Need[] };

type Stock = { lotId: string | null; food: Food; amount: number; opened: boolean; useBy: ISODate | null; boughtOn: ISODate };

const earliest = (a: ISODate | null, b: ISODate | null) => (a === null ? b : b === null ? a : a < b ? a : b);

/** Several lines can use the same food ("onion, sliced" and "onion, diced"). */
export function mergeNeeds(needs: Need[]): Need[] {
  const map = new Map<string, Need>();
  for (const n of needs) {
    const old = map.get(n.food_id);
    map.set(n.food_id, old ? { ...old, amount: round(old.amount + n.amount) } : { ...n });
  }
  return [...map.values()];
}

/** A recipe for 2 feeding 4 needs doubling; a recipe for 4 feeding 2 is cooked whole and leaves lunches. */
export function scaleNeeds(needs: Need[], servings: number | null, eaters: number): Need[] {
  const factor = servings && eaters > servings ? eaters / servings : 1;
  return factor === 1 ? needs : needs.map((n) => ({ ...n, amount: round(n.amount * factor) }));
}

export const leftoverPortions = (servings: number | null, eaters: number) => Math.max(0, (servings ?? eaters) - eaters);

/** Meat and bread bought early for a later night go in the freezer rather than being bought twice. */
export const canFreeze = (food: Pick<Food, 'aisle'>) => food.aisle === 'Meat & fish' || food.aisle === 'Bakery';

/** The order to use things in: opened packs and the soonest use-by first. */
function usable(stock: Stock[], foodId: string, date: ISODate): Stock[] {
  return stock
    .filter((s) => s.food.id === foodId && s.amount > 0 && (s.useBy === null || s.useBy >= date || (canFreeze(s.food) && !s.opened && s.boughtOn >= addDays(date, -10))))
    .sort((a, b) => (a.useBy ?? '9999').localeCompare(b.useBy ?? '9999') || Number(b.opened) - Number(a.opened));
}

/** Take up to `want` out of one stock line. Returns what was taken and any newly opened remainder. */
function draw(s: Stock, want: number, date: ISODate): { used: number; out: number; rest: Stock | null } {
  const used = Math.min(want, s.amount);
  if (s.opened) return { used, out: used, rest: null };
  const pack = s.food.pack_size;
  const out = Math.min(s.amount, round(Math.ceil(round(used / pack)) * pack));
  const left = round(out - used);
  return {
    used,
    out,
    rest: isDust(left, s.food.unit)
      ? null
      : { lotId: null, food: s.food, amount: left, opened: true, useBy: earliest(s.useBy, addDays(date, s.food.open_days)), boughtOn: s.boughtOn },
  };
}

export type FoodUse = { food: Food; amount: number; have: number; bought: number; /** the last of what was in the house */ finishes: boolean };
export type BuyLine = { food: Food; packs: number; cents: number | null; forKeys: string[]; spare: number };
export type WeekPlan = {
  uses: Map<string, FoodUse[]>;
  buy: BuyLine[];
  /** what's known; foods without a price are left out */
  cents: number;
  unpriced: number;
};

const toStock = (lots: Lot[], foods: Map<string, Food>): Stock[] =>
  lots.flatMap((l) => {
    const food = l.food_id ? foods.get(l.food_id) : undefined;
    return food && l.amount > 0 ? [{ lotId: l.id, food, amount: l.amount, opened: !!l.opened_on, useBy: l.use_by, boughtOn: l.bought_on }] : [];
  });

/** Play the dinners through the pantry and work out what's used and what to buy. */
export function planWeek(dinners: PlannedDinner[], lots: Lot[], foods: Map<string, Food>, shopOn: ISODate): WeekPlan {
  let stock = toStock(lots, foods);
  const uses = new Map<string, FoodUse[]>();
  const buys = new Map<string, { food: Food; packs: number; forKeys: string[] }>();

  for (const d of [...dinners].sort((a, b) => a.date.localeCompare(b.date))) {
    const list: FoodUse[] = [];
    for (const need of mergeNeeds(d.needs)) {
      const food = foods.get(need.food_id);
      if (!food || (food.staple && !food.staple_out) || need.amount <= 0) continue;
      if (food.staple) {
        // run out: buy one, it lasts
        const b = buys.get(food.id) ?? { food, packs: 1, forKeys: [] };
        if (!b.forKeys.includes(d.key)) b.forKeys.push(d.key);
        buys.set(food.id, b);
        list.push({ food, amount: need.amount, have: 0, bought: need.amount, finishes: false });
        continue;
      }
      let short = need.amount;
      let have = 0;
      const take = (from: Stock[]) => {
        for (const s of from) {
          if (isDust(short, food.unit)) break;
          const { used, out, rest } = draw(s, short, d.date);
          s.amount = round(s.amount - out);
          if (rest) stock.push({ ...rest, lotId: s.lotId });
          short = round(short - used);
          if (s.lotId) have = round(have + used);
        }
      };
      take(usable(stock, food.id, d.date));
      if (!isDust(short, food.unit)) {
        const packs = Math.ceil(round(short / food.pack_size) - 0.02) || 1;
        const b = buys.get(food.id) ?? { food, packs: 0, forKeys: [] };
        b.packs += packs;
        if (!b.forKeys.includes(d.key)) b.forKeys.push(d.key);
        buys.set(food.id, b);
        // bought for the week, so it's assumed fine until it's opened
        const fresh: Stock = { lotId: null, food, amount: round(packs * food.pack_size), opened: false, useBy: null, boughtOn: shopOn };
        stock.push(fresh);
        take([fresh]);
      }
      stock = stock.filter((s) => s.amount > 0);
      list.push({
        food,
        amount: need.amount,
        have,
        bought: round(Math.max(0, need.amount - have)),
        finishes: have > 0 && !stock.some((s) => s.food.id === food.id && s.lotId),
      });
    }
    uses.set(d.key, list);
  }

  const spareOf = (id: string) => round(stock.filter((s) => s.food.id === id && !s.lotId).reduce((t, s) => t + s.amount, 0));
  const buy = [...buys.values()].map((b) => ({
    ...b,
    cents: b.food.price_cents === null ? null : b.food.price_cents * b.packs,
    spare: b.food.staple ? 0 : spareOf(b.food.id),
  }));
  return { uses, buy, cents: buy.reduce((t, b) => t + (b.cents ?? 0), 0), unpriced: buy.filter((b) => b.cents === null).length };
}

/** Packs added to or taken off the grocery list by hand, while the dinners it was for are still ahead. */
export const handAdjust = (food: Pick<Food, 'list_adjust' | 'list_adjust_until'>, today: ISODate) =>
  food.list_adjust && food.list_adjust_until && food.list_adjust_until >= today ? food.list_adjust : 0;

/** Packs to put on the list for the dinners: what they need, less what was typed in, plus any change made by hand. */
export function listPacks(needed: number, typed: number, food: Food, today: ISODate): number {
  const short = needed - typed;
  return short <= 0 ? 0 : Math.min(999, Math.max(0, short + handAdjust(food, today)));
}

/** What cooking one dinner does to the pantry right now. Whatever isn't in the pantry is simply not counted. */
export function cookChanges(needs: Need[], lots: Lot[], foods: Map<string, Food>, date: ISODate): { take: Take[]; add: NewLot[]; short: { food: Food; amount: number }[] } {
  const stock = toStock(lots, foods);
  const takes: Take[] = [];
  const add: NewLot[] = [];
  const shorts: { food: Food; amount: number }[] = [];
  for (const need of mergeNeeds(needs)) {
    const food = foods.get(need.food_id);
    if (!food || food.staple || need.amount <= 0) continue;
    let short = need.amount;
    // cooking with it means it was still fine, so past-date food counts too, after everything in date
    const inDate = usable(stock, food.id, date);
    const past = stock.filter((s) => s.food.id === food.id && !inDate.includes(s));
    for (const s of [...inDate, ...past]) {
      if (isDust(short, food.unit)) break;
      const { used, out, rest } = draw(s, short, date);
      const dust = s.opened && isDust(round(s.amount - out), food.unit);
      takes.push({ lot_id: s.lotId!, amount: dust ? s.amount : out });
      if (rest) add.push({ food_id: food.id, amount: rest.amount, bought_on: rest.boughtOn, opened_on: date, use_by: rest.useBy });
      short = round(short - used);
    }
    if (!isDust(short, food.unit)) shorts.push({ food, amount: short });
  }
  return { take: takes, add, short: shorts };
}

/** Put the picks that use the soonest-expiring food on the earliest free nights. */
export function assignNights<T extends { needs: Need[] }>(picks: T[], nights: ISODate[], lots: Lot[]): { pick: T; date: ISODate }[] {
  const soonest = new Map<string, ISODate>();
  for (const l of lots) {
    if (!l.food_id || !l.use_by || l.amount <= 0) continue;
    const old = soonest.get(l.food_id);
    if (!old || l.use_by < old) soonest.set(l.food_id, l.use_by);
  }
  const urgency = (p: T) => p.needs.reduce((min, n) => (soonest.get(n.food_id) ?? '9999') < min ? soonest.get(n.food_id)! : min, '9999');
  return [...picks]
    .sort((a, b) => urgency(a).localeCompare(urgency(b)))
    .slice(0, nights.length)
    .map((pick, i) => ({ pick, date: nights[i] }));
}

export type Suggestion<T> = { idea: T; usesUp: Food[]; cents: number; unpriced: number };

/**
 * Order dinner ideas: the ones that use up what's going off come first, then the cheapest to finish.
 * Similar dinners (three kinds of taco) are spread out.
 */
export function rankIdeas<T extends { key: string; title: string; needs: Need[] }>(
  ideas: T[],
  opts: { useUp: Set<string>; lots: Lot[]; foods: Map<string, Food>; date: ISODate; picked: PlannedDinner[]; budgetCents: number },
): Suggestion<T>[] {
  const base = planWeek(opts.picked, opts.lots, opts.foods, opts.date);
  const scored = ideas.map((idea) => {
    const others = opts.picked.filter((d) => d.key !== idea.key);
    const without = others.length === opts.picked.length ? base : planWeek(others, opts.lots, opts.foods, opts.date);
    const withIt = planWeek([...others, { key: idea.key, date: opts.date, needs: idea.needs }], opts.lots, opts.foods, opts.date);
    const used = withIt.uses.get(idea.key) ?? [];
    const usesUp = used.filter((u) => opts.useUp.has(u.food.id) && u.have > 0);
    const share = usesUp.reduce((t, u) => {
      const inHouse = opts.lots.filter((l) => l.food_id === u.food.id).reduce((s, l) => s + l.amount, 0);
      return t + 0.5 + 0.5 * Math.min(1, u.have / Math.max(inHouse, 0.01));
    }, 0);
    const cents = Math.max(0, withIt.cents - without.cents);
    const unpriced = Math.max(0, withIt.unpriced - without.unpriced);
    const ratio = opts.budgetCents > 0 ? (cents + unpriced * 300) / opts.budgetCents : 1;
    return { idea, usesUp: usesUp.map((u) => u.food), cents, unpriced, score: share * 2 - ratio * 2 };
  });
  const out: typeof scored = [];
  const styles = new Map<string, number>();
  const rest = [...scored];
  while (rest.length) {
    const value = (x: (typeof scored)[number]) => x.score - (styles.get(styleOf(x.idea.title)) ?? 0) * 0.8;
    const best = rest.reduce((a, b) => (value(b) > value(a) ? b : a));
    rest.splice(rest.indexOf(best), 1);
    styles.set(styleOf(best.idea.title), (styles.get(styleOf(best.idea.title)) ?? 0) + 1);
    out.push(best);
  }
  return out.map(({ idea, usesUp, cents, unpriced }) => ({ idea, usesUp, cents, unpriced }));
}

const STYLES = ['taco', 'burger', 'pizza', 'noodle', 'pasta', 'curry', 'quesadilla', 'burrito', 'nacho', 'wing', 'bowl', 'stir fry', 'fried rice', 'sandwich', 'soup', 'salad', 'chili', 'skewer', 'enchilada', 'ramen'];
export const styleOf = (title: string) => STYLES.find((s) => title.toLowerCase().replace(/-/g, ' ').includes(s)) ?? title.toLowerCase();

/** 150 → "150 g", 1200 ml → "1.2 L", 0.5 each → "½" */
export function formatAmount(amount: number, food: Pick<Food, 'unit'>): string {
  const n = (x: number, places = 1) => String(Number(x.toFixed(places)));
  if (food.unit === 'each') {
    const whole = Math.floor(amount);
    const f = amount - whole;
    const frac = f < 0.13 ? '' : f < 0.38 ? '¼' : f < 0.63 ? '½' : f < 0.88 ? '¾' : null;
    if (frac === null) return String(whole + 1);
    return whole || !frac ? `${whole || (frac ? '' : n(amount, 2))}${frac}` : frac;
  }
  const big = food.unit === 'g' ? 'kg' : 'L';
  return amount >= 1000 ? `${n(amount / 1000, 2)} ${big}` : `${n(amount, amount < 10 ? 1 : 0)} ${food.unit}`;
}

const PLURAL: Record<string, string> = { loaf: 'loaves', bunch: 'bunches', box: 'boxes', dozen: 'dozen', tomato: 'tomatoes', potato: 'potatoes', cabbage: 'cabbages' };
export const formatPacks = (packs: number, label: string) => `${packs} ${packs === 1 ? label : (PLURAL[label] ?? `${label}s`)}`;

/** Use-by for something just bought. */
export const sealedUseBy = (food: Pick<Food, 'sealed_days'>, boughtOn: ISODate) => (food.sealed_days === null ? null : addDays(boughtOn, food.sealed_days));

/** Things to use soon: soonest first. Leftovers count too. */
export const goingBad = (lots: Lot[], today: ISODate, days = 5) =>
  lots.filter((l) => l.amount > 0 && l.use_by !== null && l.use_by <= addDays(today, days)).sort((a, b) => a.use_by!.localeCompare(b.use_by!));
