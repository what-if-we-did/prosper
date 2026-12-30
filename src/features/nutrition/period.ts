/** Hooks and helpers shared by the Nutrition screens (no components). */
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSearchParams } from 'react-router'
import { listEntriesBetween } from '../../data/journalRepository'
import { formatVolume, type MeasurementSystem } from '../../domain/measurement'
import { NO_REFERENCE, referenceProfile, type NutrientReference, type ReferenceResult } from '../../domain/dri/references'
import { analyzePeriod, isPartial, monthOf, weekOf, type PeriodNutrition, type TrackedKey } from '../../domain/nutritionAnalysis'
import { NUTRIENTS } from '../../domain/nutrients'
import type { Profile, WellnessGoal } from '../../domain/profile'
import { formatDay, shiftLocalDate, toLocalDate } from '../../lib/dates'

export const basics: TrackedKey[] = ['energy', 'protein', 'carbohydrate', 'fat', 'fiber', 'fluids']

export type View = 'day' | 'week' | 'month'
export const isDate = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/** Period, view and date from the address (?view=&date=), clamped to today. */
export function usePeriodParams() {
  const today = toLocalDate()
  const [params, setParams] = useSearchParams()
  const v = params.get('view')
  const view: View = v === 'week' || v === 'month' ? v : 'day'
  const requested = params.get('date')
  const date = isDate(requested) && requested <= today ? requested : today
  const range = view === 'day' ? { from: date, to: date } : view === 'week' ? weekOf(date) : monthOf(date)
  const set = (next: { view?: View; date?: string }) => {
    const nv = next.view ?? view
    const nd = next.date ?? date
    const p: Record<string, string> = {}
    if (nv !== 'day') p.view = nv
    if (nd !== today) p.date = nd
    setParams(p, { replace: true })
  }
  const step = (dir: 1 | -1) => {
    if (view === 'day') return set({ date: shiftLocalDate(date, dir) })
    if (view === 'week') return set({ date: shiftLocalDate(range.from, dir * 7) })
    const [y, m] = date.split('-').map(Number)
    const first = new Date(y, m - 1 + dir, 1)
    return set({ date: toLocalDate(first) })
  }
  return { today, view, date, range, set, step, canNext: range.to < today, query: params.toString() }
}

/** Aggregated nutrition for a range, live from the journal (nothing stored). */
export function usePeriod(from: string, to: string): PeriodNutrition | undefined {
  const entries = useLiveQuery(() => listEntriesBetween(from, to), [from, to])
  return entries ? analyzePeriod(from, to, entries, toLocalDate()) : undefined
}

export function useEntries(from: string, to: string) {
  return useLiveQuery(() => listEntriesBetween(from, to), [from, to])
}

export function rangeLabel(view: View, from: string, to: string): string {
  if (view === 'day') return formatDay(from)
  const d = (s: string, o: Intl.DateTimeFormatOptions) => {
    const [y, m, dd] = s.split('-').map(Number)
    return new Date(y, m - 1, dd).toLocaleDateString(undefined, o)
  }
  if (view === 'month') return d(from, { month: 'long', year: 'numeric' })
  return `${d(from, { month: 'short', day: 'numeric' })} – ${d(to, { month: 'short', day: 'numeric', year: 'numeric' })}`
}

const trim = (n: number) => (n >= 100 ? Math.round(n).toLocaleString() : n >= 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n * 100) / 100))

/** "12 mg", "1.5 µg", "16 fl oz" — fluids follow the measurement system; nutrients keep their units. */
export function fmt(key: TrackedKey, amount: number, system: MeasurementSystem): string {
  if (key === 'fluids') return formatVolume(amount, system).text
  return `${trim(amount)} ${NUTRIENTS[key].unit}`
}

/** Everyday wording; the formal type (RDA, AI) stays in the tooltip and the reference details. */
export const plainType = (ref: NutrientReference) => (ref.approximate ? 'drinks guide' : ref.type === 'RDA' || ref.type === 'AI' ? 'daily amount' : ref.type)

export function percentText(amount: number | null, partial: boolean, ref: NutrientReference): string {
  if (amount === null) return ''
  return `${partial ? '≥ ' : ''}${Math.round((amount / ref.value) * 100)}% of ${plainType(ref)}`
}

/** Presentation-only ordering: nutrients of interest, then those linked to the chosen goals. Nothing is hidden. */
const GOAL_FOCUS: Partial<Record<WellnessGoal, TrackedKey[]>> = {
  hydration: ['fluids'],
  strength: ['protein', 'carbohydrate', 'calcium', 'vitaminD', 'iron'],
  performance: ['carbohydrate', 'protein', 'fluids', 'iron', 'calcium', 'vitaminD'],
  energy: ['carbohydrate', 'iron', 'vitaminB12'],
  balanced: ['fiber', 'calcium', 'potassium', 'vitaminD'],
  wellness: ['fiber', 'calcium', 'potassium', 'vitaminD'],
}

export function focusKeys(p: Profile | null | undefined): TrackedKey[] {
  const out: TrackedKey[] = []
  const add = (k: TrackedKey) => !out.includes(k) && out.push(k)
  for (const k of p?.nutrientsOfInterest ?? []) add(k)
  for (const g of p?.goals ?? []) for (const k of GOAL_FOCUS[g] ?? []) add(k)
  if (out.length === 0 && referenceProfile(p).status === 'ok' && p?.ageYears !== undefined && p.ageYears < 19) ['protein', 'calcium', 'vitaminD', 'iron'].forEach((k) => add(k as TrackedKey))
  return out.slice(0, 8)
}

export function noReferenceReason(k: TrackedKey, r: ReferenceResult): string {
  if (r.status === 'suppressed') return r.message
  if (r.status === 'none') return NO_REFERENCE[k] ?? 'No Dietary Reference Intake applies.'
  return ''
}

export interface ChartPoint {
  date: string
  amount: number | null
  logged: boolean
  partial: boolean
  /** The unfinished day. */
  today?: true
}

export function chartPoints(period: PeriodNutrition, k: TrackedKey, today: string): ChartPoint[] {
  return period.days
    .filter((d) => d.date <= today)
    .map((d) => {
      const t = d.tallies[k]
      return { date: d.date, amount: t.amount, logged: d.entryCount > 0, partial: t.amount !== null && t.withData < t.relevant, ...(d.date === today ? { today: true as const } : {}) }
    })
}


/**
 * The value shown for a nutrient: the day's recorded total, or for a week or
 * month the average over days with data (never over unlogged days). `partial`
 * marks totals that leave out entries without the value.
 */
export function valueFor(period: PeriodNutrition, k: TrackedKey, isDay: boolean) {
  const stat = period.stats[k]
  const t = isDay ? period.days[0].tallies[k] : null
  const amount = isDay ? t!.amount : stat.average
  const partial = isDay ? isPartial(t!) : stat.partialDays > 0
  const shown = { key: k, amount, withData: isDay ? t!.withData : stat.withData, relevant: isDay ? t!.relevant : stat.relevant, estimated: isDay ? t!.estimated : stat.estimated }
  return { amount, partial, shown, stat, tally: t }
}
