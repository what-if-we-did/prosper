import { useMemo, useState, type FormEvent } from 'react'
import { forgetProduct, rememberProduct, savedFoodProduct } from '../../data/barcodeProducts'
import { useLiveQuery } from '../../data/useLiveQuery'
import { addEntry, updateEntry } from '../../data/journalRepository'
import { deleteEntryUndoable } from '../../data/undo'
import {
  draftFluid,
  draftNutrients,
  draftToEntry,
  retimedOccasion,
  type EntryDraft,
  type PortionChoice,
} from '../../domain/entryDraft'
import { ACTIVITY_TIMING_LABELS, type ActivityTiming, type JournalEntry, type MealOccasion, type NewJournalEntry, type ServingUnit } from '../../domain/journal'
import {
  fluidInputToMl,
  fluidUnitLabel,
  measureUnits,
  mlToFluidInput,
  portionWeight,
  UNIT_LABEL,
  unitChoices,
  type MeasurementSystem,
} from '../../domain/measurement'
import { parseAmount } from '../../domain/manualEntry'
import { NUTRIENTS, type NutrientKey } from '../../domain/nutrients'
import { roundAmount, parseQuantity } from '../../domain/units'
import { useSettings } from '../../data/useSettings'
import { useSaveError } from '../../ui/useSaveError'
import { ValueText } from '../../ui/ValueText'
import { FoodSearch } from './FoodSearch'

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
  onSubmitDraft,
  submitLabel,
  inMeal = false,
  focusName = false,
  onNameChange,
}: {
  initial: EntryDraft
  /** Entry being edited (mode 'edit') or re-logged (mode 'new'). */
  prior?: JournalEntry
  mode?: 'new' | 'edit'
  showActivity: boolean
  onSaved?: (entry?: NewJournalEntry) => void
  onCancel?: () => void
  /**
   * Meal building: hand the confirmed draft back instead of saving it.
   * `portionChanged` is true when the user set the amount or portion.
   */
  onSubmitDraft?: (draft: EntryDraft, portionChanged: boolean) => void | Promise<void>
  submitLabel?: string
  /** Part of a meal: time and occasion are the meal's, so they are not shown. */
  inMeal?: boolean
  /** In a sheet: start in the food field. */
  focusName?: boolean
  onNameChange?: (name: string) => void
}) {
  const { measurement: system } = useSettings()
  const [d, setD] = useState<EntryDraft>(initial)
  const [qtyText, setQtyText] = useState(String(initial.quantity))
  // Fluid is typed in fl oz or mL; the draft keeps millilitres. null = follows the portion.
  const typedFluid = (x: EntryDraft) => (x.fluidMl === undefined ? null : x.fluidMl ? mlToFluidInput(Number(x.fluidMl), system) : '')
  const [fluidText, setFluidText] = useState(() => typedFluid(initial))
  const [searching, setSearching] = useState(mode === 'new' && !prior && !initial.reference && !initial.name)
  const [saving, setSaving] = useState(false)
  const [offered, setOffered] = useState(false)
  const [warned, setWarned] = useState('')
  const [portionChanged, setPortionChanged] = useState(false)
  const { error, attempt } = useSaveError()
  const [remember, setRemember] = useState(false)
  const gtin = prior?.food.gtin ?? (d.identity && 'gtin' in d.identity ? d.identity.gtin : undefined)
  const saved = useLiveQuery(async () => (gtin ? await savedFoodProduct(gtin) : null), [gtin])
  const set = (patch: Partial<EntryDraft>) => setD((x) => ({ ...x, ...patch }))

  const nutrients = useMemo(() => draftNutrients(d), [d])
  const shownKeys = useMemo(() => {
    const keys = new Set<NutrientKey>(BASE_KEYS)
    for (const k of Object.keys(nutrients) as NutrientKey[]) keys.add(k)
    for (const k of Object.keys(d.manual ?? {}) as NutrientKey[]) keys.add(k)
    return (Object.keys(NUTRIENTS) as NutrientKey[]).filter((k) => keys.has(k))
  }, [nutrients, d.manual])

  const ref = d.reference
  const portionChoices = useMemo(() => choicesFor(d, system), [d, system])

  function setFluid(text: string) {
    setFluidText(text)
    const n = Number(text.replace(',', '.'))
    set({ fluidMl: text.trim() && Number.isFinite(n) ? String(fluidInputToMl(n, system)) : '' })
  }

  /** A search pick replaces the draft with that food (keeping time and meal). */
  function pick(next: EntryDraft) {
    setD({ ...next, consumedAt: d.consumedAt, occasion: d.occasion, activityTiming: d.activityTiming })
    setQtyText(String(next.quantity))
    setFluidText(typedFluid(next))
    setSearching(false)
    setPortionChanged(false)
    onNameChange?.(next.name)
  }

  function setQuantity(text: string) {
    setQtyText(text)
    setPortionChanged(true)
    const n = parseQuantity(text)
    if (n > 0) set({ quantity: n })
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
    if (!d.name.trim() || !(d.quantity > 0) || problem) return
    // Offer the closest food once before saving an entry with no nutrition values.
    if (empty && warned !== d.name) return setWarned(d.name)
    setSaving(true)
    await attempt('That couldn’t be saved. What you entered is still here — try again.', async () => {
      if (onSubmitDraft) {
        await onSubmitDraft({ ...d, name: d.name.trim() }, portionChanged)
        return
      }
      const entry = draftToEntry(d, prior)
      if (mode === 'edit' && prior) await updateEntry(prior.id, entry)
      else await addEntry(entry)
      // Secondary: the entry is saved whether or not this works.
      if (remember) await rememberProduct(entry).catch(() => {})
      onSaved?.(entry)
    })
    setSaving(false)
  }

  const nutrientList = (keys: NutrientKey[]) => (
    <dl className="nutrients">
      {keys.map((k) => (
        <div key={k}>
          <dt>{NUTRIENTS[k].label}</dt>
          <dd><ValueText value={nutrients[k]} unit={NUTRIENTS[k].unit} /></dd>
        </div>
      ))}
    </dl>
  )
  const fluid = draftFluid(d)
  // What can't be read blocks saving: it is never replaced by an earlier value or dropped.
  const unreadable = (text: string) => text.trim() !== '' && parseAmount(text, false, 'manual').status === 'unknown'
  const badNutrient = Object.entries(d.manual ?? {}).find(([, v]) => unreadable(v))?.[0] as NutrientKey | undefined
  const problem = !(parseQuantity(qtyText) > 0)
    ? 'Enter the amount as a number, such as 2, 1.5 or 1/2.'
    : badNutrient
      ? `${NUTRIENTS[badNutrient].label} needs a number, or leave it blank.`
      : d.kind === 'drink' && unreadable(fluidText ?? '')
        ? 'Fluid needs a number, or leave it blank.'
        : ''
  const note = sourceNote(d)
  const empty = searching && offered && !d.reference && !Object.values(nutrients).some((v) => v.status !== 'unknown')
  return (
    <form className="form" onSubmit={submit} aria-label={mode === 'edit' ? 'Edit entry' : 'Log food or drink'}>
      <div className="row" role="radiogroup" aria-label="Type">
        {(['food', 'drink'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={d.kind === k}
            className={d.kind === k ? 'btn' : 'btn btn--secondary'}
            onClick={() => set({ kind: k, ...(d.base || d.reference ? {} : { portion: { type: 'unit', unit: k === 'drink' ? (system === 'us' ? 'fl-oz' : 'ml') : 'serving' } }) })}
          >
            {k === 'food' ? 'Food' : 'Drink'}
          </button>
        ))}
      </div>
      <label className="field">
        What did you have?
        <input
          value={d.name}
          onChange={(e) => {
            set({ name: e.target.value })
            onNameChange?.(e.target.value)
          }}
          data-autofocus={focusName || undefined}
          onFocus={() => mode === 'new' && !prior && setSearching(true)}
          required
          placeholder="Search or type, e.g. banana"
          autoComplete="off"
        />
      </label>
      {searching && <FoodSearch query={d.name} system={system} onPick={pick} onClosest={setOffered} />}
      {d.brand && <p className="note" style={{ margin: 0 }}>{d.brand}</p>}
      <div className="form__grid">
        <label className="field">
          Amount
          <input inputMode="decimal" value={qtyText} onChange={(e) => setQuantity(e.target.value)} required />
        </label>
        <label className="field">
          {ref ? 'Portion' : 'Unit'}
          <select value={encodePortion(d.portion)} onChange={(e) => {
              setPortionChanged(true)
              set({ portion: decodePortion(e.target.value) })
            }}>
            {portionChoices.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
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
      {!inMeal && <div className="form__grid">
        <label className="field">
          When
          <input
            type="datetime-local"
            value={toInputTime(d.consumedAt)}
            onChange={(e) => {
              if (!e.target.value) return
              const consumedAt = new Date(e.target.value).toISOString()
              setD((x) => ({ ...x, consumedAt, occasion: retimedOccasion(x.occasion, x.consumedAt, consumedAt) }))
            }}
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
      </div>}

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
          {nutrientList(shownKeys.filter((k) => BASE_KEYS.includes(k)))}
          {shownKeys.length > BASE_KEYS.length && (
            <details className="disclose">
              <summary>All nutrients ({shownKeys.length - BASE_KEYS.length} more)</summary>
              {nutrientList(shownKeys.filter((k) => !BASE_KEYS.includes(k)))}
            </details>
          )}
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
          Fluid ({fluidUnitLabel(system)})
          <input inputMode="decimal" value={fluidText ?? (fluid ? mlToFluidInput(fluid.ml, system) : '')} onChange={(e) => setFluid(e.target.value)} />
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
      {gtin && !inMeal && (
        <div className="barcode-fix">
          <label className="check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Use these details next time I scan this barcode
          </label>
          {saved && (
            <button type="button" className="btn btn--ghost" onClick={() => void attempt('That couldn’t be removed. Try again.', () => forgetProduct(gtin))}>
              Forget saved details and look it up again
            </button>
          )}
        </div>
      )}
      <div className="form__actions row">
        {error && <p className="note model__error" role="alert">{error}</p>}
        {problem && qtyText !== '' && <p className="note model__error" role="alert">{problem}</p>}
        {empty && warned === d.name && <p className="note" role="status">Pick a close food above to get its nutrition values, or save it without any.</p>}
        <button className="btn" type="submit" disabled={saving || !d.name.trim() || !!problem}>
          {saving ? 'Saving…' : empty && warned === d.name ? 'Save without values' : submitLabel ?? (mode === 'edit' ? 'Save' : 'Add to journal')}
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
            onClick={() =>
              void attempt('That couldn’t be deleted. The entry is still in your journal — try again.', async () => {
                await deleteEntryUndoable(prior.id)
                onSaved?.()
              })
            }
          >
            Delete
          </button>
        )}
      </div>
    </form>
  )
}

