import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { useSettings } from '../../data/useSettings'
import { draftFromReference, draftNutrients, draftServing, type EntryDraft } from '../../domain/entryDraft'
import type { MealOccasion } from '../../domain/journal'
import { addItem, mealSummary, removeItem, replaceItem, setItemQuantity, type MealDraft } from '../../domain/meal'
import { formatServing, formatVolume } from '../../domain/measurement'
import { nutrientOf } from '../../domain/nutrients'
import { newId } from '../../lib/id'
import { addManualRegion, type Box, type PlateItem, type PlateResult } from '../../services/recognition/plate'
import { TotalText, ValueText } from '../../ui/ValueText'
import { EntryForm } from '../journal/EntryForm'
import { draftFor, recognizeRegion, type PlatePhoto } from './plateAnalysis'

const OCCASIONS: MealOccasion[] = ['breakfast', 'lunch', 'dinner', 'snack', 'other']
const QUICK_QTY = [0.5, 1, 1.5, 2]
const label = (o: string) => o[0].toUpperCase() + o.slice(1)

function toInputTime(iso: string): string {
  const d = new Date(iso)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/** Compact bar under the scanner: how many items, and the way to review them. */
export function MealTray({ meal, onReview }: { meal: MealDraft; onReview: () => void }) {
  const n = meal.items.length
  return (
    <div className="tray" role="status">
      <span>
        {meal.editing ? 'Editing meal' : 'Meal'} · {n} {n === 1 ? 'item' : 'items'}
      </span>
      <button type="button" className="btn btn--secondary" onClick={onReview} disabled={!n}>
        Review
      </button>
    </div>
  )
}

/**
 * Meal review: occasion, time, items with quick portion changes, add / edit /
 * remove, combined totals (from the individual items), save.
 */
export function MealReview({
  meal,
  onChange,
  onSave,
  onDiscard,
  onScanMore,
  title,
  saveLabel,
  showTime = true,
  header,
}: {
  meal: MealDraft
  onChange: (m: MealDraft) => void
  onSave: () => Promise<unknown>
  onDiscard: () => void
  /** Back to the scanner (Scan only). */
  onScanMore?: () => void
  /** Saved-meal templates (1E) reuse the review with their own wording, a name field and no time. */
  title?: string
  saveLabel?: string
  showTime?: boolean
  header?: ReactNode
}) {
  const settings = useSettings()
  const system = settings.measurement
  const [editing, setEditing] = useState<string | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const summary = useMemo(() => mealSummary(meal), [meal])
  const unknownEnergy = meal.items.filter((i) => nutrientOf(draftNutrients(i.draft), 'energy').status === 'unknown').length
  const n = summary.nutrients

  const save = async () => {
    if (saving) return
    setSaving(true)
    try {
      await onSave()
    } finally {
      setSaving(false)
    }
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

  return (
    <section className="card form meal" aria-label="Meal review">
      <h2 className="card__title" style={{ margin: 0 }}>{title ?? (meal.editing ? 'Edit meal' : 'Review meal')}</h2>
      {header}
      <div className="form__grid">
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
            <input
              type="datetime-local"
              value={toInputTime(meal.consumedAt)}
              onChange={(e) => e.target.value && onChange({ ...meal, consumedAt: new Date(e.target.value).toISOString() })}
            />
          </label>
        )}
      </div>

      <ul className="entries meal__items">
        {meal.items.map((item) =>
          editing === item.key ? (
            <li key={item.key}>
              {form(item.draft, (d, changed) => onChange(replaceItem(meal, item.key, d, { userPortion: changed })))}
            </li>
          ) : (
            <li key={item.key} className="entry meal__item">
              <div className="entry__main entry--button" role="button" tabIndex={0} aria-label={`Edit ${item.draft.name}`}
                onClick={() => setEditing(item.key)}
                onKeyDown={(k) => (k.key === 'Enter' || k.key === ' ') && setEditing(item.key)}>
                <div className="entry__name">{item.draft.name || 'Unnamed item'}</div>
                <div className="entry__meta">
                  {formatServing(draftServing(item.draft), system)}
                  {item.suggestedPortion && <span className="badge">Suggested portion</span>}
                </div>
              </div>
              <div className="entry__meta" style={{ textAlign: 'right' }}>
                <ValueText value={nutrientOf(draftNutrients(item.draft), 'energy')} unit="kcal" />
              </div>
              <button type="button" className="btn btn--ghost" aria-label={`Remove ${item.draft.name}`} onClick={() => onChange(removeItem(meal, item.key))}>
                ✕
              </button>
              {item.draft.portion.type === 'option' && (
                <div className="chips meal__qty" role="group" aria-label={`Amount of ${item.draft.name}`}>
                  {QUICK_QTY.map((q) => (
                    <button key={q} type="button" className={item.draft.quantity === q ? 'chip chip--on' : 'chip'} aria-pressed={item.draft.quantity === q}
                      onClick={() => onChange(setItemQuantity(meal, item.key, q))}>
                      {q === 0.5 ? '½' : q === 1.5 ? '1½' : q}×
                    </button>
                  ))}
                </div>
              )}
            </li>
          ),
        )}
      </ul>
      {!meal.items.length && <p className="note">No items yet.</p>}

      {editing === 'new' ? (
        form(draftFromReference('', undefined, { system }), (d) => {
          // Added deliberately from the form: never treated as an accidental duplicate.
          onChange(addItem(meal, { key: newId(), draft: d, addedAt: new Date().toISOString() }, { intentional: true }).meal)
        })
      ) : (
        <div className="row">
          <button type="button" className="btn btn--ghost" onClick={() => setEditing('new')}>Add food or drink</button>
          {onScanMore && <button type="button" className="btn btn--ghost" onClick={onScanMore}>Scan more</button>}
        </div>
      )}

      <div className="stats meal__totals" aria-label="Meal totals">
        <div className="stat"><div className="stat__label">Energy</div><div className="stat__value"><TotalText total={n.energy} unit="kcal" /></div></div>
        <div className="stat"><div className="stat__label">Protein</div><div className="stat__value"><TotalText total={n.protein} unit="g" /></div></div>
        <div className="stat"><div className="stat__label">Carbs</div><div className="stat__value"><TotalText total={n.carbohydrate} unit="g" /></div></div>
        <div className="stat"><div className="stat__label">Fat</div><div className="stat__value"><TotalText total={n.fat} unit="g" /></div></div>
        {summary.fluidMl.knownAmount !== null && (
          <div className="stat stat--hydration"><div className="stat__label">Fluids</div><div className="stat__value"><TotalText total={summary.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, system)} /></div></div>
        )}
      </div>
      <p className="note" style={{ margin: 0 }}>
        Estimated totals{unknownEnergy ? ` · ${unknownEnergy} ${unknownEnergy === 1 ? 'item has' : 'items have'} no nutrition information (“≥” totals are incomplete)` : ''}.
        {meal.items.some((i) => i.suggestedPortion) && ' Suggested portions are rough starting points — adjust them to what you had.'}
      </p>

      <div className="row">
        <button type="button" className="btn" onClick={save} disabled={saving || !meal.items.length || editing !== null}>
          {saving ? 'Saving…' : saveLabel ?? (meal.editing ? 'Save changes' : 'Save meal')}
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => {
          if (!meal.items.length || window.confirm(meal.editing ? 'Discard your changes to this meal?' : 'Discard this meal? Nothing has been saved.')) onDiscard()
        }}>
          {meal.editing ? 'Cancel' : 'Discard'}
        </button>
      </div>
    </section>
  )
}

