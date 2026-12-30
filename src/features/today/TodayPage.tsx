import { Fold } from '../../ui/Fold'
import { CopyDay } from '../journal/CopyDay'
import { DayNav, EntrySearch } from '../journal/JournalParts'
import { isDate } from '../nutrition/period'
import { Link, useSearchParams } from 'react-router'
import { secondJournal } from '../../data/db'
import { NutrientHighlights, QuickActions } from './TodayParts'
import { useEffect, useState } from 'react'
import { useLiveQuery } from '../../data/useLiveQuery'
import { listEntriesForDate } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { formatDay, toLocalDate } from '../../lib/dates'
import { BackupReminder } from '../../ui/BackupReminder'
import { DayEntries } from '../journal/DayEntries'
import { UnfinishedMeal } from '../journal/MealEditor'
import { TodayRoutines } from '../supplements/Routines'
import { OneTap } from './OneTap'
import { RecentEntriesProvider } from './RecentEntriesProvider'
import { Welcome } from './Welcome'

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export function TodayPage() {
  return (
    <RecentEntriesProvider>
      <Today />
    </RecentEntriesProvider>
  )
}

function Today() {
  const [today, setToday] = useState(() => toLocalDate())
  useEffect(() => {
    const refresh = () => setToday(toLocalDate())
    const timer = window.setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const settings = useSettings()
  const [params, setParams] = useSearchParams()
  const requested = params.get('date')
  const date = isDate(requested) && requested < today ? requested : today
  const current = date === today
  const go = (day: string) => setParams(day === today ? {} : { date: day }, { replace: true })
  const entries = useLiveQuery(() => listEntriesForDate(date), [date])
  const [more, setMore] = useState(false)
  const second = secondJournal()
  const name = settings.profile?.name?.trim()

  function switchJournal() {
    if (!window.confirm('Switch journals? Unsaved changes will close. Each journal has its own profile, entries and backups. Anyone using this browser can open either journal.')) return
    sessionStorage.setItem('prosper.journal', second ? '1' : '2')
    window.location.reload()
  }

  return (
    <div className="page today">
      <header>
        <div className="row">
          <h1 className="page__title today__greeting">{greeting()}{name && <span className="today__name"> {name}</span>}</h1>
          <button className="chip" type="button" onClick={switchJournal}>Journal {second ? 2 : 1} · Switch</button>
        </div>
        <p className="page__subtitle"><Link to="/journal/calendar">Calendar</Link> · <Link to="/journal/saved">Saved foods</Link> · <Link to="/settings/profile">My profile</Link></p>
      </header>
      <DayNav date={date} today={today} go={go} />
      <QuickActions key={date} pastDate={current ? undefined : date} />
      {current && <>
        <OneTap />
        <UnfinishedMeal />
      </>}
      <section className="card" aria-labelledby="today-entries">
        <h2 id="today-entries" className="card__title">{current ? 'Today’s log' : formatDay(date)}</h2>
        {entries === undefined ? <p role="status">Loading…</p> : (
          <>
            {entries.length === 0 ? (
              <p className="empty">{current ? 'Log or scan your first item above.' : 'Nothing logged on this day.'}</p>
            ) : (
              <Fold key={date} label={`Show foods (${entries.length})`}>
                <p className="note">Tap an item to edit it.</p>
                <DayEntries date={date} openMeals empty="Nothing logged on this day." />
              </Fold>
            )}
          </>
        )}
      </section>
      {!!entries?.length && <NutrientHighlights entries={entries} />}
      {current ? <TodayRoutines /> : entries && <CopyDay entries={entries} onDone={() => go(today)} />}
      <details className="disclose" onToggle={e => setMore(e.currentTarget.open)}>
        <summary>Search past entries</summary>
        {more && <EntrySearch go={go} />}
      </details>
      {current && entries?.length === 0 && !settings.welcomeDone && (
        <details className="disclose">
          <summary>Set up favorites and food recognition</summary>
          <Welcome />
        </details>
      )}
      <BackupReminder />
    </div>
  )
}
