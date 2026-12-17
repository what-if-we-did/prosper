import { useState } from 'react'
import { Link } from 'react-router'
import { resetOccurrence, updateOccurrence } from '../../data/athleticRepository'
import { formatDuration, INTENSITY_LABELS, type Occurrence } from '../../domain/athletic/schedule'
import { sessionTitle, timeText } from './useFueling'

const STATUS_LABEL = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' } as const

/** Compact session with quick actions: done (actual minutes), cancel, move. */
export function SessionRow({ o, editLink = true, shiftButtons = false }: { o: Occurrence; editLink?: boolean; shiftButtons?: boolean }) {
  const [mode, setMode] = useState<'none' | 'done' | 'move'>('none')
  const [actual, setActual] = useState(String(o.actualDurationMin ?? o.plannedDurationMin))
  const [date, setDate] = useState(o.date)
  const [time, setTime] = useState(o.time)
  const upd = (patch: Parameters<typeof updateOccurrence>[2]) => updateOccurrence(o.planId, o.originalDate, patch)
  const shift = (min: number) => {
    const d = new Date(o.start + min * 60_000)
    const pad = (n: number) => String(n).padStart(2, '0')
    void upd({ newDate: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, newTime: `${pad(d.getHours())}:${pad(d.getMinutes())}` })
  }

  return (
    <li className={`session session--${o.status}`}>
      <div className="session__main">
        <span className="session__time">
          {o.timeUncertain ? '~' : ''}
          {timeText(o.start)}
        </span>
        <span className="session__name">
          {sessionTitle(o)}
          <span className="muted">
            {' '}
            · {o.status === 'completed' && o.actualDurationMin !== undefined ? `${formatDuration(o.actualDurationMin)} (actual)` : formatDuration(o.plannedDurationMin)}
            {o.intensity ? ` · ${INTENSITY_LABELS[o.intensity]}` : ''}
            {o.heat ? ' · Heat' : ''}
            {o.recurring ? ' · Weekly' : ''}
            {o.rescheduled ? ' · Moved' : ''}
            {o.timeUncertain ? ' · Estimated time' : ''}
          </span>
        </span>
        <span className={`badge badge--context status--${o.status}`}>{STATUS_LABEL[o.status]}</span>
      </div>
      {o.notes && <p className="note">{o.notes}</p>}
      <div className="row session__actions">
        {o.status === 'scheduled' && o.type !== 'rest' && (
          <button type="button" className="btn btn--secondary" onClick={() => setMode(mode === 'done' ? 'none' : 'done')} aria-expanded={mode === 'done'}>
            Done
          </button>
        )}
        {o.status !== 'cancelled' ? (
          <button type="button" className="btn btn--ghost" onClick={() => void upd({ status: 'cancelled' })}>
            Cancel
          </button>
        ) : (
          <button type="button" className="btn btn--ghost" onClick={() => void upd({ status: undefined })}>
            Restore
          </button>
        )}
        {o.status === 'completed' && (
          <button type="button" className="btn btn--ghost" onClick={() => void upd({ status: undefined, actualDurationMin: undefined })}>
            Not done
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={() => setMode(mode === 'move' ? 'none' : 'move')} aria-expanded={mode === 'move'}>
          Move
        </button>
        {shiftButtons && o.status === 'scheduled' && (
          <>
            <button type="button" className="btn btn--ghost" onClick={() => shift(-15)} aria-label="15 minutes earlier">
              −15
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => shift(15)} aria-label="15 minutes later">
              +15
            </button>
          </>
        )}
        {editLink && (
          <Link className="btn btn--ghost" to={`/nutrition/fueling/schedule?edit=${encodeURIComponent(o.planId)}&date=${o.originalDate}`}>
            Edit
          </Link>
        )}
      </div>
      {mode === 'done' && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            const n = Number(actual)
            void upd({ status: 'completed', actualDurationMin: Number.isInteger(n) && n > 0 && n <= 1440 ? n : undefined })
            setMode('none')
          }}
        >
          <label className="field">
            Actual minutes (optional)
            <input inputMode="numeric" value={actual} onChange={(e) => setActual(e.target.value.replace(/\D/g, ''))} />
          </label>
          <button type="submit" className="btn">Mark completed</button>
        </form>
      )}
      {mode === 'move' && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            if (!date || !time) return
            void upd({ newDate: date === o.originalDate ? undefined : date, newTime: time })
            setMode('none')
          }}
        >
          <label className="field">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            Start
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <button type="submit" className="btn">Move</button>
          {o.rescheduled && (
            <button type="button" className="btn btn--ghost" onClick={() => void resetOccurrence(o.planId, o.originalDate)}>
              Undo changes
            </button>
          )}
        </form>
      )}
    </li>
  )
}
