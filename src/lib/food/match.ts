/** Turn an ingredient line ("1 ½ cups black beans") into one of the household's foods and an amount of it. */
import { CatalogEntry, foodKey, genericSpec, looseKey, lookup } from './catalog';
import type { Food, FoodSpec, RawIngredient, Unit } from './types';

const GRAMS: Record<string, number> = { g: 1, gram: 1, gr: 1, kg: 1000, kilogram: 1000, mg: 0.001, oz: 28.35, ounce: 28.35, lb: 453.6, pound: 453.6 };
const MLS: Record<string, number> = {
  ml: 1, milliliter: 1, millilitre: 1, l: 1000, liter: 1000, litre: 1000, cl: 10, dl: 100,
  tsp: 5, teaspoon: 5, t: 5, tbsp: 15, tablespoon: 15, tb: 15, tbs: 15, cup: 240, c: 240, pint: 473, quart: 946, 'fl oz': 29.6, 'fluid ounce': 29.6,
};
const PACKS = new Set(['can', 'tin', 'pack', 'package', 'packet', 'pkg', 'jar', 'bottle', 'bag', 'box', 'carton', 'container', 'tub', 'bunch', 'head', 'loaf', 'block', 'ball']);
/** too little to track */
const TRACE = new Set(['pinch', 'dash', 'sprinkle', 'drop']);

export function normalUnit(unit: string): string {
  const u = unit.trim().toLowerCase().replace(/\.$/, '');
  if (u in GRAMS || u in MLS) return u === 'teaspoon' || u === 't' ? 'tsp' : u === 'tablespoon' || u === 'tbs' || u === 'tb' ? 'tbsp' : u;
  const s = u.replace(/(ch|sh|x)es$/, '$1').replace(/leaves$/, 'leaf').replace(/s$/, '');
  if (s === 'teaspoon' || s === 'tablespoon') return s === 'teaspoon' ? 'tsp' : 'tbsp';
  return s;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** A normal helping of something measured in g or ml. */
const portionOf = (food: FoodSpec) => (food.aisle === 'Meat & fish' ? 150 : food.aisle === 'Pasta, rice & grains' ? 75 : 30);

/** `amount` `unit` of a food in the food's own unit, or null when there's no sensible answer. */
export function toBase(amount: number, unit: string, food: FoodSpec, odd: Record<string, number> = {}): number | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const u = normalUnit(unit);
  if (TRACE.has(u)) return 0;
  // how recipe sites say "some" or "to taste": 4 servings of rice is a portion each, not 4 bags
  if (u === 'serving') return food.unit === 'each' ? round(amount) : round(amount * portionOf(food));
  const piece = u === '' || ['each', 'piece', 'small', 'medium', 'large', 'whole', 'fillet', 'unit'].includes(u);
  if (odd[u] !== undefined) return round(amount * odd[u]);
  if (piece && odd.each !== undefined && u !== 'whole') return round(amount * odd.each);

  const grams = u in GRAMS ? amount * GRAMS[u] : null;
  const ml = u in MLS ? amount * MLS[u] : null;
  const density = food.g_per_ml ?? 1;

  if (food.unit === 'g') {
    if (grams !== null) return round(grams);
    if (ml !== null) return round(ml * (food.g_per_ml ?? 0.6));
  } else if (food.unit === 'ml') {
    if (ml !== null) return round(ml);
    if (grams !== null) return round(grams / density);
  } else {
    if (grams !== null) return food.each_amount ? round(grams / food.each_amount) : 1;
    if (ml !== null) return food.each_amount ? round((ml * (food.g_per_ml ?? 0.6)) / food.each_amount) : 1;
  }
  if (PACKS.has(u)) return round(amount * food.pack_size);
  if (u === 'handful') return food.unit === 'each' ? round(30 / (food.each_amount ?? 30)) : round(amount * 30);
  // pieces, slices, stalks…
  if (food.unit === 'each') return round(amount);
  return food.each_amount ? round(amount * food.each_amount) : round(amount * food.pack_size);
}

/** Which unit an unknown food should be kept in, going by how the recipe measures it. */
function unitFor(unit: string): Unit {
  const u = normalUnit(unit);
  if (u in GRAMS) return 'g';
  if (u === 'tsp' || u === 'tbsp' || u === 'cup' || u === 'c') return 'g';
  return u in MLS ? 'ml' : 'each';
}

/** Finds foods by name, whichever of a food's names is used. */
export function foodFinder(foods: Food[]): (name: string) => Food | undefined {
  const byKey = new Map<string, Food>();
  const add = (k: string, f: Food) => {
    if (k && !byKey.has(k)) byKey.set(k, f);
  };
  for (const f of foods) add(foodKey(f.name), f);
  for (const f of foods) {
    const entry = lookup(f.name);
    if (entry) add(`=${entry.spec.name}`, f);
  }
  return (name) => {
    const entry = lookup(name);
    return byKey.get(foodKey(name)) ?? (entry && byKey.get(`=${entry.spec.name}`)) ?? byKey.get(looseKey(name));
  };
}

