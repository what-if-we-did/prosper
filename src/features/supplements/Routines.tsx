import { useLiveQuery } from '../../data/useLiveQuery'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { StoredSupplementProduct } from '../../data/db'
import { listEntriesForDate } from '../../data/journalRepository'
import { confirmRoutine, deleteRoutine, listRoutines, listSkips, listSupplementProducts, saveRoutine, skipRoutine, unskipRoutine } from '../../data/supplementRepository'
import { deleteEntryUndoable } from '../../data/undo'
import { formatSupplementAmount, type SupplementUnit } from '../../domain/supplement'
import { routineStates, weekdaysText, type RoutineState, type SupplementRoutine } from '../../domain/supplementRoutine'
import { formatTime, toLocalDate } from '../../lib/dates'
import { PillIcon } from '../../ui/icons'
import { useConfirm } from '../../ui/useConfirm'
import { parseNum } from './draft'

const unitPlural = (u: SupplementUnit) => formatSupplementAmount(2, u).replace(/^2 /, '')

const unitOf = (products: readonly StoredSupplementProduct[] | undefined, r: SupplementRoutine): SupplementUnit | undefined =>
  products?.find((p) => p.gtin === r.productKey)?.facts.servingSize.unit

/**
 * Today → Supplement routines (Assignment 11C). Offers each routine that
 * applies today; nothing is logged until the user confirms. Confirming twice
 * (double tap, two screens) logs once; an extra serving is a separate,
 * deliberate action. No reminders, streaks or adherence scores.
 */
export function TodayRoutines() {
  const today = toLocalDate()
  const routines = useLiveQuery(listRoutines, [])
  const entries = useLiveQuery(() => listEntriesForDate(today), [today])
  const skips = useLiveQuery(() => listSkips(today), [today])
  const products = useLiveQuery(listSupplementProducts, [])
  if (!routines || !entries || !skips) return null
  const states = routineStates(routines, entries, skips, today)
  if (!states.length) return null
  const pending = states.filter((s) => s.status === 'pending').length
  return (
    <section className="card routines" aria-labelledby="routines-title">
      <div className="card__head">
        <h2 className="card__title" id="routines-title">Supplements</h2>
        <span className="note" style={{ margin: 0 }}>{pending ? `${pending} not logged yet` : 'Nothing waiting'}</span>
      </div>
      <ul className="supp-list">
        {states.map((s) => (
          <RoutineRow key={s.routine.id} state={s} date={today} unit={unitOf(products, s.routine)} />
        ))}
      </ul>
      <p className="note">Only logged when you confirm. <Link to="/settings/supplements">Routines</Link></p>
    </section>
  )
}

function RoutineRow({ state, date, unit }: { state: RoutineState; date: string; unit?: SupplementUnit }) {
  const r = state.routine
  const [busy, setBusy] = useState(false)
  const [adjust, setAdjust] = useState<null | { another: boolean; amount: string }>(null)
  const [error, setError] = useState<string | null>(null)
  const amountText = (n: number) => (unit ? formatSupplementAmount(n, unit) : String(n))

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }
  const confirm = (opts: { amount?: number; another?: boolean } = {}) =>
    run(async () => {
      const res = await confirmRoutine(r.id, date, opts)
      if (res.status === 'unavailable') setError(res.reason)
      else setAdjust(null)
    })
  const submitAdjust = (e: FormEvent) => {
    e.preventDefault()
    if (!adjust) return
    const n = parseNum(adjust.amount) ?? Number.NaN
    if (!(n > 0) || n > 1000) return setError('Enter the amount you took.')
    void confirm({ amount: n, another: adjust.another })
  }

  const meta =
    state.status === 'logged'
      ? `Logged ${state.entries.map((e) => `${formatTime(e.consumedAt)} · ${amountText(e.serving.quantity)}`).join(', ')}`
      : [amountText(r.amount), r.time].filter(Boolean).join(' · ') + (state.status === 'skipped' ? ' · skipped today' : '')

  return (
    <li className={`supp-list__item routine routine--${state.status}`}>
      <PillIcon />
      <span className="supp-list__text">
        <span className="entry__name">{r.name}</span>
        <span className="entry__meta">{meta}</span>
      </span>
      {adjust ? (
        <form className="row routine__adjust" onSubmit={submitAdjust} aria-label={`Amount of ${r.name}`}>
          <label className="field">
            <span className="visually-hidden">Amount{unit ? ` (${unitPlural(unit)})` : ''}</span>
            <input inputMode="decimal" value={adjust.amount} onChange={(e) => setAdjust({ ...adjust, amount: e.target.value })} aria-label={`Amount of ${r.name}`} autoFocus />
          </label>
          <button type="submit" className="btn" disabled={busy}>Log</button>
          <button type="button" className="btn btn--ghost" onClick={() => setAdjust(null)}>Cancel</button>
        </form>
      ) : (
        <span className="row supp-list__actions">
          {state.status === 'pending' && (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => void confirm()} aria-label={`Log ${r.name}, ${amountText(r.amount)}`}>Log</button>
              <button type="button" className="btn btn--ghost" onClick={() => setAdjust({ another: false, amount: String(r.amount) })} aria-label={`Adjust amount of ${r.name}`}>Adjust</button>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void run(() => skipRoutine(r.id, date))} aria-label={`Skip ${r.name} today`}>Skip</button>
            </>
          )}
          {state.status === 'skipped' && (
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void run(() => unskipRoutine(r.id, date))} aria-label={`Undo skip of ${r.name}`}>Undo skip</button>
          )}
          {state.status === 'logged' && (
            <>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void run(() => deleteEntryUndoable(state.entries[state.entries.length - 1].id))} aria-label={`Remove the last ${r.name} entry`}>Undo</button>
              <button type="button" className="btn btn--ghost" onClick={() => setAdjust({ another: true, amount: String(r.amount) })} aria-label={`Log another serving of ${r.name}`}>Another</button>
            </>
          )}
        </span>
      )}
      {error && <p className="note model__error routine__error" role="alert">{error}</p>}
    </li>
  )
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

