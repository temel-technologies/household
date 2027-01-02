/** Calls the food function, which holds the Claude and Spoonacular keys. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';
import { SPOON } from './ideas';
import type { Food, FoodSpec, Idea, RawIngredient } from './types';

export class FoodApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('food', { body });
  if (!error) return data as T;
  if (error instanceof FunctionsHttpError) {
    const info = (await (error.context as Response).json().catch(() => null)) as { code?: string; message?: string } | null;
    if (info?.code && info.message) throw new FoodApiError(info.code, info.message);
    // the function hasn't been put on the server yet
    if ((error.context as Response).status === 404 || (error.context as Response).status === 503) throw new FoodApiError('not_configured', "This isn't set up on the server yet.");
  }
  throw new FoodApiError('unavailable', "Couldn't reach the server. Check your connection and try again.");
}

export type ReadFood = FoodSpec & { food_id: string | null };
export type ReadResult = {
  kind: 'recipe' | 'groceries' | 'other';
  groceries: { food: ReadFood; amount: number; text: string; could_be: string[] }[];
  recipe: {
    title: string;
    servings: number;
    minutes: number | null;
    calories: number | null;
    ingredients: { food: ReadFood; amount: number; text: string }[];
    steps: string[];
  } | null;
  image?: string | null;
  url?: string;
  site?: string;
};

const known = (foods: Food[]) => foods.slice(0, 600).map((f) => ({ id: f.id, name: f.name, unit: f.unit, pack_size: f.pack_size }));

export const readPhoto = (base64: string, foods: Food[]) => call<ReadResult>({ action: 'photo', image: base64, mediaType: 'image/jpeg', foods: known(foods) });
export const readLink = (url: string, foods: Food[]) => call<ReadResult>({ action: 'link', url, foods: known(foods) });

type ApiIdea = {
  id: number; title: string; image: string | null; sourceUrl: string | null; sourceName: string | null; servings: number;
  minutes: number | null; calories: number | null; vegetarian: boolean; ingredients: RawIngredient[];
  /** missing from versions of the function before recipes could be opened */
  steps?: string[];
};
const toIdea = (i: ApiIdea): Idea => ({ ...i, key: `${SPOON}${i.id}`, externalId: `${SPOON}${i.id}`, recipeId: null, needs: null, steps: i.steps ?? [] });

/**
 * Spoonacular lets its recipe details be kept for an hour at most. They're kept on the device for
 * that long, so reloading the app doesn't spend another of the day's free searches.
 */
const HOUR = 3_600_000;
const STORE = 'food-recipe-details';
let details = new Map<string, { idea: Idea; at: number }>();
const fresh = (at: number) => Date.now() - at < HOUR;

const save = () => {
  details = new Map([...details].filter(([, d]) => fresh(d.at)));
  // only a saving: without it the details are looked up again
  AsyncStorage.setItem(STORE, JSON.stringify([...details])).catch(() => {});
};
const restored = (async () => {
  // nothing to restore while the web build is being rendered without a browser
  if (typeof window === 'undefined') return;
  try {
    const old = JSON.parse((await AsyncStorage.getItem(STORE)) ?? '[]') as [string, { idea: Idea; at: number }][];
    details = new Map([...old.filter(([, d]) => fresh(d.at)), ...details]);
    save();
  } catch {
    // unreadable: start again
  }
})();

const remember = (ideas: Idea[]) => {
  for (const idea of ideas) details.set(idea.key, { idea, at: Date.now() });
  save();
  return ideas;
};
export const cachedDetails = (key: string): Idea | undefined => {
  const hit = details.get(key);
  return hit && fresh(hit.at) ? hit.idea : undefined;
};

export type IdeaFilters = { maxCalories: number | null; maxMinutes: number | null; vegetarian: boolean };
export async function searchIdeas(include: string[], filters: IdeaFilters, page: number): Promise<Idea[]> {
  const { ideas } = await call<{ ideas: ApiIdea[] }>({ action: 'ideas', include: include.slice(0, 5), page, ...filters });
  return remember(ideas.map(toIdea));
}

/** Details for planned Spoonacular dinners; only asks for the ones not already here. */
export async function loadDetails(keys: string[]): Promise<void> {
  await restored;
  const ids = [...new Set(keys)].filter((k) => !cachedDetails(k)).map((k) => Number(k.slice(SPOON.length)));
  for (let i = 0; i < ids.length; i += 14) {
    const { ideas } = await call<{ ideas: ApiIdea[] }>({ action: 'details', ids: ids.slice(i, i + 14) });
    remember(ideas.map(toIdea));
  }
}
