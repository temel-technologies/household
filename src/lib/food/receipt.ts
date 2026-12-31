/** Work out what a photographed receipt or list changes, without counting anything twice. */
import type { Food, ShoppingItem } from './types';

export type ScannedItem = { food: Food; amount: number; price_cents: number | null };
export type PutAway = ScannedItem & {
  /** new: goes in the pantry · list: was on the grocery list, so it's ticked too · already: ticked in the shop, only the price is updated */
  kind: 'new' | 'list' | 'already';
  itemId: string | null;
};

/** How long after ticking something off a receipt still counts as the same shop. */
const SAME_SHOP_MS = 3 * 86_400_000;

export function reconcile(scanned: ScannedItem[], items: ShoppingItem[], now: number): PutAway[] {
  const merged = new Map<string, ScannedItem>();
  for (const s of scanned) {
    const old = merged.get(s.food.id);
    merged.set(s.food.id, old ? { ...old, amount: old.amount + s.amount } : s);
  }
  return [...merged.values()].map((s) => {
    const mine = items.filter((i) => i.food_id === s.food.id);
    const open = mine.find((i) => !i.bought_at);
    if (open) return { ...s, kind: 'list', itemId: open.id };
    const ticked = mine.find((i) => i.bought_at && now - Date.parse(i.bought_at) < SAME_SHOP_MS);
    return ticked ? { ...s, kind: 'already', itemId: ticked.id } : { ...s, kind: 'new', itemId: null };
  });
}
