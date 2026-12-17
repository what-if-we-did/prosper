import { useLiveQuery } from 'dexie-react-hooks'
import { deleteEntry, listEntriesBetween } from '../../data/journalRepository'
import type { JournalEntry } from '../../domain/journal'
import { summarize } from '../../domain/summary'
import { formatDay, shiftLocalDate, toLocalDate } from '../../lib/dates'
import { EntryList } from '../../ui/EntryList'
import { TotalText } from '../../ui/ValueText'

const DAYS = 14

export function JournalPage() {
  const today = toLocalDate()
  const entries = useLiveQuery(() => listEntriesBetween(shiftLocalDate(today, -(DAYS - 1)), today), [today])

  const byDay = new Map<string, JournalEntry[]>()
  for (const e of entries ?? []) {
    const list = byDay.get(e.localDate) ?? []
    list.unshift(e) // listEntriesBetween is newest-first; show each day oldest-first
    byDay.set(e.localDate, list)
  }

  return (
    <div className="page">
      <header>
        <h1 className="page__title">Journal</h1>
        <p className="page__subtitle">The last {DAYS} days</p>
      </header>
      {entries !== undefined && entries.length === 0 && (
        <p className="empty">Your journal is empty. Log something from Today or Scan to get started.</p>
      )}
      {[...byDay.entries()].map(([day, list]) => {
        const s = summarize(list)
        return (
          <section key={day} aria-label={formatDay(day)}>
            <h2 className="day-heading">
              {formatDay(day)} · <TotalText total={s.nutrients.energy} unit="kcal" /> ·{' '}
              <TotalText total={s.fluidMl} unit="ml" />
            </h2>
            <EntryList entries={list} onDelete={deleteEntry} />
          </section>
        )
      })}
    </div>
  )
}
