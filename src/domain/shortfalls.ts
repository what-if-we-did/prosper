/**
 * What the recorded days are often low in, without anyone having to pick a
 * nutrient first. Uses the coach's own comparison and thresholds: complete
 * days only, adults only, and a day with missing values is never called low.
 */
import { coachAudience } from './coach/applicability'
import { nutrientPattern, type NutrientPattern } from './coach/observations'
import type { JournalEntry } from './journal'
import type { NutrientKey } from './nutrients'
import type { Profile } from './profile'

export const FINDABLE: NutrientKey[] = ['fiber', 'vitaminA', 'vitaminC', 'calcium', 'iron', 'potassium', 'magnesium']

export interface Shortfalls {
  /** Furthest below the reference first. */
  low: NutrientPattern[]
  /** Too many entries lack a value to say either way. */
  unjudged: NutrientKey[]
  /** Recorded days exist, but too few have enough meals logged to compare. */
  fewMeals?: true
}

export function shortfalls(entries: readonly JournalEntry[], today: string, profile: Profile | null | undefined): Shortfalls {
  const out: Shortfalls = { low: [], unjudged: [] }
  if (!coachAudience(profile).numeric) return out
  for (const key of FINDABLE) {
    const r = nutrientPattern(key, entries, today, profile)
    if (r.status === 'pattern') out.low.push(r.pattern)
    else if (r.incomplete) out.unjudged.push(key)
    else if (r.fewMeals) out.fewMeals = true
  }
  out.low.sort((a, b) => a.averageComplete / a.reference.value - b.averageComplete / b.reference.value)
  return out
}
