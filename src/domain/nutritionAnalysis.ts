/**
 * Nutrition aggregation (1F). Pure functions over journal entries; nothing is
 * stored, so every edit, delete, re-log, undo or restore is reflected the next
 * time a view is computed.
 *
 * - Each entry counts once. Meals have no totals of their own (1D-B), so a
 *   meal's items are simply entries and cannot be counted twice.
 * - Unknown values are never zero: totals are sums of known values, with the
 *   number of entries missing that value alongside.
 * - Values whose chemical form may differ from the one Prosper records
 *   (vitamin A, folate, vitamin E from Open Food Facts) are reported as
 *   "different form" and left out of totals rather than mixed in.
 * - Plain water and other zero-energy drinks are not counted as missing
 *   micronutrient data when they report none.
 * - Period averages are over days with a known value; unlogged days are
 *   never averaged in as zero.
 */
import type { JournalEntry } from './journal'
import { NUTRIENT_KEYS, type NutrientKey } from './nutrients'
import type { ReferenceKey } from './dri/references'
import { supplementIncomplete, supplementStatus } from './supplement'
import { isKnown, type QuantifiedValue } from './values'

/** Local date `days` after `date` (calendar arithmetic, no time zone involved). */
function shiftLocalDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(y, m - 1, d + days)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

export type TrackedKey = ReferenceKey

/** Display order for analysis (catalogue keys plus fluids). */
export const MACRO_VIEW: TrackedKey[] = ['energy', 'protein', 'carbohydrate', 'fat', 'fiber', 'sugars', 'addedSugars', 'saturatedFat']
export const VITAMIN_VIEW: TrackedKey[] = ['vitaminA', 'vitaminC', 'vitaminD', 'vitaminE', 'vitaminK', 'thiamin', 'riboflavin', 'niacin', 'pantothenicAcid', 'vitaminB6', 'biotin', 'folate', 'vitaminB12']
export const MINERAL_VIEW: TrackedKey[] = ['calcium', 'iron', 'magnesium', 'potassium', 'sodium', 'zinc', 'phosphorus', 'selenium', 'copper', 'manganese', 'iodine', 'choline']
export const TRACKED: TrackedKey[] = [...NUTRIENT_KEYS, 'fluids']

/** Nutrients whose form may differ by source; see `NUTRIENT_FORMS`. */
const FORM_SENSITIVE = new Set<TrackedKey>(['vitaminA', 'folate', 'vitaminE'])
/** Sources whose values for FORM_SENSITIVE nutrients may be in another form. */
const UNVERIFIED_FORM_SOURCES = new Set(['open-food-facts'])

export type EntryValue =
  | { status: 'known'; amount: number; certainty: 'reported' | 'estimated'; /** Part of the entry's value is unknown (a minimum). */ incomplete?: true }
  | { status: 'unknown' }
  | { status: 'other-form' }
  | { status: 'not-applicable' }

const isZeroEnergyDrink = (e: JournalEntry) => e.kind === 'drink' && e.nutrients.energy?.status === 'verified' && e.nutrients.energy.amount === 0

function sourceOf(e: JournalEntry, v: QuantifiedValue): string | undefined {
  if (v.status === 'unknown' || !v.provenanceId) return undefined
  const all = [...e.provenance, ...(e.reference ? [e.reference.provenance] : [])]
  return all.find((p) => p.id === v.provenanceId)?.source
}

