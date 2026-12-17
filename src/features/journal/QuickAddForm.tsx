import { useState, type FormEvent } from 'react'
import { addEntry } from '../../data/journalRepository'
import { ACTIVITY_TIMING_LABELS, SERVING_UNITS, type ActivityTiming, type EntryKind, type ServingUnit } from '../../domain/journal'
import { buildManualEntry, type ConfirmedIdentity } from '../../domain/manualEntry'

const NUTRIENT_FIELDS = [
  { key: 'energy', label: 'Energy (kcal)' },
  { key: 'protein', label: 'Protein (g)' },
  { key: 'carbohydrate', label: 'Carbohydrate (g)' },
  { key: 'fat', label: 'Fat (g)' },
] as const

function nowForInput(): string {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/**
 * Manual logging. This is the fallback path that must always work, even
 * when camera, barcode and recognition are unavailable. Blank nutrient
 * fields are stored as unknown, never as zero.
 */
export interface QuickAddInitial {
  name?: string
  kind?: EntryKind
  identity?: ConfirmedIdentity
}

export function QuickAddForm({
  showActivity,
  onSaved,
  onCancel,
  initial,
}: {
  showActivity: boolean
  onSaved?: () => void
  onCancel?: () => void
  /** Prefill from a scan. Remount (change `key`) to apply a new prefill. */
  initial?: QuickAddInitial
}) {
  const [kind, setKind] = useState<EntryKind>(initial?.kind ?? 'food')
  const [name, setName] = useState(initial?.name ?? '')
  const [quantity, setQuantity] = useState('1')
  const [unit, setUnit] = useState<ServingUnit>('serving')
  const [when, setWhen] = useState(nowForInput)
  const [values, setValues] = useState<Record<string, string>>({})
  const [fluid, setFluid] = useState('')
  const [fromLabel, setFromLabel] = useState(false)
  const [timing, setTiming] = useState<ActivityTiming | ''>('')
  const [saving, setSaving] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const qty = Number(quantity.replace(',', '.'))
    if (!name.trim() || !Number.isFinite(qty) || qty <= 0) return
    setSaving(true)
    try {
      await addEntry(
        buildManualEntry({
          name,
          kind,
          quantity: qty,
          unit,
          consumedAt: new Date(when).toISOString(),
          nutrients: values,
          fluidMl: kind === 'drink' ? fluid : undefined,
          fromLabel,
          activityTiming: timing || undefined,
          identity: initial?.identity,
        }),
      )
      setName('')
      setValues({})
      setFluid('')
      setTiming('')
      setWhen(nowForInput())
      onSaved?.()
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="form" onSubmit={submit} aria-label="Log food or drink">
      {initial?.identity?.method === 'barcode' && <p className="note" style={{ margin: 0 }}>Barcode {initial.identity.gtin}</p>}
      <div className="row" role="radiogroup" aria-label="Type">
        {(['food', 'drink'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            className={kind === k ? 'btn' : 'btn btn--secondary'}
            onClick={() => {
              setKind(k)
              setUnit(k === 'drink' ? 'ml' : 'serving')
            }}
          >
            {k === 'food' ? 'Food' : 'Drink'}
          </button>
        ))}
      </div>
      <label className="field">
        What did you have?
        <input value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. Greek yoghurt with berries" />
      </label>
      <div className="form__grid">
        <label className="field">
          Amount
          <input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
        </label>
        <label className="field">
          Unit
          <select value={unit} onChange={(e) => setUnit(e.target.value as ServingUnit)}>
            {SERVING_UNITS.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        When
        <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required />
      </label>
      <fieldset className="form__grid" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field" style={{ marginBottom: 8 }}>Nutrition (optional — leave blank if unknown)</legend>
        {NUTRIENT_FIELDS.map((f) => (
          <label key={f.key} className="field">
            {f.label}
            <input
              inputMode="decimal"
              value={values[f.key] ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
            />
          </label>
        ))}
        {kind === 'drink' && (
          <label className="field">
            Fluid (ml)
            <input inputMode="decimal" value={fluid} onChange={(e) => setFluid(e.target.value)} />
          </label>
        )}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={fromLabel} onChange={(e) => setFromLabel(e.target.checked)} />
        Values are from a nutrition label
      </label>
      {showActivity && (
        <label className="field">
          Training context (optional)
          <select value={timing} onChange={(e) => setTiming(e.target.value as ActivityTiming | '')}>
            <option value="">None</option>
            {Object.entries(ACTIVITY_TIMING_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </label>
      )}
      <div className="row">
        <button className="btn" type="submit" disabled={saving || !name.trim()}>
          {saving ? 'Saving…' : 'Add to journal'}
        </button>
        {onCancel && (
          <button className="btn btn--ghost" type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
