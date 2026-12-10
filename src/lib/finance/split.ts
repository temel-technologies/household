/** Turning "$" or "%" split inputs into exact cents that always add up to the purchase. */

/** Shares in cents for the given percents (summing to 100), rounding so the total is exact. */
export function centsFromPercents(totalCents: number, percents: number[]): number[] {
  const raw = percents.map((p) => (totalCents * p) / 100);
  const floors = raw.map(Math.floor);
  let left = totalCents - floors.reduce((s, x) => s + x, 0);
  // hand the leftover cents to the largest remainders
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return floors;
}

/** An even split in cents; the first parts get the odd cents. */
export function evenSplit(totalCents: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(totalCents / n);
  return Array.from({ length: n }, (_, i) => base + (i < totalCents - base * n ? 1 : 0));
}

/** Even percents that sum to 100 (with up to two decimals). */
export function evenPercents(n: number): number[] {
  if (n <= 0) return [];
  const cents = evenSplit(10000, n);
  return cents.map((c) => c / 100);
}
