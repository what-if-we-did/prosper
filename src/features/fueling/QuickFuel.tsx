import { useState } from 'react'
import { Link } from 'react-router'
import { addEntry } from '../../data/journalRepository'
import { savePlanned } from '../../data/athleticRepository'
import { useSettings } from '../../data/useSettings'
import { draftFromReference } from '../../domain/entryDraft'
import type { JournalEntry } from '../../domain/journal'
import { buildWaterEntry } from '../../domain/manualEntry'
import { formatVolume, hydrationShortcuts } from '../../domain/measurement'
import { relogDraft } from '../../domain/saved'
import { isTime, type Occurrence } from '../../domain/athletic/schedule'
import { PLANNED_KIND_LABELS, type PlannedKind } from '../../domain/athletic/timeline'
import { EntryForm } from '../journal/EntryForm'
import { QuickLog } from '../today/QuickLog'
import { sessionTitle, timeText } from './useFueling'

/** Log food, water, favorites and saved meals without leaving Fueling (same confirm-first flow as Today). */
export function QuickFuel() {
  const settings = useSettings()
  const [form, setForm] = useState<{ key: number; entry?: JournalEntry } | null>(null)
  const open = (entry?: JournalEntry) => setForm({ key: Date.now(), entry })
  const close = () => setForm(null)
  return (
    <section className="card" aria-label="Log food or drink">
      <h2 className="card__title">Log what you eat and drink</h2>
      <div className="row">
        <button type="button" className="btn" onClick={() => (form ? close() : open())} aria-expanded={Boolean(form)}>
          {form ? 'Close' : 'Log food or drink'}
        </button>
        <Link className="btn btn--secondary" to="/scan">
          Scan
        </Link>
      </div>
      <div className="row" role="group" aria-label="Add water">
        {hydrationShortcuts(settings).map((ml) => (
          <button key={ml} type="button" className="btn btn--gold" onClick={() => void addEntry(buildWaterEntry(ml))}>
            + {formatVolume(ml, settings.measurement).text} water
          </button>
        ))}
      </div>
      {form ? (
        <EntryForm
          key={form.key}
          mode="new"
          prior={form.entry}
          initial={form.entry ? relogDraft(form.entry) : draftFromReference('', undefined, { system: settings.measurement })}
          showActivity={false}
          onSaved={close}
          onCancel={close}
        />
      ) : (
        <QuickLog onPick={open} />
      )}
    </section>
  )
}

/** Plan a meal, snack or drink — anchored to a session so it moves with it, or at a set time. */
export function PlannedForm({ date, sessions, competitionId, onDone }: { date: string; sessions: Occurrence[]; competitionId?: string; onDone?: () => void }) {
  const [label, setLabel] = useState('')
  const [kind, setKind] = useState<PlannedKind>('snack')
  const [anchor, setAnchor] = useState(sessions[0]?.key ?? '')
  const [relation, setRelation] = useState<'before' | 'after'>('before')
  const [minutes, setMinutes] = useState('60')
  const [time, setTime] = useState('')
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!label.trim()) return
        const m = Number(minutes)
        const occ = sessions.find((s) => s.key === anchor)
        await savePlanned({
          label: label.trim().slice(0, 80),
          kind,
          date: occ?.date ?? date,
          ...(occ ? { anchor: { occurrenceKey: occ.key, relation, minutes: Number.isInteger(m) && m >= 0 && m <= 720 ? m : 0 } } : isTime(time) ? { time } : {}),
          ...(competitionId ? { competitionId } : {}),
        })
        setLabel('')
        onDone?.()
      }}
    >
      <div className="form__grid">
        <label className="field">
          Plan
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Turkey sandwich and juice" maxLength={80} />
        </label>
        <label className="field">
          Kind
          <select value={kind} onChange={(e) => setKind(e.target.value as PlannedKind)}>
            {(Object.keys(PLANNED_KIND_LABELS) as PlannedKind[]).map((k) => (
              <option key={k} value={k}>{PLANNED_KIND_LABELS[k]}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="form__grid">
        <label className="field">
          When
          <select value={anchor} onChange={(e) => setAnchor(e.target.value)}>
            {sessions.map((s) => (
              <option key={s.key} value={s.key}>
                Around {sessionTitle(s)} ({timeText(s.start)})
              </option>
            ))}
            <option value="">At a set time</option>
          </select>
        </label>
        {anchor ? (
          <>
            <label className="field">
              Minutes
              <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} />
            </label>
            <label className="field">
              Before or after
              <select value={relation} onChange={(e) => setRelation(e.target.value as 'before' | 'after')}>
                <option value="before">before it starts</option>
                <option value="after">after it ends</option>
              </select>
            </label>
          </>
        ) : (
          <label className="field">
            Time (optional)
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        )}
      </div>
      <p className="note">Plans are reminders for you. They are never counted as food you've eaten — log it when you do.</p>
      <div className="row">
        <button type="submit" className="btn btn--secondary" disabled={!label.trim()}>
          Add to plan
        </button>
      </div>
    </form>
  )
}
