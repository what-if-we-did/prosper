import { Link } from 'react-router'
import { NOTHING_RECORDED } from '../../domain/athletic/timeline'
import { ActivityIcon } from '../../ui/icons'
import { relativeText, sessionTitle, timeText } from './useFueling'
import { useTodayActivity } from './useTodayActivity'

/** Today's activity card, shown only when exercise nutrition context is on. */
export function FuelingTodayCard() {
  const a = useTodayActivity()
  if (!a) return null
  const { today, now, sessions, restDay, next, recent, tip, intake } = a

  return (
    <section className="card fuel-today" aria-labelledby="fuel-today">
      <h2 className="card__title card__title--icon" id="fuel-today">
        <ActivityIcon /> Today's activity
      </h2>
      {recent ? (
        <p>
          After <strong>{sessionTitle(recent)}</strong> (ended {timeText(recent.end)}). {intake?.nothingRecorded ? NOTHING_RECORDED : `${intake?.entries.length} item${intake?.entries.length === 1 ? '' : 's'} recorded since.`}
        </p>
      ) : next ? (
        <p className="fuel-today__next">
          <strong>{sessionTitle(next)}</strong>
          <span className="muted">{next.start <= now ? 'In progress' : `${next.timeUncertain ? 'About ' : ''}${timeText(next.start)}, ${relativeText(next.start, now)}`}</span>
        </p>
      ) : (
        <p className="note">{restDay ? 'Rest day.' : sessions.length ? 'No more sessions today.' : 'No activity scheduled today.'}</p>
      )}
      {tip && <p className="note fuel-today__tip">{tip.rule.title}: see Fueling for details and sources.</p>}
      <p className="row">
        <Link className="btn btn--secondary" to="/activity">
          Open Fueling
        </Link>
        {sessions.length === 0 && (
          <Link className="btn btn--ghost" to={`/activity/schedule?new=1&day=${today}`}>
            Add session
          </Link>
        )}
      </p>
    </section>
  )
}
