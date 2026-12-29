import { useEffect, useState } from 'react'
import { draftFromReference, type EntryDraft } from '../../domain/entryDraft'
import { scaleReference } from '../../domain/foodReference'
import { closestFoods } from '../../domain/closestFoods'
import { defaultPortionIndex, defaultPortionQuantity } from '../../domain/portion'
import { portionWeight, type MeasurementSystem } from '../../domain/measurement'
import { getServices, type FoodSearchResult } from '../../services'
import { ValueText } from '../../ui/ValueText'
import { withRememberedPortion } from '../../data/savedRepository'
import { relogDraft } from '../../domain/saved'

/**
 * Search-as-you-type under the name field: generic USDA foods, products saved
 * on this device and foods logged before — all offline. Picking one fills the
 * form; typing on without picking simply logs a custom food.
 */
export function FoodSearch({ query, system, onPick, onClosest }: { query: string; system: MeasurementSystem; onPick: (d: EntryDraft) => void; onClosest?: (offered: boolean) => void }) {
  const [found, setFound] = useState<{ query: string; results: FoodSearchResult[]; closest?: boolean } | null>(null)
  const active = query.trim().length >= 2
  useEffect(() => {
    let live = true
    if (!active) return
    const t = setTimeout(() => {
      const db = getServices().nutritionDb
      db.search(query, { limit: 8 })
        .then(async (results) => {
          if (results.length) return { query, results }
          const near = await closestFoods(query, (w) => db.search(w, { limit: 20 }), (r) => `${r.origin}-${r.food.id}`)
          return { query, results: near, closest: near.length > 0 }
        })
        .catch(() => ({ query, results: [] as FoodSearchResult[], closest: false }))
        .then((f) => live && setFound(f))
    }, 120)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [query, active])

  const results = active ? found?.results : null
  const closest = Boolean(active && found?.closest)
  useEffect(() => onClosest?.(closest), [closest, onClosest])
  if (!results) return null
  if (!results.length) return <p className="note search__empty">No match on this device — keep typing to log it as your own food.</p>

  const pick = async (r: FoodSearchResult) => {
    if ((r.origin === 'history' || r.origin === 'favorite') && r.entry) {
      const now = new Date().toISOString()
      onPick({ ...relogDraft(r.entry), consumedAt: now })
      return
    }
    const f = r.food
    // A food picked before starts at the portion chosen last time.
    onPick(
      await withRememberedPortion(
        draftFromReference(f.name, f.reference, {
          brand: f.brand,
          system,
          identity: { method: 'search', source: f.source, id: f.id, ...(f.gtin ? { gtin: f.gtin } : {}) },
        }),
      ),
    )
  }

  return (
    <>
    {closest && <p className="note search__empty">No exact match. Closest foods:</p>}
    <ul className="search" aria-label={closest ? 'Closest foods' : 'Matching foods'}>
      {results.map((r) => (
        <li key={`${r.origin}-${r.food.id}`}>
          <button type="button" className="search__item" onClick={() => void pick(r)}>
            <span className="search__name">{r.food.name}</span>
            <span className="search__meta">
              {detail(r, system)}
              {energy(r)}
            </span>
          </button>
        </li>
      ))}
    </ul>
    </>
  )
}

function detail(r: FoodSearchResult, system: MeasurementSystem): string {
  if (r.origin === 'favorite') return '★ Favorite'
  if (r.origin === 'history') return 'Logged before'
  if (r.origin === 'product') return r.food.brand ?? 'Saved product'
  const s = r.food.reference.servings[defaultPortionIndex(r.food.reference.servings)]
  const n = s ? defaultPortionQuantity(s.label) : 1
  const per = s && n > 1 ? `${n} fl oz` : s ? `${s.label}${/\d\s*(g|ml|fl oz)\b/i.test(s.label) ? '' : ` (${portionWeight(s.grams, r.food.reference.basis === 'per-100ml' ? 'per-100ml' : 'per-100g', system)})`}` : null
  return [r.food.category, per].filter(Boolean).join(' · ')
}

/** Energy for the starting portion (or per 100 g), when known. */
function energy(r: FoodSearchResult) {
  if ((r.origin === 'history' || r.origin === 'favorite') && r.entry) {
    const v = r.entry.nutrients.energy
    return v ? <> · <ValueText value={v} unit="kcal" /></> : null
  }
  const ref = r.food.reference
  const s = ref.servings[defaultPortionIndex(ref.servings)]
  const v = scaleReference(ref, s ? s.grams * defaultPortionQuantity(s.label) : ref.basis === 'per-serving' ? 1 : 100, 'estimated').energy
  return v ? <> · <ValueText value={v} unit="kcal" /></> : null
}
