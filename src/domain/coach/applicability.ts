/**
 * Who a coaching rule applies to (1H). Reuses the 1G populations — adult
 * 19+, adolescent 13–18, child under 13, unknown age (never assumed adult) —
 * and adds two safeguards:
 *  - numerical comparisons are for adults only; everyone younger gets food
 *    ideas and existing food-based guidance;
 *  - profiles that mention pregnancy, lactation or a medical condition, or
 *    an age below the DRI tables (under 9), get no reference-based
 *    observations, because Prosper's references are for healthy people.
 */
import { athleticPopulation, type Population } from '../athletic/guidance'
import type { Profile } from '../profile'
import { MIN_SUPPORTED_AGE } from '../dri/references'
import type { CoachRule } from './rules'

/** Words in the restrictions list that signal a situation Prosper's references don't cover. */
const UNSUPPORTED_TERMS: [RegExp, string][] = [
  [/pregnan/i, 'pregnancy'],
  [/lactat|breast ?feed|nursing/i, 'breastfeeding'],
  [/diabet/i, 'diabetes'],
  [/kidney|renal|dialysis/i, 'kidney disease'],
  [/\bpku\b|phenylketon/i, 'PKU'],
  [/eating disorder|anorexi|bulimi|\barfid\b|binge/i, 'an eating disorder'],
  [/heart|cardiac|hypertension|blood pressure/i, 'a heart or blood-pressure condition'],
  [/cancer|chemo/i, 'cancer treatment'],
  [/crohn|colitis|\bibd\b|\bibs\b/i, 'a digestive condition'],
  [/medical|medication|doctor'?s? (diet|orders)/i, 'a medical diet'],
]

export interface CoachAudience {
  population: Population
  /** Numerical comparisons allowed (adults 19+ in a supported situation). */
  numeric: boolean
  /** Reasons reference-based observations are turned off. */
  unsupported: string[]
  /** Under 18: the permanent adolescent safety requirements apply. */
  minor: boolean
}

export function coachAudience(profile: Profile | null | undefined): CoachAudience {
  const population = athleticPopulation(profile)
  const unsupported: string[] = []
  for (const text of profile?.restrictions ?? []) for (const [re, label] of UNSUPPORTED_TERMS) if (re.test(text) && !unsupported.includes(label)) unsupported.push(label)
  const age = profile?.ageYears
  if (age !== undefined && age < MIN_SUPPORTED_AGE) unsupported.push(`ages under ${MIN_SUPPORTED_AGE}`)
  return {
    population,
    numeric: population === 'adult' && unsupported.length === 0,
    unsupported,
    minor: age === undefined || age < 18,
  }
}

export type Applicability = { applies: true } | { applies: false; reason: 'population' | 'age-missing' | 'unsupported' }

export function ruleApplies(rule: CoachRule, a: CoachAudience): Applicability {
  if (!rule.populations.includes(a.population)) return { applies: false, reason: a.population === 'unknown' ? 'age-missing' : 'population' }
  if (rule.numeric && !a.numeric) return { applies: false, reason: a.unsupported.length ? 'unsupported' : 'population' }
  return { applies: true }
}
