/**
 * Journal observations (1H). Descriptive statements about what was
 * recorded, each with an explicit data-sufficiency check. When the data is
 * not enough, the observation is suppressed and says why, instead of being
 * shown with low confidence.
 *
 * Recording is not eating: every observation is worded as "recorded", and
 * nothing here infers deficiency, dehydration, under-fueling or recovery.
 */
import type { JournalEntry, MealOccasion } from '../journal'
import { foodKey } from '../saved'
import { analyzePeriod, entryValue } from '../nutritionAnalysis'
import { referenceFor, type NutrientReference } from '../dri/references'
import type { NutrientKey } from '../nutrients'
import type { Profile } from '../profile'
import { addDays as shiftLocalDate, isTrainingSession, type Occurrence } from '../athletic/schedule'
import { windowIntake, type Association } from '../athletic/timeline'
import { heuristic } from './rules'

export type Sufficiency = { ok: true } | { ok: false; reason: string }

const isWater = (e: JournalEntry) => e.food.name === 'Water' && e.food.identification.method === 'manual'
/** Food and drink records (supplements are not foods: never in variety, timing or food-after-session observations). */
const isFoodRecord = (e: JournalEntry) => !isWater(e) && e.kind !== 'supplement'

/** Nutrients for which food ideas make sense (never sodium, sugars or other "limit" nutrients). */
export const SUGGESTIBLE: NutrientKey[] = ['protein', 'carbohydrate', 'fiber', 'potassium', 'calcium', 'iron', 'magnesium', 'zinc', 'vitaminD', 'vitaminC', 'vitaminB12', 'folate', 'vitaminA', 'vitaminK', 'vitaminE', 'phosphorus', 'riboflavin', 'thiamin', 'vitaminB6', 'niacin', 'choline', 'selenium', 'copper', 'manganese']

export interface NutrientPattern {
  key: NutrientKey
  from: string
  to: string
  /** Days with enough meals logged to count. */
  mealDays: number
  completeDays: number
  belowDays: number
  /** Mean recorded total over complete days only. */
  averageComplete: number
  reference: NutrientReference
}

const windows = new WeakMap<readonly JournalEntry[], Map<string, ReturnType<typeof analyzePeriod>>>()

/**
 * One analysis per list and date range: every nutrient asks about the same
 * week. Relies on entry lists being replaced, never changed in place.
 */
function windowOf(from: string, to: string, entries: readonly JournalEntry[]) {
  const byRange = windows.get(entries) ?? new Map<string, ReturnType<typeof analyzePeriod>>()
  windows.set(entries, byRange)
  const range = `${from}|${to}`
  const found = byRange.get(range) ?? analyzePeriod(from, to, entries)
  byRange.set(range, found)
  return found
}

const MEALS = new Set(['breakfast', 'lunch', 'dinner', 'snack'])

/** Dates with food logged in enough different meals to say anything about the day. */
function mealDates(entries: readonly JournalEntry[]): Set<string> {
  const meals = new Map<string, Set<string>>()
  for (const e of entries) {
    if (e.kind !== 'food' || !e.occasion || !MEALS.has(e.occasion)) continue
    meals.set(e.localDate, (meals.get(e.localDate) ?? new Set()).add(e.occasion))
  }
  return new Set([...meals].filter(([, m]) => m.size >= heuristic('nutrient-min-meals')).map(([date]) => date))
}

/**
 * Multi-day comparison with a verified reference, over days with
 * enough meals logged where every entry had a value. Adults only (the caller checks the audience). Returns
 * a pattern only when the heuristics in coaching.json are met.
 */
export function nutrientPattern(key: NutrientKey, entries: readonly JournalEntry[], today: string, profile: Profile | null | undefined): { status: 'pattern'; pattern: NutrientPattern } | { status: 'none'; reason: string; incomplete?: boolean; fewMeals?: boolean } {
  const ref = referenceFor(key, profile)
  if (ref.status !== 'available') return { status: 'none', reason: ref.status === 'suppressed' ? ref.message : ref.reason }
  if (ref.reference.verification.status === 'pending' || ref.reference.approximate) return { status: 'none', reason: 'No verified reference comparison for this nutrient.' }
  const days = heuristic('nutrient-window')
  const to = shiftLocalDate(today, -1)
  const from = shiftLocalDate(today, -days)
  const period = windowOf(from, to, entries)
  const need = heuristic('nutrient-min-logged-days')
  if (period.loggedDays < need) return { status: 'none', reason: `Needs at least ${need} recorded days in the last ${days} (you have ${period.loggedDays}).` }
  const full = mealDates(entries)
  const counted = period.days.filter((d) => full.has(d.date))
  if (counted.length < need)
    return { status: 'none', fewMeals: true, reason: `Needs at least ${need} days with ${heuristic('nutrient-min-meals')} or more meals logged in the last ${days} (you have ${counted.length}).` }
  const complete = counted.filter((d) => d.tallies[key].relevant > 0 && d.tallies[key].withData === d.tallies[key].relevant)
  if (complete.length < heuristic('nutrient-min-complete-days'))
    return { status: 'none', incomplete: true, reason: `Needs at least ${heuristic('nutrient-min-complete-days')} days with ${heuristic('nutrient-min-meals')} or more meals where every entry has a ${key} value (you have ${complete.length}). Days with missing values are never treated as low.` }
  const value = ref.reference.value
  const below = complete.filter((d) => (d.tallies[key].amount ?? 0) < value).length
  if (below / complete.length < heuristic('nutrient-below-share')) return { status: 'none', reason: 'No consistent pattern to describe.' }
  const avg = complete.reduce((a, d) => a + (d.tallies[key].amount ?? 0), 0) / complete.length
  return { status: 'pattern', pattern: { key, from, to, mealDays: counted.length, completeDays: complete.length, belowDays: below, averageComplete: avg, reference: ref.reference } }
}

