import { useLiveQuery } from 'dexie-react-hooks'
import { Fragment, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ActivityTabs } from './ActivityTabs'
import { deleteCompetition, getCompetition, saveCompetition, savePlan } from '../../data/athleticRepository'
import { useSettings } from '../../data/useSettings'
import { addDays, formatDuration, isDate, isTrainingSession, localTime, upcoming, type Competition } from '../../domain/athletic/schedule'
import { formatDay, toLocalDate } from '../../lib/dates'
import { QuickFuel } from './QuickFuel'
import { PlannedForm } from './PlanParts'
import { SessionForm } from './SessionForm'
import { SessionRow } from './SessionRow'
import { SessionContextCard, TimelineCard } from './Timeline'
import { relativeText, sessionTitle, timeText, useFueling, useNow } from './useFueling'

/** Competition mode: a tournament, meet, game day or race over one or more days. */
export function CompetitionPage() {
  const { id } = useParams()
  const comp = useLiveQuery(async () => (id && id !== 'new' ? ((await getCompetition(id)) ?? null) : null), [id])
  if (id === 'new') return <CompetitionEditor />
  if (comp === undefined) return null
  if (comp === null)
    return (
      <div className="page">
        <p className="note">
          This competition no longer exists. <Link to="/activity/competition">Back to competitions</Link>
        </p>
      </div>
    )
  return <CompetitionDay comp={comp} />
}

function CompetitionEditor({ comp, onDone }: { comp?: Competition; onDone?: () => void }) {
  const navigate = useNavigate()
  const { profile } = useSettings()
  const today = toLocalDate()
  const [name, setName] = useState(comp?.name ?? '')
  const [sport, setSport] = useState(comp?.sport ?? profile?.sports?.[0] ?? '')
  const [start, setStart] = useState(comp?.startDate ?? today)
  const [end, setEnd] = useState(comp?.endDate ?? today)
  const [notes, setNotes] = useState(comp?.notes ?? '')
  const ok = name.trim() && sport.trim() && isDate(start) && isDate(end) && end >= start
  const form = (
    <form
      className="card form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!ok) return
        const c = await saveCompetition({ id: comp?.id, name: name.trim(), sport: sport.trim(), startDate: start, endDate: end, ...(notes.trim() ? { notes: notes.trim() } : {}) })
        if (onDone) onDone()
        else navigate(`/activity/competition/${c.id}`, { replace: true })
      }}
    >
      <div className="form__grid">
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. County tournament" maxLength={80} />
        </label>
        <label className="field">
          Sport
          <input value={sport} onChange={(e) => setSport(e.target.value)} maxLength={60} />
        </label>
        <label className="field">
          First day
          <input type="date" value={start} onChange={(e) => {
            setStart(e.target.value)
            if (end < e.target.value) setEnd(e.target.value)
          }} />
        </label>
        <label className="field">
          Last day
          <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      <label className="field">
        Notes (optional)
        <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
      </label>
      <div className="row">
        <button type="submit" className="btn" disabled={!ok}>
          {comp ? 'Save' : 'Create competition'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => (onDone ? onDone() : navigate(-1))}>
          Cancel
        </button>
      </div>
    </form>
  )
  if (comp) return form
  return (
    <div className="page">
      <header>
        <p className="note">
          <Link to="/activity/competition">‹ Competitions</Link>
        </p>
        <h1 className="page__title">New competition</h1>
        <p className="page__subtitle">Add events once it's created. Times can be estimates and changed in a tap.</p>
      </header>
      {form}
    </div>
  )
}

