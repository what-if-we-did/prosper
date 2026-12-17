import { Link } from 'react-router'
import { useSettings } from '../../data/useSettings'
import { athleticEnabled, evaluateGuidance, sessionContext } from '../../domain/athletic/guidance'
import { addDays, isTrainingSession, localTime, upcoming } from '../../domain/athletic/schedule'
import { NOTHING_RECORDED, windowIntake } from '../../domain/athletic/timeline'
import { toLocalDate } from '../../lib/dates'
import { relativeText, sessionTitle, timeText, useFueling, useNow } from './useFueling'

/** Compact Today card, shown only when exercise nutrition context is on. */
export function FuelingTodayCard() {
  const { profile } = useSettings()
  const today = toLocalDate()
  const data = useFueling(today, addDays(today, 1))
  const now = useNow()
  if (!athleticEnabled(profile) || !data) return null
  const end = localTime(addDays(today, 1), '00:00')
  const todays = data.occurrences.filter((o) => o.start >= localTime(today, '00:00') && o.start < end && o.type !== 'rest')
  const next = upcoming(data.occurrences, now)
  // Most recent session that ended in the last 2 hours: recovery context.
  const recent = [...data.occurrences].reverse().find((o) => isTrainingSession(o) && o.end <= now && now - o.end < 2 * 3_600_000)
  const focus = recent ?? next
  const phase = !focus ? null : focus === recent ? 'after' : focus.start > now ? 'before' : 'during'
  const tip = focus && phase ? evaluateGuidance(profile, sessionContext(focus, data.occurrences), phase).items[0] : undefined
  const intake = recent ? windowIntake(recent, 'after', data.entries, data.associations) : undefined

  return (
    <section className="card fuel-today" aria-labelledby="fuel-today">
      <h2 className="card__title" id="fuel-today">
        Fueling
      </h2>
      {recent ? (
        <p>
          After {sessionTitle(recent)} (ended {timeText(recent.end)}). {intake?.nothingRecorded ? NOTHING_RECORDED : `${intake?.entries.length} item${intake?.entries.length === 1 ? '' : 's'} recorded since.`}
        </p>
      ) : next ? (
        <p>
          Next: <strong>{sessionTitle(next)}</strong> · {next.start <= now ? 'in progress' : `${next.timeUncertain ? 'about ' : ''}${timeText(next.start)}, ${relativeText(next.start, now)}`}
        </p>
      ) : (
        <p className="note">{todays.length ? 'No more sessions today.' : 'No sessions scheduled today.'}</p>
      )}
      {tip && <p className="note">{tip.rule.title}: see Fueling for details and sources.</p>}
      <p className="row">
        <Link className="btn btn--secondary" to="/nutrition/fueling">
          Open Fueling
        </Link>
        {todays.length === 0 && (
          <Link className="btn btn--ghost" to={`/nutrition/fueling/schedule?new=1&day=${today}`}>
            Add session
          </Link>
        )}
      </p>
    </section>
  )
}
