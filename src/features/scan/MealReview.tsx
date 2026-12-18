import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { addFavoriteFromDraft, saveTemplate } from '../../data/savedRepository'
import { useSettings } from '../../data/useSettings'
import { draftFromReference, draftNutrients, draftServing, type EntryDraft } from '../../domain/entryDraft'
import type { JournalEntry, MealOccasion } from '../../domain/journal'
import { addItem, mealEntries, mealSummary, removeItem, replaceItem, scaleMeal, setItemQuantity, stepQuantity, type MealDraft } from '../../domain/meal'
import { formatServing, formatVolume } from '../../domain/measurement'
import { NUTRIENTS, nutrientOf, type NutrientKey } from '../../domain/nutrients'
import { defaultTemplateName, itemFromEntry } from '../../domain/saved'
import { newId } from '../../lib/id'
import { BookmarkIcon, CameraIcon, ChevronIcon, HeartIcon, MinusIcon, PlusIcon, ScaleIcon, UtensilsIcon } from '../../ui/icons'
import { TotalText, ValueText } from '../../ui/ValueText'
import { EntryForm } from '../journal/EntryForm'

const OCCASIONS: MealOccasion[] = ['breakfast', 'lunch', 'dinner', 'snack', 'other']
const QUICK_QTY = [0.5, 1, 1.5, 2]
/** Whole-meal multipliers, relative to the amounts when the review opened. */
const FACTORS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3]
const TOTALS: Array<[NutrientKey, string, string]> = [['energy', 'kcal', 'Energy'], ['protein', 'g', 'Protein'], ['carbohydrate', 'g', 'Carbs'], ['fat', 'g', 'Fat']]
const TOTALS_DATA: Array<[NutrientKey, string, string]> = [...TOTALS, ['fiber', 'g', 'Fiber']]
const label = (o: string) => o[0].toUpperCase() + o.slice(1)
const fraction = (q: number) => ({ 0.25: '¼', 0.5: '½', 0.75: '¾', 1.25: '1¼', 1.5: '1½', 2.5: '2½' })[q] ?? String(q)