/** Portion options for the select: the food's servings plus weights/volumes in the preferred units. */
function choicesFor(d: EntryDraft, system: MeasurementSystem): Array<{ value: string; label: string }> {
  const ref = d.reference
  const out: Array<{ value: string; label: string }> = []
  const unit = (u: ServingUnit) => out.push({ value: `u:${u}`, label: UNIT_LABEL[u] })
  if (ref) {
    ref.servings.forEach((s, i) => {
      const weight = ref.basis === 'per-serving' || /\d\s*(g|ml)\b/i.test(s.label) ? '' : ` (${portionWeight(s.grams, ref.basis, system)})`
      out.push({ value: `o${i}`, label: `${s.label}${weight}${s.kind === 'typical' ? ' · typical' : ''}` })
    })
    if (ref.basis !== 'per-serving') {
      if (system === 'metric') out.push({ value: 'g', label: ref.basis === 'per-100ml' ? 'mL' : 'g' })
      for (const u of measureUnits(system, ref.basis)) if (u !== 'g' && u !== 'ml') unit(u)
    }
  } else {
    for (const u of unitChoices(system, d.kind)) unit(u)
  }
  // Keep whatever the entry was recorded with, even if it belongs to the other system.
  const current = encodePortion(d.portion)
  if (!out.some((c) => c.value === current)) {
    out.push({ value: current, label: d.portion.type === 'unit' ? UNIT_LABEL[d.portion.unit] : ref?.basis === 'per-100ml' ? 'mL' : 'g' })
  }
  return out
}
