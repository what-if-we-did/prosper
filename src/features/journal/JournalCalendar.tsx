import { useLiveQuery } from '../../data/useLiveQuery'
import { Link, useSearchParams } from 'react-router'
import { listOverrides, listPlans } from '../../data/athleticRepository'
import { listEntriesBetween } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { athleticEnabled } from '../../domain/athletic/guidance'
import { expandOccurrences, SESSION_TYPE_LABELS, type Occurrence } from '../../domain/athletic/schedule'
import type { JournalEntry } from '../../domain/journal'
import { groupEntries } from '../../domain/meal'
import { summarize } from '../../domain/summary'
import { formatDay, toLocalDate } from '../../lib/dates'
import { TotalText } from '../../ui/ValueText'
import { JournalHeader } from './JournalParts'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const pad = (n: number) => String(n).padStart(2, '0')
const isMonth = (v: string | null): v is string => !!v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v)
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
/** A session shown on the calendar: scheduled or done, not cancelled, not a rest day. */
const isSession = (o: Occurrence) => o.status !== 'cancelled' && o.type !== 'rest'

/**
 * Journal → Calendar: a month of actual records. A day shows how many meals
 * or separate entries were logged and how many sessions are scheduled; it
 * marks nothing it can't see in the journal or the schedule.
 */
export function JournalCalendar() {
  const today = toLocalDate()
  const settings = useSettings()
  const data = settings.view === 'data'
  const [params, setParams] = useSearchParams()
  const month = isMonth(params.get('month')) ? params.get('month')! : today.slice(0, 7)
  const selected = params.get('day')?.startsWith(month) ? params.get('day')! : today.startsWith(month) ? today : null
  const [y, m] = month.split('-').map(Number)
  const days = new Date(y, m, 0).getDate()
  const first = `${month}-01`
  const last = `${month}-${pad(days)}`
  const sport = athleticEnabled(settings.profile)

  const info = useLiveQuery(async () => {
    const [entries, plans, overrides] = await Promise.all([listEntriesBetween(first, last), sport ? listPlans() : [], sport ? listOverrides() : []])
    const byDay = new Map<string, JournalEntry[]>()
    for (const e of entries) byDay.set(e.localDate, [...(byDay.get(e.localDate) ?? []), e])
    const sessions = new Map<string, Occurrence[]>()
    for (const o of expandOccurrences(plans, overrides, first, last).filter(isSession)) sessions.set(o.date, [...(sessions.get(o.date) ?? []), o])
    return { byDay, sessions }
  }, [first, last, sport])

  const set = (next: { month?: string; day?: string | null }) => {
    const p: Record<string, string> = {}
    const mo = next.month ?? month
    if (mo !== today.slice(0, 7)) p.month = mo
    const d = next.day === undefined ? selected : next.day
    if (d && d.startsWith(mo) && d !== today) p.day = d
    setParams(p, { replace: true })
  }

  const lead = new Date(y, m - 1, 1).getDay()
  const cells: Array<string | null> = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`)]
  const loggedDays = info ? [...info.byDay.keys()].length : 0
  const sessionCount = info ? [...info.sessions.values()].reduce((a, l) => a + l.length, 0) : 0
  const sel = selected && info ? { entries: info.byDay.get(selected) ?? [], sessions: info.sessions.get(selected) ?? [] } : null
  const monthName = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

  return (
    <div className={data ? 'page journal journal--data' : 'page journal'}>
      <JournalHeader />
      <section className="card cal" aria-label="Calendar">
        <div className="cal__head">
          <button type="button" className="btn btn--ghost" aria-label="Previous month" onClick={() => set({ month: shiftMonth(month, -1), day: null })}>‹</button>
          <h2 className="card__title cal__title" aria-live="polite">{monthName}</h2>
          <button type="button" className="btn btn--ghost" aria-label="Next month" onClick={() => set({ month: shiftMonth(month, 1), day: null })}>›</button>
        </div>
        <div className="cal__grid" role="grid" aria-label={monthName}>
          {WEEKDAYS.map((d) => <div key={d} className="cal__dow" role="columnheader">{d}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={`x${i}`} className="cal__cell cal__cell--blank" aria-hidden="true" />
            const list = info?.byDay.get(d) ?? []
            const groups = list.length ? groupEntries(list).length : 0
            const ses = info?.sessions.get(d)?.length ?? 0
            const cls = ['cal__cell', d === today && 'cal__cell--today', d === selected && 'cal__cell--on', d > today && 'cal__cell--future'].filter(Boolean).join(' ')
            const label = `${formatDay(d)}: ${list.length ? `${list.length} ${list.length === 1 ? 'entry' : 'entries'}` : 'nothing logged'}${ses ? `, ${ses} ${ses === 1 ? 'session' : 'sessions'}` : ''}`
            return (
              <button key={d} type="button" role="gridcell" className={cls} aria-label={label} aria-selected={d === selected} onClick={() => set({ day: d })}>
                <span className="cal__num">{Number(d.slice(8))}</span>
                {data ? (
                  <span className="cal__counts">
                    {list.length > 0 && <span className="cal__count">{list.length}</span>}
                    {ses > 0 && <span className="cal__count cal__count--activity">{ses}▲</span>}
                  </span>
                ) : (
                  <span className="cal__marks" aria-hidden="true">
                    {Array.from({ length: Math.min(groups, 3) }, (_, k) => <span key={k} className="cal__dot" />)}
                    {ses > 0 && <span className="cal__dot cal__dot--activity" />}
                  </span>
                )}
              </button>
            )
          })}
        </div>
        <p className="note cal__legend">
          {data ? 'Number: entries logged · ▲ sessions scheduled.' : '● a meal or separate entry logged (up to 3 shown) · ◆ a scheduled session.'}
          {!sport && ' Sessions appear here when exercise context is on in Settings.'}
        </p>
        <p className="note" style={{ margin: 0 }}>
          {monthName}: logged on {loggedDays} {loggedDays === 1 ? 'day' : 'days'}{sport ? `, ${sessionCount} ${sessionCount === 1 ? 'session' : 'sessions'} scheduled` : ''}.
        </p>
      </section>

      {selected && sel && (
        <section className="card" aria-label="Selected day">
          <h2 className="card__title">{formatDay(selected)}</h2>
          {sel.entries.length ? (
            <p className="note" style={{ marginTop: 0 }}>
              {sel.entries.length} {sel.entries.length === 1 ? 'entry' : 'entries'} · <TotalText total={summarize(sel.entries).nutrients.energy} unit="kcal" /> recorded
            </p>
          ) : (
            <p className="note" style={{ marginTop: 0 }}>{selected > today ? 'A future day.' : 'Nothing logged on this day.'}</p>
          )}
          {sel.sessions.length > 0 && (
            <ul className="cal__sessions">
              {sel.sessions.map((o) => (
                <li key={o.key}>{o.time} · {o.sport} {SESSION_TYPE_LABELS[o.type].toLowerCase()}{o.status === 'completed' ? ' · completed' : ''}</li>
              ))}
            </ul>
          )}
          <div className="row">
            {selected <= today && <Link className="btn" to={selected === today ? '/journal' : `/journal?date=${selected}`}>Open day</Link>}
            {sel.sessions.length > 0 && <Link className="btn btn--ghost" to="/activity/schedule">Schedule</Link>}
          </div>
        </section>
      )}
    </div>
  )
}
