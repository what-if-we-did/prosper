import { useLiveQuery } from '../../data/useLiveQuery'
import { useState } from 'react'
import { deleteSupplementProduct, listSupplementProducts } from '../../data/supplementRepository'
import type { StoredSupplementProduct } from '../../data/db'
import { formatSupplementAmount } from '../../domain/supplement'
import { useConfirm } from '../../ui/useConfirm'
import { SettingsSubpage } from '../settings/SettingsPage'
import { blankDraft, draftFromProduct } from './draft'
import { RoutineSettings } from './Routines'
import { SupplementForm } from './SupplementForm'

const ORIGIN: Record<StoredSupplementProduct['origin'], string> = { 'label-scan': 'From a label scan', barcode: 'Found by barcode', manual: 'Entered by hand' }

/** Settings → Supplements: saved supplements and routines. */
export function SupplementSettings() {
  const products = useLiveQuery(listSupplementProducts, [])
  const [editing, setEditing] = useState<{ key: number; product?: StoredSupplementProduct } | null>(null)
  const [confirmUi, confirm] = useConfirm()

  const remove = async (p: StoredSupplementProduct) => {
    const ok = await confirm({
      title: `Remove ${p.name}?`,
      body: 'It is removed from your saved supplements, with any routine for it. Journal entries you already logged are kept unchanged.',
      action: 'Remove',
      danger: true,
    })
    if (ok) await deleteSupplementProduct(p.gtin)
  }

  return (
    <SettingsSubpage title="Supplements" subtitle="Saved supplements for quick logging, and optional routines.">
      <section className="card" aria-labelledby="supp-products">
        <div className="card__head">
          <h2 className="card__title" id="supp-products">My supplements</h2>
          {!editing && <button type="button" className="btn btn--secondary" onClick={() => setEditing({ key: Date.now() })}>Add</button>}
        </div>
        {editing ? (
          <SupplementForm
            key={editing.key}
            productOnly
            initial={editing.product ? draftFromProduct(editing.product) : blankDraft()}
            submitLabel="Save supplement"
            onSaved={() => setEditing(null)}
            onCancel={() => setEditing(null)}
          />
        ) : products === undefined ? null : products.length ? (
          <ul className="supp-list">
            {products.map((p) => (
              <li key={p.gtin} className="supp-list__item">
                <span className="supp-list__text">
                  <span className="entry__name">{p.name}</span>
                  <span className="entry__meta">
                    {[p.brand, `usually ${formatSupplementAmount(p.usualAmount ?? p.facts.servingSize.amount, p.facts.servingSize.unit)}`, `${p.facts.ingredients.length} ingredients`, ORIGIN[p.origin]].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="row supp-list__actions">
                  <button type="button" className="btn btn--ghost" onClick={() => setEditing({ key: Date.now(), product: p })} aria-label={`Edit ${p.name}`}>Edit</button>
                  <button type="button" className="btn btn--ghost" onClick={() => void remove(p)} aria-label={`Remove ${p.name}`}>Remove</button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">No saved supplements yet. Save one when you log it, or add one here.</p>
        )}
        <p className="note">Editing a saved supplement changes future logging only; entries already in your journal keep the label they were logged with.</p>
      </section>

      <RoutineSettings />

      <section className="card" aria-labelledby="supp-about">
        <h2 className="card__title" id="supp-about">About supplement records</h2>
        <ul className="note">
          <li>Supplement Facts come from the manufacturer. Prosper records them as you scan or type them and does not verify them.</li>
          <li>Amounts are kept exactly as printed. An ingredient adds to nutrient totals only when its amount and form can be read in the form Prosper records; anything else is kept and labelled, never guessed or counted as zero.</li>
          <li>%DV is shown as printed. It is a labelling reference, not a personal target.</li>
          <li>Prosper does not recommend supplements, doses or combinations, and records are not a medical assessment.</li>
        </ul>
      </section>
      {confirmUi}
    </SettingsSubpage>
  )
}