function toInputTime(iso: string): string {
  const d = new Date(iso)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/**
 * Meal review: confirm items and portions, scale the whole meal, then log it.
 * Visual and Data are two layouts of the same controls. Logging, saving a
 * reusable meal, favouriting foods and keeping the draft for later are
 * separate actions: only Log writes journal entries.
 */
export function MealReview({
  meal,
  onChange,
  onSave,
  onDiscard,
  onScanMore,
  onKeep,
  reusable = false,
  photo,
  title,
  saveLabel,
  showTime = true,
  header,
}: {
  meal: MealDraft
  onChange: (m: MealDraft) => void
  onSave: () => Promise<unknown>
  onDiscard: () => void
  /** Back to the scanner (Scan only); also shows the Scan · Review · Add tabs. */
  onScanMore?: () => void
  /** Leave the review with the unfinished meal kept on the device. */
  onKeep?: () => void
  /** Offer Save meal (reusable template) and Favorite foods. */
  reusable?: boolean
  /** Ephemeral photo of this meal (object URL, never stored). */
  photo?: string
  title?: string
  saveLabel?: string
  showTime?: boolean
  header?: ReactNode
}) {
  const settings = useSettings()
  const system = settings.measurement
  const data = settings.view === 'data'
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [factor, setFactor] = useState(1)
  const [status, setStatus] = useState<string | null>(null)
  /** Saving the same reusable meal again updates it instead of adding a copy. */
  const templateId = useRef<string | undefined>(undefined)
  const summary = useMemo(() => mealSummary(meal), [meal])
  const n = summary.nutrients
  const count = meal.items.length
  const unknownEnergy = meal.items.filter((i) => nutrientOf(draftNutrients(i.draft), 'energy').status === 'unknown').length
  const suggested = meal.items.some((i) => i.suggestedPortion)
  const busy = saving || editing !== null

  const save = async () => {
    if (saving) return
    setSaving(true)
    try {
      await onSave()
    } finally {
      setSaving(false)
    }
  }
  const scaleTo = (next: number) => {
    if (next === factor) return
    onChange(scaleMeal(meal, next / factor))
    setFactor(next)
  }
  const saveReusable = async () => {
    const entries = mealEntries(meal) as unknown as JournalEntry[]
    const t = await saveTemplate({ id: templateId.current, name: defaultTemplateName(entries), occasion: meal.occasion, items: entries.map(itemFromEntry) })
    const again = templateId.current !== undefined
    templateId.current = t.id
    setStatus(again ? `Saved meal “${t.name}” updated. It is not logged until you tap Log.` : `Saved as “${t.name}” in Journal → Saved. Not logged yet.`)
  }
  const favorite = async () => {
    let added = 0
    for (const i of meal.items) if (await addFavoriteFromDraft(i.draft)) added++
    setStatus(added ? `${added} ${added === 1 ? 'food' : 'foods'} added to favorites. Not logged yet.` : 'These foods are already in your favorites.')
  }

  const form = (initial: EntryDraft, onDone: (d: EntryDraft, changed: boolean) => void) => (
    <section className="card" aria-label="Meal item">
      <EntryForm
        key={editing ?? ''}
        initial={initial}
        showActivity={false}
        inMeal
        submitLabel={editing === 'new' ? 'Add to meal' : 'Update item'}
        onSubmitDraft={(d, changed) => {
          onDone(d, changed)
          setEditing(null)
        }}
        onCancel={() => setEditing(null)}
      />
    </section>
  )
  const newItemForm =
    editing === 'new' &&
    form(draftFromReference('', undefined, { system }), (d) => {
      // Added deliberately from the form: never treated as an accidental duplicate.
      onChange(addItem(meal, { key: newId(), draft: d, addedAt: new Date().toISOString() }, { intentional: true }).meal)
    })
  const itemForm = (key: string, d: EntryDraft) => form(d, (next, changed) => onChange(replaceItem(meal, key, next, { userPortion: changed })))

  const tabs = onScanMore && (
    <nav className="mr__tabs" aria-label="Meal steps">
      <button type="button" className="mr__tab" onClick={onScanMore} disabled={busy}><CameraIcon /> Scan</button>
      <span className="mr__tab mr__tab--on" aria-current="step"><UtensilsIcon /> Review</span>
      <button type="button" className="mr__tab" onClick={() => setEditing('new')} disabled={busy}><PlusIcon /> Add item</button>
    </nav>
  )

  const when = (
    <div className="form__grid mr__when">
      <label className="field">
        Meal
        <select value={meal.occasion ?? ''} onChange={(e) => onChange({ ...meal, occasion: (e.target.value || undefined) as MealOccasion | undefined })}>
          <option value="">—</option>
          {OCCASIONS.map((o) => (
            <option key={o} value={o}>{label(o)}</option>
          ))}
        </select>
      </label>
      {showTime && (
        <label className="field">
          When
          <input type="datetime-local" value={toInputTime(meal.consumedAt)}
            onChange={(e) => e.target.value && onChange({ ...meal, consumedAt: new Date(e.target.value).toISOString() })} />
        </label>
      )}
    </div>
  )

  const stepper = (name: string, value: string, onDown: (() => void) | null, onUp: (() => void) | null) => (
    <span className="stepper" role="group" aria-label={name}>
      <button type="button" className="stepper__btn" aria-label={`Less ${name}`} disabled={!onDown || busy} onClick={() => onDown?.()}><MinusIcon /></button>
      <output className="stepper__value" aria-live="polite">{value}</output>
      <button type="button" className="stepper__btn" aria-label={`More ${name}`} disabled={!onUp || busy} onClick={() => onUp?.()}><PlusIcon /></button>
    </span>
  )
  const fi = FACTORS.indexOf(factor)
  const wholeMeal = (
    <div className="mr__scale">
      {stepper('of the whole meal', `×${fraction(factor)}`, fi > 0 ? () => scaleTo(FACTORS[fi - 1]) : null, fi < FACTORS.length - 1 ? () => scaleTo(FACTORS[fi + 1]) : null)}
      {!data && (
        <input type="range" className="mr__range" min={0} max={FACTORS.length - 1} step={1} value={fi} disabled={busy || !count}
          aria-label="Whole meal amount" aria-valuetext={`${fraction(factor)} times`} onChange={(e) => scaleTo(FACTORS[Number(e.target.value)])} />
      )}
    </div>
  )

  const totals = (
    <div className={data ? 'stats mr__totals' : 'mr__big'} aria-label="Meal totals">
      {(data ? TOTALS_DATA : TOTALS).map(([k, unit, name]) => (
        <div key={k} className={data ? 'stat' : 'mr__num'}>
          {data && <div className="stat__label">{name}</div>}
          <div className={data ? 'stat__value' : 'mr__num-value'}><TotalText total={n[k]} unit={unit} /></div>
          {!data && <div className="mr__num-label">{name}</div>}
        </div>
      ))}
      {summary.fluidMl.knownAmount !== null && (
        <div className={data ? 'stat stat--hydration' : 'mr__num'}>
          {data && <div className="stat__label">Fluids</div>}
          <div className={data ? 'stat__value' : 'mr__num-value'}><TotalText total={summary.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, system)} /></div>
          {!data && <div className="mr__num-label">Fluids</div>}
        </div>
      )}
    </div>
  )
  const notes = (
    <p className="note mr__notes">
      Totals add up the recorded values of each item.
      {unknownEnergy ? ` ${unknownEnergy} ${unknownEnergy === 1 ? 'item has' : 'items have'} no nutrition information, so “≥” totals are incomplete.` : ''}
      {suggested && ' Suggested portions are rough starting points: adjust them to what you had.'}
    </p>
  )

  const actions = (
    <div className="mr__actions">
      <button type="button" className="btn mr__log" onClick={save} disabled={busy || !count}>
        <PlusIcon /> {saving ? 'Saving…' : saveLabel ?? (meal.editing ? 'Save changes' : 'Log meal')}
      </button>
      {reusable && (
        <>
          <button type="button" className="btn btn--secondary" onClick={() => void saveReusable()} disabled={busy || !count}><BookmarkIcon /> Save meal</button>
          <button type="button" className="btn btn--secondary" onClick={() => void favorite()} disabled={busy || !count}><HeartIcon /> Favorite foods</button>
        </>
      )}
      {onKeep && <button type="button" className="btn btn--ghost" onClick={onKeep} disabled={saving}>Finish later</button>}
      <button type="button" className="btn btn--ghost" disabled={saving} onClick={() => {
        if (!count || window.confirm(meal.editing ? 'Discard your changes to this meal?' : 'Discard this meal? Nothing has been saved.')) onDiscard()
      }}>
        {meal.editing ? 'Cancel' : 'Discard'}
      </button>
      {status && <p className="note mr__status" role="status">{status}</p>}
    </div>
  )

  const heading = title ?? (meal.editing ? 'Edit meal' : 'Meal details')

  if (data)
    return (
      <div className="mr mr--data" aria-label="Meal review">
        {tabs}
        <section className="card form">
          <h2 className="card__title" style={{ margin: 0 }}>{heading}</h2>
          {header}
          {when}
          {totals}
          {notes}
        </section>
        <section className="card" aria-label="Meal breakdown">
          <div className="card__head">
            <h2 className="card__title">Breakdown</h2>
            {count > 0 && wholeMeal}
          </div>
          <ul className="mr__rows">
            {meal.items.map((item) => {
              const nut = draftNutrients(item.draft)
              return editing === item.key ? (
                <li key={item.key}>{itemForm(item.key, item.draft)}</li>
              ) : (
                <li key={item.key} className="mr__row">
                  <button type="button" className="mr__row-main" aria-label={`Edit ${item.draft.name}`} onClick={() => setEditing(item.key)} disabled={busy}>
                    <span className="entry__name">{item.draft.name || 'Unnamed item'}</span>
                    <span className="entry__meta">
                      {formatServing(draftServing(item.draft), system)}
                      {item.suggestedPortion && <span className="badge">Suggested</span>}
                    </span>
                  </button>
                  <span className="mr__row-nut">
                    <strong><ValueText value={nutrientOf(nut, 'energy')} unit="kcal" /></strong>
                    <span className="entry__meta">
                      <ValueText value={nutrientOf(nut, 'protein')} unit="g" /> P · <ValueText value={nutrientOf(nut, 'carbohydrate')} unit="g" /> C · <ValueText value={nutrientOf(nut, 'fat')} unit="g" /> F
                    </span>
                  </span>
                  {stepper(item.draft.name || 'item', '', () => onChange(setItemQuantity(meal, item.key, stepQuantity(item.draft, -1))), () => onChange(setItemQuantity(meal, item.key, stepQuantity(item.draft, 1))))}
                  <button type="button" className="btn btn--ghost mr__remove" aria-label={`Remove ${item.draft.name}`} disabled={busy} onClick={() => onChange(removeItem(meal, item.key))}>✕</button>
                </li>
              )
            })}
          </ul>
          {!count && <p className="note">No items yet.</p>}
          {newItemForm || (!onScanMore && <button type="button" className="btn btn--ghost" onClick={() => setEditing('new')}>Add food or drink</button>)}
          {count > 0 && <AllNutrients meal={meal} />}
        </section>
        {actions}
      </div>
    )

  return (
    <div className="mr" aria-label="Meal review">
      {tabs}
      <div className={photo ? 'mr__top mr__top--photo' : 'mr__top'}>
        {photo && (
          <figure className="mr__photo">
            <img src={photo} alt="Your meal photo (kept only while reviewing, not saved)" />
          </figure>
        )}
        <section className="card form mr__details">
          <h2 className="card__title card__title--icon"><UtensilsIcon /> {heading}</h2>
          {header}
          <ul className="mr__items">
            {meal.items.map((item) =>
              editing === item.key ? (
                <li key={item.key}>{itemForm(item.key, item.draft)}</li>
              ) : (
                <li key={item.key} className="mr__item">
                  <button type="button" className="mr__item-main" aria-label={`Edit ${item.draft.name}`} onClick={() => setEditing(item.key)} disabled={busy}>
                    <span className="mr__initial" aria-hidden="true">{(item.draft.name || '?')[0].toUpperCase()}</span>
                    <span className="mr__item-text">
                      <span className="entry__name">{item.draft.name || 'Unnamed item'}</span>
                      <span className="entry__meta">
                        {formatServing(draftServing(item.draft), system)}
                        {item.suggestedPortion && <span className="badge">Suggested portion</span>}
                      </span>
                    </span>
                    <ChevronIcon />
                  </button>
                  <button type="button" className="btn btn--ghost mr__remove" aria-label={`Remove ${item.draft.name}`} disabled={busy} onClick={() => onChange(removeItem(meal, item.key))}>✕</button>
                  {item.draft.portion.type === 'option' && (
                    <div className="chips meal__qty" role="group" aria-label={`Amount of ${item.draft.name}`}>
                      {QUICK_QTY.map((q) => (
                        <button key={q} type="button" className={item.draft.quantity === q ? 'chip chip--on' : 'chip'} aria-pressed={item.draft.quantity === q}
                          disabled={busy} onClick={() => onChange(setItemQuantity(meal, item.key, q))}>
                          {fraction(q)}×
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ),
            )}
          </ul>
          {!count && <p className="note">No items yet.</p>}
          {newItemForm || (!onScanMore && <button type="button" className="btn btn--ghost" onClick={() => setEditing('new')}>Add food or drink</button>)}
          {when}
        </section>
      </div>
      <section className="card" aria-label="Nutrition summary">
        <h2 className="card__title">Nutrition summary</h2>
        {totals}
        {notes}
      </section>
      {count > 0 && (
        <section className="card mr__portion" aria-label="Whole meal amount">
          <h2 className="card__title card__title--icon"><ScaleIcon /> Adjust portion</h2>
          {wholeMeal}
          <p className="note">Scales every item’s amount together. Item changes keep their proportions.</p>
        </section>
      )}
      {actions}
      {onScanMore && <p className="note mr__foot">Meals you save appear in <Link to="/journal">Journal</Link> → Saved.</p>}
    </div>
  )
}

/** Data view: every nutrient recorded for this meal, with how many items carry it. */
function AllNutrients({ meal }: { meal: MealDraft }) {
  const summary = mealSummary(meal)
  const rows = (Object.keys(NUTRIENTS) as NutrientKey[]).filter((k) => summary.nutrients[k]?.knownAmount !== null && summary.nutrients[k] !== undefined)
  const total = meal.items.length
  return (
    <details className="disclose">
      <summary>All recorded nutrients ({rows.length})</summary>
      <table className="mr__table">
        <thead>
          <tr><th scope="col">Nutrient</th><th scope="col">Meal total</th><th scope="col">Items with a value</th></tr>
        </thead>
        <tbody>
          {rows.map((k) => {
            const t = summary.nutrients[k]
            return (
              <tr key={k}>
                <th scope="row">{NUTRIENTS[k].label}</th>
                <td><TotalText total={t} unit={NUTRIENTS[k].unit} /></td>
                <td>{total - t.unknownCount} of {total}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </details>
  )
}