/** The value one entry contributes to a nutrient, classified. */
export function entryValue(e: JournalEntry, key: TrackedKey): EntryValue {
  if (key === 'fluids') {
    // The reference is the AI for beverages (drinking water included), so only
    // drinks count; water in foods belongs to "total water", which Prosper does
    // not estimate. Drinks without a fluid amount are missing data.
    if (e.kind !== 'drink') return { status: 'not-applicable' }
    return e.hydration ? toEntryValue(e.hydration.fluidMl) : { status: 'unknown' }
  }
  const v = e.nutrients[key]
  if (e.kind === 'supplement') {
    // Supplements count only for what their label lists (Assignment 11).
    const s = supplementStatus(e, key)
    if (s === 'not-listed') return { status: 'not-applicable' }
    if (s === 'other-form') return { status: 'other-form' }
    if (s === 'unknown') return { status: 'unknown' }
    if (supplementIncomplete(e, key)) {
      const known = toEntryValue(v!)
      return known.status === 'known' ? { ...known, incomplete: true } : known
    }
  }
  if (!isKnown(v)) return isZeroEnergyDrink(e) && key !== 'energy' ? { status: 'not-applicable' } : { status: 'unknown' }
  if (FORM_SENSITIVE.has(key)) {
    const src = sourceOf(e, v)
    if (src && UNVERIFIED_FORM_SOURCES.has(src)) return { status: 'other-form' }
  }
  return toEntryValue(v)
}

function toEntryValue(v: QuantifiedValue): EntryValue {
  if (!isKnown(v)) return { status: 'unknown' }
  return { status: 'known', amount: v.amount, certainty: v.status === 'verified' ? 'reported' : 'estimated' }
}

export interface Contribution {
  name: string
  amount: number
  /** Number of entries combined under this food. */
  count: number
}

export interface Tally {
  key: TrackedKey
  /** Sum of known values; null when nothing is known. */
  amount: number | null
  /** Part of `amount` from label / product values. */
  reported: number
  /** Part of `amount` from generic or typical estimates. */
  estimated: number
  /** Part of `amount` from food and drink entries. */
  food: number
  /** Part of `amount` from supplement entries (same entries, split by kind: never counted twice). */
  supplement: number
  /** Entries this nutrient is expected for (the coverage denominator). */
  relevant: number
  withData: number
  missing: number
  otherForm: number
  /** Entries (supplements) whose known amount is only part of their value; included in `missing`. */
  incomplete: number
  /** Entries with missing values, by food name (for "what's missing"). */
  missingFoods: string[]
}

const emptyTally = (key: TrackedKey): Tally => ({ key, amount: null, reported: 0, estimated: 0, food: 0, supplement: 0, relevant: 0, withData: 0, missing: 0, otherForm: 0, incomplete: 0, missingFoods: [] })

export function tally(entries: readonly JournalEntry[], key: TrackedKey): Tally {
  const t = emptyTally(key)
  for (const e of entries) {
    const v = entryValue(e, key)
    if (v.status === 'not-applicable') continue
    t.relevant++
    if (v.status === 'known') {
      // A partly known entry adds its known amount but counts as missing data: the total is a minimum.
      if (v.incomplete) {
        t.missing++
        t.incomplete++
        if (!t.missingFoods.includes(e.food.name)) t.missingFoods.push(e.food.name)
      } else t.withData++
      t.amount = (t.amount ?? 0) + v.amount
      if (v.certainty === 'reported') t.reported += v.amount
      else t.estimated += v.amount
      if (e.kind === 'supplement') t.supplement += v.amount
      else t.food += v.amount
    } else {
      if (v.status === 'other-form') t.otherForm++
      else t.missing++
      if (!t.missingFoods.includes(e.food.name)) t.missingFoods.push(e.food.name)
    }
  }
  return t
}

/** True when the total leaves out some entries (shown as "at least"). */
export const isPartial = (t: Tally) => t.amount !== null && t.withData < t.relevant

/** Share (0–1) of relevant entries with a value; null when no entry is relevant. */
export const coverage = (t: Tally): number | null => (t.relevant === 0 ? null : t.withData / t.relevant)

/** Foods contributing most to a nutrient (entries of the same food combined). */
export function topContributors(entries: readonly JournalEntry[], key: TrackedKey, limit = 5): Contribution[] {
  const by = new Map<string, Contribution>()
  for (const e of entries) {
    const v = entryValue(e, key)
    if (v.status !== 'known' || v.amount <= 0) continue
    const id = e.food.name.trim().toLowerCase()
    const c = by.get(id) ?? { name: e.food.name, amount: 0, count: 0 }
    c.amount += v.amount
    c.count++
    by.set(id, c)
  }
  return [...by.values()].sort((a, b) => b.amount - a.amount).slice(0, limit)
}

