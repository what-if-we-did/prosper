/**
 * Activity schedule (1G). Pure and framework-free.
 *
 * A plan is one stored record: a one-time session, or a weekly rule
 * (weekdays + optional end date). Occurrences are computed for the range a
 * screen needs and are never stored, so a weekly practice is one record no
 * matter how long it runs. Per-occurrence changes (done, cancelled, moved,
 * actual duration) are stored as overrides keyed by plan id + the original
 * date, so the key of an occurrence never changes when it is rescheduled and
 * journal associations survive edits.
 *
 * Times are local wall-clock times (date + HH:MM), like a paper schedule.
 */

export type SessionType = 'practice' | 'conditioning' | 'strength' | 'competition' | 'tournament' | 'recovery' | 'rest'
export type Intensity = 'light' | 'moderate' | 'hard'
export type OccurrenceStatus = 'scheduled' | 'completed' | 'cancelled'

export const SESSION_TYPE_LABELS: Record<SessionType, string> = {
  practice: 'Practice',
  conditioning: 'Conditioning',
  strength: 'Strength training',
  competition: 'Competition',
  tournament: 'Tournament event',
  recovery: 'Recovery session',
  rest: 'Rest day',
}

export const INTENSITY_LABELS: Record<Intensity, string> = { light: 'Light', moderate: 'Moderate', hard: 'Hard' }

/** Session types that are not exercise sessions for fueling purposes. */
export const NON_TRAINING: ReadonlySet<SessionType> = new Set(['rest', 'recovery'])

export interface WeeklyRule {
  /** 0 = Sunday … 6 = Saturday. */
  weekdays: number[]
  /** Last date (inclusive), YYYY-MM-DD; open-ended when absent. */
  until?: string
}

export interface ActivityPlan {
  id: string
  /** Sport or activity, e.g. "Wrestling", "Running". */
  sport: string
  type: SessionType
  /** First (or only) date, YYYY-MM-DD. */
  date: string
  /** Local start time HH:MM. */
  time: string
  /** Expected duration in minutes (0 for a rest day). */
  durationMin: number
  /** The start time is an estimate (tournament bouts, heats). */
  timeUncertain?: boolean
  intensity?: Intensity
  /** User-reported hot or humid conditions. */
  heat?: boolean
  notes?: string
  recurrence?: WeeklyRule
  /** Event of a competition (tournament, meet). */
  competitionId?: string
  createdAt: string
  updatedAt: string
}

/** A change to one occurrence. `date` is the occurrence's original date. */
export interface OccurrenceOverride {
  /** `${planId}|${date}` */
  key: string
  planId: string
  date: string
  status?: OccurrenceStatus
  /** Rescheduled start. */
  newDate?: string
  newTime?: string
  timeUncertain?: boolean
  durationMin?: number
  actualDurationMin?: number
  intensity?: Intensity
  heat?: boolean
  notes?: string
  updatedAt: string
}

export interface Competition {
  id: string
  name: string
  sport: string
  startDate: string
  /** Inclusive; equals startDate for one-day events. */
  endDate: string
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface Occurrence {
  key: string
  planId: string
  originalDate: string
  sport: string
  type: SessionType
  /** Start and end as epoch milliseconds (local wall time resolved on this device). */
  start: number
  end: number
  /** Local date and time of the (possibly rescheduled) start. */
  date: string
  time: string
  plannedDurationMin: number
  actualDurationMin?: number
  /** Duration used for guidance: actual when recorded, else planned. */
  durationMin: number
  status: OccurrenceStatus
  timeUncertain: boolean
  intensity?: Intensity
  heat: boolean
  notes?: string
  recurring: boolean
  rescheduled: boolean
  competitionId?: string
}

export const occurrenceKey = (planId: string, date: string) => `${planId}|${date}`

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
export const isDate = (v: unknown): v is string => typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(parseDate(v))
export const isTime = (v: unknown): v is string => typeof v === 'string' && TIME_RE.test(v)

function parseDate(d: string): number {
  const [y, m, day] = d.split('-').map(Number)
  const t = new Date(y, m - 1, day)
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === day ? t.getTime() : NaN
}

/** Epoch ms of a local date + HH:MM. */
export function localTime(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(y, m - 1, d, hh, mm).getTime()
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(y, m - 1, d + days)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

const weekday = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).getDay()
}

/** Original dates a plan occurs on within [from, to] (inclusive). */
export function planDates(plan: ActivityPlan, from: string, to: string): string[] {
  if (!plan.recurrence) return plan.date >= from && plan.date <= to ? [plan.date] : []
  const days = new Set(plan.recurrence.weekdays)
  if (days.size === 0) return plan.date >= from && plan.date <= to ? [plan.date] : []
  const out: string[] = []
  const first = plan.date > from ? plan.date : from
  const last = plan.recurrence.until && plan.recurrence.until < to ? plan.recurrence.until : to
  // Bounded by the requested range: nothing beyond it is generated.
  for (let d = first; d <= last; d = addDays(d, 1)) if (days.has(weekday(d))) out.push(d)
  return out
}

