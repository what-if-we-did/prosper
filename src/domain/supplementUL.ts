/**
 * Upper-limit context with supplements (Assignment 11D). Factual comparison of
 * recorded intake with the Tolerable Upper Intake Level (UL) for the person's
 * DRI age band, respecting what each UL applies to (NASEM DRI summary tables,
 * footnotes verified in 1F.1; see docs/NUTRITION_SCIENCE.md → Supplements):
 *
 * - `total` ULs (e.g. vitamin D, iron, zinc): food, drinks and supplements.
 * - Magnesium: pharmacological agents only → supplement magnesium only.
 * - Vitamin A: preformed vitamin A only → supplement rows in a stated preformed
 *   form; carotenoid rows add nothing; preformed vitamin A in food can't be
 *   separated from RAE, so any food with vitamin A makes the amount a minimum.
 * - Vitamin E: any form of supplemental α-tocopherol → stated natural (d-/RRR)
 *   forms only; synthetic (dl-/all-rac) and unstated forms are not counted
 *   (the label-claim vs. all-rac mass basis is an open verification item).
 * - Niacin, folate: synthetic forms from supplements and fortified foods →
 *   supplement niacin; printed folic acid (or folic acid derived from DFE with
 *   FDA's 1.7 factor). Fortified foods can't be separated in food records, so
 *   food with these nutrients makes the amount a minimum.
 *
 * Missing information is never zero: anything that can't be counted makes the
 * amount "at least", and "above" is said only when that minimum exceeds the
 * UL. No age or an age under 9 → nothing. Ages 9–18 receive this context (owner
 * decision 11-1, provisional): it covers upper-limit context only.
 * No safety, medical or dosing statements are made.
 */
import { upperLimitFor, type BandUpperLimit, type ReferenceKey } from './dri/references'
import type { JournalEntry } from './journal'
import { entryValue } from './nutritionAnalysis'
import type { Profile } from './profile'
import { countIngredient, formClass, NOT_COUNTED_TEXT, servingFactor, type SupplementIngredient } from './supplement'
import type { NutrientKey } from './nutrients'

export type UlContext =
  | {
      status: 'compared'
      ul: BandUpperLimit
      /** Recorded amount within the UL's scope (a minimum when `atLeast`). */
      amount: number
      scope: 'total' | 'supplement'
      atLeast: boolean
      above: boolean
      /** True when an amount was converted (FDA factor) rather than read as printed. */
      converted: boolean
      /** What isn't included, in plain words. */
      notes: string[]
    }
  | { status: 'no-supplement'; ul: BandUpperLimit }
  | { status: 'withheld'; reason: string; ul?: BandUpperLimit }
  | { status: 'none' }

type RowPart = { amount: number; converted?: boolean } | { excluded: string } | { unknown: string }

/** Keys whose UL scope comes from fortified foods too, which food records don't separate. */
const FOOD_MAY_CONTRIBUTE: Partial<Record<NutrientKey, string>> = {
  vitaminA: 'Preformed vitamin A in food isn’t separated from total vitamin A in food records, so food isn’t included.',
  vitaminE: 'α-Tocopherol added to fortified foods isn’t separated in food records, so food isn’t included.',
  niacin: 'Niacin added to fortified foods isn’t separated in food records, so food isn’t included.',
  folate: 'Folic acid added to fortified foods isn’t separated in food records, so food isn’t included.',
}

/** How much of one printed row falls within a non-total UL's scope (per printed serving). */
export function scopedRow(key: NutrientKey, ing: SupplementIngredient): RowPart {
  const c = countIngredient(ing)
  const form = formClass(key, ing)
  switch (key) {
    case 'magnesium':
    case 'niacin':
      return c.counted ? { amount: c.amount, converted: c.method === 'converted' } : { unknown: NOT_COUNTED_TEXT[c.reason] }
    case 'vitaminA':
      if (form === 'carotenoid') return { excluded: 'β-carotene and other carotenoids are not preformed vitamin A.' }
      if (form === 'mixed') return { unknown: 'The label doesn’t split preformed vitamin A from carotenoids.' }
      if (form !== 'preformed') return { unknown: 'Form not stated, so it can’t be placed within the preformed vitamin A limit.' }
      return c.counted ? { amount: c.amount, converted: c.method === 'converted' } : { unknown: NOT_COUNTED_TEXT[c.reason] }
    case 'vitaminE':
      if (form === 'natural') return c.counted ? { amount: c.amount, converted: c.method === 'converted' } : { unknown: NOT_COUNTED_TEXT[c.reason] }
      if (form === 'synthetic' || form === 'mixed') return { unknown: 'Synthetic (dl-) vitamin E isn’t compared yet: how its label amount relates to the upper limit is still being verified.' }
      return { unknown: 'Form not stated, so it can’t be compared with the vitamin E limit.' }
    case 'folate': {
      if (ing.amount === undefined || !ing.unit) return { unknown: NOT_COUNTED_TEXT['no-amount'] }
      if (ing.folicAcidMcg !== undefined) return { amount: ing.folicAcidMcg }
      if (form === 'folic-acid') {
        if (ing.unit === 'mcg') return { amount: ing.amount }
        if (ing.unit === 'mg') return { amount: ing.amount * 1000 }
        if (ing.unit === 'mcg DFE') return { amount: ing.amount / 1.7, converted: true }
        return { unknown: NOT_COUNTED_TEXT.unit }
      }
      if (form === 'other-folate') return { unknown: 'Methylfolate and other folate forms aren’t compared: Prosper’s sources state the folate limit for folic acid.' }
      return { unknown: 'Folic acid amount not stated, so it can’t be compared with the folate limit.' }
    }
    default:
      return c.counted ? { amount: c.amount, converted: c.method === 'converted' } : { unknown: NOT_COUNTED_TEXT[c.reason] }
  }
}

