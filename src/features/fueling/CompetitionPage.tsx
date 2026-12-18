import { useLiveQuery } from '../../data/useLiveQuery'
import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { ActivityTabs } from './ActivityTabs'
import { deleteCompetition, getCompetition, listCompetitions, listOverrides, listPlans, saveCompetition, savePlan } from '../../data/athleticRepository'
import { useSettings } from '../../data/useSettings'
import { competitionDay, competitionDays, competitionPhase, eventIntervals, eventsOnDay, groupCompetitions, plannedForDay, type CompetitionPhase } from '../../domain/athletic/competition'
import { addDays, expandOccurrences, formatDuration, isDate, isTrainingSession, localTime, upcoming, type Competition } from '../../domain/athletic/schedule'
import { formatDay, toLocalDate } from '../../lib/dates'
import { withReturn } from '../../lib/returnTo'
import { themeById } from '../../styles/themes'
import { ArtBanner } from '../../ui/art'
import { BookIcon, CalendarIcon, CameraIcon, ChartIcon, DropIcon, PlusIcon, TrophyIcon, UtensilsIcon } from '../../ui/icons'
import { Sheet } from '../../ui/Sheet'
import { usePeriod } from '../nutrition/period'
import { TallyAmount } from '../nutrition/shared'
import { AboutFueling, DataIntake } from './FuelingPage'
import { PlannedForm } from './PlanParts'
import { QuickFuel } from './QuickFuel'
import { SessionForm } from './SessionForm'
import { SessionRow } from './SessionRow'
import { SessionContextCard, TimelineCard } from './Timeline'
import { relativeText, sessionTitle, timeText, useFueling, useNow } from './useFueling'

const PHASE_LABEL: Record<CompetitionPhase, string> = { current: 'In progress', upcoming: 'Upcoming', past: 'Past' }
const STATUS_LABEL = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' } as const
const dateRange = (c: Pick<Competition, 'startDate' | 'endDate'>) => (c.endDate !== c.startDate ? `${formatDay(c.startDate)} – ${formatDay(c.endDate)}` : formatDay(c.startDate))
const dayCount = (c: Pick<Competition, 'startDate' | 'endDate'>) => competitionDays(c).length

// ---------- landing ----------

