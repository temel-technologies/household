// Recipe ideas from Spoonacular. Nothing from here is stored on the server.
import { FoodError } from './errors.ts';

type ApiIngredient = {
  name?: string; nameClean?: string | null; original?: string; amount?: number; unit?: string; aisle?: string | null;
  measures?: { metric?: { amount?: number; unitShort?: string } };
};
type ApiRecipe = {
  id: number; title: string; image?: string; sourceUrl?: string; sourceName?: string; creditsText?: string; servings?: number; readyInMinutes?: number;
  vegetarian?: boolean; nutrition?: { nutrients?: { name: string; amount: number }[] };
  analyzedInstructions?: { steps?: { step?: string }[] }[];
  extendedIngredients?: ApiIngredient[]; usedIngredients?: ApiIngredient[]; missedIngredients?: ApiIngredient[]; unusedIngredients?: ApiIngredient[];
};

const FUN = ['tacos', 'burger', 'noodles', 'pizza', 'quesadilla', 'fried rice', 'wings', 'curry', 'nachos', 'stir fry', 'burrito', 'ramen'];
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call<T>(path: string, params: Record<string, string>): Promise<T> {
  const key = Deno.env.get('SPOONACULAR_API_KEY');
  if (!key) throw new FoodError('not_configured', "Recipe search isn't set up yet.", 503);
  const base = Deno.env.get('SPOONACULAR_BASE_URL') ?? 'https://api.spoonacular.com';
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${base}${path}?${new URLSearchParams(params)}`, { headers: { 'x-api-key': key }, signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new FoodError('unavailable', "Recipe search isn't answering right now.", 502);
    }
    if (res.ok) return (await res.json()) as T;
    await res.body?.cancel().catch(() => {});
    if (res.status === 429 && attempt < 2) {
      await pause(1100);
      continue;
    }
    if (res.status === 402) throw new FoodError('out_of_points', "Today's free recipe searches are used up. They reset overnight.", 402);
    if (res.status === 401 || res.status === 403) throw new FoodError('not_configured', 'Recipe search has the wrong key.', 503);
    throw new FoodError('unavailable', "Recipe search isn't answering right now.", 502);
  }
}

export function toIdea(r: ApiRecipe) {
  const all = r.extendedIngredients?.length ? r.extendedIngredients : [...(r.usedIngredients ?? []), ...(r.missedIngredients ?? [])];
  const calories = r.nutrition?.nutrients?.find((n) => n.name === 'Calories')?.amount;
  return {
    id: r.id,
    title: r.title,
    image: r.image ? (r.image.startsWith('http') ? r.image : `https://img.spoonacular.com/recipes/${r.image}`) : null,
    sourceUrl: r.sourceUrl ?? null,
    sourceName: r.sourceName ?? r.creditsText ?? null,
    servings: Math.max(1, Math.round(r.servings ?? 2)),
    minutes: r.readyInMinutes ? Math.round(r.readyInMinutes) : null,
    calories: calories === undefined ? null : Math.round(calories),
    vegetarian: !!r.vegetarian,
    ingredients: all.map((i) => ({
      name: i.nameClean || i.name || i.original || 'ingredient',
      amount: i.amount ?? i.measures?.metric?.amount ?? 0,
      unit: i.unit ?? i.measures?.metric?.unitShort ?? '',
      text: i.original ?? i.name ?? '',
      aisle: i.aisle ?? null,
    })),
    steps: (r.analyzedInstructions ?? []).flatMap((part) => part.steps ?? []).flatMap((s) => s.step?.trim() || []),
  };
}

export type SearchInput = { include: string[]; maxCalories: number | null; maxMinutes: number | null; vegetarian: boolean; page: number };

/** One search per ingredient that needs using (at most 2) plus one for something fun. About 5 points in all. */
export async function searchIdeas(input: SearchInput) {
  const shared: Record<string, string> = {
    type: 'main course',
    fillIngredients: 'true',
    addRecipeInformation: 'true',
    addRecipeNutrition: 'true',
    instructionsRequired: 'true',
    sort: 'popularity',
    number: '6',
    offset: String(input.page * 6),
  };
  if (input.maxCalories) shared.maxCalories = String(input.maxCalories);
  if (input.maxMinutes) shared.maxReadyTime = String(input.maxMinutes);
  if (input.vegetarian) shared.diet = 'vegetarian';
  const fun = FUN[(new Date().getUTCDate() + input.page) % FUN.length];
  const searches = [...input.include.slice(0, 2).map((i) => ({ includeIngredients: i })), { query: fun }];

  const found = new Map<number, ReturnType<typeof toIdea>>();
  for (const [i, s] of searches.entries()) {
    if (i) await pause(1050); // the free plan allows one request a second
    try {
      const { results } = await call<{ results: ApiRecipe[] }>('/recipes/complexSearch', { ...shared, ...(s as Record<string, string>) });
      for (const r of results ?? []) found.set(r.id, toIdea(r));
    } catch (e) {
      // keep what the earlier searches found
      if (!found.size) throw e;
      break;
    }
  }
  return [...found.values()].filter((r) => r.ingredients.length);
}

/** Details of planned recipes, looked up again because only their id, title and picture may be kept. */
export async function recipeDetails(ids: number[]) {
  const rows = await call<ApiRecipe[]>('/recipes/informationBulk', { ids: ids.join(','), includeNutrition: 'true' });
  return rows.map(toIdea);
}