export type Matched = { food: Food | null; spec: FoodSpec; amount: number; text: string };

/** Match one ingredient. `food` is null when the household hasn't used it yet; `spec` describes it either way. */
export function matchIngredient(raw: RawIngredient, find: (name: string) => Food | undefined): Matched {
  const food = find(raw.name) ?? null;
  const entry: CatalogEntry | undefined = lookup(raw.name) ?? (food ? lookup(food.name) : undefined);
  const spec: FoodSpec = food ?? entry?.spec ?? genericSpec(raw.name, unitFor(raw.unit), raw.aisle);
  const amount = toBase(raw.amount, raw.unit, spec, entry && entry.spec.unit === spec.unit ? entry.units : {});
  return { food, spec, amount: amount ?? 0, text: raw.text };
}

/** Meat or fish anywhere in it (used when a recipe doesn't say). */
export const hasMeat = (names: string[]) =>
  names.some((n) => lookup(n)?.meat || /\b(chicken|beef|pork|lamb|turkey|bacon|ham|sausage|fish|salmon|tuna|shrimp|prawn|anchov|chorizo|pepperoni|broth|stock)/i.test(n));

const FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
const NUMBER = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?\s*[¼½¾⅓⅔⅛]|[¼½¾⅓⅔⅛]|\d+(?:\.\d+)?`;
const LEADING = new RegExp(String.raw`^(${NUMBER})(?:\s*(?:-|–|to)\s*(${NUMBER}))?\s*(.*)$`, 'i');
const PIECES = new Set(['clove', 'slice', 'stalk', 'stick', 'sprig', 'leaf', 'piece', 'fillet', 'handful', 'serving', 'small', 'medium', 'large', 'whole', 'ear', 'rasher', 'strip', 'cube', 'sheet']);

/** "1 1/2", "1½", "3/4" → a number */
function toNumber(text: string): number {
  return text
    .replace(/[¼½¾⅓⅔⅛]/g, (f) => ` ${FRACTIONS[f]}`)
    .trim()
    .split(/\s+/)
    .reduce((t, part) => {
      const [a, b] = part.split('/').map(Number);
      return t + (b === undefined ? a : b ? a / b : 0);
    }, 0);
}

const isUnit = (word: string) => {
  const u = normalUnit(word);
  return u in GRAMS || u in MLS || PACKS.has(u) || TRACE.has(u) || PIECES.has(u);
};

/** One typed line, "2 cans of black beans" or "500g chicken, diced". No amount means one of it. */
export function parseIngredient(line: string): RawIngredient | null {
  const text = line.trim().replace(/^[-*•·]\s*/, '').replace(/^\d+[.)]\s+(?=\d)/, '').slice(0, 300);
  if (!/[a-z]/i.test(text)) return null;
  let amount = 1;
  let rest = text;
  const first = LEADING.exec(text);
  if (first) {
    amount = toNumber(first[2] ?? first[1]);
    rest = first[3];
    // "2 x 400g cans of tomatoes"
    const each = /^x\s*(\d.*)$/i.exec(rest);
    const second = each && LEADING.exec(each[1]);
    if (second) {
      amount *= toNumber(second[1]);
      rest = second[3];
    } else rest = rest.replace(/^x\s+/i, '');
  }
  const two = /^(fl\.?\s*oz|fluid ounces?)\b\.?\s*(.*)$/i.exec(rest);
  const word = /^([a-z]+)\.?(?:\s+(.*))?$/i.exec(rest);
  let unit = '';
  if (first && two?.[2]) [unit, rest] = ['fl oz', two[2]];
  else if (word?.[2] && isUnit(word[1]) && (first || TRACE.has(normalUnit(word[1])))) [unit, rest] = [word[1], word[2]];
  // "400g can of tomatoes": the weight is the amount, the can says which tomatoes
  const tin = /^(?:cans?|tins?)\s+(?:of\s+)?(.+)$/i.exec(rest);
  if (tin) rest = tin[1];
  let name = rest.replace(/^of\s+/i, '').trim();
  if (tin || ['can', 'tin'].includes(normalUnit(unit))) {
    const canned = lookup(`canned ${name}`);
    if (canned && canned !== lookup(name)) name = `canned ${name}`;
  }
  return name && amount > 0 && amount < 100_000 ? { name, amount, unit, text } : null;
}

export const parseIngredients = (text: string): RawIngredient[] => text.split('\n').slice(0, 60).flatMap((l) => parseIngredient(l) ?? []);
