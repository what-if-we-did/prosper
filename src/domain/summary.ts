import type { JournalEntry } from './journal'
import { NUTRIENT_KEYS, nutrientOf, type NutrientKey } from './nutrients'
import { supplementIncomplete, supplementStatus } from './supplement'
import { sumValues, unknown, type QuantifiedValue, type Total } from './values'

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
    // A supplement whose label has an uncountable row for this nutrient adds its known part plus an unknown part.
    const values: (QuantifiedValue | undefined)[] = []
    for (const e of entries) {
      if (e.kind === 'supplement' && supplementStatus(e, key) === 'not-listed') continue
      values.push(nutrientOf(e.nutrients, key))
      if (e.kind === 'supplement' && supplementIncomplete(e, key)) values.push(unknown('part of the label not countable'))
    }
    nutrients[key] = sumValues(values)
  }
  // Fluid counts entries that declare it. A drink without it is missing data, so
  // the total reads as partial; a food without it is simply not part of the total.
  const fluidMl = sumValues(entries.filter((e) => e.hydration || e.kind === 'drink').map((e) => e.hydration?.fluidMl))
  return { entryCount: entries.length, nutrients, fluidMl }
}