/** How far a rescheduled occurrence may move and still be found from its original date. */
export const MAX_RESCHEDULE_DAYS = 14

/**
 * Occurrences overlapping the local days [from, to]. Sessions that cross
 * midnight appear on both days. Rescheduled occurrences appear where they
 * were moved to (up to MAX_RESCHEDULE_DAYS away from the original date).
 */
export function expandOccurrences(plans: readonly ActivityPlan[], overrides: readonly OccurrenceOverride[], from: string, to: string): Occurrence[] {
  const byKey = new Map(overrides.map((o) => [o.key, o]))
  const rangeStart = localTime(from, '00:00')
  const rangeEnd = localTime(addDays(to, 1), '00:00')
  const out: Occurrence[] = []
  const scanFrom = addDays(from, -MAX_RESCHEDULE_DAYS)
  const scanTo = addDays(to, MAX_RESCHEDULE_DAYS)
  for (const plan of plans) {
    for (const date of planDates(plan, scanFrom, scanTo)) {
      const occ = buildOccurrence(plan, date, byKey.get(occurrenceKey(plan.id, date)))
      // Rest days have no length; show them on their day.
      const end = Math.max(occ.end, occ.start + 1)
      if (occ.start < rangeEnd && end > rangeStart) out.push(occ)
    }
  }
  return out.sort((a, b) => a.start - b.start || a.key.localeCompare(b.key))
}

export function buildOccurrence(plan: ActivityPlan, date: string, o?: OccurrenceOverride): Occurrence {
  const newDate = o?.newDate ?? date
  const time = o?.newTime ?? plan.time
  const planned = o?.durationMin ?? plan.durationMin
  const actual = o?.status === 'completed' ? o.actualDurationMin : undefined
  const durationMin = actual ?? planned
  const start = localTime(newDate, time)
  return {
    key: occurrenceKey(plan.id, date),
    planId: plan.id,
    originalDate: date,
    sport: plan.sport,
    type: plan.type,
    start,
    end: start + durationMin * 60_000,
    date: newDate,
    time,
    plannedDurationMin: planned,
    ...(actual !== undefined ? { actualDurationMin: actual } : {}),
    durationMin,
    status: o?.status ?? 'scheduled',
    timeUncertain: o?.timeUncertain ?? plan.timeUncertain ?? false,
    intensity: o?.intensity ?? plan.intensity,
    heat: o?.heat ?? plan.heat ?? false,
    notes: o?.notes ?? plan.notes,
    recurring: Boolean(plan.recurrence),
    rescheduled: newDate !== date || time !== plan.time,
    competitionId: plan.competitionId,
  }
}

/** Active (not cancelled) exercise sessions — the ones fueling context is built around. */
export const isTrainingSession = (o: Occurrence) => o.status !== 'cancelled' && !NON_TRAINING.has(o.type) && o.durationMin > 0

/** Next session starting at or after `now` (scheduled, not cancelled), or the one in progress. */
export function upcoming(occurrences: readonly Occurrence[], now: number): Occurrence | undefined {
  return occurrences.find((o) => isTrainingSession(o) && o.status === 'scheduled' && o.end > now)
}

/** End a weekly rule the day before `date` (used when "this and later" changes). */
export function endRuleBefore(plan: ActivityPlan, date: string): ActivityPlan {
  return { ...plan, recurrence: plan.recurrence ? { ...plan.recurrence, until: addDays(date, -1) } : undefined }
}

export interface PlanErrors {
  sport?: string
  date?: string
  time?: string
  duration?: string
  recurrence?: string
}

export function validatePlan(p: Pick<ActivityPlan, 'sport' | 'date' | 'time' | 'durationMin' | 'type' | 'recurrence'>): PlanErrors {
  const e: PlanErrors = {}
  if (!p.sport.trim()) e.sport = 'Name the sport or activity.'
  if (!isDate(p.date)) e.date = 'Choose a date.'
  if (!isTime(p.time)) e.time = 'Choose a start time.'
  const min = p.type === 'rest' ? 0 : 1
  if (!Number.isInteger(p.durationMin) || p.durationMin < min || p.durationMin > 24 * 60) e.duration = 'Enter the expected minutes (up to 24 hours).'
  if (p.recurrence) {
    if (!p.recurrence.weekdays.length || p.recurrence.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) e.recurrence = 'Choose at least one day.'
    else if (p.recurrence.until !== undefined && (!isDate(p.recurrence.until) || p.recurrence.until < p.date)) e.recurrence = 'The end date must be after the first date.'
  }
  return e
}

/** Human duration, e.g. "1 h 30 min". */
export function formatDuration(min: number): string {
  if (min <= 0) return '—'
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`
}
