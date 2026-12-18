import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { listCompetitions } from '../../data/athleticRepository'
import { SubTabs } from '../../ui/SubTabs'

/** Activity sub-navigation (overhaul 01): Fueling is the default tab. */
export function ActivityTabs() {
  return (
    <SubTabs
      label="Activity"
      tabs={[
        { to: '/activity', label: 'Fueling', end: true },
        { to: '/activity/schedule', label: 'Schedule' },
        { to: '/activity/competition', label: 'Competition' },
      ]}
    />
  )
}

/** Competitions list and "New competition" (moved unchanged from the Fueling page, which still shows it). */
export function CompetitionsCard({ limit }: { limit?: number }) {
  const competitions = useLiveQuery(listCompetitions, [])
  const shown = competitions && limit ? competitions.slice(0, limit) : competitions
  return (
    <section className="card" aria-labelledby="comp-title">
      <h2 className="card__title" id="comp-title">Competition mode</h2>
      <p className="note">For tournaments, meets, games and races: several events, estimated times, quick changes and a plan between events.</p>
      {shown && shown.length > 0 && (
        <ul className="entries">
          {shown.map((c) => (
            <li key={c.id}>
              <Link to={`/activity/competition/${c.id}`}>{c.name}</Link>{' '}
              <span className="muted">
                · {c.sport} · {c.startDate}
                {c.endDate !== c.startDate ? ` to ${c.endDate}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="row">
        <Link className="btn btn--secondary" to="/activity/competition/new">
          New competition
        </Link>
      </p>
    </section>
  )
}

/**
 * Activity → Competition landing (01: the existing list, under its own tab).
 * The full upcoming / current / past landing is Assignment 08.
 */
export function CompetitionsPage() {
  return (
    <div className="page">
      <header>
        <h1 className="page__title">Competition</h1>
        <p className="page__subtitle">Tournaments, meets, games and races, with a plan around each event.</p>
      </header>
      <ActivityTabs />
      <CompetitionsCard />
    </div>
  )
}
