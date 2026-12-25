import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { getDatabase, isFoodProduct } from '../../data/db'
import { listEntriesBetween } from '../../data/journalRepository'
import { listFavorites, saveHabit } from '../../data/savedRepository'
import { saveSetting } from '../../data/settingsRepository'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSettings } from '../../data/useSettings'
import { candidateFromEntry, candidateFromFavorite, candidateFromProduct, familiarity, type FoodCandidate, type GenericFoodData } from '../../domain/coach/foods'
import { restrictionsFor } from '../../domain/coach/restrictions'
import { draftToEntry, type EntryDraft } from '../../domain/entryDraft'
import type { JournalEntry } from '../../domain/journal'
import type { NutrientKey } from '../../domain/nutrients'
import { foodKey, itemFromEntry, type SavedItem } from '../../domain/saved'
import { findSources, sourceKey, type Source } from '../../domain/sources'
import { usualKey } from '../../domain/usuals'
import { shiftLocalDate, toLocalDate } from '../../lib/dates'
import { loadGenericFoods } from '../../services/nutrition/localNutritionDb'
import { Sheet } from '../../ui/Sheet'
import { useSaveError } from '../../ui/useSaveError'
import { draftForFood } from '../coach/foodDraft'
import { EntryForm } from '../journal/EntryForm'
import { fmt } from './period'

