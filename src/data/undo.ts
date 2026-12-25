import { draftFromEntry, draftToEntry } from '../domain/entryDraft'
import type { JournalEntry } from '../domain/journal'
import { getDatabase } from './db'
import { getEntry, updateEntry } from './journalRepository'

/**
 * Undo for accidental deletes (1E) and one-tap logs: the entries are kept in
 * memory for a short time. A delete puts them back unchanged (same ids, times
 * and values); a log removes them again. Both are immediate, and nothing is
 * kept once the app closes.
 */
export const UNDO_MS = 10_000

export interface Deleted {
  label: string
  entries: JournalEntry[]
  at: number
  /** These entries were just logged: Undo takes them out again. */
  added?: boolean
  /** Portion multiple applied since logging (½ or 2). */
  scale?: number
  /** `updatedAt` of each entry as this bar last wrote it. */
  stamps?: string[]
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
  offer({ label, entries, at: Date.now() })
  return entries.length
}

function offer(d: Deleted) {
  last = d
  clearTimeout(timer)
  timer = setTimeout(dismissUndo, UNDO_MS)
  emit()
}

export function offerUndoLog(entries: JournalEntry[], label: string): void {
  offer({ label, entries, at: Date.now(), added: true, scale: 1, stamps: entries.map((e) => e.updatedAt) })
}

export async function deleteEntryUndoable(id: string): Promise<number> {
  const e = await getDatabase().journalEntries.get(id)
  return e ? remove([e], `Removed ${e.food.name}`) : 0
}

export async function deleteMealUndoable(mealId: string): Promise<number> {
  const entries = await getDatabase().journalEntries.where('meal.id').equals(mealId).toArray()
  return remove(entries, `Deleted meal (${entries.length} items)`)
}

/**
 * Reverse the last delete or one-tap log. Entries re-added meanwhile (same id)
 * are not duplicated; a logged entry edited meanwhile is kept.
 */
export async function undoDelete(): Promise<number> {
  const d = last
  dismissUndo()
  if (!d) return 0
  const db = getDatabase()
  try {
    // Never overwrite a record written since the delete (same id): only missing entries come back.
    return await db.transaction('rw', db.journalEntries, async () => {
      const existing = await db.journalEntries.bulkGet(d.entries.map((e) => e.id))
      if (d.added) {
        const untouched = d.entries.filter((e, i) => existing[i]?.updatedAt === (d.stamps?.[i] ?? e.updatedAt)).map((e) => e.id)
        await db.journalEntries.bulkDelete(untouched)
        return untouched.length
      }
      const missing = d.entries.filter((_, i) => !existing[i])
      await db.journalEntries.bulkAdd(missing)
      return missing.length
    })
  } catch (err) {
    // Keep the deleted entries so Undo can be tried again, unless a newer
    // delete has become the pending undo meanwhile: that one is never replaced.
    if (!last) offer(d)
    throw err
  }
}

/**
 * Change the portion of what was just logged, relative to what was logged:
 * choosing the same factor again puts it back. Entries edited elsewhere are left alone.
 */
export async function scaleLogged(factor: number): Promise<void> {
  const d = last
  if (!d?.added) return
  const scale = d.scale === factor ? 1 : factor
  const stamps = [...d.stamps!]
  for (const [i, original] of d.entries.entries()) {
    if ((await getEntry(original.id))?.updatedAt !== stamps[i]) continue
    const draft = draftFromEntry(original)
    const next = draftToEntry({ ...draft, quantity: draft.quantity * scale }, original)
    stamps[i] = (await updateEntry(original.id, scale === 1 ? { serving: original.serving, nutrients: original.nutrients, hydration: original.hydration } : { serving: next.serving, nutrients: next.nutrients, hydration: next.hydration }))!.updatedAt
  }
  if (last === d) offer({ ...d, scale, stamps })
}

export function dismissUndo(): void {
  clearTimeout(timer)
  if (last) {
    last = null
    emit()
  }
}
