import { JOURNAL_SCHEMA_VERSION } from '../domain/journal'
import { getDatabase } from './db'

/**
 * User-initiated export of everything stored locally. The file is created
 * on the device and handed to the browser's download mechanism; it is
 * never transmitted anywhere by Prosper.
 */
export async function exportAll(): Promise<Blob> {
  const db = getDatabase()
  const [journalEntries, settings] = await Promise.all([db.journalEntries.toArray(), db.settings.toArray()])
  const payload = {
    app: 'prosper',
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    journalEntries,
    settings,
  }
  return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
}

/** Permanently remove all locally stored Prosper data. */
export async function deleteAllData(): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', db.journalEntries, db.settings, async () => {
    await db.journalEntries.clear()
    await db.settings.clear()
  })
}

/** Ask the browser not to evict our storage under pressure. */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export async function isStoragePersisted(): Promise<boolean | null> {
  if (!navigator.storage?.persisted) return null
  return navigator.storage.persisted()
}
