import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router'
import { listEntriesForDate } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { formatVolume } from '../../domain/measurement'
import { summarize } from '../../domain/summary'
import { formatDay, shiftLocalDate, toLocalDate } from '../../lib/dates'
import { TotalText } from '../../ui/ValueText'
import { DayEntries } from './DayEntries'

const isDate = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

/**
 * One day at a time: previous / next day, a calendar picker and a way back to
 * Today. The day is kept in the address (?date=) so Back returns to it.
 */
export function JournalPage() {
  const today = toLocalDate()
  const settings = useSettings()
  const [params, setParams] = useSearchParams()
  const requested = params.get('date')
  const date = isDate(requested) && requested <= today ? requested : today
  const go = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true })
  const entries = useLiveQuery(() => listEntriesForDate(date), [date])
  const s = summarize(entries ?? [])

  return (
    <div className="page">
      <header>
        <h1 className="page__title">Journal</h1>
      </header>
      <nav className="daynav" aria-label="Choose a day">
        <button type="button" className="btn btn--ghost" aria-label="Previous day" onClick={() => go(shiftLocalDate(date, -1))}>
          ‹
        </button>
        <label className="daynav__date">
          <span className="visually-hidden">Date</span>
          <input type="date" value={date} max={today} onChange={(e) => isDate(e.target.value) && go(e.target.value)} />
        </label>
        <button type="button" className="btn btn--ghost" aria-label="Next day" disabled={date >= today} onClick={() => go(shiftLocalDate(date, 1))}>
          ›
        </button>
        {date !== today && (
          <button type="button" className="btn btn--secondary" onClick={() => go(today)}>
            Today
          </button>
        )}
      </nav>
      <h2 className="day-heading">
        {formatDay(date)} · <TotalText total={s.nutrients.energy} unit="kcal" /> ·{' '}
        <TotalText total={s.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, settings.measurement)} />
      </h2>
      <DayEntries date={date} empty={date === today ? 'Nothing logged yet today.' : 'Nothing logged on this day.'} />
    </div>
  )
}