/**
 * Foods found on a plate photo. Nothing is added until the user taps Add;
 * each item can be switched to one of its own region's alternatives or left
 * out, and a missed food can be added by drawing a box around it.
 */
export function PlateReview({
  photo,
  result,
  progress,
  error,
  onResult,
  onAdd,
  onClose,
}: {
  photo: PlatePhoto
  result: PlateResult | null
  progress: { done: number; total: number } | null
  error: string | null
  onResult: (r: PlateResult) => void
  onAdd: (drafts: EntryDraft[]) => void
  onClose: () => void
}) {
  const settings = useSettings()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [choice, setChoice] = useState<Record<number, number>>({})
  const [off, setOff] = useState<Record<number, boolean>>({})
  const [selecting, setSelecting] = useState(false)
  const [drag, setDrag] = useState<{ x0: number; y0: number; box: Box } | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const side = Math.min(640, photo.side)
    c.width = side
    c.height = side
    c.getContext('2d')?.drawImage(photo.bitmap, photo.sx, photo.sy, photo.side, photo.side, 0, 0, side, side)
  }, [photo])

  const items = result?.items ?? []
  const picked = items.map((it, i) => ({ it, i, c: it.candidates[choice[i] ?? 0] })).filter((x) => !off[x.i] && x.c)

  const point = (e: RPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }
  const finishSelection = async (box: Box) => {
    setSelecting(false)
    setDrag(null)
    if (box.width < 0.08 || box.height < 0.08 || !result) return
    setBusy(true)
    try {
      const region = await recognizeRegion(photo, box)
      if (!region.isFood || !region.candidates.length) setNote('No food recognised in that area. You can add it by name below.')
      else {
        const r = addManualRegion(result, region)
        setNote(r.duplicate ? `${region.candidates[0].displayName} is already listed.` : null)
        onResult(r.result)
      }
    } catch {
      setNote('Recognition isn’t available. Add the food by name instead.')
    } finally {
      setBusy(false)
    }
  }

  const add = async () => {
    setBusy(true)
    const drafts: EntryDraft[] = []
    for (const { c } of picked) drafts.push(await draftFor(c, settings.measurement))
    setBusy(false)
    onAdd(drafts)
  }

  return (
    <section className="card plate" aria-label="Foods on the plate">
      <div
        className={selecting ? 'plate__photo plate__photo--select' : 'plate__photo'}
        onPointerDown={(e) => {
          if (!selecting) return
          e.currentTarget.setPointerCapture(e.pointerId)
          const p = point(e)
          setDrag({ x0: p.x, y0: p.y, box: { x: p.x, y: p.y, width: 0, height: 0 } })
        }}
        onPointerMove={(e) => {
          if (!drag) return
          const p = point(e)
          setDrag({ ...drag, box: { x: Math.min(drag.x0, p.x), y: Math.min(drag.y0, p.y), width: Math.abs(p.x - drag.x0), height: Math.abs(p.y - drag.y0) } })
        }}
        onPointerUp={() => drag && void finishSelection(drag.box)}
      >
        <canvas ref={canvas} aria-label="Photo being analysed (not saved)" />
        {items.map((it, i) =>
          off[i] ? null : <div key={i} className="plate__box" style={boxStyle(it.box)}><span>{i + 1}</span></div>,
        )}
        {drag && <div className="plate__box plate__box--draft" style={boxStyle(drag.box)} />}
      </div>

      {progress && !result && (
        <p className="note" role="status">Looking for foods… {progress.done}/{progress.total}</p>
      )}
      {error && <p className="note model__error" role="alert">{error}</p>}
      {result?.mixed && <p className="note">Looks like one dish, so it’s kept as one food. Draw around anything else to add it.</p>}
      {result && !items.length && <p className="note">No foods recognised. Draw around a food, or add it by name.</p>}
      {selecting && <p className="note" role="status">Drag a box around one food.</p>}
      {note && <p className="note" role="status">{note}</p>}

      {items.length > 0 && (
        <ul className="entries plate__items">
          {items.map((it, i) => (
            <PlateRow key={i} n={i + 1} item={it} chosen={choice[i] ?? 0} included={!off[i]}
              onChoose={(k) => setChoice({ ...choice, [i]: k })} onToggle={() => setOff({ ...off, [i]: !off[i] })} />
          ))}
        </ul>
      )}

      <div className="row">
        <button type="button" className="btn" disabled={busy || !picked.length} onClick={add}>
          {picked.length > 1 ? `Add ${picked.length} to meal` : 'Add to meal'}
        </button>
        <button type="button" className="btn btn--ghost" disabled={busy || !result} onClick={() => setSelecting((s) => !s)} aria-pressed={selecting}>
          {selecting ? 'Cancel selection' : 'Select an area'}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onClose}>Close</button>
      </div>
    </section>
  )
}

function PlateRow({ n, item, chosen, included, onChoose, onToggle }: {
  n: number; item: PlateItem; chosen: number; included: boolean; onChoose: (k: number) => void; onToggle: () => void
}) {
  const c = item.candidates[chosen]
  return (
    <li className="entry plate__item">
      <label className="check entry__main">
        <input type="checkbox" checked={included} onChange={onToggle} />
        <span>
          <span className="entry__name">{n}. {c.displayName}</span>
          <span className="entry__meta"> · suggestion, {Math.round(c.confidence * 100)}%{item.manual ? ' · your selection' : ''}</span>
        </span>
      </label>
      {included && item.candidates.length > 1 && (
        <div className="chips" role="radiogroup" aria-label={`Instead of ${c.displayName}`}>
          {item.candidates.slice(0, 4).map((alt, k) => k === chosen ? null : (
            <button key={alt.labelId} type="button" role="radio" aria-checked={false} className="chip" onClick={() => onChoose(k)}>
              {alt.displayName}
            </button>
          ))}
        </div>
      )}
    </li>
  )
}

const boxStyle = (b: Box) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.width * 100}%`, height: `${b.height * 100}%` })
