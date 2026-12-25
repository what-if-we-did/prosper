import { draftToEntry, type EntryDraft } from './entryDraft'
import type { NutrientKey } from './nutrients'
import { manualProvenance } from './provenance'
import type { SavedItem } from './saved'
import { estimated, type QuantifiedValue } from './values'
import { roundAmount } from './units'

/**
 * One serving of a recipe, worked out from its ingredients. A nutrient is
 * given only when every ingredient has it: a partial sum would read as the
 * whole amount.
 */
export function recipeItem(name: string, ingredients: readonly EntryDraft[], servings: number): SavedItem {
  if (!name.trim() || !ingredients.length || !(servings > 0)) throw new RangeError('A recipe needs a name, ingredients and servings.')
  const parts = ingredients.map((d) => draftToEntry(d).nutrients)
  const keys = new Set(parts.flatMap((p) => Object.keys(p) as NutrientKey[]))
  const nutrients: Partial<Record<NutrientKey, QuantifiedValue>> = {}
  for (const k of keys) {
    let total = 0
    const complete = parts.every((p) => {
      const v = p[k]
      if (!v || v.status === 'unknown') return false
      total += v.amount
      return true
    })
    if (complete) nutrients[k] = estimated(roundAmount(total / servings), { provenanceId: 'recipe' })
  }
  const provenance = { ...manualProvenance('recipe'), method: 'recipe' as const, note: `From ${ingredients.map((d) => d.name).join(', ')}; makes ${servings}.` }
  return {
    kind: 'food',
    food: { name: name.trim(), identification: { method: 'manual', status: 'confirmed' } },
    serving: { quantity: 1, unit: 'serving' },
    nutrients,
    provenance: [provenance],
  }
}
