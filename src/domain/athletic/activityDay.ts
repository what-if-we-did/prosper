/**
 * Activity tab helpers (overhaul 07): what the schedule says about a day,
 * week or month. Descriptive only — no expenditure, sweat, readiness or
 * recovery is inferred, and a rest day is reported only when the schedule
 * explicitly contains one.
 */
import { addDays, isTrainingSession, localTime, type Occurrence, type OccurrenceStatus, type SessionType } from './schedule'

export type DayKind = 'competition' | 'training' | 'rest' | 'none'

export interface DayActivity {
  date: string
  /** Every occurrence starting on this local date (any status), in start order. */
  all: Occurrence[]
  /** Not cancelled and not a rest day. */
  active: Occurrence[]
  cancelled: Occurrence[]
  kind: DayKind
}

const isEvent = (o: Occurrence) => Boolean(o.competitionId) || o.type === 'competition' || o.type === 'tournament'

export function dayActivity(occurrences: readonly Occurrence[], date: string): DayActivity {
  const from = localTime(date, '00:00')
  const to = localTime(addDays(date, 1), '00:00')
  const all = occurrences.filter((o) => o.start >= from && o.start < to).sort((a, b) => a.start - b.start)
  const active = all.filter((o) => o.status !== 'cancelled' && o.type !== 'rest')
  const cancelled = all.filter((o) => o.status === 'cancelled')
  const kind: DayKind = active.some(isEvent)
    ? 'competition'
    : active.some(isTrainingSession) || active.length
      ? 'training'
      : all.some((o) => o.type === 'rest' && o.status !== 'cancelled')
        ? 'rest'
        : 'none'
  return { date, all, active, cancelled, kind }
}

/** The seven local dates of the week (Sunday first) containing `date`. */
export function weekOf(date: string): string[] {
  const [y, m, d] = date.split('-').map(Number)
  const start = addDays(date, -new Date(y, m - 1, d).getDay())
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

/** Every date of a month ('YYYY-MM'). */
export function monthDates(month: string): string[] {
  const [y, m] = month.split('-').map(Number)
  const days = new Date(y, m, 0).getDate()
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export interface OccurrenceFilter {
  sport?: string
  type?: SessionType | 'all'
  status?: OccurrenceStatus | 'all'
}

export function filterOccurrences(list: readonly Occurrence[], f: OccurrenceFilter): Occurrence[] {
  return list.filter((o) => (!f.sport || o.sport === f.sport) && (!f.type || f.type === 'all' || o.type === f.type) && (!f.status || f.status === 'all' || o.status === f.status))
}
