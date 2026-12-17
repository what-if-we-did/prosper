import { useLiveQuery } from 'dexie-react-hooks'
import { listEntriesBetween } from '../../data/journalRepository'
import type { JournalEntry } from '../../domain/journal'
import { recentDistinct } from '../../domain/recent'
import { shiftLocalDate, toLocalDate } from '../../lib/dates'

/** One-tap re-logging of something already identified — no rescanning. */
export function RecentFoods({ onPick }: { onPick: (e: JournalEntry) => void }) {
  const today = toLocalDate()
  const recent = useLiveQuery(async () => recentDistinct(await listEntriesBetween(shiftLocalDate(today, -30), today)), [today])
  if (!recent?.length) return null
  return (
    <div className="chips" role="group" aria-label="Log again">
      {recent.map((e) => (
        <button key={e.id} type="button" className="chip" onClick={() => onPick(e)}>
          {e.food.name}
        </button>
      ))}
    </div>
  )
}
