/**
 * Competition landing and day helpers (overhaul 08). Presentation only: no
 * guidance, targets or performance logic lives here.
 */
import { addDays, isDate, isTrainingSession, localTime, type Competition, type Occurrence } from './schedule'
import { plannedTime, type PlannedItem } from './timeline'

export type CompetitionPhase = 'upcoming' | 'current' | 'past'

export function competitionPhase(c: Pick<Competition, 'startDate' | 'endDate'>, today: string): CompetitionPhase {
  if (c.endDate < today) return 'past'
  if (c.startDate > today) return 'upcoming'
  return 'current'
}

/** Current and upcoming soonest first; past most recent first. */
export function groupCompetitions<T extends Pick<Competition, 'startDate' | 'endDate'>>(list: readonly T[], today: string): Record<CompetitionPhase, T[]> {
  const out: Record<CompetitionPhase, T[]> = { current: [], upcoming: [], past: [] }
  for (const c of list) out[competitionPhase(c, today)].push(c)
  out.current.sort((a, b) => a.startDate.localeCompare(b.startDate))
  out.upcoming.sort((a, b) => a.startDate.localeCompare(b.startDate))
  out.past.sort((a, b) => b.endDate.localeCompare(a.endDate) || b.startDate.localeCompare(a.startDate))
  return out
}

/**
 * Every day of a competition, as the editor allows it (any inclusive range).
 * There is no display cap: every saved day stays reachable.
 */
export function competitionDays(c: Pick<Competition, 'startDate' | 'endDate'>): string[] {
  if (!isDate(c.startDate) || !isDate(c.endDate) || c.endDate < c.startDate) return isDate(c.startDate) ? [c.startDate] : []
  const days: string[] = []
  for (let d = c.startDate; d <= c.endDate; d = addDays(d, 1)) days.push(d)
  return days
}

/** The day to show: the requested one if inside the competition, else today if inside, else the first day. */
export function competitionDay(c: Pick<Competition, 'startDate' | 'endDate'>, requested: string | null | undefined, today: string): string {
  const inside = (d: string) => d >= c.startDate && d <= c.endDate
  if (requested && isDate(requested) && inside(requested)) return requested
  if (inside(today)) return today
  return c.startDate
}

/** Events of a competition that touch the local day, in start order. */
export function eventsOnDay(occurrences: readonly Occurrence[], competitionId: string, day: string): Occurrence[] {
  const from = localTime(day, '00:00')
  const to = localTime(addDays(day, 1), '00:00')
  return occurrences.filter((o) => o.competitionId === competitionId && o.start < to && Math.max(o.end, o.start + 1) > from).sort((a, b) => a.start - b.start)
}

export interface EventInterval {
  /** The earlier and later scheduled (not cancelled) events. */
  after: Occurrence
  before: Occurrence
  /** Minutes from the end of one to the start of the next; negative = overlap. */
  minutes: number
  /** True when either time is an estimate. */
  estimated: boolean
}

/** Time between consecutive active events (cancelled ones are skipped). */
export function eventIntervals(events: readonly Occurrence[]): EventInterval[] {
  const active = events.filter(isTrainingSession).sort((a, b) => a.start - b.start)
  const out: EventInterval[] = []
  for (let i = 1; i < active.length; i++) {
    const prev = active[i - 1]
    const next = active[i]
    out.push({ after: prev, before: next, minutes: Math.round((next.start - prev.end) / 60_000), estimated: Boolean(prev.timeUncertain || next.timeUncertain) })
  }
  return out
}

/**
 * Planned items that belong to this competition day: the competition's own
 * plans and any plan anchored to one of its events, placed by their resolved
 * time (untimed ones by their date). Plans are never consumption.
 */
export function plannedForDay(planned: readonly PlannedItem[], occurrences: readonly Occurrence[], competitionId: string, day: string): PlannedItem[] {
  const keys = new Set(occurrences.filter((o) => o.competitionId === competitionId).map((o) => o.key))
  const from = localTime(day, '00:00')
  const to = localTime(addDays(day, 1), '00:00')
  return planned.filter((p) => {
    if (p.competitionId !== competitionId && !(p.anchor && keys.has(p.anchor.occurrenceKey))) return false
    const at = plannedTime(p, occurrences)
    return at === undefined ? p.date === day : at >= from && at < to
  })
}
