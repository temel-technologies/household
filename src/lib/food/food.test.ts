import { describe, expect, it } from 'vitest';

import { CATALOG_NAMES, lookup } from './catalog';
import { foodFinder, matchIngredient, parseIngredient, parseIngredients, toBase } from './match';
import { assignNights, cookChanges, formatAmount, leftoverPortions, listPacks, planWeek, rankIdeas, scaleNeeds } from './plan';
import { reconcile } from './receipt';
import { STARTER_IDEAS } from './starters';
import type { Food, Lot, Need, ShoppingItem } from './types';

const food = (name: string, patch: Partial<Food> = {}): Food => ({ ...lookup(name)!.spec, id: name, staple_out: false, ...patch });
const foods = new Map(CATALOG_NAMES.map((n) => [n, food(n)]));
const lot = (food_id: string, amount: number, patch: Partial<Lot> = {}): Lot => ({
  id: `${food_id}-${amount}-${patch.use_by ?? ''}`, food_id, label: null, meal_id: null, amount, bought_on: '2027-01-01', opened_on: null, use_by: null, batch_id: null, ...patch,
});
const need = (food_id: string, amount: number): Need => ({ food_id, amount, text: '' });
const MON = '2027-01-04';

describe('portions and packs', () => {
  it('buys 2 cans for 250 g of beans and has 150 g spare', () => {
    const plan = planWeek([{ key: 'tacos', date: MON, needs: [need('Black beans', 250)] }], [], foods, MON);
    expect(plan.buy).toHaveLength(1);
    expect(plan.buy[0]).toMatchObject({ packs: 2, spare: 150, cents: 260 });
  });

  it('cooking those tacos leaves 150 g opened, good for 4 days', () => {
    const { take, add } = cookChanges([need('Black beans', 250)], [lot('Black beans', 400)], foods, MON);
    expect(take).toEqual([{ lot_id: 'Black beans-400-', amount: 400 }]);
    expect(add).toEqual([{ food_id: 'Black beans', amount: 150, bought_on: '2027-01-01', opened_on: MON, use_by: '2027-01-08' }]);
  });

  it('uses the spare 150 g in time, and buys fresh once it is out of date', () => {
    const tacos = { key: 'tacos', date: MON, needs: [need('Black beans', 250)] };
    const inTime = planWeek([tacos, { key: 'burgers', date: '2027-01-08', needs: [need('Black beans', 150)] }], [], foods, MON);
    expect(inTime.buy[0]).toMatchObject({ packs: 2, spare: 0 });
    const late = planWeek([tacos, { key: 'burgers', date: '2027-01-09', needs: [need('Black beans', 150)] }], [], foods, MON);
    expect(late.buy[0].packs).toBe(3);
  });

  it('suggests a dinner using the opened beans first', () => {
    const lots = [lot('Black beans', 150, { opened_on: MON, use_by: '2027-01-08' })];
    const ideas = STARTER_IDEAS.map((i) => ({ ...i, needs: i.ingredients.map((r) => ({ food_id: matchIngredient(r, foodFinder([...foods.values()])).food!.id, amount: matchIngredient(r, foodFinder([...foods.values()])).amount, text: '' })) }));
    const ranked = rankIdeas(ideas, { useUp: new Set(['Black beans']), lots, foods, date: '2027-01-06', picked: [], budgetCents: 5000 });
    expect(ranked[0].usesUp.map((f) => f.name)).toEqual(['Black beans']);
    expect(ranked.at(-1)!.usesUp).toEqual([]);
  });

  it('opens the pack that goes off first, and keeps the rest sealed', () => {
    const lots = [lot('Black beans', 600, { use_by: '2027-06-01' }), lot('Black beans', 100, { opened_on: MON, use_by: '2027-01-06' })];
    const { take, add } = cookChanges([need('Black beans', 250)], lots, foods, MON);
    expect(take.map((t) => t.amount)).toEqual([100, 200]);
    expect(add[0].amount).toBe(50);
  });

  it('does not count food that will be out of date by that night', () => {
    const lots = [lot('Spinach', 300, { use_by: '2027-01-05' })];
    const plan = planWeek([{ key: 'a', date: '2027-01-07', needs: [need('Spinach', 100)] }], lots, foods, MON);
    expect(plan.buy[0].packs).toBe(1);
    expect(plan.uses.get('a')![0].have).toBe(0);
  });

  it('does not ask for chicken twice when it was bought early for a later night', () => {
    const lots = [lot('Chicken breast', 600, { bought_on: MON, use_by: '2027-01-07' })];
    expect(planWeek([{ key: 'a', date: '2027-01-09', needs: [need('Chicken breast', 400)] }], lots, foods, MON).buy).toEqual([]);
  });

  it('adds up the same food used twice in one recipe', () => {
    const plan = planWeek([{ key: 'a', date: MON, needs: [need('Onions', 0.5), need('Onions', 0.5)] }], [], foods, MON);
    expect(plan.buy[0]).toMatchObject({ packs: 1, spare: 0 });
  });

  it('leaves staples off the list until they run out', () => {
    const dinner = [{ key: 'a', date: MON, needs: [need('Cumin', 5)] }];
    expect(planWeek(dinner, [], foods, MON).buy).toEqual([]);
    const out = new Map(foods).set('Cumin', food('Cumin', { staple_out: true }));
    expect(planWeek([...dinner, { ...dinner[0], key: 'b' }], [], out, MON).buy[0].packs).toBe(1);
  });

  it('never takes more than the pantry has', () => {
    const { take, short } = cookChanges([need('Rice', 500)], [lot('Rice', 200, { opened_on: MON })], foods, MON);
    expect(take[0].amount).toBe(200);
    expect(short[0].amount).toBe(300);
  });

  it('gives totals that always balance', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    for (let i = 0; i < 400; i++) {
      const lots = Array.from({ length: rnd(4) }, (_, j) => lot('Black beans', 25 + rnd(700), { id: `l${j}`, opened_on: rnd(2) ? MON : null, use_by: rnd(2) ? '2027-01-10' : null }));
      const want = 20 + rnd(900);
      const { take, add, short } = cookChanges([need('Black beans', want)], lots, foods, MON);
      const sum = (xs: { amount: number }[]) => xs.reduce((t, x) => t + x.amount, 0);
      for (const t of take) expect(t.amount).toBeLessThanOrEqual(lots.find((l) => l.id === t.lot_id)!.amount);
      expect(Math.abs(sum(take) - sum(add) + sum(short) - want)).toBeLessThan(10);
    }
  });
});

