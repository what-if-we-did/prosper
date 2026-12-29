import { JOURNAL_SCHEMA_VERSION, type JournalEntry, type NewJournalEntry } from '../domain/journal'
import { toLocalDate } from '../lib/dates'
import { newId } from '../lib/id'
import { getDatabase } from './db'
import { logDiag, SLOW_MS } from './dbRecovery'
import { rememberPortions } from './savedRepository'

/** Several entries in one write: all are saved or none. */
export async function addEntries(inputs: NewJournalEntry[]): Promise<JournalEntry[]> {
  const now = new Date().toISOString()
  const rows: JournalEntry[] = inputs.map((input) => ({ ...input, id: newId(), schemaVersion: JOURNAL_SCHEMA_VERSION, localDate: input.localDate ?? toLocalDate(input.consumedAt), createdAt: now, updatedAt: now }))
  await getDatabase().journalEntries.bulkAdd(rows)
  return rows
}

export async function addEntry(input: NewJournalEntry): Promise<JournalEntry> {
  const now = new Date().toISOString()
  const entry: JournalEntry = {
    ...input,
    id: newId(),
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    localDate: input.localDate ?? toLocalDate(input.consumedAt),
    createdAt: now,
    updatedAt: now,
  }
  await getDatabase().journalEntries.add(entry)
  // The entry is saved: a failure to remember the portion must not report it as failed.
  await rememberPortions([entry]).catch(() => {})
  return entry
}

export async function updateEntry(
  id: string,
  changes: Partial<Omit<JournalEntry, 'id' | 'schemaVersion' | 'createdAt'>>,
): Promise<JournalEntry | undefined> {
  const db = getDatabase()
  return db.transaction('rw', db.journalEntries, async () => {
    const existing = await db.journalEntries.get(id)
    if (!existing) return undefined
    const next: JournalEntry = { ...existing, ...changes, updatedAt: new Date().toISOString() }
    if (changes.consumedAt && !changes.localDate) next.localDate = toLocalDate(changes.consumedAt)
    await db.journalEntries.put(next)
    return next
  }).then(async (next) => {
    if (next) await rememberPortions([next]).catch(() => {})
    return next
  })
}

export async function deleteEntry(id: string): Promise<void> {
  await getDatabase().journalEntries.delete(id)
}

export async function getEntry(id: string): Promise<JournalEntry | undefined> {
  return getDatabase().journalEntries.get(id)
}

/** Entries for one local day, oldest first. */
export async function listEntriesForDate(localDate: string): Promise<JournalEntry[]> {
  return getDatabase()
    .journalEntries.where('[localDate+consumedAt]')
    .between([localDate, ''], [localDate, '\uffff'])
    .toArray()
}

/** Entries between two local dates inclusive, newest first. */
export async function listEntriesBetween(fromDate: string, toDate: string): Promise<JournalEntry[]> {
  const t0 = Date.now()
  const rows = await getDatabase()
    .journalEntries.where('[localDate+consumedAt]')
    .between([fromDate, ''], [toDate, '\uffff'])
    .toArray()
  const ms = Date.now() - t0
  // Only how many and how long: nothing about what was eaten.
  if (ms >= SLOW_MS) logDiag('slow-read', { error: `${rows.length} entries`, ms })
  return rows.reverse()
}

/**
 * Historical search: entries whose food name, brand or note contains the text
 * (case-insensitive), newest first. Reads only; nothing is changed.
 */
export async function searchEntries(text: string, limit = 50): Promise<JournalEntry[]> {
  const q = text.trim().toLocaleLowerCase()
  if (q.length < 2) return []
  const hit = (v: string | undefined) => !!v && v.toLocaleLowerCase().includes(q)
  return getDatabase()
    .journalEntries.orderBy('consumedAt')
    .reverse()
    .filter((e) => hit(e.food.name) || hit(e.food.brand) || hit(e.notes))
    .limit(limit)
    .toArray()
}

export async function countEntries(): Promise<number> {
  return getDatabase().journalEntries.count()
}
