import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { addEntry, deleteEntry, listEntriesForDate } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { buildWaterEntry } from '../../domain/manualEntry'
import { summarize } from '../../domain/summary'
import { formatDay, toLocalDate } from '../../lib/dates'
import { DaySummaryCard } from '../../ui/DaySummaryCard'
import { EntryList } from '../../ui/EntryList'
import { QuickAddForm } from '../journal/QuickAddForm'

function greeting(): string {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

export function TodayPage() {
  const today = toLocalDate()
  const settings = useSettings()
  const entries = useLiveQuery(() => listEntriesForDate(today), [today])
  const [adding, setAdding] = useState(false)

  return (
    <div className="page">
      <header>
        <h1 className="page__title">{greeting()}</h1>
        <p className="page__subtitle">{formatDay(today)}</p>
      </header>

      <DaySummaryCard summary={summarize(entries ?? [])} />

      <div className="row">
        <button type="button" className="btn" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
          {adding ? 'Close' : 'Log food or drink'}
        </button>
        <button
          type="button"
          className="btn btn--gold"
          onClick={() => addEntry(buildWaterEntry(settings.quickWaterMl))}
        >
          + {settings.quickWaterMl} ml water
        </button>
      </div>

      {adding && (
        <section className="card">
          <QuickAddForm showActivity={settings.showActivityContext} onSaved={() => setAdding(false)} />
        </section>
      )}

      <section aria-labelledby="today-entries">
        <h2 id="today-entries" className="card__title">Today's journal</h2>
        {entries === undefined ? null : entries.length === 0 ? (
          <p className="empty">Nothing logged yet today. Every entry helps you understand what fuels you.</p>
        ) : (
          <EntryList entries={entries} onDelete={deleteEntry} />
        )}
      </section>
    </div>
  )
}
