import { draftFromEntry } from '../domain/entryDraft'
import { JOURNAL_SCHEMA_VERSION, type JournalEntry } from '../domain/journal'
import { mealEntries, type MealDraft } from '../domain/meal'
import { toLocalDate } from '../lib/dates'
import { getDatabase } from './db'
import { withRecovery } from './dbRecovery'
import { rememberPortions } from './savedRepository'

const SLOT = 'current'

/** The unfinished meal, if any (survives navigation, restarts and app updates). */
export async function loadMealDraft(): Promise<MealDraft | null> {
  const row = await withRecovery('loadMealDraft', () => getDatabase().mealDrafts.get(SLOT))
  if (!row) return null
  const { slot: _slot, ...draft } = row
  return draft
}

/**
 * Persist the unfinished meal and return what is now stored. A different
 * unfinished meal already in the slot is never overwritten (e.g. a scan made
 * before the stored draft had loaded, or after a failed load): this meal's
 * items are added to it instead, so nothing collected is lost.
 */
export async function saveMealDraft(meal: MealDraft): Promise<MealDraft> {
  return withRecovery('saveMealDraft', () => {
    const db = getDatabase()
    return db.transaction('rw', db.mealDrafts, async () => {
      const row = await db.mealDrafts.get(SLOT)
      if (row && row.id !== meal.id && row.items.length) {
        const { slot: _slot, ...stored } = row
        const known = new Set(stored.items.map((i) => i.key))
        const merged: MealDraft = { ...stored, items: [...stored.items, ...meal.items.filter((i) => !known.has(i.key))], updatedAt: meal.updatedAt }
        await db.mealDrafts.put({ ...merged, slot: SLOT })
        return merged
      }
      await db.mealDrafts.put({ ...meal, slot: SLOT })
      return meal
    })
  })
}

export async function discardMealDraft(): Promise<void> {
  await getDatabase().mealDrafts.delete(SLOT)
}

/**
 * Save a meal in one transaction: every item becomes (or updates) its own
 * entry with `meal.id`; items removed while editing are deleted; the draft is
 * cleared. Entry ids are the items' keys, so a repeated save (double tap,
 * retry after a crash) rewrites the same rows instead of adding duplicates.
 * Entries outside the meal are never touched.
 */
export async function saveMeal(meal: MealDraft): Promise<JournalEntry[]> {
  // Retried once after a reconnect if the connection failed: safe, because
  // entry ids are the items' keys (a repeat rewrites the same rows).
  const rows = await withRecovery('saveMeal', () => {
    const db = getDatabase()
    return db.transaction('rw', db.journalEntries, db.mealDrafts, () => writeMealRows(meal))
  })
  // Secondary convenience data, written after the journal transaction has
  // committed: nothing here may make a committed meal look failed.
  try {
    await rememberPortions(rows)
  } catch (err) {
    console.warn('Remembered portions not updated', err)
  }
  return rows
}

/**
 * The journal part of `saveMeal`. Must run inside a transaction that includes
 * `journalEntries` and `mealDrafts` (and nothing nonessential such as portion
 * memory), so callers can combine it with their own primary writes.
 */
export async function writeMealRows(meal: MealDraft): Promise<JournalEntry[]> {
  const db = getDatabase()
  const now = new Date().toISOString()
  const existing = await db.journalEntries.where('meal.id').equals(meal.id).toArray()
  const byId = new Map(existing.map((e) => [e.id, e]))
  const rows: JournalEntry[] = mealEntries(meal).map((e) => {
    const prev = byId.get(e.id)
    return {
      ...e,
      schemaVersion: JOURNAL_SCHEMA_VERSION,
      localDate: toLocalDate(e.consumedAt),
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    }
  })
  const keep = new Set(rows.map((r) => r.id))
  await db.journalEntries.bulkDelete(existing.filter((e) => !keep.has(e.id)).map((e) => e.id))
  await db.journalEntries.bulkPut(rows)
  // Only clear the draft this save came from (not one started meanwhile).
  const current = await db.mealDrafts.get(SLOT)
  if (current?.id === meal.id) await db.mealDrafts.delete(SLOT)
  return rows
}

/** Delete every entry of a meal (other entries are untouched). */
export async function deleteMeal(mealId: string): Promise<number> {
  const db = getDatabase()
  return db.journalEntries.where('meal.id').equals(mealId).delete()
}

/** A saved meal as an editable draft. */
export async function mealForEditing(mealId: string): Promise<MealDraft | null> {
  const entries = await getDatabase().journalEntries.where('meal.id').equals(mealId).sortBy('consumedAt')
  if (!entries.length) return null
  return {
    id: mealId,
    consumedAt: entries[0].consumedAt,
    occasion: entries[0].occasion,
    editing: true,
    updatedAt: new Date().toISOString(),
    items: entries.map((e) => ({
      key: e.id,
      draft: draftFromEntry(e),
      addedAt: e.createdAt,
      suggestedPortion: e.serving.amountSource === 'suggested',
      prior: e,
    })),
  }
}