describe('changing the grocery list by hand', () => {
  const beans = (list_adjust: number, list_adjust_until: string | null = '2027-01-08') => food('Black beans', { list_adjust, list_adjust_until });
  it('keeps more, fewer or none when the list is rebuilt', () => {
    expect(listPacks(2, 0, beans(1), MON)).toBe(3);
    expect(listPacks(2, 0, beans(-1), MON)).toBe(1);
    expect(listPacks(2, 0, beans(-2), MON)).toBe(0);
  });
  it('still buys what a dinner added later needs', () => expect(listPacks(3, 0, beans(-2), MON)).toBe(1));
  it('stops once those dinners have passed, or everything is bought', () => {
    expect(listPacks(2, 0, beans(-2), '2027-01-09')).toBe(2);
    expect(listPacks(0, 0, beans(1), MON)).toBe(0);
  });
  it('counts what was typed in', () => {
    expect(listPacks(2, 1, food('Black beans'), MON)).toBe(1);
    expect(listPacks(2, 2, beans(1), MON)).toBe(0);
  });
});

describe('eating', () => {
  it('cooks a recipe for 4 whole and keeps 2 lunches', () => {
    expect(scaleNeeds([need('Rice', 180)], 4, 2)[0].amount).toBe(180);
    expect(leftoverPortions(4, 2)).toBe(2);
  });
  it('makes more when more people are eating', () => {
    expect(scaleNeeds([need('Rice', 180)], 2, 3)[0].amount).toBe(270);
    expect(leftoverPortions(2, 3)).toBe(0);
  });
  it('puts the dinner using the soonest food on the first night', () => {
    const lots = [lot('Spinach', 100, { use_by: '2027-01-05' }), lot('Milk', 500, { use_by: '2027-01-09' })];
    const nights = assignNights([{ id: 'rice', needs: [need('Rice', 1)] }, { id: 'milk', needs: [need('Milk', 1)] }, { id: 'spinach', needs: [need('Spinach', 1)] }], [MON, '2027-01-05', '2027-01-06'], lots);
    expect(nights.map((n) => n.pick.id)).toEqual(['spinach', 'milk', 'rice']);
  });
});

