// Plausibility limits for logged food. Quantities are checked before any AI
// call; the per-item and per-day limits are applied to the estimates.

export const FOOD_UNITS = ["piece(s)", "cup", "bowl", "gram(s)", "ounce(s)", "tbsp", "slice(s)", "serving"] as const;

export const MIN_QUANTITY = 0.1;
const DEFAULT_MAX_QUANTITY = 1000;

/**
 * Largest believable amount of one food in one day, by unit. Generous (60
 * grapes are "60 pieces"): MAX_ITEM catches the rest after the estimate.
 */
const MAX_QUANTITY: Record<string, number> = {
  "piece(s)": 200,
  cup: 20,
  bowl: 15,
  "gram(s)": 3000,
  "ounce(s)": 100,
  tbsp: 100,
  "slice(s)": 100,
  serving: 30,
};

export function maxQuantityFor(unit: string): number {
  return MAX_QUANTITY[unit.trim().toLowerCase()] ?? DEFAULT_MAX_QUANTITY;
}

/** Per-item limits; the same as the check constraints on nutrition_estimates. */
export const MAX_ITEM = { calories: 5000, proteinG: 500, carbohydratesG: 1000, fatG: 500 } as const;

/** One day of logged food above this is treated as a typing mistake. */
export const MAX_DAY_CALORIES = 20_000;

export function exceedsItemLimits(n: { estimatedCalories: number; proteinG: number; carbohydratesG: number; fatG: number }): boolean {
  return (
    n.estimatedCalories > MAX_ITEM.calories ||
    n.proteinG > MAX_ITEM.proteinG ||
    n.carbohydratesG > MAX_ITEM.carbohydratesG ||
    n.fatG > MAX_ITEM.fatG
  );
}
