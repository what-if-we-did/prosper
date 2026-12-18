import type { JournalEntry } from './journal'
import { NUTRIENT_KEYS, nutrientOf, type NutrientKey } from './nutrients'
import { supplementStatus } from './supplement'
import { sumValues, type Total } from './values'

export interface DaySummary {
  entryCount: number
  nutrients: Record<NutrientKey, Total>
  fluidMl: Total
}

/**
 * Descriptive totals for a set of entries. No targets, scores or judgements:
 * this only states what was recorded and how complete that record is.
 */
export function summarize(entries: readonly JournalEntry[]): DaySummary {
  const nutrients = {} as Record<NutrientKey, Total>
  for (const key of NUTRIENT_KEYS) {
    // A supplement counts only for what its label lists: anything else is not on
    // that label (not zero, and not missing data either).
    nutrients[key] = sumValues(entries.filter((e) => e.kind !== 'supplement' || supplementStatus(e, key) !== 'not-listed').map((e) => nutrientOf(e.nutrients, key)))
  }
  // Hydration only counts entries that declare a fluid contribution; a food
  // without one is not "0 ml", it is simply not part of the hydration total.
  const fluidMl = sumValues(entries.filter((e) => e.hydration).map((e) => e.hydration!.fluidMl))
  return { entryCount: entries.length, nutrients, fluidMl }
}
