import { useState } from 'react'
import { useLiveQuery } from '../../data/useLiveQuery'
import { addEntries } from '../../data/journalRepository'
import { offerUndoLog } from '../../data/undo'
import type { JournalEntry } from '../../domain/journal'
import { copyDay } from '../../domain/usuals'
import { newId } from '../../lib/id'
import { useSaveError } from '../../ui/useSaveError'
import { useSearchParams } from 'react-router'
import { listEntriesForDate } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { toLocalDate } from '../../lib/dates'
import { DataDay, DayNav, EntrySearch, JournalHeader, VisualDay } from './JournalParts'

const isDate = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/**
 * Journal → Entries: one day at a time (kept in ?date= so Back returns to it),
 * historical search, and the day in Visual or Data layout.
 */
export function JournalPage() {
  const today = toLocalDate()
  const settings = useSettings()
  const [params, setParams] = useSearchParams()
  const requested = params.get('date')
  const date = isDate(requested) && requested <= today ? requested : today
  const go = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true })
  const entries = useLiveQuery(() => listEntriesForDate(date), [date])
  const data = settings.view === 'data'

  return (
    <div className={data ? 'page journal journal--data' : 'page journal'}>
      <JournalHeader />
      <DayNav date={date} today={today} go={go} />
      <EntrySearch go={go} />
      {entries && date !== today && <CopyDay entries={entries} onDone={() => go(today)} />}
      {entries && (data ? <DataDay date={date} today={today} entries={entries} /> : <VisualDay date={date} today={today} entries={entries} />)}
    </div>
  )
}

/** Log a past day's food and drink again today, with Undo. */
function CopyDay({ entries, onDone }: { entries: JournalEntry[]; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const { error, attempt } = useSaveError()
  const food = entries.filter((e) => e.kind !== 'supplement')
  if (!food.length) return null
  async function copy() {
    setBusy(true)
    await attempt('That couldn’t be saved. Nothing was logged; try again.', async () => {
      const rows = await addEntries(copyDay(food, new Date(), newId))
      offerUndoLog(rows, `Logged ${rows.length} again`)
      onDone()
    })
    setBusy(false)
  }
  return (
    <>
      <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void copy()}>
        Log this day again today ({food.length})
      </button>
      {error && (
        <p className="note model__error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
