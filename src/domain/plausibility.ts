/** Plausibility checks for per-100 g values (shared by product data and label scans). */
export function atwaterGap(n: Record<string, number | undefined>): number {
  const base = 4 * (n.protein ?? 0) + 4 * (n.carbohydrate ?? 0) + 9 * (n.fat ?? 0)
  const f = n.fiber ?? 0
  return Math.min(...[base, base - 2 * f, base + 2 * f].map((e) => Math.abs((n.energy ?? 0) - e)))
}

/** Why a per-100 g record looks wrong, or null when it is plausible. */
export function implausible(n: Record<string, number | undefined>): string | null {
  if (n.energy === undefined) return null
  if (n.energy > 950) return 'energy above physical maximum'
  if ((n.protein ?? 0) + (n.carbohydrate ?? 0) + (n.fat ?? 0) > 105) return 'macronutrients exceed 100 g'
  if ([n.protein, n.carbohydrate, n.fat].every((x) => x !== undefined) && atwaterGap(n) > Math.max(20, 0.15 * n.energy))
    return 'energy disagrees with macronutrients'
  if ((n.sugars ?? 0) > (n.carbohydrate ?? Infinity) + 1 || (n.saturatedFat ?? 0) > (n.fat ?? Infinity) + 1) return 'part exceeds its whole'
  return null
}