function CompetitionDay({ comp }: { comp: Competition }) {
  const navigate = useNavigate()
  const today = toLocalDate()
  const days: string[] = []
  for (let d = comp.startDate; d <= comp.endDate && days.length < 14; d = addDays(d, 1)) days.push(d)
  const [day, setDay] = useState(days.includes(today) ? today : days[0])
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const data = useFueling(day, day)
  const now = useNow()
  if (!data) return null
  const dayStart = localTime(day, '00:00')
  const dayEnd = localTime(addDays(day, 1), '00:00')
  const events = data.occurrences.filter((o) => o.competitionId === comp.id && o.start < dayEnd && Math.max(o.end, o.start + 1) > dayStart)
  const active = events.filter(isTrainingSession)
  const next = upcoming(active, now)
  const last = active.at(-1)
  const defaultTime = last ? new Date(last.end + 60 * 60_000) : null
  const pad = (n: number) => String(n).padStart(2, '0')

  return (
    <div className="page">
      <header>
        <p className="note">
          <Link to="/activity/competition">‹ Competitions</Link>
        </p>
        <h1 className="page__title">{comp.name}</h1>
        <p className="page__subtitle">
          {comp.sport} · {formatDay(comp.startDate)}
          {comp.endDate !== comp.startDate ? ` to ${formatDay(comp.endDate)}` : ''}
        </p>
      </header>
      <ActivityTabs />

      {days.length > 1 && (
        <div className="chips" role="tablist" aria-label="Competition day">
          {days.map((d, i) => (
            <button key={d} type="button" role="tab" aria-selected={day === d} className={day === d ? 'chip chip--on' : 'chip'} onClick={() => setDay(d)}>
              Day {i + 1}
            </button>
          ))}
        </div>
      )}

      {next && (
        <section className="card" aria-labelledby="comp-next">
          <h2 className="card__title" id="comp-next">
            Next: {sessionTitle(next)}
          </h2>
          <p>{next.start <= now ? 'In progress' : `${next.timeUncertain ? 'About ' : ''}${timeText(next.start)} · ${relativeText(next.start, now)}`}</p>
        </section>
      )}

      <section className="card" aria-labelledby="events-title">
        <h2 className="card__title" id="events-title">Events</h2>
        {events.length === 0 ? (
          <p className="note">No events on this day yet. Add them with an estimated time if the exact time isn't known.</p>
        ) : (
          <ul className="sessions">
            {events.map((o, i) => {
              const prev = events.slice(0, i).filter(isTrainingSession).at(-1)
              const gap = prev && isTrainingSession(o) ? Math.round((o.start - prev.end) / 60_000) : null
              return (
                <Fragment key={o.key}>
                  {gap !== null && <li className="note gap">{gap > 0 ? `${formatDuration(gap)} between events${prev!.timeUncertain || o.timeUncertain ? ' (estimated)' : ''}` : 'Overlaps the previous event — check the times.'}</li>}
                  <SessionRow o={o} shiftButtons />
                </Fragment>
              )
            })}
          </ul>
        )}
        {adding ? (
          <SessionForm
            initial={{
              sport: comp.sport,
              type: 'competition',
              date: day,
              time: defaultTime && defaultTime.getTime() < dayEnd ? `${pad(defaultTime.getHours())}:${pad(defaultTime.getMinutes())}` : '09:00',
              durationMin: 10,
              timeUncertain: true,
              competitionId: comp.id,
            }}
            competition
            allowRepeat={false}
            submitLabel="Add event"
            onSubmit={async (p) => {
              await savePlan({ ...p, competitionId: comp.id })
              setAdding(false)
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <p className="row">
            <button type="button" className="btn" onClick={() => setAdding(true)}>
              Add event
            </button>
          </p>
        )}
      </section>

      <TimelineCard data={data} range={{ from: dayStart, to: dayEnd }} title="Day plan and record" />

      <details className="card" open={active.length > 0}>
        <summary className="card__title">Plan food and drinks between events</summary>
        <PlannedForm date={day} sessions={active} competitionId={comp.id} />
      </details>

      {(next ? [next, ...active.filter((o) => o.key !== next.key)] : active).map((o) => (
        <SessionContextCard key={o.key} o={o} data={data} />
      ))}

      {day === today && <QuickFuel />}

      {editing ? (
        <CompetitionEditor comp={comp} onDone={() => setEditing(false)} />
      ) : (
        <p className="row">
          <button type="button" className="btn btn--ghost" onClick={() => setEditing(true)}>
            Edit competition
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={async () => {
              if (!window.confirm(`Delete ${comp.name}, its events and plans? Your food journal is not affected.`)) return
              await deleteCompetition(comp.id)
              navigate('/activity/competition', { replace: true })
            }}
          >
            Delete competition
          </button>
        </p>
      )}
      <p className="note">Prosper has no weigh-in, weight-class or weight-cutting tools; competition mode is about fueling and recovery.</p>
    </div>
  )
}