interface RoutineDraft {
  id?: string
  productKey: string
  amount: string
  time: string
  weekdays: number[]
  active: boolean
}

/** Settings → Supplements → Routines: create, edit, pause and delete. */
export function RoutineSettings() {
  const routines = useLiveQuery(listRoutines, [])
  const products = useLiveQuery(listSupplementProducts, [])
  const [draft, setDraft] = useState<RoutineDraft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmUi, ask] = useConfirm()
  if (!routines || !products) return null

  const start = (r?: SupplementRoutine) => {
    setError(null)
    const p = products[0]
    setDraft(
      r
        ? { id: r.id, productKey: r.productKey, amount: String(r.amount), time: r.time ?? '', weekdays: r.weekdays ?? [], active: r.active }
        : { productKey: p?.gtin ?? '', amount: String(p?.usualAmount ?? p?.facts.servingSize.amount ?? 1), time: '', weekdays: [], active: true },
    )
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft) return
    const amount = parseNum(draft.amount) ?? Number.NaN
    if (!(amount > 0) || amount > 1000) return setError('Enter the usual amount.')
    try {
      await saveRoutine({ ...(draft.id ? { id: draft.id } : {}), productKey: draft.productKey, name: '', amount, time: draft.time || undefined, weekdays: draft.weekdays.length === 7 ? [] : draft.weekdays, active: draft.active })
      setDraft(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the routine.')
    }
  }
  const remove = async (r: SupplementRoutine) => {
    const ok = await ask({ title: `Delete the ${r.name} routine?`, body: 'Today will stop offering it. Entries already logged are kept.', action: 'Delete', danger: true })
    if (ok) await deleteRoutine(r.id)
  }
  const toggle = (r: SupplementRoutine) => saveRoutine({ ...r, active: !r.active })
  const product = draft ? products.find((p) => p.gtin === draft.productKey) : undefined

  return (
    <section className="card" aria-labelledby="supp-routines">
      <div className="card__head">
        <h2 className="card__title" id="supp-routines">Routines</h2>
        {!draft && products.length > 0 && <button type="button" className="btn btn--secondary" onClick={() => start()}>Add</button>}
      </div>
      {draft ? (
        <form className="form" onSubmit={(e) => void save(e)} aria-label={draft.id ? 'Edit routine' : 'New routine'}>
          <div className="form__grid">
            <label className="field">
              Supplement
              <select
                value={draft.productKey}
                disabled={Boolean(draft.id)}
                onChange={(e) => {
                  const p = products.find((x) => x.gtin === e.target.value)
                  setDraft({ ...draft, productKey: e.target.value, amount: String(p?.usualAmount ?? p?.facts.servingSize.amount ?? draft.amount) })
                }}
              >
                {products.map((p) => (
                  <option key={p.gtin} value={p.gtin}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Usual amount{product ? ` (${unitPlural(product.facts.servingSize.unit)})` : ''}
              <input inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} required />
            </label>
            <label className="field">
              Usual time (optional)
              <input type="time" value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })} />
            </label>
          </div>
          <div className="chips" role="group" aria-label="Days">
            {DAYS.map((d, i) => {
              const on = draft.weekdays.length === 0 || draft.weekdays.includes(i)
              return (
                <button
                  key={d}
                  type="button"
                  className={on ? 'chip chip--on' : 'chip'}
                  aria-pressed={on}
                  onClick={() => {
                    const cur = draft.weekdays.length ? draft.weekdays : [0, 1, 2, 3, 4, 5, 6]
                    const next = on ? cur.filter((x) => x !== i) : [...cur, i].sort()
                    if (next.length) setDraft({ ...draft, weekdays: next.length === 7 ? [] : next })
                  }}
                >
                  {d}
                </button>
              )
            })}
          </div>
          <p className="note" style={{ margin: 0 }}>{weekdaysText(draft.weekdays)}. Today offers it on these days; nothing is logged until you confirm, and there are no reminders.</p>
          {error && <p className="note model__error" role="alert">{error}</p>}
          <div className="row">
            <button type="submit" className="btn">Save routine</button>
            <button type="button" className="btn btn--ghost" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      ) : routines.length ? (
        <ul className="supp-list">
          {routines.map((r) => (
            <li key={r.id} className="supp-list__item">
              <span className="supp-list__text">
                <span className="entry__name">{r.name}{!r.active && <span className="badge"> Paused</span>}</span>
                <span className="entry__meta">{[formatSupplementAmount(r.amount, unitOf(products, r) ?? 'serving'), r.time, weekdaysText(r.weekdays)].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="row supp-list__actions">
                <button type="button" className="btn btn--ghost" onClick={() => start(r)} aria-label={`Edit ${r.name} routine`}>Edit</button>
                <button type="button" className="btn btn--ghost" onClick={() => void toggle(r)} aria-label={`${r.active ? 'Pause' : 'Resume'} ${r.name} routine`}>{r.active ? 'Pause' : 'Resume'}</button>
                <button type="button" className="btn btn--ghost" onClick={() => void remove(r)} aria-label={`Delete ${r.name} routine`}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">{products.length ? 'No routines. A routine lists a saved supplement on Today so you can log it with one tap.' : 'Save a supplement first, then add a routine for it.'}</p>
      )}
      {confirmUi}
    </section>
  )
}