export function SourceFinder({ k, label, reference }: { k: NutrientKey; label: string; reference?: number }) {
  const settings = useSettings()
  const today = toLocalDate()
  const [generic, setGeneric] = useState<Record<string, GenericFoodData> | null>(null)
  const [logging, setLogging] = useState<EntryDraft | null>(null)
  const [pairing, setPairing] = useState<Source | null>(null)
  const { error, attempt } = useSaveError()
  const [all, setAll] = useState(false)
  useEffect(() => {
    let live = true
    void loadGenericFoods().then((f) => live && setGeneric(f.foods as unknown as Record<string, GenericFoodData>))
    return () => {
      live = false
    }
  }, [])
  const data = useLiveQuery(async () => {
    const [entries, favorites, products] = await Promise.all([
      listEntriesBetween(shiftLocalDate(today, -30), today),
      listFavorites(),
      getDatabase().products.toArray().then((all) => all.filter(isFoodProduct)),
    ])
    return { entries, favorites, products }
  }, [today])
  const wanted = Boolean(useLocation().state?.find)
  const ready = Boolean(generic && data)
  useEffect(() => {
    if (ready && wanted) document.getElementById('sources-finder')?.scrollIntoView()
  }, [ready, wanted])
  if (!generic || !data) return null

  const fam = familiarity(data.entries)
  const food = data.entries.filter((e) => e.kind !== 'supplement')
  const own: FoodCandidate[] = [
    ...data.favorites.map((f) => candidateFromFavorite(f, fam)),
    ...[...new Map([...food].reverse().map((e) => [foodKey(e), e])).values()].map((e) => candidateFromEntry(e, fam)),
    ...data.products.map((p) => candidateFromProduct(p, fam)).filter((c): c is FoodCandidate => c !== null),
  ]
  const hidden = settings.notForMe
  const found = findSources({ key: k, reference, own, generic, restrictions: restrictionsFor(settings.profile), hidden })
  const setHidden = (next: string[]) => void attempt('That couldn’t be saved. Try again.', () => saveSetting('notForMe', next))
  const draft = (s: Source) => draftForFood(s.food, settings.measurement)

  const group = (title: string, rows: Source[]) =>
    rows.length > 0 && (
      <>
        <h3 className="nrow__h">{title}</h3>
        <ul className="finder">
          {rows.slice(0, all ? undefined : 3).map((s) => (
            <li key={s.food.key}>
              <details>
              <summary>
                <span className="finder__head">
                  <strong>{s.food.name}</strong>
                  <span>{s.share === undefined ? fmt(k, s.amount, settings.measurement) : `${Math.round(s.share * 100)}%`}</span>
                </span>
                <span className="note">
                  {s.food.portionLabel} · {fmt(k, s.amount, settings.measurement)}
                </span>
              </summary>
              <div className="row">
                <button type="button" className="btn btn--secondary" aria-label={`Log ${s.food.name}`} onClick={() => void draft(s).then((d) => d && setLogging(d))}>
                  Log
                </button>
                <button type="button" className="btn btn--ghost" aria-label={`Make ${s.food.name} a habit`} onClick={() => setPairing(s)}>
                  Make a habit
                </button>
                <button type="button" className="btn btn--ghost" aria-label={`Never suggest ${s.food.name}`} onClick={() => setHidden([...hidden, sourceKey(s.food.name)])}>
                  Not for me
                </button>
              </div>
              </details>
            </li>
          ))}
        </ul>
      </>
    )

  // Foods the person already eats, to add this one to.
  const partners = [...new Map(food.map((e) => [usualKey(e), e])).values()].slice(0, 8)
  async function habit(source: Source, partner?: SavedItem) {
    const d = await draft(source)
    if (!d) return
    const at = new Date().toISOString()
    const added = itemFromEntry({ ...draftToEntry(d), id: '', createdAt: at, updatedAt: at } as JournalEntry)
    await attempt('That habit couldn’t be saved. Try again.', () => saveHabit(partner ? `${partner.food.name} + ${added.food.name}` : added.food.name, partner ? [partner, added] : [added]))
    setPairing(null)
  }

  return (
    <section className="card" aria-labelledby="finder-title" id="sources-finder">
      <h2 className="card__title" id="finder-title">
        Other ways to get {label}
      </h2>
      <p className="note">
        {reference ? 'Percentages are of the daily reference below, for one portion.' : 'Amounts are for one portion.'} Tap a food to log it.
      </p>
      {!reference && settings.profile?.ageYears === undefined && (
        <p className="note">
          <Link to="/settings/profile">Add your age</Link> to see each one as a share of the reference.
        </p>
      )}
      {group('Foods you already have', found.yours)}
      {group('Easy to add in', found.addIns)}
      {group('Other foods', found.others)}
      {[found.yours, found.addIns, found.others].some((g) => g.length > 3) && (
        <button type="button" className="btn btn--ghost" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : 'Show more'}
        </button>
      )}
      {!found.yours.length && !found.addIns.length && !found.others.length && <p className="note">Nothing in your foods or the library gives a meaningful amount.</p>}
      {hidden.length > 0 && (
        <details className="note">
          <summary>Never suggested ({hidden.length})</summary>
          <div className="chips">
            {hidden.map((h) => (
              <button key={h} type="button" className="chip" aria-label={`Suggest ${h} again`} onClick={() => setHidden(hidden.filter((x) => x !== h))}>
                {h} ↩
              </button>
            ))}
          </div>
        </details>
      )}
      {error && (
        <p className="note model__error" role="alert">
          {error}
        </p>
      )}
      <Sheet open={logging !== null} title="Log food or drink" onClose={() => setLogging(null)} confirmDiscard>
        {logging && <EntryForm initial={logging} showActivity={false} onSaved={() => setLogging(null)} onCancel={() => setLogging(null)} />}
      </Sheet>
      <Sheet open={pairing !== null} title="One tap on Today" onClose={() => setPairing(null)}>
        {pairing && (
          <div className="form">
            <p>
              Have {pairing.food.name} ({pairing.food.portionLabel}) with something? Both are logged together.
            </p>
            <div className="chips">
              <button type="button" className="chip" onClick={() => void habit(pairing)}>
                On its own
              </button>
              {partners.map((e) => (
                <button key={e.id} type="button" className="chip" onClick={() => void habit(pairing, itemFromEntry(e))}>
                  With {e.food.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </Sheet>
    </section>
  )
}
