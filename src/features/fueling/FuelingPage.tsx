import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useSearchParams } from 'react-router'
import { listCompetitions } from '../../data/athleticRepository'
import { useSettings } from '../../data/useSettings'
import { athleticEnabled, athleticPopulation, dailyGuidance, evaluateGuidance, NOT_IMPLEMENTED, POPULATIONS, sessionContext, WINDOWS } from '../../domain/athletic/guidance'
import { addDays, isDate, isTrainingSession, localTime, upcoming } from '../../domain/athletic/schedule'
import { formatDay, toLocalDate } from '../../lib/dates'
import { GuidanceList } from './GuidanceList'
import { PlannedForm, QuickFuel } from './QuickFuel'
import { SessionRow } from './SessionRow'
import { SessionContextCard, TimelineCard } from './Timeline'
import { relativeText, sessionTitle, timeText, useFueling, useNow } from './useFueling'

/** Nutrition → Fueling: schedule, timeline and evidence-based context around activity. */
export function FuelingPage() {
  const [params, setParams] = useSearchParams()
  const settings = useSettings()
  const profile = settings.profile
  const today = toLocalDate()
  const raw = params.get('date')
  const date = raw && isDate(raw) ? raw : today
  const data = useFueling(date, date)
  const competitions = useLiveQuery(listCompetitions, [])
  const now = useNow()
  const go = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true })

  const enabled = athleticEnabled(profile)
  const population = athleticPopulation(profile)
  const dayStart = localTime(date, '00:00')
  const dayEnd = localTime(addDays(date, 1), '00:00')
  const daySessions = data?.occurrences.filter((o) => o.start < dayEnd && Math.max(o.end, o.start + 1) > dayStart) ?? []
  const next = date === today && data ? upcoming(data.occurrences, now) : undefined

  return (
    <div className="page">
      <header>
        <p className="note">
          <Link to="/nutrition">‹ Nutrition</Link>
        </p>
        <h1 className="page__title">Fueling</h1>
        <p className="page__subtitle">Food and drink around your activity, with the published guidance that applies to you.</p>
      </header>

      {!enabled && (
        <section className="card">
          <p>
            Fueling is optional. Turn on <strong>exercise nutrition context</strong> in <Link to="/settings">Settings → Personal Profile</Link> to see it on Today and Nutrition. Everything else in Prosper works the same either way.
          </p>
        </section>
      )}

      <nav className="daynav" aria-label="Day">
        <button type="button" className="icon-btn" onClick={() => go(addDays(date, -1))} aria-label="Previous day">
          ‹
        </button>
        <span className="daynav__date">{date === today ? 'Today' : formatDay(date)}</span>
        <button type="button" className="icon-btn" onClick={() => go(addDays(date, 1))} aria-label="Next day">
          ›
        </button>
        {date !== today && (
          <button type="button" className="btn btn--ghost" onClick={() => go(today)}>
            Today
          </button>
        )}
      </nav>

      {data && (
        <>
          {next && (
            <section className="card" aria-labelledby="next-title">
              <h2 className="card__title" id="next-title">
                Up next: {sessionTitle(next)}
              </h2>
              <p>
                {next.start <= now ? 'In progress' : `${next.timeUncertain ? 'About ' : ''}${timeText(next.start)}, ${relativeText(next.start, now)}`}
                {next.intensity ? ` · ${next.intensity}` : ''}
              </p>
              <GuidanceList result={evaluateGuidance(profile, sessionContext(next, data.occurrences), next.start > now ? 'before' : 'during')} system={settings.measurement} />
            </section>
          )}

          <section className="card" aria-labelledby="sched-title">
            <h2 className="card__title" id="sched-title">
              {date === today ? "Today's schedule" : 'Schedule'}
            </h2>
            {daySessions.length === 0 ? (
              <p className="note">No sessions on this day.</p>
            ) : (
              <ul className="sessions">
                {daySessions.map((o) => (
                  <SessionRow key={o.key} o={o} />
                ))}
              </ul>
            )}
            <p className="row">
              <Link className="btn btn--secondary" to={`/nutrition/fueling/schedule?new=1&day=${date}`}>
                Add session
              </Link>
              <Link className="btn btn--ghost" to="/nutrition/fueling/schedule">
                All sessions
              </Link>
            </p>
          </section>

          <TimelineCard data={data} range={{ from: dayStart, to: dayEnd }} />

          {daySessions.filter(isTrainingSession).map((o) => (
            <SessionContextCard key={o.key} o={o} data={data} />
          ))}

          <details className="card">
            <summary className="card__title">Plan a meal, snack or drink</summary>
            <PlannedForm date={date} sessions={daySessions.filter(isTrainingSession)} />
          </details>

          {date === today && <QuickFuel />}

          <section className="card" aria-labelledby="day-title">
            <h2 className="card__title" id="day-title">Everyday context</h2>
            <GuidanceList result={dailyGuidance(profile)} system={settings.measurement} />
          </section>
        </>
      )}

      <section className="card" aria-labelledby="comp-title">
        <h2 className="card__title" id="comp-title">Competition mode</h2>
        <p className="note">For tournaments, meets, games and races: several events, estimated times, quick changes and a plan between events.</p>
        {competitions && competitions.length > 0 && (
          <ul className="entries">
            {competitions.slice(0, 6).map((c) => (
              <li key={c.id}>
                <Link to={`/nutrition/fueling/competition/${c.id}`}>
                  {c.name}
                </Link>{' '}
                <span className="muted">
                  · {c.sport} · {c.startDate}
                  {c.endDate !== c.startDate ? ` to ${c.endDate}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="row">
          <Link className="btn btn--secondary" to="/nutrition/fueling/competition/new">
            New competition
          </Link>
        </p>
      </section>

      <section className="card" aria-labelledby="about-title">
        <h2 className="card__title" id="about-title">About this guidance</h2>
        <p className="note">
          <strong>Your age group:</strong> {POPULATIONS[population].label}. {POPULATIONS[population].basis}
        </p>
        <ul className="note">
          <li>Guidance comes from published position statements and reviews, listed in <Link to="/settings/sources">Science &amp; Data Sources</Link>. Each item has “About this guidance” with the exact passage it comes from.</li>
          <li>Published ranges describe groups of people, not your personal needs, and are never targets to hit. Ordinary meals and snacks count; no special products or supplements are needed.</li>
          <li>Recorded intake is only what you logged. An empty period means nothing was recorded, not that you didn't eat. Prosper never concludes that you under-fuelled, are dehydrated, or have any condition.</li>
          <li>Timing is flexible: the timeline groups entries up to {WINDOWS.beforeHours} hours before and {WINDOWS.afterHours} hours after a session to make them easy to see, not as deadlines.</li>
          <li>Prosper doesn't estimate sweat loss, energy needs or calorie targets and doesn't track workouts or recovery scores.</li>
          <li>These general-population sports guidelines are separate from the Dietary Reference Intakes in Nutrition and never change them.</li>
          <li>Not medically or clinically reviewed. For individual advice, see a registered dietitian, athletic trainer or doctor.</li>
        </ul>
        <details className="note">
          <summary>Not included, and why</summary>
          <ul>
            {NOT_IMPLEMENTED.map((n) => (
              <li key={n.topic}>
                <strong>{n.topic}:</strong> {n.reason}
              </li>
            ))}
          </ul>
        </details>
      </section>
    </div>
  )
}
