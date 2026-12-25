import { listEntriesBetween } from '../../data/journalRepository'
import { useLiveQuery } from '../../data/useLiveQuery'
import { weekRecap } from '../../domain/recap'
import { shiftLocalDate } from '../../lib/dates'

/** A quiet look back, shown once there are three days to look at. */
export function WeekRecap({ today }: { today: string }) {
  const recap = useLiveQuery(async () => weekRecap(await listEntriesBetween(shiftLocalDate(today, -13), today), today), [today])
  if (!recap || recap.days < 3) return null
  return (
    <section className="card" aria-labelledby="week-title">
      <h2 className="card__title" id="week-title">
        Your week
      </h2>
      <p className="note">From the {recap.days} days with entries in the last seven.</p>
      <ul className="capabilities">
        {recap.top.map((f) => (
          <li key={f.name}>
            <span>{f.name}</span>
            <strong>{f.times}×</strong>
          </li>
        ))}
      </ul>
      {recap.added.length > 0 && <p className="note">New since the week before: {recap.added.join(', ')}.</p>}
      {recap.dropped.length > 0 && <p className="note">Not logged this week: {recap.dropped.join(', ')}.</p>}
    </section>
  )
}
