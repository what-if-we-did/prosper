import { useLiveQuery } from '../../data/useLiveQuery'
import { useState } from 'react'
import { searchEntries } from '../../data/journalRepository'
import { formatDay, formatTime, shiftLocalDate } from '../../lib/dates'
import { SubTabs } from '../../ui/SubTabs'

const TABS = [
  { to: '/today', label: 'Today', end: true },
  { to: '/journal/calendar', label: 'Calendar' },
  { to: '/journal/saved', label: 'Saved' },
]

export function JournalHeader() {
  return (
    <>
      <header>
        <h1 className="page__title">History and saved foods</h1>
        <p className="page__subtitle">What you ate, drank and took, day by day.</p>
      </header>
      <SubTabs label="Journal sections" tabs={TABS} />
    </>
  )
}


export function DayNav({ date, today, go }: { date: string; today: string; go: (d: string) => void }) {
  return (
    <nav className="daynav journal__daynav" aria-label="Choose a day">
      <button type="button" className="btn btn--ghost" aria-label="Previous day" onClick={() => go(shiftLocalDate(date, -1))}>‹</button>
      <label className="daynav__date">
        <span className="visually-hidden">Date</span>
        <input type="date" value={date} max={today} onChange={(e) => /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && go(e.target.value)} />
      </label>
      <button type="button" className="btn btn--ghost" aria-label="Next day" disabled={date >= today} onClick={() => go(shiftLocalDate(date, 1))}>›</button>
    </nav>
  )
}

/** Search every entry ever logged; a result opens its day. */
export function EntrySearch({ go }: { go: (d: string) => void }) {
  const [q, setQ] = useState('')
  const results = useLiveQuery(() => searchEntries(q), [q])
  return (
    <div className="journal__search">
      <label className="field">
        <span className="visually-hidden">Search your journal</span>
        <input type="search" placeholder="Search past entries, e.g. oatmeal" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {q.trim().length >= 2 && results && (
        <section className="card" aria-label="Search results">
          {results.length ? (
            <ul className="search-results">
              {results.map((e) => (
                <li key={e.id}>
                  <button type="button" className="search-results__row" onClick={() => { setQ(''); go(e.localDate) }}>
                    <span className="entry__name">{e.food.name}</span>
                    <span className="entry__meta">{formatDay(e.localDate)} · {formatTime(e.consumedAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note" style={{ margin: 0 }}>No entries match “{q.trim()}”.</p>
          )}
          {results.length === 50 && <p className="note">Showing the 50 most recent matches.</p>}
        </section>
      )}
    </div>
  )
}
