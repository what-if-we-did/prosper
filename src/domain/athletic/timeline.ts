/**
 * Fueling timeline (1G): journal entries, planned items and sessions in time
 * order, and which session each entry sits next to. Pure.
 *
 * - Association is by time (WINDOWS in guidance.json), with manual
 *   correction stored separately (EntryLink); journal entries themselves are
 *   never changed.
 * - An entry may sit in more than one context (after one session and before
 *   the next). Context sums are views of the same entries; the day total is
 *   always computed once over unique entries, so nothing is double counted.
 * - Planned items are plans, never consumption, and never enter any total.
 * - An empty window means nothing was recorded, not that nothing was eaten.
 */
import type { JournalEntry } from '../journal'
import { tally, type Tally } from '../nutritionAnalysis'
import { WINDOWS } from './guidance'
import { isTrainingSession, type Occurrence } from './schedule'

export type Relation = 'before' | 'during' | 'after'

export const RELATION_LABELS: Record<Relation, string> = { before: 'Before', during: 'During', after: 'After' }

/** Manual association of one journal entry. `occurrenceKey: null` = not linked to any session. */
export interface EntryLink {
  entryId: string
  occurrenceKey: string | null
  updatedAt: string
}

export interface Association {
  occurrenceKey: string
  relation: Relation
  manual: boolean
}

const HOUR = 3_600_000
export const NOTHING_RECORDED = 'No food recorded during this period.'

/** Where an instant falls relative to a session. */
export function relationTo(t: number, o: Pick<Occurrence, 'start' | 'end'>): Relation {
  if (t < o.start) return 'before'
  if (t >= o.end) return 'after'
  return 'during'
}

/** Sessions an entry is associated with. A manual link overrides the automatic rule. */
export function associate(entry: Pick<JournalEntry, 'id' | 'consumedAt'>, occurrences: readonly Occurrence[], link?: EntryLink): Association[] {
  const t = Date.parse(entry.consumedAt)
  if (link) {
    if (link.occurrenceKey === null) return []
    const o = occurrences.find((x) => x.key === link.occurrenceKey)
    // A link to a session outside the loaded range is kept in storage but not shown.
    return o ? [{ occurrenceKey: o.key, relation: relationTo(t, o), manual: true }] : []
  }
  const out: Association[] = []
  for (const o of occurrences) {
    if (!isTrainingSession(o)) continue
    if (t >= o.start && t < o.end) out.push({ occurrenceKey: o.key, relation: 'during', manual: false })
    else if (t < o.start && t >= o.start - WINDOWS.beforeHours * HOUR) out.push({ occurrenceKey: o.key, relation: 'before', manual: false })
    else if (t >= o.end && t < o.end + WINDOWS.afterHours * HOUR) out.push({ occurrenceKey: o.key, relation: 'after', manual: false })
  }
  return out
}

export interface WindowIntake {
  relation: Relation
  /** Window bounds (epoch ms). */
  from: number
  to: number
  entries: JournalEntry[]
  carbohydrate: Tally
  protein: Tally
  fluids: Tally
  /** True when no entry falls in the window — shown as NOTHING_RECORDED, never as zero intake. */
  nothingRecorded: boolean
}

export function windowBounds(o: Pick<Occurrence, 'start' | 'end'>, relation: Relation): { from: number; to: number } {
  if (relation === 'before') return { from: o.start - WINDOWS.beforeHours * HOUR, to: o.start }
  if (relation === 'during') return { from: o.start, to: o.end }
  return { from: o.end, to: o.end + WINDOWS.afterHours * HOUR }
}

/** Recorded intake in one window around one session. */
export function windowIntake(o: Occurrence, relation: Relation, entries: readonly JournalEntry[], associations: ReadonlyMap<string, Association[]>): WindowIntake {
  const inWindow = entries.filter((e) => (associations.get(e.id) ?? []).some((a) => a.occurrenceKey === o.key && a.relation === relation))
  return {
    relation,
    ...windowBounds(o, relation),
    entries: inWindow,
    carbohydrate: tally(inWindow, 'carbohydrate'),
    protein: tally(inWindow, 'protein'),
    fluids: tally(inWindow, 'fluids'),
    nothingRecorded: inWindow.length === 0,
  }
}

