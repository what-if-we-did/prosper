import type { JournalEntry } from '../domain/journal'
import { getDatabase } from './db'

/**
 * Undo for accidental deletes (1E): deleted entries are kept in memory for a
 * short time and can be put back unchanged (same ids, times and values).
 * Nothing is kept once the app closes; the delete itself is immediate.
 */
export const UNDO_MS = 10_000

export interface Deleted {
  label: string
  entries: JournalEntry[]
  at: number
}

let last: Deleted | null = null
const listeners = new Set<(d: Deleted | null) => void>()
const emit = () => listeners.forEach((l) => l(last))
let timer: ReturnType<typeof setTimeout> | undefined

export function subscribeUndo(fn: (d: Deleted | null) => void): () => void {
  listeners.add(fn)
  fn(last)
  return () => void listeners.delete(fn)
}

async function remove(entries: JournalEntry[], label: string): Promise<number> {
  if (!entries.length) return 0
  await getDatabase().journalEntries.bulkDelete(entries.map((e) => e.id))
  last = { label, entries, at: Date.now() }
  clearTimeout(timer)
  timer = setTimeout(dismissUndo, UNDO_MS)
  emit()
  return entries.length
}

export async function deleteEntryUndoable(id: string): Promise<number> {
  const e = await getDatabase().journalEntries.get(id)
  return e ? remove([e], `Removed ${e.food.name}`) : 0
}

export async function deleteMealUndoable(mealId: string): Promise<number> {
  const entries = await getDatabase().journalEntries.where('meal.id').equals(mealId).toArray()
  return remove(entries, `Deleted meal (${entries.length} items)`)
}

/** Put the last deleted entries back. Entries re-added meanwhile (same id) are not duplicated. */
export async function undoDelete(): Promise<number> {
  const d = last
  dismissUndo()
  if (!d) return 0
  const db = getDatabase()
  try {
    // Never overwrite a record written since the delete (same id): only missing entries come back.
    return await db.transaction('rw', db.journalEntries, async () => {
      const existing = await db.journalEntries.bulkGet(d.entries.map((e) => e.id))
      const missing = d.entries.filter((_, i) => !existing[i])
      await db.journalEntries.bulkAdd(missing)
      return missing.length
    })
  } catch (err) {
    // Keep the deleted entries so Undo can be tried again, unless a newer
    // delete has become the pending undo meanwhile: that one is never replaced.
    if (!last) {
      last = d
      clearTimeout(timer)
      timer = setTimeout(dismissUndo, UNDO_MS)
      emit()
    }
    throw err
  }
}

export function dismissUndo(): void {
  clearTimeout(timer)
  if (last) {
    last = null
    emit()
  }
}
