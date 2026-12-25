import { useState } from 'react'
import { Link } from 'react-router'
import { addEntry } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { draftFromReference } from '../../domain/entryDraft'
import type { JournalEntry } from '../../domain/journal'
import { buildWaterEntry } from '../../domain/manualEntry'
import { formatVolume, hydrationShortcuts } from '../../domain/measurement'
import { relogDraft } from '../../domain/saved'
import { useSaveError } from '../../ui/useSaveError'
import { EntryForm } from '../journal/EntryForm'
import { QuickLog } from '../today/QuickLog'
import { withReturn } from '../../lib/returnTo'

/** Log food, water, favorites and saved meals without leaving Fueling (same confirm-first flow as Today). */
export function QuickFuel({ from }: { from?: string } = {}) {
  const settings = useSettings()
  const [form, setForm] = useState<{ key: number; entry?: JournalEntry } | null>(null)
  const { error, attempt } = useSaveError()
  const open = (entry?: JournalEntry) => setForm({ key: Date.now(), entry })
  const close = () => setForm(null)
  return (
    <section className="card" aria-label="Log food or drink">
      <h2 className="card__title">Log what you eat and drink</h2>
      <div className="row">
        <button type="button" className="btn" onClick={() => (form ? close() : open())} aria-expanded={Boolean(form)}>
          {form ? 'Close' : 'Log food or drink'}
        </button>
        <Link className="btn btn--secondary" to={withReturn('/scan', from)}>
          Scan
        </Link>
      </div>
      <div className="row" role="group" aria-label="Add water">
        {hydrationShortcuts(settings).map((ml) => (
          <button key={ml} type="button" className="btn btn--gold" onClick={() => void attempt('The water couldn’t be saved. Try again.', () => addEntry(buildWaterEntry(ml)))}>
            + {formatVolume(ml, settings.measurement).text} water
          </button>
        ))}
      </div>
      {error && <p className="note model__error" role="alert">{error}</p>}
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