export interface DayNutrition {
  date: string
  entryCount: number
  tallies: Record<TrackedKey, Tally>
}

export function analyzeDay(date: string, entries: readonly JournalEntry[]): DayNutrition {
  const own = entries.filter((e) => e.localDate === date)
  const tallies = {} as Record<TrackedKey, Tally>
  for (const k of TRACKED) tallies[k] = tally(own, k)
  return { date, entryCount: own.length, tallies }
}

/**
 * Energy share of protein, carbohydrate and fat (4/4/9 kcal per g). Null
 * unless every logged entry has protein, carbohydrate and fat recorded.
 */
export function macroShare(entries: readonly JournalEntry[]): { protein: number; carbohydrate: number; fat: number; entries: number; of: number } | null {
  let p = 0
  let c = 0
  let f = 0
  let n = 0
  let of = 0
  for (const e of entries) {
    // The energy split describes food and drinks; supplements are left out of it.
    if (e.kind === 'supplement' || entryValue(e, 'energy').status === 'not-applicable') continue
    of++
    const vals = (['protein', 'carbohydrate', 'fat'] as NutrientKey[]).map((k) => entryValue(e, k))
    if (!vals.every((v) => v.status === 'known')) continue
    const [vp, vc, vf] = vals.map((v) => (v as { amount: number }).amount)
    p += vp * 4
    c += vc * 4
    f += vf * 9
    n++
  }
  const sum = p + c + f
  // 1F.1: suppressed unless every entry with (possible) energy has all three
  // macronutrients — a partial split would misrepresent the day's distribution.
  if (n === 0 || n < of || sum <= 0) return null
  return { protein: (p / sum) * 100, carbohydrate: (c / sum) * 100, fat: (f / sum) * 100, entries: n, of }
}

/** Local dates from `from` to `to` inclusive. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to && out.length < 400; d = shiftLocalDate(d, 1)) out.push(d)
  return out
}

export interface PeriodStat {
  key: TrackedKey
  /** Days (logged) with at least one known value for this nutrient. */
  daysWithData: number
  /** Logged days where this nutrient's total leaves out some entries. */
  partialDays: number
  /** Mean of daily recorded totals over `daysWithData`; null when none. */
  average: number | null
  min: number | null
  max: number | null
  /** Sum of all known values in the period. */
  total: number | null
  reported: number
  estimated: number
  /** Parts of `total` from food and from supplements. */
  food: number
  supplement: number
  /** Logged days with a supplement amount for this nutrient. */
  supplementDays: number
  relevant: number
  withData: number
  missing: number
  otherForm: number
  /** Supplement entries with only part of their value known (counted in `missing`). */
  incomplete: number
}

export interface PeriodNutrition {
  from: string
  to: string
  days: DayNutrition[]
  /** Days with at least one entry. */
  loggedDays: number
  /** Logged days behind the averages, lows and highs. */
  averagedDays: number
  /** Today has entries that the averages leave out. */
  todayLeftOut: boolean
  /** Today is the only logged day of a longer period: its figures are "so far", not averages. */
  todayOnly: boolean
  stats: Record<TrackedKey, PeriodStat>
}

/**
 * Aggregate a date range. `entries` may contain other dates; they are ignored.
 * With `today`, a longer period leaves that unfinished day out of averages,
 * lows and highs (totals and coverage still include it).
 */