describe('reading ingredients', () => {
  const find = foodFinder([]);
  const spec = (name: string, amount: number, unit: string) => {
    const m = matchIngredient({ name, amount, unit, text: '' }, find);
    return [m.spec.name, m.amount];
  };
  it('reads "servings" as a helping each, not a pack each', () => {
    expect(spec('basmati rice', 4, 'servings')).toEqual(['Rice', 300]);
    expect(spec('tortilla chips', 4, 'servings')).toEqual(['Tortilla chips', 300]);
    expect(spec('cheddar', 4, 'servings')).toEqual(['Cheddar', 120]);
    expect(spec('green onions', 4, 'servings')).toEqual(['Green onions', 4]);
  });
  it('knows the same food by its other names', () => {
    expect(spec('large ripe tomatoes', 2, '')).toEqual(['Tomatoes', 2]);
    expect(spec('fresh cilantro, chopped', 10, 'g')).toEqual(['Cilantro', 10]);
    expect(spec('garlic cloves', 3, '')).toEqual(['Garlic', 0.3]);
    expect(spec('garlic', 3, 'cloves')).toEqual(['Garlic', 0.3]);
    expect(spec('Scallions', 2, '')).toEqual(['Green onions', 2]);
  });
  it('does not mix up foods that share a word', () => {
    expect(spec('almond butter', 30, 'g')[0]).toBe('Almond butter');
    expect(spec('peanut butter', 30, 'g')[0]).toBe('Peanut butter');
    expect(spec('coconut milk', 1, 'can')).toEqual(['Coconut milk', 400]);
    expect(spec('garlic powder', 1, 'tsp')[0]).toBe('Garlic powder');
    expect(spec('green beans', 200, 'g')[0]).toBe('Green bean');
  });
  it('converts cups, ounces and cans', () => {
    expect(spec('black beans', 1, 'can')).toEqual(['Black beans', 200]);
    expect(spec('ground beef', 1, 'pound')).toEqual(['Ground beef', 453.6]);
    expect(spec('black beans', 1, 'cups')).toEqual(['Black beans', 172.8]);
    expect(spec('onion', 1, 'cup')[1]).toBeCloseTo(1.04);
    expect(toBase(1, 'pinch', food('Salt'))).toBe(0);
  });
  it('knows every ingredient in the built-in dinners', () => {
    for (const idea of STARTER_IDEAS) for (const i of idea.ingredients) {
      expect(lookup(i.name), i.name).toBeDefined();
      expect(matchIngredient(i, find).amount, `${idea.title}: ${i.name}`).toBeGreaterThan(0);
    }
  });
});

describe('typed-in recipes', () => {
  const read = (line: string) => {
    const r = parseIngredient(line)!;
    return [Number(r.amount.toFixed(3)), r.unit, r.name];
  };
  it('reads amounts, units and names', () => {
    expect(read('500g chicken breast')).toEqual([500, 'g', 'chicken breast']);
    expect(read('2 cans of black beans')).toEqual([2, 'cans', 'black beans']);
    expect(read('1 1/2 cups rice')).toEqual([1.5, 'cups', 'rice']);
    expect(read('1½ tbsp. soy sauce')).toEqual([1.5, 'tbsp', 'soy sauce']);
    expect(read('¾ cup milk')).toEqual([0.75, 'cup', 'milk']);
    expect(read('2-3 onions, sliced')).toEqual([3, '', 'onions, sliced']);
    expect(read('2 x 400g cans tomatoes')).toEqual([800, 'g', 'canned tomatoes']);
    expect(read('1 can tomatoes')).toEqual([1, 'can', 'canned tomatoes']);
    expect(read('8 fl oz cream')).toEqual([8, 'fl oz', 'cream']);
    expect(read('- 8 tortillas')).toEqual([8, '', 'tortillas']);
    expect(read('pinch of salt')).toEqual([1, 'pinch', 'salt']);
  });
  it('takes a bare name as one of it, and keeps words that only look like units', () => {
    expect(read('Cheddar')).toEqual([1, '', 'Cheddar']);
    expect(read('large eggs')).toEqual([1, '', 'large eggs']);
    expect(read('1 can')).toEqual([1, '', 'can']);
  });
  it('skips blank lines', () => expect(parseIngredients('\n2 limes\n\n  \n---\n')).toHaveLength(1));
  it('lands on the right foods and amounts', () => {
    const find = foodFinder([...foods.values()]);
    const got = parseIngredients('2 cans of black beans\n1 lb ground beef\n2 x 400g cans tomatoes').map((r) => matchIngredient(r, find));
    expect(got.map((m) => [m.food?.name, m.amount])).toEqual([['Black beans', 400], ['Ground beef', 453.6], ['Canned tomatoes', 800]]);
  });
});

describe('receipts', () => {
  const item = (id: string, food_id: string, bought_at: string | null): ShoppingItem => ({ id, food_id, label: null, packs: 1, note: null, source: 'plan', bought_at, lot_id: null });
  const now = Date.parse('2027-01-04T18:00:00Z');
  it('ticks list items, skips ones already ticked in the shop, and adds the rest', () => {
    const items = [item('1', 'Rice', null), item('2', 'Milk', '2027-01-04T17:00:00Z'), item('3', 'Eggs', '2026-12-20T17:00:00Z')];
    const got = reconcile(['Rice', 'Milk', 'Eggs', 'Limes', 'Limes'].map((n) => ({ food: foods.get(n)!, amount: 1, price_cents: null })), items, now);
    expect(got.map((g) => [g.food.name, g.kind, g.amount])).toEqual([['Rice', 'list', 1], ['Milk', 'already', 1], ['Eggs', 'new', 1], ['Limes', 'new', 2]]);
  });
});

it('writes amounts the way you would say them', () => {
  const g = { unit: 'g' as const };
  const each = { unit: 'each' as const };
  expect([formatAmount(150, g), formatAmount(1250, g), formatAmount(0.5, each), formatAmount(1.5, each), formatAmount(6, each), formatAmount(0.95, each)]).toEqual(['150 g', '1.25 kg', '½', '1½', '6', '1']);
  expect(formatAmount(0.1, each)).toBe('0.1');
});
