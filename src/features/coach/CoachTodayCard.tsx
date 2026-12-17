import { useEffect } from 'react'
import { Link } from 'react-router'
import { recordShown } from '../../data/coachRepository'
import { useSettings } from '../../data/useSettings'
import { SuggestionCard } from './CoachParts'
import { useCoach } from './useCoach'

/**
 * Today's compact guidance: a few quiet suggestions, collapsed, easy to
 * ignore. Shows nothing when guidance is off, paused, or has nothing useful.
 */
export function CoachTodayCard() {
  const { measurement } = useSettings()
  const coach = useCoach()
  const ids = coach?.result.today.map((s) => s.id) ?? []
  const key = ids.join(',')
  useEffect(() => {
    if (coach && ids.length) void recordShown(ids, coach.today)
    // Recorded once per day per suggestion; the key captures the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, coach?.today])

  if (!coach || coach.result.state !== 'active' || coach.result.today.length === 0) return null
  return (
    <section className="card coach-card" aria-labelledby="coach-today">
      <h2 className="card__title" id="coach-today">
        Ideas for today
      </h2>
      <ul className="coach-list">
        {coach.result.today.map((s) => (
          <SuggestionCard key={s.id} s={s} system={measurement} />
        ))}
      </ul>
      <p className="note coach-card__foot">
        <Link to="/nutrition/insights">More insights</Link> · <Link to="/settings/guidance">Guidance settings</Link>
      </p>
    </section>
  )
}