export function analyzePeriod(from: string, to: string, entries: readonly JournalEntry[], today?: string): PeriodNutrition {
  const byDate = new Map<string, JournalEntry[]>()
  for (const e of entries) if (e.localDate >= from && e.localDate <= to) (byDate.get(e.localDate) ?? byDate.set(e.localDate, []).get(e.localDate)!).push(e)
  const days = datesBetween(from, to).map((d) => analyzeDay(d, byDate.get(d) ?? []))
  const logged = days.filter((d) => d.entryCount > 0)
  const finished = from === to ? logged : logged.filter((d) => d.date !== today)
  const averaged = finished.length ? finished : logged
  const todayOnly = from !== to && !finished.length && logged.some((d) => d.date === today)
  const stats = {} as Record<TrackedKey, PeriodStat>
  for (const k of TRACKED) {
    const ts = logged.map((d) => d.tallies[k])
    const all = ts.filter((t) => t.amount !== null).map((t) => t.amount!)
    const total = all.length ? all.reduce((a, b) => a + b, 0) : null
    const av = averaged.map((d) => d.tallies[k])
    const amounts = av.filter((t) => t.amount !== null).map((t) => t.amount!)
    stats[k] = {
      key: k,
      daysWithData: amounts.length,
      partialDays: av.filter(isPartial).length,
      average: amounts.length ? amounts.reduce((a, b) => a + b, 0) / amounts.length : null,
      min: amounts.length ? Math.min(...amounts) : null,
      max: amounts.length ? Math.max(...amounts) : null,
      total,
      reported: ts.reduce((a, t) => a + t.reported, 0),
      estimated: ts.reduce((a, t) => a + t.estimated, 0),
      food: ts.reduce((a, t) => a + t.food, 0),
      supplement: ts.reduce((a, t) => a + t.supplement, 0),
      supplementDays: ts.filter((t) => t.supplement > 0).length,
      relevant: ts.reduce((a, t) => a + t.relevant, 0),
      withData: ts.reduce((a, t) => a + t.withData, 0),
      missing: ts.reduce((a, t) => a + t.missing, 0),
      otherForm: ts.reduce((a, t) => a + t.otherForm, 0),
      incomplete: ts.reduce((a, t) => a + t.incomplete, 0),
    }
  }
  return { from, to, days, loggedDays: logged.length, averagedDays: averaged.length, todayLeftOut: averaged.length < logged.length, todayOnly, stats }
}

/** Overall entry coverage across the given nutrients (0–1), or null. */
export function overallCoverage(stats: Pick<PeriodStat, 'relevant' | 'withData'>[]): number | null {
  const rel = stats.reduce((a, s) => a + s.relevant, 0)
  return rel === 0 ? null : stats.reduce((a, s) => a + s.withData, 0) / rel
}

/** Calendar week (Sunday–Saturday) containing `date`. */
export function weekOf(date: string): { from: string; to: string } {
  const [y, m, d] = date.split('-').map(Number)
  const dow = new Date(y, m - 1, d).getDay()
  const from = shiftLocalDate(date, -dow)
  return { from, to: shiftLocalDate(from, 6) }
}

/** Calendar month containing `date`. */
export function monthOf(date: string): { from: string; to: string } {
  const [y, m] = date.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  const mm = String(m).padStart(2, '0')
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` }
}

/** The range of `days` local days ending on `end` (inclusive). */
export function rangeEnding(end: string, days: number): { from: string; to: string } {
  return { from: shiftLocalDate(end, -(Math.max(1, Math.round(days)) - 1)), to: end }
}

/** The equally long range immediately before [from, to] (for comparisons). */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const len = datesBetween(from, to).length
  return { from: shiftLocalDate(from, -len), to: shiftLocalDate(from, -1) }
}

/**
 * Compare a nutrient's average between two periods. Averages are over days
 * with data only; the change is null unless both periods have data (a gap is
 * never compared with zero). Describes records, not intake.
 */
export function compareStat(current: PeriodStat, previous: PeriodStat): { current: number | null; previous: number | null; change: number | null } {
  const change = current.average !== null && previous.average !== null && previous.average > 0 ? (current.average - previous.average) / previous.average : null
  return { current: current.average, previous: previous.average, change }
}

