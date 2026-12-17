/**
 * Activity context for the coach (1H), computed from the 1G schedule at the
 * moment of viewing, so moved, cancelled or rescheduled sessions are always
 * reflected. Reuses 1G guidance and windows; nothing is stored.
 */
import { evaluateGuidance, sessionContext, type GuidanceResult } from '../athletic/guidance'
import { addDays, isTrainingSession, localTime, upcoming, type Occurrence } from '../athletic/schedule'
import { plannedTime, windowIntake, type Association, type PlannedItem, type WindowIntake } from '../athletic/timeline'
import { WINDOWS } from '../athletic/guidance'
import type { JournalEntry } from '../journal'
import type { Profile } from '../profile'

const HOUR = 3_600_000

export interface SessionFocus {
  occurrence: Occurrence
  phase: 'before' | 'after'
  guidance: GuidanceResult
  intake: WindowIntake
  /** Planned items in this window: plans, never consumption. */
  planned: { item: PlannedItem; at: number }[]
}

export interface CompetitionFocus {
  date: string
  events: Occurrence[]
  next?: Occurrence
  /** Minutes between the end of one event and the start of the next. */
  gaps: { after: Occurrence; before: Occurrence; minutes: number }[]
  planned: { item: PlannedItem; at: number | undefined }[]
  guidance: GuidanceResult
  phase: 'before' | 'after'
}

export interface ActivityContext {
  inProgress?: Occurrence
  before?: SessionFocus
  after?: SessionFocus
  competition?: CompetitionFocus
}

const isEvent = (o: Occurrence) => Boolean(o.competitionId) || o.type === 'competition' || o.type === 'tournament'

export function activityContext(
  profile: Profile | null | undefined,
  occurrences: readonly Occurrence[],
  entries: readonly JournalEntry[],
  associations: ReadonlyMap<string, Association[]>,
  planned: readonly PlannedItem[],
  now: number,
  today: string,
): ActivityContext {
  const ctx: ActivityContext = {}
  const training = occurrences.filter(isTrainingSession)
  ctx.inProgress = training.find((o) => o.start <= now && now < o.end)
  const plannedIn = (from: number, to: number) =>
    planned.map((item) => ({ item, at: plannedTime(item, occurrences) })).filter((p): p is { item: PlannedItem; at: number } => p.at !== undefined && p.at >= from && p.at < to)

  const next = upcoming(occurrences, now)
  if (next && next.start > now && next.start - now <= WINDOWS.beforeHours * HOUR) {
    ctx.before = {
      occurrence: next,
      phase: 'before',
      guidance: evaluateGuidance(profile, sessionContext(next, occurrences), 'before'),
      intake: windowIntake(next, 'before', entries, associations),
      planned: plannedIn(next.start - WINDOWS.beforeHours * HOUR, next.start),
    }
  }
  const recent = [...training].reverse().find((o) => o.end <= now && now - o.end < WINDOWS.afterHours * HOUR)
  if (recent) {
    ctx.after = {
      occurrence: recent,
      phase: 'after',
      guidance: evaluateGuidance(profile, sessionContext(recent, occurrences), 'after'),
      intake: windowIntake(recent, 'after', entries, associations),
      planned: plannedIn(recent.end, recent.end + WINDOWS.afterHours * HOUR),
    }
  }

  const dayStart = localTime(today, '00:00')
  const dayEnd = localTime(addDays(today, 1), '00:00')
  const events = training.filter((o) => isEvent(o) && o.start >= dayStart && o.start < dayEnd).sort((a, b) => a.start - b.start)
  // Competition mode while events remain today, or within the recovery window after the last.
  if (events.length && events[events.length - 1].end + WINDOWS.afterHours * HOUR > now) {
    const nextEvent = events.find((o) => o.end > now)
    const gaps = events.slice(1).map((o, i) => ({ after: events[i], before: o, minutes: Math.round((o.start - events[i].end) / 60_000) }))
    const focus = nextEvent ?? events[events.length - 1]
    const phase = nextEvent ? 'before' : 'after'
    const ids = new Set(events.map((e) => e.competitionId).filter(Boolean))
    ctx.competition = {
      date: today,
      events,
      ...(nextEvent ? { next: nextEvent } : {}),
      gaps,
      planned: planned
        .filter((p) => p.date === today && (!p.competitionId || ids.has(p.competitionId) || events.some((e) => e.key === p.anchor?.occurrenceKey)))
        .map((item) => ({ item, at: plannedTime(item, occurrences) }))
        .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)),
      guidance: evaluateGuidance(profile, sessionContext(focus, occurrences), phase),
      phase,
    }
  }
  return ctx
}
