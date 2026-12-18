import { getDatabase, isFoodProduct } from '../../data/db'
import { withRememberedPortion } from '../../data/savedRepository'
import { draftFromReference, type EntryDraft } from '../../domain/entryDraft'
import type { FoodCandidate } from '../../domain/coach/foods'
import type { MeasurementSystem } from '../../domain/measurement'
import { draftFromItem, mealFromItems, relogDraft } from '../../domain/saved'
import type { MealDraft } from '../../domain/meal'
import { newId } from '../../lib/id'
import { genericFoodRecord } from '../../services/nutrition/localNutritionDb'

/**
 * Turn a suggested food into an editable draft for the entry form. Nothing is
 * logged here: the form (or the meal review) still needs the user's Add.
 */
export async function draftForFood(c: FoodCandidate, system: MeasurementSystem): Promise<EntryDraft | null> {
  const db = getDatabase()
  switch (c.ref.kind) {
    case 'generic': {
      const rec = await genericFoodRecord(c.ref.id)
      if (!rec) return null
      const d = draftFromReference(rec.name, rec.reference, { system, identity: { method: 'search', source: rec.source, id: rec.id } })
      // Start at the portion that was suggested unless the user chose another one before.
      const remembered = await withRememberedPortion(d)
      return remembered !== d ? remembered : { ...d, quantity: 1, portion: { type: 'option', index: c.ref.portionIndex } }
    }
    case 'favorite': {
      const f = await db.favorites.get(c.ref.id)
      return f ? draftFromItem(f.item) : null
    }
    case 'entry': {
      const e = await db.journalEntries.get(c.ref.id)
      return e ? relogDraft(e) : null
    }
    case 'product': {
      const p = await db.products.get(c.ref.gtin)
      if (!p || !isFoodProduct(p)) return null
      return withRememberedPortion(draftFromReference(p.name, p.reference, { brand: p.brand, system, identity: { method: 'search', source: p.reference.source, id: p.gtin, gtin: p.gtin } }))
    }
    case 'template':
      return null
  }
}

/** A saved meal as a review of copies at the current time (logged only after Save meal). */
export async function mealForTemplate(id: string): Promise<MealDraft | null> {
  const t = await getDatabase().mealTemplates.get(id)
  return t ? mealFromItems(t.items, { meal: newId(), item: newId }, { occasion: t.occasion }) : null
}
