/** Correcting what a barcode brings back next time (AUDIT F-07). Food products only. */
import type { FoodReference } from '../domain/foodReference'
import type { NewJournalEntry } from '../domain/journal'
import type { NutrientKey, NutrientProfile } from '../domain/nutrients'
import { manualProvenance } from '../domain/provenance'
import { roundAmount } from '../domain/units'
import type { QuantifiedValue } from '../domain/values'
import { getDatabase, isFoodProduct, type StoredFoodProduct } from './db'

export async function savedFoodProduct(gtin: string) {
  const p = await getDatabase().products.get(gtin)
  return p && isFoodProduct(p) ? p : null
}

/** The next scan looks the barcode up afresh. */
export async function forgetProduct(gtin: string): Promise<void> {
  if (await savedFoodProduct(gtin)) await getDatabase().products.delete(gtin)
}

/** What was logged, restated per 100 g/ml or per one unit, for an entry with no reference. */
function fromEntry(entry: NewJournalEntry): FoodReference | undefined {
  const { quantity, unit } = entry.serving
  if (!(quantity > 0)) return undefined
  const basis = unit === 'g' ? 'per-100g' : unit === 'ml' ? 'per-100ml' : 'per-serving'
  const per = (amount: number) => roundAmount((amount * (basis === 'per-serving' ? 1 : 100)) / quantity)
  const nutrients: NutrientProfile = {}
  for (const [k, v] of Object.entries(entry.nutrients) as [NutrientKey, QuantifiedValue][]) {
    if (v.status !== 'unknown') nutrients[k] = { ...v, amount: per(v.amount) }
  }
  const fluid = entry.hydration?.fluidMl
  return {
    source: 'user',
    id: entry.food.gtin!,
    basis,
    specificity: 'specific',
    nutrients,
    servings: basis === 'per-serving' ? [{ label: unit, grams: 1, kind: 'label' }] : [],
    provenance: manualProvenance(),
    ...(entry.kind === 'drink' ? { drink: true } : {}),
    ...(basis !== 'per-serving' && fluid && fluid.status !== 'unknown' ? { waterPer100: per(fluid.amount) } : {}),
  }
}

/** Use this entry's name and values the next time its barcode is scanned. False if they can't be reused. */
export async function rememberProduct(entry: NewJournalEntry): Promise<boolean> {
  const gtin = entry.food.gtin
  if (!gtin || !/^\d{8,14}$/.test(gtin)) return false
  const existing = await getDatabase().products.get(gtin)
  if (existing && !isFoodProduct(existing)) return false
  const reference = entry.reference ?? fromEntry(entry)
  if (!reference) return false
  const product: StoredFoodProduct = { ...(existing as StoredFoodProduct | undefined), gtin, name: entry.food.name, brand: entry.food.brand, origin: 'user', reference, savedAt: new Date().toISOString() }
  await getDatabase().products.put(product)
  return true
}