export function associationMap(entries: readonly JournalEntry[], occurrences: readonly Occurrence[], links: readonly EntryLink[]): Map<string, Association[]> {
  const byEntry = new Map(links.map((l) => [l.entryId, l]))
  return new Map(entries.map((e) => [e.id, associate(e, occurrences, byEntry.get(e.id))]))
}

// ---------- planned fueling ----------

export type PlannedKind = 'meal' | 'snack' | 'drink'
export const PLANNED_KIND_LABELS: Record<PlannedKind, string> = { meal: 'Meal', snack: 'Snack', drink: 'Drink' }

/**
 * A planned meal, snack or drink. Anchored to a session it moves when the
 * session moves (before its start / after its end); otherwise it has its own
 * date and optional time. Plans are never counted as consumption.
 */
export interface PlannedItem {
  id: string
  label: string
  kind: PlannedKind
  date: string
  time?: string
  anchor?: { occurrenceKey: string; relation: 'before' | 'after'; minutes: number }
  competitionId?: string
  notes?: string
  /** Where the plan came from, so logging it can start from the same food or meal. */
  source?: PlannedSource
  /** Set only when the user confirms logging it: the journal entry or meal created. */
  logged?: { entryId?: string; mealId?: string; at: string }
  createdAt: string
  updatedAt: string
}

export type PlannedSource = { kind: 'favorite' | 'template' | 'entry'; id: string }

/** Display status of a planned item: logged only when the user confirmed it and the record still exists. */
export type PlannedStatus = 'planned' | 'logged'

/** When a planned item falls, or undefined when its time is not known. */
export function plannedTime(p: PlannedItem, occurrences: readonly Occurrence[]): number | undefined {
  if (p.anchor) {
    const o = occurrences.find((x) => x.key === p.anchor!.occurrenceKey)
    if (o) return p.anchor.relation === 'before' ? o.start - p.anchor.minutes * 60_000 : o.end + p.anchor.minutes * 60_000
  }
  if (p.time) {
    const [y, m, d] = p.date.split('-').map(Number)
    const [hh, mm] = p.time.split(':').map(Number)
    return new Date(y, m - 1, d, hh, mm).getTime()
  }
  return undefined
}

// ---------- timeline ----------

export type TimelineItem =
  | { kind: 'session-start'; at: number; occurrence: Occurrence }
  | { kind: 'session-end'; at: number; occurrence: Occurrence }
  | { kind: 'entry'; at: number; entry: JournalEntry; associations: Association[] }
  | { kind: 'planned'; at: number; planned: PlannedItem }

/**
 * Chronological items for [from, to). Planned items without a time are
 * returned separately. Sessions crossing the range edge keep only the edge
 * inside it.
 */
export function buildTimeline(
  range: { from: number; to: number },
  entries: readonly JournalEntry[],
  occurrences: readonly Occurrence[],
  associations: ReadonlyMap<string, Association[]>,
  planned: readonly PlannedItem[] = [],
): { items: TimelineItem[]; untimed: PlannedItem[] } {
  const items: TimelineItem[] = []
  const inRange = (t: number) => t >= range.from && t < range.to
  for (const o of occurrences) {
    if (inRange(o.start)) items.push({ kind: 'session-start', at: o.start, occurrence: o })
    if (o.end > o.start && inRange(o.end)) items.push({ kind: 'session-end', at: o.end, occurrence: o })
  }
  for (const e of entries) {
    const at = Date.parse(e.consumedAt)
    if (inRange(at)) items.push({ kind: 'entry', at, entry: e, associations: associations.get(e.id) ?? [] })
  }
  const untimed: PlannedItem[] = []
  for (const p of planned) {
    const at = plannedTime(p, occurrences)
    if (at === undefined) untimed.push(p)
    else if (inRange(at)) items.push({ kind: 'planned', at, planned: p })
  }
  const order: Record<TimelineItem['kind'], number> = { 'session-end': 0, entry: 1, planned: 2, 'session-start': 3 }
  items.sort((a, b) => a.at - b.at || order[a.kind] - order[b.kind])
  return { items, untimed }
}

/** Unique entries across any number of windows (for totals that must not double count). */
export function uniqueEntries(lists: readonly (readonly JournalEntry[])[]): JournalEntry[] {
  const seen = new Map<string, JournalEntry>()
  for (const l of lists) for (const e of l) seen.set(e.id, e)
  return [...seen.values()]
}
