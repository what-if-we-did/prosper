/**
 * "Other ways to get it": sources of one nutrient, so a gap can be covered by
 * foods the person likes rather than more of ones they don't. Ordering is by
 * the recorded or USDA amount in a portion; no values are invented here, and
 * a food without the value is not listed.
 */
import { candidateFromGeneric, eligibleGeneric, type FoodCandidate, type GenericFoodData } from './coach/foods'
import { isExcluded, screenFood, type RestrictionSet } from './coach/restrictions'
import type { NutrientKey } from './nutrients'

/** Small things that go into food already eaten: [catalogue id, USDA portion label]. A product choice, not advice. */
export const ADD_INS: [string, RegExp][] = [
  ['pumpkin-canned', /^1 tbsp$/],
  ['carrots-cooked', /^1 tbsp$/],
  ['spinach', /^1 cup$/],
  ['usda-169414', /^1 tbsp, ground$/],
  ['usda-170554', /^1 oz$/],
  ['usda-170148', /^3 tbsp$/],
  ['sunflower-seeds', /^1 oz$/],
  ['almonds', /^1 oz/],
  ['peanut-butter', /^2 tbsp$/],
  ['hummus', /^1 tablespoon$/],
  ['cheddar-cheese', /^1 oz$/],
  ['boiled-egg', /^1 large$/],
  ['milk', /^1 cup$/],
  ['yogurt-plain', /4 oz/],
  ['strawberries', /halves/],
]

/** Below this share of the reference a portion isn't worth listing (product heuristic). */
export const MIN_SHARE = 0.05

/** Names are what a person rejects, whichever record or barcode they come from. */
export const sourceKey = (name: string) => name.trim().toLowerCase()

export interface Source {
  food: FoodCandidate
  amount: number
  /** Of the daily reference; undefined when no reference applies. */
  share?: number
}

export interface Sources {
  yours: Source[]
  addIns: Source[]
  others: Source[]
}

export function findSources(input: {
  key: NutrientKey
  reference?: number
  /** The person's own favorites, recent foods and saved products. */
  own: FoodCandidate[]
  generic: Record<string, GenericFoodData>
  restrictions: RestrictionSet
  hidden: readonly string[]
}): Sources {
  const { key, reference, generic, restrictions } = input
  const hidden = new Set(input.hidden.map(sourceKey))
  const seen = new Set<string>()
  const take = (foods: FoodCandidate[], limit: number, byAmount = true): Source[] => {
    const rows: Source[] = []
    for (const food of foods) {
      const amount = food.nutrients[key]
      if (amount === undefined || !(amount > 0)) continue
      if (reference && amount / reference < MIN_SHARE) continue
      // Liver is far above the vitamin A upper limit in one portion; butter and margarine aren't eaten by the cup.
      if ((/\b(liver|butter(?! beans| lettuce| squash)|margarine)\b/i.test(food.name) && !/(peanut|almond|seed|nut) butter/i.test(food.name)) || hidden.has(sourceKey(food.name)) || isExcluded(screenFood(food, restrictions))) continue
      rows.push({ food, amount, ...(reference ? { share: amount / reference } : {}) })
    }
    if (byAmount) rows.sort((a, b) => b.amount - a.amount || a.food.name.localeCompare(b.food.name))
    const out: Source[] = []
    for (const r of rows) {
      // One row per kind of food ("Carrots, raw" and "Carrots, cooked" are one idea).
      const stem = sourceKey(r.food.name).split(',')[0]
      if (seen.has(stem) || out.length === limit) continue
      seen.add(stem)
      out.push(r)
    }
    return out
  }
  const addIns = ADD_INS.flatMap(([id, label]) => {
    const g = generic[id]
    const index = g?.portions.findIndex((p) => label.test(p.label)) ?? -1
    if (index < 0) return []
    const { grams, label: portionLabel } = g.portions[index]
    // Spoonfuls fall under the catalogue's portion limits, so they are scaled here.
    const base = candidateFromGeneric(id, { ...g, portions: [{ label: portionLabel, grams: 100 }] })!
    const nutrients = Object.fromEntries(Object.entries(base.nutrients).map(([k, v]) => [k, (v * grams) / 100]))
    return [{ ...base, nutrients, portionLabel, ref: { kind: 'generic' as const, id, portionIndex: index } }]
  })

  const yours = take(input.own, 5)
  const added = take(addIns, 6)
  const others = take(
    Object.entries(generic)
      .filter(([, g]) => g.common && eligibleGeneric(g) && g.category !== 'Dishes' && g.category !== 'Meals')
      .map(([id, g]) => candidateFromGeneric(id, g)!),
    8,
  )
  return { yours, addIns: added, others }
}
