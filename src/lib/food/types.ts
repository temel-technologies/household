import type { ISODate } from '../dates';

export type Unit = 'g' | 'ml' | 'each';
export type Storage = 'fridge' | 'freezer' | 'cupboard';

/** How a food is sold and how long it keeps. */
export type FoodSpec = {
  name: string;
  unit: Unit;
  /** one can / bag / bottle, in `unit` */
  pack_size: number;
  pack_label: string;
  aisle: string;
  storage: Storage;
  /** days it keeps unopened; null = no real limit */
  sealed_days: number | null;
  open_days: number;
  /** salt, oil, spices: assumed in the house unless marked as run out */
  staple: boolean;
  price_cents: number | null;
  g_per_ml: number | null;
  /** weight (or volume) of one piece, for foods counted by weight or the other way round */
  each_amount: number | null;
};

export type Food = FoodSpec & {
  id: string;
  staple_out: boolean;
  /** packs more (or fewer) than the dinners ask for, when the grocery list was changed by hand */
  list_adjust?: number;
  /** the last dinner that change was for; after that the list goes back to normal */
  list_adjust_until?: ISODate | null;
};

export type Lot = {
  id: string;
  food_id: string | null;
  label: string | null;
  meal_id: string | null;
  amount: number;
  bought_on: ISODate;
  opened_on: ISODate | null;
  use_by: ISODate | null;
  batch_id: string | null;
};

/** An ingredient already matched to one of the household's foods. */
export type Need = { food_id: string; amount: number; text: string };

export type Recipe = {
  id: string;
  title: string;
  image_url: string | null;
  source_url: string | null;
  source_name: string | null;
  external_id: string | null;
  servings: number | null;
  minutes: number | null;
  calories: number | null;
  ingredients: Need[];
  steps: string[];
};

export type Meal = {
  id: string;
  recipe_id: string;
  meal_date: ISODate;
  eaters: number;
  status: 'planned' | 'cooked' | 'skipped';
  cooked_at: string | null;
  usage: MealUsage | null;
};

export type MealUsage = { take: Take[]; added: { lot_id: string; amount: number }[] };
export type Take = { lot_id: string; amount: number };
export type NewLot = {
  food_id?: string;
  label?: string;
  amount: number;
  bought_on: ISODate;
  opened_on: ISODate | null;
  use_by: ISODate | null;
};

export type ShoppingItem = {
  id: string;
  food_id: string | null;
  label: string | null;
  packs: number;
  note: string | null;
  source: 'plan' | 'added';
  bought_at: string | null;
  lot_id: string | null;
};

/** An ingredient as a recipe site writes it, before it's matched to a food. */
export type RawIngredient = { name: string; amount: number; unit: string; text: string; aisle?: string | null };

/** A dinner that could be planned: a saved recipe, a built-in one, or one from Spoonacular. */
export type Idea = {
  key: string;
  recipeId: string | null;
  externalId: string | null;
  title: string;
  image: string | null;
  sourceUrl: string | null;
  sourceName: string | null;
  servings: number;
  minutes: number | null;
  calories: number | null;
  vegetarian: boolean;
  ingredients: RawIngredient[];
  /** saved recipes are already matched */
  needs: Need[] | null;
  steps: string[];
};