/** Activity → Competition: current, upcoming and past competitions (Visual cards or a Data table). */
export function CompetitionsPage() {
  const settings = useSettings()
  const visual = settings.view !== 'data'
  const today = toLocalDate()
  const competitions = useLiveQuery(listCompetitions, [])
  const eventCounts = useLiveQuery(async () => {
    const m = new Map<string, number>()
    for (const p of await listPlans()) if (p.competitionId) m.set(p.competitionId, (m.get(p.competitionId) ?? 0) + 1)
    return m
  }, [])
  if (!competitions || !eventCounts) return null
  const groups = groupCompetitions(competitions, today)
  const newButton = (
    <Link className="btn" to="/activity/competition/new">
      <PlusIcon /> New competition
    </Link>
  )
  return (
    <div className={visual ? 'page comp' : 'page comp comp--data'}>
      <header>
        <h1 className="page__title">Competition</h1>
        <p className="page__subtitle">Tournaments, meets, games and races, with a plan around each event.</p>
      </header>
      <ActivityTabs />
      {visual ? (
        <ArtBanner art={themeById(settings.theme).style.art} title="Competition days" titleId="comp-banner" action={newButton}>
          <p>Several events, estimated times, quick changes and food planned around each event. What you record stays in your journal.</p>
        </ArtBanner>
      ) : (
        <p className="row">{newButton}</p>
      )}

      {competitions.length === 0 ? (
        <section className="card">
          <h2 className="card__title">No competitions yet</h2>
          <p className="note">Add a tournament, meet, game day or race. Events can have estimated times and can be moved in a tap when the schedule changes.</p>
        </section>
      ) : visual ? (
        (['current', 'upcoming', 'past'] as const).map((g) =>
          groups[g].length ? (
            <section key={g} className="card" aria-labelledby={`comp-${g}`}>
              <h2 className="card__title card__title--icon" id={`comp-${g}`}>
                {g === 'past' ? <CalendarIcon /> : <TrophyIcon />} {g === 'current' ? 'Happening now' : g === 'upcoming' ? 'Upcoming' : 'Past'}
              </h2>
              <ul className="comp__list">
                {groups[g].map((c) => (
                  <li key={c.id}>
                    <Link className="comp__item" to={`/activity/competition/${c.id}`}>
                      <strong>{c.name}</strong>
                      <span className="muted">
                        {c.sport} · {dateRange(c)} · {eventCounts.get(c.id) ?? 0} event{eventCounts.get(c.id) === 1 ? '' : 's'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : g === 'past' ? null : (
            <section key={g} className="card">
              <h2 className="card__title">{g === 'current' ? 'Happening now' : 'Upcoming'}</h2>
              <p className="note">{g === 'current' ? 'No competition today.' : 'No upcoming competitions.'}</p>
            </section>
          ),
        )
      ) : (
        <section className="card" aria-labelledby="comp-table">
          <h2 className="card__title" id="comp-table">
            All competitions
          </h2>
          <div className="table-wrap">
            <table className="fuel-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Sport</th>
                  <th scope="col">Dates</th>
                  <th scope="col">Days</th>
                  <th scope="col">Events</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {[...groups.current, ...groups.upcoming, ...groups.past].map((c) => (
                  <tr key={c.id}>
                    <th scope="row">
                      <Link to={`/activity/competition/${c.id}`}>{c.name}</Link>
                    </th>
                    <td>{c.sport}</td>
                    <td>{dateRange(c)}</td>
                    <td>{dayCount(c)}</td>
                    <td>{eventCounts.get(c.id) ?? 0}</td>
                    <td>{PHASE_LABEL[competitionPhase(c, today)]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <p className="note">Prosper has no weigh-in, weight-class or weight-cutting tools; competition mode is about food, drinks and timing.</p>
    </div>
  )
}

// ---------- one competition ----------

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
          <input
            type="date"
            value={start}
            onChange={(e) => {
              setStart(e.target.value)
              if (end < e.target.value) setEnd(e.target.value)
            }}
          />
        </label>
        <label className="field">
          Last day
          <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      {comp && (start > comp.startDate || end < comp.endDate) && <p className="note">Events on days outside the new dates are kept in your schedule; they just no longer show under this competition’s days.</p>}
      <label className="field">
        Notes (optional)
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={3} />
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
  const location = useLocation()
  const settings = useSettings()
  const profile = settings.profile ?? null
  const visual = settings.view !== 'data'
  const today = toLocalDate()
  const [params, setParams] = useSearchParams()
  const days = competitionDays(comp)
  const day = competitionDay(comp, params.get('day'), today)
  const index = days.indexOf(day)
  const go = (d: string) => setParams(d === competitionDay(comp, null, today) ? {} : { day: d }, { replace: true })
  const [sheet, setSheet] = useState<'plan' | 'log' | 'edit' | 'delete' | null>(null)
  const [adding, setAdding] = useState(false)
  const data = useFueling(day, day)
  const period = usePeriod(day, day)
  const whole = usePeriod(comp.startDate, comp.endDate)
  const now = useNow()
  if (!data || !period) return null

  const here = `${location.pathname}${location.search}`
  const dayStart = localTime(day, '00:00')
  const dayEnd = localTime(addDays(day, 1), '00:00')
  const events = eventsOnDay(data.occurrences, comp.id, day)
  const active = events.filter(isTrainingSession)
  const next = upcoming(active, now)
  const intervals = eventIntervals(events)
  const gapBefore = new Map(intervals.map((g) => [g.before.key, g]))
  const planned = plannedForDay(data.planned, data.occurrences, comp.id, day)
  const loggedPlans = planned.filter((p) => p.logged).length
  const fluids = period.days.find((d) => d.date === day)?.tallies.fluids
  const last = active.at(-1)
  const defaultTime = last ? new Date(last.end + 60 * 60_000) : null
  const pad = (n: number) => String(n).padStart(2, '0')
  const phase = competitionPhase(comp, today)
  const isToday = day === today

  const dayNav = (
    <nav className="daynav fuel__daynav comp__daynav" aria-label="Competition day">
      <button type="button" className="btn btn--ghost" aria-label="Previous day" disabled={index <= 0} onClick={() => go(days[index - 1])}>
        ‹
      </button>
      <label className="daynav__date">
        <span className="visually-hidden">Competition day</span>
        <select value={day} onChange={(e) => go(e.target.value)}>
          {days.map((d, i) => (
            <option key={d} value={d}>
              Day {i + 1} of {days.length} · {formatDay(d)}
              {d === today ? ' (today)' : ''}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn btn--ghost" aria-label="Next day" disabled={index >= days.length - 1} onClick={() => go(days[index + 1])}>
        ›
      </button>
    </nav>
  )

  const eventsCard = (
    <section className="card" aria-labelledby="events-title">
      <h2 className="card__title card__title--icon" id="events-title">
        <TrophyIcon /> Events · {formatDay(day)}
      </h2>
      {events.length === 0 ? (
        <p className="note">No events on this day yet. Add them with an estimated time if the exact time isn't known.</p>
      ) : (
        <ul className="sessions">
          {events.map((o) => {
            const g = gapBefore.get(o.key)
            return [
              g && <IntervalNote key={`${o.key}-gap`} minutes={g.minutes} estimated={g.estimated} />,
              <SessionRow key={o.key} o={o} shiftButtons />,
            ]
          })}
        </ul>
      )}
      {events.length > 0 && <p className="note">Moving an event also moves plans set relative to it (“30 min after Match 1”). Plans with their own clock time stay where they are.</p>}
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
          <button type="button" className="btn btn--secondary" onClick={() => setAdding(true)}>
            <PlusIcon /> Add event
          </button>
        </p>
      )}
    </section>
  )

  const addPlan = (
    <button type="button" className="btn btn--secondary" onClick={() => setSheet('plan')}>
      <PlusIcon /> Add to plan
    </button>
  )

  return (
    <div className={visual ? 'page fuel comp' : 'page fuel fuel--data comp comp--data'}>
      <header>
        <p className="note">
          <Link to="/activity/competition">‹ Competitions</Link>
        </p>
        <h1 className="page__title">{comp.name}</h1>
        <p className="page__subtitle">
          {comp.sport} · {dateRange(comp)} · {PHASE_LABEL[phase]}
        </p>
      </header>
      <ActivityTabs />
      {dayNav}

      {visual ? (
        <>
          <ArtBanner
            art={themeById(settings.theme).style.art}
            title={days.length > 1 ? `Day ${index + 1} of ${days.length}` : 'Competition day'}
            titleId="comp-day-banner"
            action={
              <button type="button" className="btn" onClick={() => setSheet('plan')}>
                Add to plan
              </button>
            }
          >
            <p className="fuel__date">{isToday ? `Today, ${formatDay(day)}` : formatDay(day)}</p>
            <p>{active.length ? active.map((o) => `${sessionTitle(o)} ${o.timeUncertain ? 'about ' : ''}${timeText(o.start)}`).join(' · ') : 'No events scheduled on this day yet.'}</p>
          </ArtBanner>

          <ul className="comp__tiles" aria-label="This day at a glance">
            <li className="comp__tile">
              <TrophyIcon />
              <span className="comp__tile-label">Next event</span>
              <strong>{next ? (next.start <= now ? 'In progress' : `${next.timeUncertain ? '~' : ''}${timeText(next.start)}`) : '—'}</strong>
              <span className="muted">{next ? `${sessionTitle(next)}${next.start > now ? ` · ${relativeText(next.start, now)}` : ''}` : active.length ? 'No more today' : 'None scheduled'}</span>
            </li>
            <li className="comp__tile">
              <CalendarIcon />
              <span className="comp__tile-label">Day</span>
              <strong>
                {index + 1} of {days.length}
              </strong>
              <span className="muted">{formatDay(day)}</span>
            </li>
            <li className="comp__tile">
              <UtensilsIcon />
              <span className="comp__tile-label">Planned items</span>
              <strong>{planned.length}</strong>
              <span className="muted">{planned.length ? `${loggedPlans} logged` : 'None yet'}</span>
            </li>
            <li className="comp__tile">
              <DropIcon />
              <span className="comp__tile-label">Fluids recorded</span>
              <strong>{fluids && fluids.relevant > 0 ? <TallyAmount t={fluids} system={settings.measurement} /> : 'Nothing recorded'}</strong>
              <span className="muted">Logged drinks only</span>
            </li>
          </ul>

          <TimelineCard data={data} range={{ from: dayStart, to: dayEnd }} title="Competition timeline" action={addPlan} />
          {eventsCard}
          {(next ? [next, ...active.filter((o) => o.key !== next.key)] : active).map((o) => (
            <SessionContextCard key={o.key} o={o} data={data} />
          ))}
        </>
      ) : (
        <>
          <section className="card" aria-labelledby="comp-sched">
            <h2 className="card__title" id="comp-sched">
              Schedule · Day {index + 1} of {days.length}
            </h2>
            {events.length === 0 ? (
              <p className="note">No events on this day.</p>
            ) : (
              <div className="table-wrap">
                <table className="fuel-table">
                  <thead>
                    <tr>
                      <th scope="col">Start</th>
                      <th scope="col">Event</th>
                      <th scope="col">Duration</th>
                      <th scope="col">Since previous</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((o) => {
                      const g = gapBefore.get(o.key)
                      return (
                        <tr key={o.key} className={`status-row--${o.status}`}>
                          <td>
                            {o.timeUncertain ? '~' : ''}
                            {timeText(o.start)}
                            {o.timeUncertain && <span className="muted"> est.</span>}
                          </td>
                          <td>{sessionTitle(o)}</td>
                          <td>{o.status === 'completed' && o.actualDurationMin !== undefined ? `${formatDuration(o.actualDurationMin)} actual` : formatDuration(o.plannedDurationMin)}</td>
                          <td>{g ? (g.minutes < 0 ? 'Overlaps' : `${formatDuration(g.minutes)}${g.estimated ? ' (est.)' : ''}`) : '—'}</td>
                          <td>{STATUS_LABEL[o.status]}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="note">
              {active.length} active event{active.length === 1 ? '' : 's'} · {planned.length} planned item{planned.length === 1 ? '' : 's'} ({loggedPlans} logged). Intervals run from the end of one event to the start of the next.
            </p>
          </section>
          <DataIntake data={data} date={day} training={active} system={settings.measurement} period={period} keys={['energy', 'carbohydrate', 'protein', 'fluids']} />
          <TimelineCard data={data} range={{ from: dayStart, to: dayEnd }} title="Timeline" action={addPlan} />
          {eventsCard}
          {active.map((o) => (
            <SessionContextCard key={o.key} o={o} data={data} />
          ))}
          {whole && days.length > 1 && <CompetitionRecord comp={comp} days={days} whole={whole} onPick={go} />}
        </>
      )}

      {isToday ? (
        <QuickFuel from={here} />
      ) : (
        <p className="note">{day < today ? 'This day has passed. Recorded entries for it are in your journal.' : 'Quick logging appears here on the day itself; you can plan food and drinks for it now.'}</p>
      )}

      {comp.notes && (
        <section className="card" aria-labelledby="comp-notes">
          <h2 className="card__title" id="comp-notes">
            Notes
          </h2>
          <p className="comp__notes">{comp.notes}</p>
        </section>
      )}

      <nav className="fuel__links" aria-label="Competition shortcuts">
        {isToday && (
          <Link className="fuel__link" to={withReturn('/scan', here)}>
            <CameraIcon /> Scan food
          </Link>
        )}
        <Link className="fuel__link" to={`/activity?date=${day}#fueling-guide`}>
          <BookIcon /> Fueling guide
        </Link>
        <Link className="fuel__link" to="/settings/sources">
          <ChartIcon /> Science &amp; sources
        </Link>
      </nav>

      <p className="row">
        <button type="button" className="btn btn--ghost" onClick={() => setSheet('edit')}>
          Edit competition
        </button>
        <button type="button" className="btn btn--danger" onClick={() => setSheet('delete')}>
          Delete competition
        </button>
      </p>

      <AboutFueling profile={profile} open={!visual} />
      <p className="note">Prosper has no weigh-in, weight-class or weight-cutting tools; competition mode is about food, drinks and timing.</p>

      <Sheet open={sheet === 'plan'} title="Plan food or a drink" onClose={() => setSheet(null)}>
        {sheet === 'plan' && <PlannedForm date={day} sessions={active} competitionId={comp.id} onDone={() => setSheet(null)} />}
      </Sheet>
      <Sheet open={sheet === 'edit'} title="Edit competition" onClose={() => setSheet(null)}>
        {sheet === 'edit' && <CompetitionEditor comp={comp} onDone={() => setSheet(null)} />}
      </Sheet>
      <Sheet open={sheet === 'delete'} title={`Delete ${comp.name}?`} onClose={() => setSheet(null)}>
        {sheet === 'delete' && (
          <div className="form">
            <p>This removes the competition, its events and the food plans made for it. Your food journal is not affected: everything you recorded stays.</p>
            <div className="row">
              <button
                type="button"
                className="btn btn--danger"
                onClick={async () => {
                  await deleteCompetition(comp.id)
                  navigate('/activity/competition', { replace: true })
                }}
              >
                Delete competition
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => setSheet(null)}>
                Keep it
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  )
}

function IntervalNote({ minutes, estimated }: { minutes: number; estimated: boolean }) {
  return <li className="note gap">{minutes >= 0 ? `${formatDuration(minutes)} between events${estimated ? ' (estimated)' : ''}` : 'Overlaps the previous event — check the times.'}</li>
}

/** Data: every day of the competition with its events and recorded amounts (actual records only). */
function CompetitionRecord({ comp, days, whole, onPick }: { comp: Competition; days: string[]; whole: NonNullable<ReturnType<typeof usePeriod>>; onPick: (d: string) => void }) {
  const { measurement: system } = useSettings()
  // Active events per day from the schedule engine (moved events count on their new day).
  const counts = useLiveQuery(async () => {
    const m = new Map<string, number>()
    for (const o of expandOccurrences(await listPlans(), await listOverrides(), comp.startDate, comp.endDate)) if (o.competitionId === comp.id && isTrainingSession(o)) m.set(o.date, (m.get(o.date) ?? 0) + 1)
    return m
  }, [comp.id, comp.startDate, comp.endDate])
  const byDay = new Map(whole.days.map((d) => [d.date, d]))
  return (
    <section className="card" aria-labelledby="comp-record">
      <h2 className="card__title" id="comp-record">
        All days
      </h2>
      <div className="table-wrap">
        <table className="fuel-table">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Events</th>
              <th scope="col">Carbohydrate</th>
              <th scope="col">Protein</th>
              <th scope="col">Fluids</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => {
              const n = byDay.get(d)
              return (
                <tr key={d}>
                  <th scope="row">
                    <button type="button" className="linklike" onClick={() => onPick(d)}>
                      Day {i + 1} · {formatDay(d)}
                    </button>
                  </th>
                  <td>{counts?.get(d) ?? 0}</td>
                  {!n || n.entryCount === 0 ? (
                    <td colSpan={3} className="muted">
                      Nothing recorded
                    </td>
                  ) : (
                    (['carbohydrate', 'protein', 'fluids'] as const).map((k) => (
                      <td key={k}>
                        <TallyAmount t={n.tallies[k]} system={system} />
                      </td>
                    ))
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="note">Recorded amounts are only what was logged; “≥” means some entries lack a value. Nothing recorded is not the same as nothing eaten.</p>
    </section>
  )
}
