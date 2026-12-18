import { useLiveQuery } from '../../data/useLiveQuery'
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
      {entries && (data ? <DataDay date={date} today={today} entries={entries} /> : <VisualDay date={date} today={today} entries={entries} />)}
    </div>
  )
}
