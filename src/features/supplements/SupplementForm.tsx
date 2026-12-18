import { useMemo, useState, type FormEvent } from 'react'
import { logSupplement, saveSupplementProduct, supplementInputProblem, updateSupplementEntry } from '../../data/supplementRepository'
import { deleteEntryUndoable } from '../../data/undo'
import type { JournalEntry } from '../../domain/journal'
import { displayNumber } from '../../domain/measurement'
import { NUTRIENT_KEYS, NUTRIENTS, type NutrientKey } from '../../domain/nutrients'
import {
  countIngredient,
  formatSupplementAmount,
  LABEL_UNITS,
  matchNutrient,
  NOT_COUNTED_TEXT,
  SUPPLEMENT_UNITS,
  supplementNutrients,
  type LabelUnit,
  type SupplementUnit,
} from '../../domain/supplement'
import { draftToFacts, draftToInput, emptyRow, rowProblem, rowToIngredient, type RowDraft, type SupplementDraft } from './draft'

function toInputTime(iso: string): string {
  const d = new Date(iso)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

const UNIT_NAME: Record<SupplementUnit, string> = {
  tablet: 'tablets', capsule: 'capsules', softgel: 'softgels', gummy: 'gummies', chewable: 'chewables', lozenge: 'lozenges',
  packet: 'packets', scoop: 'scoops', drop: 'drops', tsp: 'teaspoons', tbsp: 'tablespoons', ml: 'mL', g: 'g', serving: 'servings',
}

/** What one row adds per amount taken, or why it isn't added. */
function RowStatus({ row, factor }: { row: RowDraft; factor: number }) {
  const ing = rowToIngredient(row)
  if (!ing) return null
  const c = countIngredient(ing)
  if (!c.counted) return <p className="supp-row__status supp-row__status--kept">{NOT_COUNTED_TEXT[c.reason]}</p>
  const n = NUTRIENTS[c.key]
  return (
    <p className="supp-row__status">
      Adds {displayNumber(c.amount * factor)} {n.unit} {n.label}
      {c.method === 'converted' && c.conversion ? ` · converted (${c.conversion.text}; FDA)` : ''}
    </p>
  )
}

function Row({ row, onChange, onRemove, factor, index }: { row: RowDraft; onChange: (r: RowDraft) => void; onRemove: () => void; factor: number; index: number }) {
  // Any edit means the person has looked at the row against the label.
  const set = (p: Partial<RowDraft>) => onChange({ ...row, ...p, check: undefined })
  const auto = matchNutrient(row.name)
  const key = row.nutrient === 'auto' ? auto : row.nutrient || undefined
  const problem = rowProblem(row)
  const label = row.name.trim() || `Ingredient ${index + 1}`
  return (
    <li className={row.check ? 'supp-row supp-row--check' : 'supp-row'}>
      {row.check && (
        <div className="supp-row__check" role="alert">
          <span>{row.check}. Check it against the label.</span>
          <button type="button" className="btn btn--secondary" onClick={() => set({})} aria-label={`${label} matches the label`}>Matches label</button>
        </div>
      )}
      <div className="supp-row__main">
        <label className="field supp-row__name">
          <span className="visually-hidden">Ingredient {index + 1} name</span>
          <input value={row.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Vitamin D3" aria-label={`Ingredient ${index + 1} name`} />
        </label>
        <label className="field supp-row__amount">
          <span className="visually-hidden">{label} amount</span>
          <input inputMode="decimal" value={row.amount} onChange={(e) => set({ amount: e.target.value })} placeholder="Amount" aria-label={`${label} amount per serving`} />
        </label>
        <label className="field supp-row__unit">
          <span className="visually-hidden">{label} unit</span>
          <select value={row.unit} onChange={(e) => set({ unit: e.target.value as LabelUnit | '' })} aria-label={`${label} unit`}>
            <option value="">—</option>
            {LABEL_UNITS.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn--ghost supp-row__remove" onClick={onRemove} aria-label={`Remove ${label}`}>✕</button>
      </div>
      <label className="field">
        <span className="supp-row__label">Form as printed (optional)</span>
        <input value={row.form} onChange={(e) => set({ form: e.target.value })} placeholder="e.g. cholecalciferol, magnesium oxide" aria-label={`${label} form`} />
      </label>
      <details className="supp-row__more">
        <summary>More for {label}</summary>
        <div className="form__grid">
          <label className="field">
            Counts as
            <select value={row.nutrient} onChange={(e) => set({ nutrient: e.target.value as RowDraft['nutrient'] })}>
              <option value="auto">{auto ? `${NUTRIENTS[auto].label} (from name)` : 'Not tracked (from name)'}</option>
              <option value="">Not tracked</option>
              {NUTRIENT_KEYS.map((k) => (
                <option key={k} value={k}>{NUTRIENTS[k].label}</option>
              ))}
            </select>
          </label>
          <label className="field">
            %DV as printed
            <input inputMode="decimal" value={row.dv} onChange={(e) => set({ dv: e.target.value })} />
          </label>
          {key === 'folate' && (
            <label className="field">
              Folic acid (mcg, in brackets on the label)
              <input inputMode="decimal" value={row.folicAcid} onChange={(e) => set({ folicAcid: e.target.value })} />
            </label>
          )}
        </div>
        <label className="check">
          <input type="checkbox" checked={row.lessThan} onChange={(e) => set({ lessThan: e.target.checked })} />
          Printed as “less than” this amount (e.g. “&lt;1 g”)
        </label>
        {key && (
          <label className="check">
            <input type="checkbox" checked={row.compound} onChange={(e) => set({ compound: e.target.checked })} />
            This amount is the whole compound (e.g. “magnesium citrate 500 mg”), not the {NUTRIENTS[key].group === 'mineral' ? 'element' : 'nutrient'}
          </label>
        )}
      </details>
      {problem ? <p className="supp-row__status supp-row__status--error" role="alert">{problem}</p> : <RowStatus row={row} factor={factor} />}
    </li>
  )
}

/**
 * Log or edit a supplement. The label is entered as printed; each row says
 * whether and how it adds to nutrient totals. Nothing is saved until the
 * person taps Save.
 */
export function SupplementForm({
  initial,
  mode = 'new',
  prior,
  onSaved,
  onCancel,
  submitLabel,
  productOnly = false,
}: {
  initial: SupplementDraft
  /** Edit a saved supplement only (Settings): the amount is the usual amount and nothing is logged. */
  productOnly?: boolean
  mode?: 'new' | 'edit'
  /** Entry being edited. */
  prior?: JournalEntry
  onSaved?: (entry?: JournalEntry) => void
  onCancel?: () => void
  submitLabel?: string
}) {
  const [d, setD] = useState(initial)
  const [saveProduct, setSaveProduct] = useState(mode === 'new' && !initial.productKey)
  const [updateProduct, setUpdateProduct] = useState(false)
  const [labelOpen, setLabelOpen] = useState(productOnly || mode === 'edit' || !initial.productKey)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [labelChecked, setLabelChecked] = useState(false)
  const set = (p: Partial<SupplementDraft>) => setD((x) => ({ ...x, ...p }))

  const facts = useMemo(() => draftToFacts(d), [d])
  const input = useMemo(() => draftToInput(d), [d])
  const factor = facts && input ? input.taken / facts.servingSize.amount : 0
  const adds = useMemo(() => (facts && input ? supplementNutrients(facts, input.taken) : {}), [facts, input])
  const addKeys = (Object.keys(adds) as NutrientKey[]).filter((k) => adds[k]?.status !== 'unknown')
  const serving = facts ? formatSupplementAmount(facts.servingSize.amount, facts.servingSize.unit) : null
  const rowsInvalid = d.rows.some((r) => rowProblem(r) !== null)
  const rowsToCheck = d.rows.filter((r) => r.check).length

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    if (d.confirmLabel && !labelChecked) {
      setLabelOpen(true)
      setError('These amounts came from a label database. Check them against the label on your product, then tick the box.')
      return
    }
    if (rowsToCheck) {
      setLabelOpen(true)
      setError(`Check ${rowsToCheck === 1 ? 'the highlighted row' : `the ${rowsToCheck} highlighted rows`} against the label: correct ${rowsToCheck === 1 ? 'it' : 'them'} or tap “Matches label”.`)
      return
    }
    if (!input || rowsInvalid) {
      setError(rowsInvalid ? 'Check the highlighted ingredient rows.' : d.servingUnread && !d.servingAmount.trim() ? 'Enter the serving size printed on the label (it wasn’t read from the scan).' : 'Check the serving size and the amount taken.')
      return
    }
    const problem = supplementInputProblem(input)
    if (problem) return setError(problem)
    setSaving(true)
    setError(null)
    try {
      if (productOnly) {
        await saveSupplementProduct({ key: input.productKey, name: input.name, brand: input.brand, barcode: input.barcode, origin: input.source, facts: input.facts, usualAmount: input.taken })
        onSaved?.()
        return
      }
      let productKey = input.productKey
      if ((saveProduct && !productKey) || (updateProduct && productKey)) {
        productKey = await saveSupplementProduct({ key: productKey, name: input.name, brand: input.brand, barcode: input.barcode, origin: input.source, facts: input.facts, usualAmount: input.taken })
      }
      const next = { ...input, ...(productKey ? { productKey } : {}) }
      const entry = mode === 'edit' && prior ? await updateSupplementEntry(prior.id, next) : await logSupplement(next)
      onSaved?.(entry)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  const setRow = (i: number, r: RowDraft) => set({ rows: d.rows.map((x, j) => (j === i ? r : x)) })

  return (
    <form className="form supp-form" onSubmit={submit} aria-label={mode === 'edit' ? 'Edit supplement' : 'Log a supplement'} noValidate>
      <div className="form__grid">
        <label className="field">
          Supplement
          <input value={d.name} onChange={(e) => set({ name: e.target.value })} required placeholder="e.g. Vitamin D3 1000 IU" autoComplete="off" />
        </label>
        <label className="field">
          Brand (optional)
          <input value={d.brand} onChange={(e) => set({ brand: e.target.value })} autoComplete="off" />
        </label>
      </div>
      {d.barcode && <p className="note" style={{ margin: 0 }}>Barcode <span className="mono">{d.barcode}</span></p>}

      <fieldset className="supp-taken">
        <legend className="field">{productOnly ? 'Usual amount' : 'How much you took'}</legend>
        <div className="form__grid">
          <label className="field">
            Amount ({UNIT_NAME[d.servingUnit]})
            <input inputMode="decimal" value={d.taken} onChange={(e) => set({ taken: e.target.value })} required />
          </label>
          {!productOnly && (
            <label className="field">
              When
              <input type="datetime-local" value={toInputTime(d.consumedAt)} onChange={(e) => e.target.value && set({ consumedAt: new Date(e.target.value).toISOString() })} required />
            </label>
          )}
        </div>
        {facts && (
          <div className="chips" role="group" aria-label="Quick amount">
            {[0.5, 1, 2].map((m) => {
              const v = Math.round(facts.servingSize.amount * m * 100) / 100
              return (
                <button key={m} type="button" className="chip" aria-pressed={input?.taken === v} onClick={() => set({ taken: String(v) })}>
                  {formatSupplementAmount(v, facts.servingSize.unit)}
                </button>
              )
            })}
          </div>
        )}
        {serving && <p className="note" style={{ margin: 0 }}>Label serving: {serving}{factor > 0 && factor !== 1 ? ` · ${productOnly ? 'usually' : 'you took'} ${displayNumber(factor)} × the label serving` : ''}</p>}
      </fieldset>

      <details className="supp-label" open={labelOpen} onToggle={(e) => setLabelOpen((e.target as HTMLDetailsElement).open)}>
        <summary>Supplement Facts{d.rows.length ? ` · ${d.rows.filter((r) => r.name.trim()).length} ingredients` : ''}</summary>
        <div className="form__grid">
          <label className="field">
            Serving size
            <input inputMode="decimal" value={d.servingAmount} onChange={(e) => set({ servingAmount: e.target.value })} required />
          </label>
          <label className="field">
            Unit
            <select value={d.servingUnit} onChange={(e) => set({ servingUnit: e.target.value as SupplementUnit })}>
              {SUPPLEMENT_UNITS.map((u) => (
                <option key={u} value={u}>{UNIT_NAME[u]}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Servings per container (optional)
            <input inputMode="decimal" value={d.servingsPerContainer} onChange={(e) => set({ servingsPerContainer: e.target.value })} />
          </label>
        </div>
        {d.servingUnread && <p className={d.servingAmount.trim() ? 'note' : 'note model__error'} role={d.servingAmount.trim() ? undefined : 'alert'}>{d.servingConflict ? 'Your photos read different serving sizes.' : d.confirmLabel ? 'The database’s serving size couldn’t be used.' : 'The serving size wasn’t read from the label.'} Enter it exactly as printed before saving.</p>}
        <p className="note">Amount per serving, exactly as printed. Leave the amount blank if the label doesn’t give one — it stays unknown, never zero.</p>
        <ol className="supp-rows">
          {d.rows.map((r, i) => (
            <Row key={r.id} row={r} index={i} factor={factor} onChange={(x) => setRow(i, x)} onRemove={() => set({ rows: d.rows.filter((_, j) => j !== i) })} />
          ))}
        </ol>
        <button type="button" className="btn btn--secondary" onClick={() => set({ rows: [...d.rows, emptyRow()] })}>Add ingredient</button>
        <label className="field">
          Other ingredients (optional, not counted)
          <textarea rows={2} value={d.otherIngredients} onChange={(e) => set({ otherIngredients: e.target.value })} />
        </label>
      </details>

      <section className="supp-adds" aria-label="Adds to your totals">
        <h3 className="supp-adds__title">{productOnly ? 'The usual amount adds' : 'Adds to your recorded totals'}</h3>
        {addKeys.length ? (
          <dl className="nutrients">
            {addKeys.map((k) => (
              <div key={k}>
                <dt>{NUTRIENTS[k].label}</dt>
                <dd>{displayNumber((adds[k] as { amount: number }).amount)} {NUTRIENTS[k].unit}{adds[k]?.status === 'estimated' ? ' · converted' : ''}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="note" style={{ margin: 0 }}>Nothing yet — ingredients without a readable amount and form are kept as printed but not added.</p>
        )}
        <p className="note" style={{ marginBottom: 0 }}>%DV is shown as printed and is not a personal target. Supplement Facts come from the manufacturer; Prosper records them as printed and does not verify them.</p>
      </section>

      {!productOnly && (
        <label className="field">
          Note (optional)
          <input value={d.notes} onChange={(e) => set({ notes: e.target.value })} />
        </label>
      )}

      {!productOnly && mode === 'new' && !d.productKey && (
        <label className="check">
          <input type="checkbox" checked={saveProduct} onChange={(e) => setSaveProduct(e.target.checked)} />
          Save to my supplements for quick logging
        </label>
      )}
      {!productOnly && d.productKey && (
        <label className="check">
          <input type="checkbox" checked={updateProduct} onChange={(e) => setUpdateProduct(e.target.checked)} />
          Also update my saved supplement (past entries keep their own label)
        </label>
      )}

      {d.confirmLabel && (
        <label className="check">
          <input type="checkbox" checked={labelChecked} onChange={(e) => setLabelChecked(e.target.checked)} />
          I’ve checked the serving size and every amount against the label on my product (prefilled from the {d.confirmLabel}; formulations change, and the database can differ).
        </label>
      )}
      {error && <p className="note model__error" role="alert">{error}</p>}
      <div className="row">
        <button className="btn" type="submit" disabled={saving || !d.name.trim()}>
          {saving ? 'Saving…' : submitLabel ?? (mode === 'edit' ? 'Save' : 'Add to journal')}
        </button>
        {onCancel && <button className="btn btn--ghost" type="button" onClick={onCancel}>Cancel</button>}
        {mode === 'edit' && prior && (
          <button className="btn btn--secondary" type="button" onClick={async () => { await deleteEntryUndoable(prior.id); onSaved?.() }}>
            Delete
          </button>
        )}
      </div>
    </form>
  )
}