export interface VarietyObservation {
  from: string
  to: string
  loggedDays: number
  distinctFoods: number
  categories: string[]
  frequent: { name: string; count: number }[]
  recentKeys: Set<string>
}

/** Different foods and catalogue categories recorded, and the most frequent foods. */
export function varietyObservation(entries: readonly JournalEntry[], today: string, categoryOf: (e: JournalEntry) => string | undefined): { status: 'ok'; value: VarietyObservation } | { status: 'insufficient'; reason: string } {
  const days = heuristic('variety-window')
  const from = shiftLocalDate(today, -(days - 1))
  const own = entries.filter((e) => e.localDate >= from && e.localDate <= today && isFoodRecord(e))
  const loggedDays = new Set(own.map((e) => e.localDate)).size
  if (loggedDays < heuristic('variety-min-logged-days')) return { status: 'insufficient', reason: `Needs at least ${heuristic('variety-min-logged-days')} recorded days in the last ${days} (you have ${loggedDays}).` }
  const counts = new Map<string, { name: string; count: number }>()
  const categories = new Set<string>()
  for (const e of own) {
    const k = foodKey(e)
    const c = counts.get(k) ?? { name: e.food.name, count: 0 }
    c.count++
    counts.set(k, c)
    const cat = categoryOf(e)
    if (cat) categories.add(cat)
  }
  const frequent = [...counts.values()].filter((c) => c.count >= 2).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 3)
  const recentFrom = shiftLocalDate(today, -6)
  return {
    status: 'ok',
    value: { from, to: today, loggedDays, distinctFoods: counts.size, categories: [...categories].sort(), frequent, recentKeys: new Set(own.filter((e) => e.localDate >= recentFrom).map(foodKey)) },
  }
}

/** Recorded days this week (last 7 days incl. today) and the 7 before. */
export function recordingObservation(entries: readonly JournalEntry[], today: string) {
  const a = shiftLocalDate(today, -6)
  const b = shiftLocalDate(today, -13)
  const daysIn = (from: string, to: string) => new Set(entries.filter((e) => e.localDate >= from && e.localDate <= to).map((e) => e.localDate)).size
  return { thisWeek: daysIn(a, today), lastWeek: daysIn(b, shiftLocalDate(a, -1)) }
}

export interface TimingObservation {
  loggedDays: number
  /** Median local time (minutes after midnight) of each day's first and last recorded entry. */
  firstMedian: number
  lastMedian: number
  occasions: Partial<Record<MealOccasion, number>>
}

const minutesOf = (iso: string) => {
  const d = new Date(iso)
  return d.getHours() * 60 + d.getMinutes()
}
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

export function timingObservation(entries: readonly JournalEntry[], today: string): { status: 'ok'; value: TimingObservation } | { status: 'insufficient'; reason: string } {
  const days = heuristic('variety-window')
  const from = shiftLocalDate(today, -(days - 1))
  // Today is still in progress, so its "last entry" isn't known yet.
  const own = entries.filter((e) => e.localDate >= from && e.localDate < today && isFoodRecord(e))
  const byDay = new Map<string, number[]>()
  for (const e of own) (byDay.get(e.localDate) ?? byDay.set(e.localDate, []).get(e.localDate)!).push(minutesOf(e.consumedAt))
  if (byDay.size < heuristic('variety-min-logged-days')) return { status: 'insufficient', reason: `Needs at least ${heuristic('variety-min-logged-days')} recorded days before today in the last ${days} (you have ${byDay.size}).` }
  const occasions: Partial<Record<MealOccasion, number>> = {}
  for (const e of own) if (e.occasion) occasions[e.occasion] = (occasions[e.occasion] ?? 0) + 1
  return { status: 'ok', value: { loggedDays: byDay.size, firstMedian: median([...byDay.values()].map((l) => Math.min(...l))), lastMedian: median([...byDay.values()].map((l) => Math.max(...l))), occasions } }
}