const round = (v: number) => Math.round(v * 100) / 100

/**
 * UL context for one day's entries. `entries` should be one local day:
 * ULs are daily values.
 */
export function upperLimitContext(key: ReferenceKey, entries: readonly JournalEntry[], profile: Profile | null | undefined): UlContext {
  if (key === 'fluids') return { status: 'none' }
  const r = upperLimitFor(key, profile)
  if (r.status === 'none') return { status: 'none' }
  if (r.status === 'suppressed') return { status: 'withheld', reason: r.message }
  const ul = r.ul
  const notes = new Set<string>()
  let amount = 0
  let known = false
  let atLeast = false
  let converted = false

  if (ul.appliesTo === 'total') {
    for (const e of entries) {
      const v = entryValue(e, key)
      if (v.status === 'not-applicable') continue
      if (v.status === 'known') {
        amount += v.amount
        known = true
        converted ||= e.kind === 'supplement' && v.certainty === 'estimated'
      } else {
        atLeast = true
        notes.add(e.kind === 'supplement' ? `${e.food.name}: listed without an amount that can be added.` : 'Some logged foods have no value for this nutrient.')
      }
    }
    if (!known) return atLeast ? { status: 'withheld', reason: 'No logged entry has an amount for this nutrient on this day.', ul } : { status: 'none' }
    return { status: 'compared', ul, amount: round(amount), scope: 'total', atLeast, above: amount > ul.value, converted, notes: [...notes] }
  }

  let listed = false
  for (const e of entries) {
    if (e.kind !== 'supplement' || !e.supplement) {
      const note = FOOD_MAY_CONTRIBUTE[key]
      if (note) {
        const v = entryValue(e, key)
        if (v.status === 'unknown' || (v.status === 'known' && v.amount > 0)) {
          atLeast = true
          notes.add(note)
        }
      }
      continue
    }
    const factor = servingFactor(e.supplement.facts, e.serving.quantity)
    for (const ing of e.supplement.facts.ingredients) {
      if (ing.nutrient !== key) continue
      listed = true
      const part = scopedRow(key, ing)
      if ('amount' in part) {
        amount += part.amount * factor
        known = true
        converted ||= Boolean(part.converted)
      } else if ('excluded' in part) {
        notes.add(part.excluded)
        known = true
      } else {
        atLeast = true
        notes.add(`${e.food.name}: ${part.unknown}`)
      }
    }
  }
  if (!listed) return { status: 'no-supplement', ul }
  if (!known) return { status: 'withheld', reason: [...notes].join(' '), ul }
  return { status: 'compared', ul, amount: round(amount), scope: 'supplement', atLeast, above: amount > ul.value, converted, notes: [...notes] }
}

export interface UlDays {
  ul: BandUpperLimit
  /** Days with a comparison. */
  compared: number
  /** Days whose recorded (minimum) amount was above the UL. */
  above: number
  scope: 'total' | 'supplement'
}

/** Per-day UL context across a period: how many logged days were compared and above. */
export function upperLimitDays(key: ReferenceKey, entries: readonly JournalEntry[], profile: Profile | null | undefined): UlDays | null {
  const byDay = new Map<string, JournalEntry[]>()
  for (const e of entries) byDay.set(e.localDate, [...(byDay.get(e.localDate) ?? []), e])
  let out: UlDays | null = null
  for (const day of byDay.values()) {
    const c = upperLimitContext(key, day, profile)
    if (c.status !== 'compared') continue
    out ??= { ul: c.ul, compared: 0, above: 0, scope: c.scope }
    out.compared++
    if (c.above) out.above++
  }
  return out
}
