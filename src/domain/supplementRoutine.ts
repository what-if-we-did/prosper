/**
 * Supplement routines (Assignment 11C). A routine only *offers* a pre-filled
 * entry on the days it applies; nothing is logged until the user confirms.
 * No reminders, streaks or adherence scores.
 */
import type { JournalEntry } from './journal'

export interface SupplementRoutine {
  id: string
  /** Saved supplement product (products table key). */
  productKey: string
  /** Product name when the routine was saved (shown if the product is removed). */
  name: string
  /** Usual amount, in the product's printed serving unit. */
  amount: number
  /** Optional usual time, HH:MM (display and default log time only). */
  time?: string
  /** Weekdays it applies (0 = Sunday). Absent: every day. */
  weekdays?: number[]
  /** Paused routines are kept but not offered. */
  active: boolean
  createdAt: string
  updatedAt: string
}

/** The user skipped a routine on a day. Deleted again by "Undo skip". */
export interface RoutineSkip {
  key: string
  routineId: string
  date: string
  at: string
}

export const skipKey = (routineId: string, date: string) => `${routineId}|${date}`

/**
 * Journal id used when a routine is confirmed for a day. Deterministic, so a
 * double tap (or a confirm on two screens) can never log it twice. A further
 * serving is logged on purpose with a normal id ("Log another").
 */
export const routineEntryId = (routineId: string, date: string) => `routine-${routineId}-${date}`

function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).getDay()
}

export const routineAppliesOn = (r: Pick<SupplementRoutine, 'active' | 'weekdays'>, date: string): boolean =>
  r.active && (!r.weekdays?.length || r.weekdays.includes(weekday(date)))

export type RoutineState = { routine: SupplementRoutine; status: 'pending' | 'skipped' } | { routine: SupplementRoutine; status: 'logged'; entries: JournalEntry[] }

/** Today's routines with their state, by usual time (untimed last). */
export function routineStates(routines: readonly SupplementRoutine[], dayEntries: readonly JournalEntry[], skips: readonly RoutineSkip[], date: string): RoutineState[] {
  const skipped = new Set(skips.filter((s) => s.date === date).map((s) => s.routineId))
  return routines
    .filter((r) => routineAppliesOn(r, date))
    .sort((a, b) => (a.time ?? '99') .localeCompare(b.time ?? '99') || a.name.localeCompare(b.name))
    .map((routine): RoutineState => {
      const entries = dayEntries.filter((e) => e.localDate === date && e.supplement?.routineId === routine.id)
      if (entries.length) return { routine, status: 'logged', entries }
      return { routine, status: skipped.has(routine.id) ? 'skipped' : 'pending' }
    })
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function weekdaysText(days?: number[]): string {
  if (!days?.length || days.length === 7) return 'Every day'
  return [...days].sort().map((d) => WD[d]).join(', ')
}

const isTime = (v: unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

export function routineProblem(v: unknown): string | null {
  if (typeof v !== 'object' || v === null) return 'invalid routine'
  const o = v as Record<string, unknown>
  if (typeof o.id !== 'string' || !o.id || typeof o.productKey !== 'string' || !o.productKey) return 'missing id or product'
  if (typeof o.name !== 'string' || o.name.length > 200) return 'invalid name'
  if (typeof o.amount !== 'number' || !(o.amount > 0) || o.amount > 1000) return 'invalid amount'
  if (o.time !== undefined && !isTime(o.time)) return 'invalid time'
  if (o.weekdays !== undefined && !(Array.isArray(o.weekdays) && o.weekdays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6))) return 'invalid weekdays'
  if (typeof o.active !== 'boolean') return 'invalid state'
  return null
}
