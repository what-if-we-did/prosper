import { useLiveQuery } from '../../data/useLiveQuery'
import { useConfirm } from '../../ui/useConfirm'
import { useState } from 'react'
import { ActivityTabs } from './ActivityTabs'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { changeFrom, deletePlan, listOverrides, listPlans, savePlan, updateOccurrence } from '../../data/athleticRepository'
import { useSettings } from '../../data/useSettings'
import { dayActivity, filterOccurrences, monthDates, shiftMonth, weekOf, type OccurrenceFilter } from '../../domain/athletic/activityDay'
import { addDays, expandOccurrences, formatDuration, INTENSITY_LABELS, isDate, SESSION_TYPE_LABELS, type ActivityPlan, type Occurrence, type OccurrenceStatus, type SessionType } from '../../domain/athletic/schedule'
import { formatDay } from '../../lib/dates'
import { sessionTitle, timeText } from './useFueling'
import { toLocalDate } from '../../lib/dates'
import { SessionForm, type PlanInput } from './SessionForm'
import { WEEKDAYS } from './format'

const blankPlan = (date: string, sport = ''): PlanInput => ({ sport, type: 'practice', date, time: '15:30', durationMin: 90 })

/** Sessions: add one-time or weekly sessions, edit or delete them. Competition events are managed in competition mode. */
export function SchedulePage() {
  const [confirmUi, confirm] = useConfirm()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const today = toLocalDate()
  const plans = useLiveQuery(listPlans, [])
  const editId = params.get('edit')
  const occDate = params.get('date') ?? undefined
  const adding = params.get('new') === '1'
  const [scope, setScope] = useState<'one' | 'later' | 'all'>('one')
  const editing = plans?.find((p) => p.id === editId)
  const close = () => setParams({}, { replace: true })

  if (!plans) return null
  const weekly = plans.filter((p) => p.recurrence && !p.competitionId && (!p.recurrence.until || p.recurrence.until >= today))
  const oneTime = plans.filter((p) => !p.recurrence && !p.competitionId && p.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  const ended = plans.filter((p) => !p.competitionId && ((p.recurrence?.until && p.recurrence.until < today) || (!p.recurrence && p.date < today)))

  async function saveEdit(input: PlanInput, plan: ActivityPlan) {
    if (plan.recurrence && occDate && scope === 'one') {
      // Only this occurrence: an exception; the weekly rule is unchanged.
      await updateOccurrence(plan.id, occDate, {
        newDate: input.date !== occDate ? input.date : undefined,
        newTime: input.time !== plan.time ? input.time : undefined,
        durationMin: input.durationMin !== plan.durationMin ? input.durationMin : undefined,
        intensity: input.intensity,
        heat: input.heat,
        notes: input.notes,
      })
    } else if (plan.recurrence && occDate && scope === 'later') await changeFrom(plan, occDate, input)
    else await savePlan({ ...input, id: plan.id, competitionId: plan.competitionId })
    navigate(-1)
  }

  return (
    <div className="page">
      <header>
        <h1 className="page__title">Activity schedule</h1>
        <p className="page__subtitle">Practices, training and events. Weekly sessions are stored once as a rule.</p>
      </header>
      <ActivityTabs />

      {editing ? (
        <section className="card" aria-label="Edit session">
          <h2 className="card__title">Edit {editing.sport}</h2>
          {editing.recurrence && occDate && (
            <fieldset className="field">
              <legend>Change</legend>
              <div className="chips">
                {(
                  [
                    ['one', `Only ${occDate}`],
                    ['later', 'This and later sessions'],
                    ['all', 'Every session'],
                  ] as const
                ).map(([k, label]) => (
                  <button key={k} type="button" className={scope === k ? 'chip chip--on' : 'chip'} aria-pressed={scope === k} onClick={() => setScope(k)}>
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <SessionForm
            key={`${editing.id}-${scope}`}
            initial={{ ...editing, ...(editing.recurrence && occDate && scope !== 'all' ? { date: occDate } : {}) }}
            allowRepeat={!(editing.recurrence && occDate && scope === 'one')}
            competition={Boolean(editing.competitionId)}
            onSubmit={(input) => saveEdit(input, editing)}
            onCancel={() => navigate(-1)}
          />
          <p className="row">
            <button
              type="button"
              className="btn btn--danger"
              onClick={async () => {
                if (!(await confirm({ title: 'Delete this session?', body: <p>The session and all its repeats are deleted, with their changes and links. Food plans and your food journal are kept.</p>, action: 'Delete session', danger: true }))) return
                await deletePlan(editing.id)
                navigate(-1)
              }}
            >
              Delete session
            </button>
            {editing.recurrence && occDate && (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={async () => {
                  await updateOccurrence(editing.id, occDate, { status: 'cancelled' })
                  navigate(-1)
                }}
              >
                Skip {occDate} only
              </button>
            )}
          </p>
        </section>
      ) : adding ? (
        <section className="card" aria-label="New session">
          <h2 className="card__title">New session</h2>
          <SessionForm
            initial={blankPlan(params.get('day') ?? today, '')}
            onSubmit={async (input) => {
              await savePlan(input)
              close()
            }}
            onCancel={close}
          />
        </section>
      ) : (
        <p className="row">
          <button type="button" className="btn" onClick={() => setParams({ new: '1' })}>
            Add session
          </button>
          <Link className="btn btn--secondary" to="/activity/competition/new">
            New competition
          </Link>
        </p>
      )}

      {!editing && !adding && <ScheduleCalendar plans={plans} />}

      <PlanList title="Weekly" plans={weekly} empty="No weekly sessions. Add a practice and choose “Repeats weekly”." />
      <PlanList title="Upcoming one-time sessions" plans={oneTime} empty="No one-time sessions coming up." />
      {ended.length > 0 && (
        <details className="card">
          <summary className="card__title">Past and ended ({ended.length})</summary>
          <PlanList plans={ended} />
        </details>
      )}
      {confirmUi}
    </div>
  )
}

function PlanList({ title, plans, empty }: { title?: string; plans: ActivityPlan[]; empty?: string }) {
  const body =
    plans.length === 0 ? (
      <p className="note">{empty}</p>
    ) : (
      <ul className="sessions">
        {plans.map((p) => (
          <li key={p.id} className="session">
            <div className="session__main">
              <span className="session__time">{p.time}</span>
              <span className="session__name">
                {p.sport} · {SESSION_TYPE_LABELS[p.type]}
                <span className="muted">
                  {' '}
                  · {formatDuration(p.durationMin)}
                  {p.intensity ? ` · ${INTENSITY_LABELS[p.intensity]}` : ''}
                  {p.recurrence ? ` · ${p.recurrence.weekdays.map((d) => WEEKDAYS[d]).join(', ')} from ${p.date}${p.recurrence.until ? ` until ${p.recurrence.until}` : ''}` : ` · ${p.date}`}
                </span>
              </span>
              <Link className="btn btn--ghost" to={`?edit=${encodeURIComponent(p.id)}`}>
                Edit
              </Link>
            </div>
          </li>
        ))}
      </ul>
    )
  return title ? (
    <section className="card" aria-label={title}>
      <h2 className="card__title">{title}</h2>
      {body}
    </section>
  ) : (
    body
  )
}

const STATUS = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' } as const
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/**
 * The schedule as a calendar: Visual is a week of activity cards; Data is a
 * week or month table with filters. Selecting a session opens its fueling
 * day; editing keeps the existing one / this and later / every session choice.
 */
function ScheduleCalendar({ plans }: { plans: ActivityPlan[] }) {
  const { view } = useSettings()
  const [params, setParams] = useSearchParams()
  const today = toLocalDate()
  const anchor = isDate(params.get('week')) ? params.get('week')! : today
  const span = view === 'data' && params.get('span') === 'month' ? 'month' : 'week'
  const month = /^\d{4}-\d{2}$/.test(params.get('month') ?? '') ? params.get('month')! : anchor.slice(0, 7)
  const dates = span === 'month' ? monthDates(month) : weekOf(anchor)
  const overrides = useLiveQuery(listOverrides, [])
  const [filter, setFilter] = useState<OccurrenceFilter>({ type: 'all', status: 'all' })
  if (!overrides) return null
  const occ = expandOccurrences(plans, overrides, dates[0], dates[dates.length - 1]).filter((o) => o.date >= dates[0] && o.date <= dates[dates.length - 1])
  const shown = filterOccurrences(occ, filter).sort((a, b) => a.start - b.start)
  const sports = [...new Set(occ.map((o) => o.sport))].sort()
  const set = (patch: Record<string, string>) => setParams({ ...Object.fromEntries(params), ...patch }, { replace: true })
  const move = (by: number) => (span === 'month' ? set({ month: shiftMonth(month, by), span: 'month' }) : set({ week: addDays(anchor, by * 7) }))
  const label = span === 'month' ? new Date(`${month}-01T12:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : `${formatDay(dates[0])} – ${formatDay(dates[6])}`

  const nav = (
    <div className="sched__nav">
      <button type="button" className="btn btn--ghost" aria-label={span === 'month' ? 'Previous month' : 'Previous week'} onClick={() => move(-1)}>
        ‹
      </button>
      <span className="sched__label">{label}</span>
      <button type="button" className="btn btn--ghost" aria-label={span === 'month' ? 'Next month' : 'Next week'} onClick={() => move(1)}>
        ›
      </button>
      {!dates.includes(today) && (
        <button type="button" className="btn btn--secondary" onClick={() => setParams({}, { replace: true })}>
          This week
        </button>
      )}
    </div>
  )

  if (view !== 'data') {
    return (
      <section className="card sched" aria-labelledby="sched-week">
        <h2 className="card__title" id="sched-week">
          Week schedule
        </h2>
        {nav}
        <ol className="sched-week">
          {dates.map((d) => {
            const day = dayActivity(occ, d)
            return (
              <li key={d} className={d === today ? 'sched-day sched-day--today' : 'sched-day'}>
                <Link className="sched-day__head" to={`/activity?date=${d}`} aria-label={`Fueling for ${formatDay(d)}`}>
                  <span className="sched-day__dow">{DOW[new Date(`${d}T12:00`).getDay()]}</span>
                  <span className="sched-day__n">{Number(d.slice(8))}</span>
                </Link>
                {day.all.length === 0 ? (
                  <span className="sched-day__none">No activity</span>
                ) : (
                  <ul className="sched-day__list">
                    {day.all.map((o) => (
                      <li key={o.key}>
                        <Link className={`sched-card sched-card--${o.status}${o.type === 'rest' ? ' sched-card--rest' : ''}`} to={`/activity?date=${o.date}`}>
                          <span className="sched-card__time">
                            {o.timeUncertain ? '~' : ''}
                            {o.type === 'rest' ? 'Rest' : timeText(o.start)}
                          </span>
                          <span className="sched-card__name">{o.type === 'rest' ? o.sport : sessionTitle(o)}</span>
                          <span className="sched-card__meta">
                            {o.type !== 'rest' && formatDuration(o.durationMin)}
                            {o.status !== 'scheduled' ? ` · ${STATUS[o.status]}` : ''}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ol>
        <p className="note">Tap a day or session for its fueling timeline. Edit a session from its fueling day or the lists below.</p>
      </section>
    )
  }

  return (
    <section className="card sched sched--data" aria-labelledby="sched-table">
      <h2 className="card__title" id="sched-table">
        {span === 'month' ? 'Month' : 'Week'}
      </h2>
      <div className="chips" role="group" aria-label="Period">
        {(['week', 'month'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={span === k} className={span === k ? 'chip chip--on' : 'chip'} onClick={() => setParams(k === 'month' ? { span: 'month', month: anchor.slice(0, 7) } : { week: anchor }, { replace: true })}>
            {k === 'week' ? 'Week' : 'Month'}
          </button>
        ))}
      </div>
      {nav}
      <div className="sched__filters">
        <label className="field">
          Sport
          <select value={filter.sport ?? ''} onChange={(e) => setFilter({ ...filter, sport: e.target.value || undefined })}>
            <option value="">All</option>
            {sports.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Type
          <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value as SessionType | 'all' })}>
            <option value="all">All</option>
            {(Object.keys(SESSION_TYPE_LABELS) as SessionType[]).map((t) => (
              <option key={t} value={t}>
                {SESSION_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Status
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value as OccurrenceStatus | 'all' })}>
            <option value="all">All</option>
            {(Object.keys(STATUS) as OccurrenceStatus[]).map((t) => (
              <option key={t} value={t}>
                {STATUS[t]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {shown.length === 0 ? (
        <p className="note">No sessions match in this {span}.</p>
      ) : (
        <div className="table-wrap">
          <table className="fuel-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Time</th>
                <th scope="col">Session</th>
                <th scope="col">Duration</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <OccRow key={o.key} o={o} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="note">
        {shown.length} of {occ.length} sessions shown. Weekly sessions appear on each of their days; moved sessions appear on their new date.
      </p>
    </section>
  )
}

function OccRow({ o }: { o: Occurrence }) {
  return (
    <tr className={`status-row--${o.status}`}>
      <td>
        <Link to={`/activity?date=${o.date}`}>{formatDay(o.date).replace(/^\w+, /, '')}</Link>
      </td>
      <td>
        {o.type === 'rest' ? '—' : `${o.timeUncertain ? '~' : ''}${timeText(o.start)}`}
      </td>
      <td>
        {o.sport} <span className="muted">{SESSION_TYPE_LABELS[o.type]}{o.intensity ? ` · ${INTENSITY_LABELS[o.intensity]}` : ''}{o.recurring ? ' · weekly' : ''}{o.rescheduled ? ' · moved' : ''}</span>
      </td>
      <td>{o.type === 'rest' ? '—' : formatDuration(o.durationMin)}</td>
      <td>{STATUS[o.status]}</td>
      <td>
        <Link to={`/activity/schedule?edit=${encodeURIComponent(o.planId)}&date=${o.originalDate}`}>Edit</Link>
      </td>
    </tr>
  )
}
