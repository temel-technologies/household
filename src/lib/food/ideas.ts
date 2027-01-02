/** Matches dinner ideas to the household's foods, inventing stand-ins for foods it hasn't used yet. */
import { foodKey } from './catalog';
import { foodFinder, hasMeat, matchIngredient } from './match';
import { pictureOf } from './starters';
import type { Food, FoodSpec, Idea, Need, Recipe } from './types';

export type ReadyIdea = Idea & { needs: Need[] };

const NEW = 'new:';
export const isNewFood = (id: string) => id.startsWith(NEW);

/**
 * `foods` in the result holds the household's foods plus stand-ins (ids starting "new:") for any it
 * hasn't used before. Stand-ins are only saved if a dinner that needs them is locked in.
 */
export function matchIdeas(ideas: Idea[], foods: Food[]): { ideas: ReadyIdea[]; foods: Map<string, Food> } {
  const all = [...foods];
  let find = foodFinder(all);
  const ready = ideas.map((idea) => {
    if (idea.needs) return { ...idea, needs: idea.needs };
    const needs = idea.ingredients.map((raw): Need => {
      let m = matchIngredient(raw, find);
      if (!m.food) {
        const food: Food = { ...m.spec, id: `${NEW}${foodKey(m.spec.name)}`, staple_out: false };
        all.push(food);
        find = foodFinder(all);
        m = { ...m, food };
      }
      return { food_id: m.food!.id, amount: m.amount, text: raw.text };
    });
    return { ...idea, needs };
  });
  return { ideas: ready, foods: new Map(all.map((f) => [f.id, f])) };
}

export const specOf = (f: Food): FoodSpec => ({
  name: f.name, unit: f.unit, pack_size: f.pack_size, pack_label: f.pack_label, aisle: f.aisle, storage: f.storage,
  sealed_days: f.sealed_days, open_days: f.open_days, staple: f.staple, price_cents: f.price_cents, g_per_ml: f.g_per_ml, each_amount: f.each_amount,
});

export const SPOON = 'spoonacular:';
export const spoonId = (externalId: string | null) => (externalId?.startsWith(SPOON) ? Number(externalId.slice(SPOON.length)) : null);

/** A saved recipe as an idea. Spoonacular ones aren't included: their details have to be looked up. */
export function recipeIdea(r: Recipe, foods: Map<string, Food>): Idea {
  return {
    key: r.external_id ?? `recipe:${r.id}`,
    recipeId: r.id,
    externalId: r.external_id,
    title: r.title,
    image: pictureOf(r),
    sourceUrl: r.source_url,
    sourceName: r.source_name,
    servings: r.servings ?? 2,
    minutes: r.minutes,
    calories: r.calories,
    vegetarian: !hasMeat(r.ingredients.map((n) => foods.get(n.food_id)?.name ?? n.text)),
    ingredients: [],
    needs: r.ingredients,
    steps: r.steps,
  };
}
