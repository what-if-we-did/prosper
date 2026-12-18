import { useLiveQuery } from '../../data/useLiveQuery'
import { useState } from 'react'
import { Link } from 'react-router'
import { listSupplementProducts, logSupplement } from '../../data/supplementRepository'
import { deleteEntryUndoable } from '../../data/undo'
import { formatSupplementAmount } from '../../domain/supplement'
import type { StoredSupplementProduct } from '../../data/db'
import { formatTime } from '../../lib/dates'
import { blankDraft, draftFromProduct, type SupplementDraft } from './draft'
import { SupplementForm } from './SupplementForm'

/**
 * Log a supplement: saved supplements first (one tap logs the usual amount,
 * with Undo), then a new one by label scan or by hand.
 */
export function SupplementLog({ onDone, consumedAt, initial, scanLink = true }: { onDone: () => void; consumedAt?: string; initial?: SupplementDraft; scanLink?: boolean }) {
  const products = useLiveQuery(listSupplementProducts, [])
  const [form, setForm] = useState<{ key: number; draft: SupplementDraft } | null>(initial ? { key: 0, draft: initial } : null)
  const [busy, setBusy] = useState<string | null>(null)
  const [logged, setLogged] = useState<Record<string, { id: string; at: string }>>({})
  const [error, setError] = useState<string | null>(null)

  if (form) {
    return <SupplementForm key={form.key} initial={form.draft} onSaved={onDone} onCancel={() => (initial ? onDone() : setForm(null))} />
  }

  const quick = async (p: StoredSupplementProduct) => {
    if (busy) return
    setBusy(p.gtin)
    setError(null)
    try {
      const d = draftFromProduct(p, consumedAt)
      const e = await logSupplement({ name: p.name, brand: p.brand, barcode: p.barcode, facts: p.facts, taken: p.usualAmount ?? p.facts.servingSize.amount, consumedAt: d.consumedAt, source: p.origin, productKey: p.gtin })
      setLogged((m) => ({ ...m, [p.gtin]: { id: e.id, at: e.consumedAt } }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log.')
    } finally {
      setBusy(null)
    }
  }
  const undo = async (key: string) => {
    const l = logged[key]
    if (!l) return
    await deleteEntryUndoable(l.id)
    setLogged((m) => {
      const { [key]: _, ...rest } = m
      return rest
    })
  }

  return (
    <div className="sheet__stack supp-log">
      <section aria-labelledby="supp-saved">
        <h3 className="card__title" id="supp-saved">My supplements</h3>
        {products === undefined ? null : products.length ? (
          <ul className="supp-list">
            {products.map((p) => {
              const amount = p.usualAmount ?? p.facts.servingSize.amount
              const done = logged[p.gtin]
              return (
                <li key={p.gtin} className="supp-list__item">
                  <span className="supp-list__text">
                    <span className="entry__name">{p.name}</span>
                    <span className="entry__meta">{[p.brand, formatSupplementAmount(amount, p.facts.servingSize.unit)].filter(Boolean).join(' · ')}</span>
                    {done && <span className="entry__meta" role="status">Logged at {formatTime(done.at)}</span>}
                  </span>
                  <span className="row supp-list__actions">
                    {done ? (
                      <>
                        <button type="button" className="btn btn--ghost" onClick={() => void undo(p.gtin)}>Undo</button>
                        <button type="button" className="btn btn--secondary" disabled={busy !== null} onClick={() => void quick(p)}>Log another</button>
                      </>
                    ) : (
                      <button type="button" className="btn" disabled={busy !== null} onClick={() => void quick(p)} aria-label={`Log ${formatSupplementAmount(amount, p.facts.servingSize.unit)} of ${p.name}`}>
                        Log
                      </button>
                    )}
                    <button type="button" className="btn btn--ghost" onClick={() => setForm({ key: Date.now(), draft: draftFromProduct(p, consumedAt) })} aria-label={`Change amount or time for ${p.name}`}>
                      Adjust
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="note" style={{ marginTop: 0 }}>Supplements you save appear here for one-tap logging.</p>
        )}
      </section>
      {error && <p className="note model__error" role="alert">{error}</p>}
      <div className="row">
        {scanLink && <Link className="btn btn--secondary" to="/scan/supplement">Scan Supplement Facts</Link>}
        <button type="button" className="btn btn--secondary" onClick={() => setForm({ key: Date.now(), draft: blankDraft(consumedAt) })}>Enter by hand</button>
      </div>
      {Object.keys(logged).length > 0 && <button type="button" className="btn btn--ghost" onClick={onDone}>Done</button>}
    </div>
  )
}
