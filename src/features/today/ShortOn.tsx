import { Link } from 'react-router'
import { listEntriesBetween } from '../../data/journalRepository'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSettings } from '../../data/useSettings'
import { DEFAULT_COACH_PREFS, parseCoachPrefs } from '../../domain/coach/preferences'
import { nutrientLabel } from '../../domain/nutritionReport'
import { shortfalls } from '../../domain/shortfalls'
import { shiftLocalDate } from '../../lib/dates'

/** Points to the other-sources finder when recent days are often low in something. */
export function ShortOn({ today }: { today: string }) {
  const { profile, coach } = useSettings()
  const entries = useLiveQuery(() => listEntriesBetween(shiftLocalDate(today, -30), today), [today])
  if (!entries || !(parseCoachPrefs(coach) ?? DEFAULT_COACH_PREFS).enabled) return null
  // Without an age there is no reference to compare with; say so once there is something to compare.
  if (profile?.ageYears === undefined) {
    if (new Set(entries.map((e) => e.localDate)).size < 3) return null
    return (
      <section className="card" aria-label="What you’re short on">
        <p className="note">
          <Link to="/settings/profile">Add your age</Link> to see what you’re often short on.
        </p>
      </section>
    )
  }
  const { low, unjudged } = shortfalls(entries, today, profile)
  if (!low.length && !unjudged.length) return null
  return (
    <section className="card" aria-labelledby="short-title">
      <h2 className="card__title" id="short-title">
        {low.length ? 'Often below the reference' : 'Not enough to tell yet'}
      </h2>
      {low.length > 0 && (
        <ul className="capabilities">
          {low.slice(0, 3).map((p) => (
            <li key={p.key}>
              <span>
                {nutrientLabel(p.key)}
                <span className="note short__days">
                  {' '}
                  {p.belowDays} of {p.completeDays} days
                </span>
              </span>
              <Link to={`/nutrition/n/${p.key}`} state={{ find: true }} aria-label={`Find sources of ${nutrientLabel(p.key)}`}>
                Find sources →
              </Link>
            </li>
          ))}
        </ul>
      )}
      {unjudged.length > 0 && (
        <p className="note">
          Can’t tell for {unjudged.map(nutrientLabel).join(', ')}: too many entries have no value for {unjudged.length === 1 ? 'it' : 'them'}. Packaged foods often leave these out.
        </p>
      )}
      {low.length > 0 && <p className="note">From what you logged. It isn’t a sign of a deficiency.</p>}
    </section>
  )
}
