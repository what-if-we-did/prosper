/**
 * Insights tab helpers (overhaul 06). Pure, descriptive selections over the
 * existing coach result, journal and schedule: nothing here adds a rule, a
 * value or a threshold. Recorded is not eaten, and planned is not recorded.
 */
import { addDays, isTrainingSession, type Occurrence } from '../athletic/schedule'
import { plannedTime, type PlannedItem } from '../athletic/timeline'
import type { JournalEntry } from '../journal'
import { entryValue } from '../nutritionAnalysis'
import type { CoachResult, Suggestion } from './coach'

/** The coach's own ordering: suggestions meant for browsing (not patterns or insights-only). */
export function ideasOf(r: CoachResult): Suggestion[] {
  return r.suggestions.filter((s) => !s.insightsOnly && s.kind !== 'pattern')
}

/**
 * Today's focus and up to three tiles, straight from the coach's ordering.
 * Nothing is padded: with no applicable suggestion there is no focus.
 */
export function todayFocus(r: CoachResult): { focus?: Suggestion; tiles: Suggestion[] } {
  const ideas = ideasOf(r)
  return { focus: ideas[0], tiles: ideas.slice(0, 3) }
}

/** Ideas for food cards: the first unscreened-out food of each suggestion, without repeats. */
export function foodHighlights(list: readonly Suggestion[], max = 3): { suggestion: Suggestion; food: Suggestion['foods'][number] }[] {
  const seen = new Set<string>()
  const out: { suggestion: Suggestion; food: Suggestion['foods'][number] }[] = []
  for (const s of list) {
    const f = s.foods.find((x) => !seen.has(x.food.key))
    if (!f) continue
    seen.add(f.food.key)
    out.push({ suggestion: s, food: f })
    if (out.length >= max) break
  }
  return out
}

export interface RecordDay {
  date: string
  /** Food or drink entries recorded. */
  entries: number
  /** A drink with a known fluid amount was recorded. */
  drink: boolean
  /** Training sessions in the schedule (not cancelled). */
  sessions: number
}

const isWater = (e: JournalEntry) => e.food.name === 'Water' && e.food.identification.method === 'manual'

/** Day-by-day recording summary for [from, to]: what was recorded, never what was eaten. */
export function recordCalendar(entries: readonly JournalEntry[], occurrences: readonly Occurrence[], from: string, to: string): RecordDay[] {
  const out: RecordDay[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, entries: 0, drink: false, sessions: 0 })
  const at = new Map(out.map((r) => [r.date, r]))
  for (const e of entries) {
    const r = at.get(e.localDate)
    if (!r) continue
    if (!isWater(e) && e.kind !== 'supplement') r.entries++
    if (entryValue(e, 'fluids').status === 'known') r.drink = true
  }
  for (const o of occurrences) {
    const r = at.get(o.date)
    if (r && isTrainingSession(o)) r.sessions++
  }
  return out
}

/** Recording coverage over a calendar: days with any food recorded out of the days shown. */
export function coverageOf(days: readonly RecordDay[]): { recorded: number; total: number } {
  return { recorded: days.filter((d) => d.entries > 0).length, total: days.length }
}

export interface UpcomingSession {
  occurrence: Occurrence
  /** Planned items for this session (anchored to it): plans, never consumption. */
  planned: { item: PlannedItem; at: number | undefined }[]
}

/** Actual scheduled sessions starting from now until `until` (ms), with their planned items. */
export function upcomingSessions(occurrences: readonly Occurrence[], planned: readonly PlannedItem[], now: number, until: number): UpcomingSession[] {
  return occurrences
    .filter((o) => o.status !== 'cancelled' && o.type !== 'rest' && o.end > now && o.start < until)
    .sort((a, b) => a.start - b.start)
    .map((o) => ({
      occurrence: o,
      planned: planned
        .filter((p) => p.anchor?.occurrenceKey === o.key)
        .map((item) => ({ item, at: plannedTime(item, occurrences) }))
        .sort((a, b) => (a.at ?? 0) - (b.at ?? 0)),
    }))
}

/** Planned items not tied to a session, from today on (still plans, not entries). */
export function loosePlanned(planned: readonly PlannedItem[], occurrences: readonly Occurrence[], today: string): { item: PlannedItem; at: number | undefined }[] {
  const keys = new Set(occurrences.map((o) => o.key))
  return planned
    .filter((p) => p.date >= today && !(p.anchor && keys.has(p.anchor.occurrenceKey)))
    .map((item) => ({ item, at: plannedTime(item, occurrences) }))
    .sort((a, b) => a.item.date.localeCompare(b.item.date) || (a.at ?? 0) - (b.at ?? 0))
}
