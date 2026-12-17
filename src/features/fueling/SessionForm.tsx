import { useState } from 'react'
import { useSettings } from '../../data/useSettings'
import { WEEKDAYS } from './format'
import { INTENSITY_LABELS, SESSION_TYPE_LABELS, validatePlan, type ActivityPlan, type Intensity, type SessionType } from '../../domain/athletic/schedule'

export type PlanInput = Omit<ActivityPlan, 'id' | 'createdAt' | 'updatedAt'>

/** Add or edit a session (one-time or weekly). Minimal required fields: sport, date, time, minutes. */
export function SessionForm({
  initial,
  onSubmit,
  onCancel,
  submitLabel = 'Save session',
  allowRepeat = true,
  competition = false,
}: {
  initial: PlanInput
  onSubmit: (p: PlanInput) => void | Promise<void>
  onCancel?: () => void
  submitLabel?: string
  allowRepeat?: boolean
  competition?: boolean
}) {
  const { profile } = useSettings()
  const [p, setP] = useState<PlanInput>(initial)
  const [minutes, setMinutes] = useState(String(initial.durationMin || ''))
  const [repeat, setRepeat] = useState(Boolean(initial.recurrence))
  const [tried, setTried] = useState(false)
  const set = (patch: Partial<PlanInput>) => setP((x) => ({ ...x, ...patch }))
  const plan: PlanInput = {
    ...p,
    sport: p.sport.trim(),
    durationMin: p.type === 'rest' ? Number(minutes) || 0 : Number(minutes),
    recurrence: repeat ? { weekdays: p.recurrence?.weekdays ?? [new Date(`${p.date}T12:00`).getDay()], ...(p.recurrence?.until ? { until: p.recurrence.until } : {}) } : undefined,
  }
  if (!repeat) delete plan.recurrence
  const errors = validatePlan(plan)
  const bad = Object.keys(errors).length > 0
  const sports = profile?.sports ?? []
  const days = plan.recurrence?.weekdays ?? []

  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault()
        setTried(true)
        if (!bad) await onSubmit(plan)
      }}
    >
      <div className="form__grid">
        <label className="field">
          Sport or activity
          <input value={p.sport} onChange={(e) => set({ sport: e.target.value })} list="sport-list" placeholder="e.g. Wrestling" aria-invalid={tried && !!errors.sport} />
          <datalist id="sport-list">
            {sports.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <label className="field">
          Type
          <select value={p.type} onChange={(e) => set({ type: e.target.value as SessionType })}>
            {(Object.keys(SESSION_TYPE_LABELS) as SessionType[]).map((t) => (
              <option key={t} value={t}>{SESSION_TYPE_LABELS[t]}</option>
            ))}
          </select>
        </label>
      </div>
      {sports.length > 0 && (
        <div className="chips" aria-label="Your sports">
          {sports.map((s) => (
            <button key={s} type="button" className={p.sport === s ? 'chip chip--on' : 'chip'} onClick={() => set({ sport: s })}>
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="form__grid">
        <label className="field">
          Date
          <input type="date" value={p.date} onChange={(e) => set({ date: e.target.value })} aria-invalid={tried && !!errors.date} />
        </label>
        <label className="field">
          Start
          <input type="time" value={p.time} onChange={(e) => set({ time: e.target.value })} aria-invalid={tried && !!errors.time} />
        </label>
        <label className="field">
          Minutes
          <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} aria-invalid={tried && !!errors.duration} />
        </label>
        <label className="field">
          Intensity (your call)
          <select value={p.intensity ?? ''} onChange={(e) => set({ intensity: (e.target.value || undefined) as Intensity | undefined })}>
            <option value="">Not set</option>
            {(Object.keys(INTENSITY_LABELS) as Intensity[]).map((i) => (
              <option key={i} value={i}>{INTENSITY_LABELS[i]}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="checks">
        {competition && (
          <label className="check">
            <input type="checkbox" checked={Boolean(p.timeUncertain)} onChange={(e) => set({ timeUncertain: e.target.checked || undefined })} />
            Start time is an estimate
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={Boolean(p.heat)} onChange={(e) => set({ heat: e.target.checked || undefined })} />
          Hot or humid conditions
        </label>
        {allowRepeat && (
          <label className="check">
            <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
            Repeats weekly
          </label>
        )}
      </div>
      {repeat && (
        <fieldset className="field">
          <legend>Repeats on</legend>
          <div className="chips">
            {WEEKDAYS.map((w, i) => (
              <button
                key={w}
                type="button"
                className={days.includes(i) ? 'chip chip--on' : 'chip'}
                aria-pressed={days.includes(i)}
                onClick={() => set({ recurrence: { ...plan.recurrence, weekdays: days.includes(i) ? days.filter((d) => d !== i) : [...days, i].sort() } })}
              >
                {w}
              </button>
            ))}
          </div>
          <label className="field">
            Until (optional)
            <input type="date" value={p.recurrence?.until ?? ''} onChange={(e) => set({ recurrence: { weekdays: days, ...(e.target.value ? { until: e.target.value } : {}) } })} />
          </label>
        </fieldset>
      )}
      <label className="field">
        Notes (optional)
        <input value={p.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} maxLength={500} />
      </label>
      {tried && bad && (
        <p className="note model__error" role="alert">
          {Object.values(errors).join(' ')}
        </p>
      )}
      <div className="row">
        <button type="submit" className="btn">{submitLabel}</button>
        {onCancel && (
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
