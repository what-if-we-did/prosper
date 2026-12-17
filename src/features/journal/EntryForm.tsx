import { useMemo, useState, type FormEvent } from 'react'
import { addEntry, deleteEntry, updateEntry } from '../../data/journalRepository'
import {
  draftNutrients,
  draftToEntry,
  type EntryDraft,
  type PortionChoice,
} from '../../domain/entryDraft'
import { ACTIVITY_TIMING_LABELS, SERVING_UNITS, type ActivityTiming, type JournalEntry, type MealOccasion, type NewJournalEntry, type ServingUnit } from '../../domain/journal'
import { NUTRIENTS, type NutrientKey } from '../../domain/nutrients'
import { roundAmount } from '../../domain/units'
import { ValueText } from '../../ui/ValueText'

const BASE_KEYS: NutrientKey[] = ['energy', 'protein', 'carbohydrate', 'fat']
const OCCASIONS: MealOccasion[] = ['breakfast', 'lunch', 'dinner', 'snack', 'other']
const QUICK_QTY = [0.5, 1, 1.5, 2]

function toInputTime(iso: string): string {
  const d = new Date(iso)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

function encodePortion(p: PortionChoice): string {
  return p.type === 'option' ? `o${p.index}` : p.type === 'g' ? 'g' : `u:${p.unit}`
}
function decodePortion(s: string): PortionChoice {
  if (s === 'g') return { type: 'g' }
  if (s.startsWith('o')) return { type: 'option', index: Number(s.slice(1)) }
  return { type: 'unit', unit: s.slice(2) as ServingUnit }
}

/** One-line description of where the numbers come from. */
function sourceNote(d: EntryDraft): string | null {
  if (d.manual) return d.fromLabel ? 'Values from the label' : 'Your values'
  const r = d.reference
  if (!r) return null
  if (r.specificity === 'generic') return `Typical values · estimate · ${r.provenance.attribution ?? 'USDA'}`
  if (r.provenance.method === 'label-ocr') return 'Read from the label · check before saving'
  return r.provenance.attribution ?? null
}

/**
 * Log or edit one entry. Nutrients follow the portion: from the per-100 g
 * reference when there is one, otherwise rescaled from the previous totals.
 * "Adjust values" switches to typed values; blank stays unknown, never zero.
 */
export function EntryForm({
  initial,
  prior,
  mode = 'new',
  showActivity,
  onSaved,
  onCancel,
}: {
  initial: EntryDraft
  /** Entry being edited (mode 'edit') or re-logged (mode 'new'). */
  prior?: JournalEntry
  mode?: 'new' | 'edit'
  showActivity: boolean
  onSaved?: (entry?: NewJournalEntry) => void
  onCancel?: () => void
}) {
  const [d, setD] = useState<EntryDraft>(initial)
  const [qtyText, setQtyText] = useState(String(initial.quantity))
  const [saving, setSaving] = useState(false)
  const set = (patch: Partial<EntryDraft>) => setD((x) => ({ ...x, ...patch }))

  const nutrients = useMemo(() => draftNutrients(d), [d])
  const shownKeys = useMemo(() => {
    const keys = new Set<NutrientKey>(BASE_KEYS)
    for (const k of Object.keys(nutrients) as NutrientKey[]) keys.add(k)
    for (const k of Object.keys(d.manual ?? {}) as NutrientKey[]) keys.add(k)
    return (Object.keys(NUTRIENTS) as NutrientKey[]).filter((k) => keys.has(k))
  }, [nutrients, d.manual])

  const ref = d.reference
  const massLabel = ref?.basis === 'per-100ml' ? 'ml' : 'g'

  function setQuantity(text: string) {
    setQtyText(text)
    const n = Number(text.replace(',', '.'))
    if (Number.isFinite(n) && n > 0) set({ quantity: n })
  }

  function adjustValues() {
    const manual: Partial<Record<NutrientKey, string>> = {}
    for (const k of shownKeys) {
      const v = nutrients[k]
      manual[k] = v && v.status !== 'unknown' ? String(roundAmount(v.amount)) : ''
    }
    // Values first read from a label stay "from the label" unless the user says otherwise.
    set({ manual, fromLabel: d.fromLabel || d.reference?.provenance.method === 'label-ocr' })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!d.name.trim() || !(d.quantity > 0)) return
    setSaving(true)
    try {
      const entry = draftToEntry(d, prior)
      if (mode === 'edit' && prior) await updateEntry(prior.id, entry)
      else await addEntry(entry)
      onSaved?.(entry)
    } finally {
      setSaving(false)
    }
  }

  const note = sourceNote(d)
  return (
    <form className="form" onSubmit={submit} aria-label={mode === 'edit' ? 'Edit entry' : 'Log food or drink'}>
      {!ref && (
        <div className="row" role="radiogroup" aria-label="Type">
          {(['food', 'drink'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={d.kind === k}
              className={d.kind === k ? 'btn' : 'btn btn--secondary'}
              onClick={() => set({ kind: k, ...(d.base ? {} : { portion: { type: 'unit', unit: k === 'drink' ? 'ml' : 'serving' } }) })}
            >
              {k === 'food' ? 'Food' : 'Drink'}
            </button>
          ))}
        </div>
      )}
      <label className="field">
        What did you have?
        <input value={d.name} onChange={(e) => set({ name: e.target.value })} required placeholder="e.g. Greek yoghurt with berries" />
      </label>
      {d.brand && <p className="note" style={{ margin: 0 }}>{d.brand}</p>}
      <div className="form__grid">
        <label className="field">
          Amount
          <input inputMode="decimal" value={qtyText} onChange={(e) => setQuantity(e.target.value)} required />
        </label>
        <label className="field">
          {ref ? 'Portion' : 'Unit'}
          <select value={encodePortion(d.portion)} onChange={(e) => set({ portion: decodePortion(e.target.value) })}>
            {ref ? (
              <>
                {ref.servings.map((s, i) => (
                  <option key={s.label} value={`o${i}`}>
                    {s.label}
                    {ref.basis === 'per-serving' || /\d\s*(g|ml)\b/i.test(s.label) ? '' : ` (${roundAmount(s.grams)} ${massLabel})`}
                    {s.kind === 'typical' ? ' · typical' : ''}
                  </option>
                ))}
                {ref.basis !== 'per-serving' && <option value="g">{massLabel}</option>}
              </>
            ) : (
              SERVING_UNITS.map((u) => (
                <option key={u} value={`u:${u}`}>{u}</option>
              ))
            )}
          </select>
        </label>
      </div>
      {d.portion.type === 'option' && (
        <div className="chips" role="group" aria-label="Quick amount">
          {QUICK_QTY.map((q) => (
            <button key={q} type="button" className="chip" aria-pressed={d.quantity === q} onClick={() => setQuantity(String(q))}>
              {q === 0.5 ? '½' : q === 1.5 ? '1½' : q}
            </button>
          ))}
        </div>
      )}
      <div className="form__grid">
        <label className="field">
          When
          <input
            type="datetime-local"
            value={toInputTime(d.consumedAt)}
            onChange={(e) => e.target.value && set({ consumedAt: new Date(e.target.value).toISOString() })}
            required
          />
        </label>
        <label className="field">
          Meal
          <select value={d.occasion ?? ''} onChange={(e) => set({ occasion: (e.target.value || undefined) as MealOccasion | undefined })}>
            <option value="">—</option>
            {OCCASIONS.map((o) => (
              <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>
            ))}
          </select>
        </label>
      </div>

      {d.manual ? (
        <fieldset className="form__grid" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="field" style={{ marginBottom: 8 }}>Nutrition · blank if unknown</legend>
          {shownKeys.map((k) => (
            <label key={k} className="field">
              {NUTRIENTS[k].label} ({NUTRIENTS[k].unit})
              <input
                inputMode="decimal"
                value={d.manual?.[k] ?? ''}
                onChange={(e) => set({ manual: { ...d.manual, [k]: e.target.value } })}
              />
            </label>
          ))}
        </fieldset>
      ) : (
        <div>
          <dl className="nutrients">
            {shownKeys.map((k) => (
              <div key={k}>
                <dt>{NUTRIENTS[k].label}</dt>
                <dd><ValueText value={nutrients[k]} unit={NUTRIENTS[k].unit} /></dd>
              </div>
            ))}
          </dl>
          <button type="button" className="btn btn--ghost" onClick={adjustValues}>
            Adjust values
          </button>
        </div>
      )}
      {note && <p className="note" style={{ margin: 0 }}>{note}</p>}
      {d.manual && (
        <label className="check">
          <input type="checkbox" checked={d.fromLabel} onChange={(e) => set({ fromLabel: e.target.checked })} />
          Values are from a nutrition label
        </label>
      )}
      {d.kind === 'drink' && (
        <label className="field">
          Fluid (ml)
          <input inputMode="decimal" value={d.fluidMl ?? ''} onChange={(e) => set({ fluidMl: e.target.value })} />
        </label>
      )}
      {showActivity && (
        <label className="field">
          Training context (optional)
          <select
            value={d.activityTiming ?? ''}
            onChange={(e) => set({ activityTiming: (e.target.value || undefined) as ActivityTiming | undefined })}
          >
            <option value="">None</option>
            {Object.entries(ACTIVITY_TIMING_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
      )}
      <div className="row">
        <button className="btn" type="submit" disabled={saving || !d.name.trim()}>
          {saving ? 'Saving…' : mode === 'edit' ? 'Save' : 'Add to journal'}
        </button>
        {onCancel && (
          <button className="btn btn--ghost" type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
        {mode === 'edit' && prior && (
          <button
            className="btn btn--secondary"
            type="button"
            onClick={async () => {
              await deleteEntry(prior.id)
              onSaved?.()
            }}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  )
}