export interface HydrationRecording {
  loggedDays: number
  daysWithDrinks: number
}

/** On how many recorded days a drink with a known amount was recorded (complete days before today). */
export function hydrationRecording(entries: readonly JournalEntry[], today: string): { status: 'ok'; value: HydrationRecording } | { status: 'insufficient'; reason: string } {
  const days = heuristic('hydration-window')
  const from = shiftLocalDate(today, -days)
  const to = shiftLocalDate(today, -1)
  const own = entries.filter((e) => e.localDate >= from && e.localDate <= to)
  const logged = new Set(own.map((e) => e.localDate))
  if (logged.size < heuristic('hydration-min-logged-days')) return { status: 'insufficient', reason: `Needs at least ${heuristic('hydration-min-logged-days')} recorded days in the last ${days} (you have ${logged.size}).` }
  const withDrinks = new Set(own.filter((e) => entryValue(e, 'fluids').status === 'known').map((e) => e.localDate))
  return { status: 'ok', value: { loggedDays: logged.size, daysWithDrinks: withDrinks.size } }
}

export interface TrainingRecording {
  sessions: number
  withFoodAfter: number
}

/** After how many past sessions (ended at least 2 h ago) any food or drink was recorded in the after-window. */
export function trainingRecording(occurrences: readonly Occurrence[], entries: readonly JournalEntry[], associations: ReadonlyMap<string, Association[]>, today: string, now: number): { status: 'ok'; value: TrainingRecording } | { status: 'insufficient'; reason: string } {
  const from = shiftLocalDate(today, -(heuristic('training-window') - 1))
  const past = occurrences.filter((o) => isTrainingSession(o) && o.date >= from && o.end + 2 * 3_600_000 <= now)
  if (past.length < heuristic('training-min-sessions')) return { status: 'insufficient', reason: `Needs at least ${heuristic('training-min-sessions')} past sessions in the last ${heuristic('training-window')} days (you have ${past.length}).` }
  const foodAndDrink = entries.filter((e) => e.kind !== 'supplement')
  const withFoodAfter = past.filter((o) => !windowIntake(o, 'after', foodAndDrink, associations).nothingRecorded).length
  return { status: 'ok', value: { sessions: past.length, withFoodAfter } }
}

export interface SupplementObservation {
  from: string
  to: string
  loggedDays: number
  supplementDays: number
  entries: number
  distinct: number
  /** Per nutrient with a supplement amount: on how many recorded days it came from a supplement, from food, and both. */
  nutrients: { key: NutrientKey; supplementDays: number; foodDays: number; bothDays: number }[]
}

/**
 * Supplements recorded in the last 7 days (Assignment 11D). Descriptive only:
 * which nutrients came from supplements and from food on how many recorded
 * days. No adequacy, safety or effectiveness statements, and no suggestions.
 */
export function supplementObservation(entries: readonly JournalEntry[], today: string): { status: 'ok'; value: SupplementObservation } | { status: 'insufficient'; reason: string } {
  const from = shiftLocalDate(today, -6)
  const own = entries.filter((e) => e.localDate >= from && e.localDate <= today)
  const supps = own.filter((e) => e.kind === 'supplement')
  if (!supps.length) return { status: 'insufficient', reason: 'No supplements recorded in the last 7 days.' }
  const days = (pred: (e: JournalEntry) => boolean) => new Set(own.filter(pred).map((e) => e.localDate))
  const keys = new Set<NutrientKey>()
  for (const e of supps) for (const [k, v] of Object.entries(e.nutrients)) if (v && v.status !== 'unknown' && v.amount > 0) keys.add(k as NutrientKey)
  const nutrients = [...keys].map((key) => {
    const has = (e: JournalEntry) => { const v = entryValue(e, key); return v.status === 'known' && v.amount > 0 }
    const s = days((e) => e.kind === 'supplement' && has(e))
    const f = days((e) => e.kind !== 'supplement' && has(e))
    return { key, supplementDays: s.size, foodDays: f.size, bothDays: [...s].filter((d) => f.has(d)).length }
  })
  nutrients.sort((a, b) => b.supplementDays - a.supplementDays || b.bothDays - a.bothDays || a.key.localeCompare(b.key))
  return {
    status: 'ok',
    value: {
      from,
      to: today,
      loggedDays: new Set(own.map((e) => e.localDate)).size,
      supplementDays: new Set(supps.map((e) => e.localDate)).size,
      entries: supps.length,
      distinct: new Set(supps.map((e) => e.food.name.trim().toLowerCase())).size,
      nutrients: nutrients.slice(0, 6),
    },
  }
}
