import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { changeFrom, deletePlan, listPlans, savePlan, updateOccurrence } from '../../data/athleticRepository'
import { formatDuration, INTENSITY_LABELS, SESSION_TYPE_LABELS, type ActivityPlan } from '../../domain/athletic/schedule'
import { toLocalDate } from '../../lib/dates'
import { SessionForm, type PlanInput } from './SessionForm'
import { WEEKDAYS } from './format'

const blankPlan = (date: string, sport = ''): PlanInput => ({ sport, type: 'practice', date, time: '15:30', durationMin: 90 })

/** Sessions: add one-time or weekly sessions, edit or delete them. Competition events are managed in competition mode. */
export function SchedulePage() {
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
        <p className="note">
          <Link to="/nutrition/fueling">‹ Fueling</Link>
        </p>
        <h1 className="page__title">Activity schedule</h1>
        <p className="page__subtitle">Practices, training and events. Weekly sessions are stored once as a rule.</p>
      </header>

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
                if (!window.confirm('Delete this session and all its repeats? Your food journal is not affected.')) return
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
          <Link className="btn btn--secondary" to="/nutrition/fueling/competition/new">
            New competition
          </Link>
        </p>
      )}

      <PlanList title="Weekly" plans={weekly} empty="No weekly sessions. Add a practice and choose “Repeats weekly”." />
      <PlanList title="Upcoming one-time sessions" plans={oneTime} empty="No one-time sessions coming up." />
      {ended.length > 0 && (
        <details className="card">
          <summary className="card__title">Past and ended ({ended.length})</summary>
          <PlanList plans={ended} />
        </details>
      )}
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
