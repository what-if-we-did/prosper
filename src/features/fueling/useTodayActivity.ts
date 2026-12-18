import { useSettings } from '../../data/useSettings'
import { athleticEnabled, evaluateGuidance, sessionContext } from '../../domain/athletic/guidance'
import { addDays, isTrainingSession, localTime, upcoming } from '../../domain/athletic/schedule'
import { windowIntake } from '../../domain/athletic/timeline'
import { toLocalDate } from '../../lib/dates'
import { useFueling, useNow } from './useFueling'

/**
 * Today's sessions from the existing schedule (no new logic). `null` when
 * exercise nutrition context is off or still loading. A rest day is only
 * reported when the schedule says so explicitly; otherwise "nothing scheduled".
 */
export function useTodayActivity() {
  const { profile } = useSettings()
  const today = toLocalDate()
  const data = useFueling(today, addDays(today, 1))
  const now = useNow()
  if (!athleticEnabled(profile) || !data) return null
  const start = localTime(today, '00:00')
  const end = localTime(addDays(today, 1), '00:00')
  const inDay = data.occurrences.filter((o) => o.start >= start && o.start < end)
  const sessions = inDay.filter((o) => o.type !== 'rest')
  const restDay = sessions.length === 0 && inDay.some((o) => o.type === 'rest')
  const next = upcoming(data.occurrences, now)
  // Most recent session that ended in the last 2 hours: recovery context.
  const recent = [...data.occurrences].reverse().find((o) => isTrainingSession(o) && o.end <= now && now - o.end < 2 * 3_600_000)
  const focus = recent ?? next
  const phase = !focus ? null : focus === recent ? 'after' : focus.start > now ? 'before' : 'during'
  const tip = focus && phase ? evaluateGuidance(profile, sessionContext(focus, data.occurrences), phase).items[0] : undefined
  const intake = recent ? windowIntake(recent, 'after', data.entries, data.associations) : undefined
  return { today, now, sessions, restDay, next, recent, tip, intake }
}

