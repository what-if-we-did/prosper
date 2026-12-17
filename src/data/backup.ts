import { JOURNAL_SCHEMA_VERSION, type JournalEntry } from '../domain/journal'
import { NUTRIENTS } from '../domain/nutrients'
import { toLocalDate } from '../lib/dates'
import { getDatabase, type SettingRecord, type StoredProduct } from './db'
import { DEFAULT_SETTINGS, saveSetting } from './settingsRepository'

/**
 * Backups are files the user downloads and keeps. Prosper never transmits
 * them. Format history:
 *  - 1A export: { app: 'prosper', schemaVersion, exportedAt, journalEntries, settings }
 *  - v2:        { format: 'prosper-backup', version: 2, exportedAt, data: { journalEntries, settings, products } }
 * Hydration lives in journal entries. Model files and caches are never included.
 */
export const BACKUP_FORMAT = 'prosper-backup'
export const BACKUP_VERSION = 2

export interface BackupData {
  journalEntries: JournalEntry[]
  settings: SettingRecord[]
  products: StoredProduct[]
}

export type ParsedBackup = { ok: true; data: BackupData; exportedAt?: string } | { ok: false; error: string }

/** Settings that describe this device's backup state, not preferences: never restored. */
const DEVICE_ONLY_SETTINGS = new Set(['lastBackupAt'])

export async function createBackup(): Promise<Blob> {
  const db = getDatabase()
  const [journalEntries, settings, products] = await Promise.all([
    db.journalEntries.toArray(),
    db.settings.toArray(),
    db.products.toArray(),
  ])
  const payload = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: { journalEntries, settings: settings.filter((s) => !DEVICE_ONLY_SETTINGS.has(s.key)), products },
  }
  return new Blob([JSON.stringify(payload)], { type: 'application/json' })
}

/** Remember when the user last saved a backup (shown in Settings). */
export const markBackedUp = () => saveSetting('lastBackupAt', new Date().toISOString())

// ---------- validation (no dependencies; rejects rather than repairs) ----------

class Invalid extends Error {}
const fail = (path: string, what: string): never => {
  throw new Invalid(`${path}: ${what}`)
}
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isIso = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const isAmount = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0

function checkValue(v: unknown, path: string) {
  if (!isObj(v)) fail(path, 'expected a value')
  const o = v as Record<string, unknown>
  if (o.status === 'unknown') return
  if (o.status !== 'verified' && o.status !== 'estimated') fail(path, 'unknown certainty')
  if (!isAmount(o.amount)) fail(path, 'amount must be a non-negative number')
}

function checkNutrients(n: unknown, path: string) {
  if (!isObj(n)) fail(path, 'expected nutrients')
  for (const [k, v] of Object.entries(n as object)) {
    if (!(k in NUTRIENTS)) fail(`${path}.${k}`, 'unknown nutrient')
    checkValue(v, `${path}.${k}`)
  }
}

function checkReference(r: unknown, path: string) {
  if (!isObj(r)) fail(path, 'expected a reference')
  const o = r as Record<string, unknown>
  if (!['per-100g', 'per-100ml', 'per-serving'].includes(o.basis as string)) fail(`${path}.basis`, 'invalid')
  if (o.specificity !== 'specific' && o.specificity !== 'generic') fail(`${path}.specificity`, 'invalid')
  checkNutrients(o.nutrients, `${path}.nutrients`)
  if (!Array.isArray(o.servings)) fail(`${path}.servings`, 'expected a list')
  ;(o.servings as unknown[]).forEach((s, i) => {
    if (!isObj(s) || typeof s.label !== 'string' || !isAmount(s.grams)) fail(`${path}.servings[${i}]`, 'invalid portion')
  })
  if (!isObj(o.provenance)) fail(`${path}.provenance`, 'missing')
}

function checkEntry(e: unknown, path: string): JournalEntry {
  if (!isObj(e)) return fail(path, 'expected an entry')
  const o = e as Record<string, unknown>
  if (typeof o.id !== 'string' || !o.id) fail(`${path}.id`, 'missing')
  if (o.kind !== 'food' && o.kind !== 'drink') fail(`${path}.kind`, 'must be food or drink')
  if (typeof o.schemaVersion !== 'number' || o.schemaVersion > JOURNAL_SCHEMA_VERSION)
    fail(`${path}.schemaVersion`, 'from a newer version of Prosper')
  if (!isObj(o.food) || typeof (o.food as Record<string, unknown>).name !== 'string') fail(`${path}.food`, 'missing name')
  if (!isIso(o.consumedAt)) fail(`${path}.consumedAt`, 'invalid time')
  if (!isObj(o.serving) || !isAmount((o.serving as Record<string, unknown>).quantity)) fail(`${path}.serving`, 'invalid')
  checkNutrients(o.nutrients, `${path}.nutrients`)
  if (o.hydration !== undefined) checkValue((o.hydration as Record<string, unknown>)?.fluidMl, `${path}.hydration.fluidMl`)
  if (o.reference !== undefined) checkReference(o.reference, `${path}.reference`)
  if (!Array.isArray(o.provenance)) fail(`${path}.provenance`, 'expected a list')
  const entry = { ...o } as unknown as JournalEntry
  // Meal group (v3): kept when well-formed, dropped otherwise (the entry stays valid on its own).
  if (o.meal !== undefined && !(isObj(o.meal) && typeof (o.meal as Record<string, unknown>).id === 'string')) delete entry.meal
  if (typeof o.localDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.localDate)) entry.localDate = toLocalDate(entry.consumedAt)
  entry.createdAt = isIso(o.createdAt) ? (o.createdAt as string) : entry.consumedAt
  entry.updatedAt = isIso(o.updatedAt) ? (o.updatedAt as string) : entry.createdAt
  return entry
}

function checkProduct(p: unknown, path: string): StoredProduct {
  if (!isObj(p)) return fail(path, 'expected a product')
  const o = p as Record<string, unknown>
  if (typeof o.gtin !== 'string' || !/^\d{8,14}$/.test(o.gtin)) fail(`${path}.gtin`, 'invalid barcode')
  if (typeof o.name !== 'string') fail(`${path}.name`, 'missing')
  checkReference(o.reference, `${path}.reference`)
  return { ...o, savedAt: isIso(o.savedAt) ? o.savedAt : new Date(0).toISOString() } as unknown as StoredProduct
}

function checkSettings(list: unknown, path: string): SettingRecord[] {
  if (list === undefined) return []
  if (!Array.isArray(list)) return fail(path, 'expected a list')
  const out: SettingRecord[] = []
  list.forEach((s, i) => {
    if (!isObj(s) || typeof s.key !== 'string') fail(`${path}[${i}]`, 'invalid setting')
    const rec = s as { key: string; value: unknown }
    const def = (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[rec.key]
    // Unknown or device-only keys are ignored; known keys must keep their type.
    if (def === undefined || DEVICE_ONLY_SETTINGS.has(rec.key)) return
    if (def !== null && typeof rec.value !== typeof def) fail(`${path}[${i}].value`, `wrong type for ${rec.key}`)
    out.push({ key: rec.key, value: rec.value })
  })
  return out
}

/** Parse and fully validate a backup file. Nothing is written. */
export function parseBackup(text: string): ParsedBackup {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This file is not a Prosper backup (not valid JSON).' }
  }
  try {
    if (!isObj(json)) fail('file', 'not a Prosper backup')
    const o = json as Record<string, unknown>
    let body: Record<string, unknown>
    if (o.format === BACKUP_FORMAT) {
      if (typeof o.version !== 'number' || o.version > BACKUP_VERSION) fail('version', 'made by a newer version of Prosper')
      if (!isObj(o.data)) fail('data', 'missing')
      body = o.data as Record<string, unknown>
    } else if (o.app === 'prosper' && Array.isArray(o.journalEntries)) {
      body = o // Assignment 1A export
    } else return fail('file', 'not a Prosper backup')

    if (!Array.isArray(body.journalEntries)) fail('journalEntries', 'expected a list')
    const journalEntries = (body.journalEntries as unknown[]).map((e, i) => checkEntry(e, `journalEntries[${i}]`))
    const ids = new Set<string>()
    for (const e of journalEntries) {
      if (ids.has(e.id)) fail('journalEntries', `duplicate id ${e.id}`)
      ids.add(e.id)
    }
    const products = body.products === undefined ? [] : Array.isArray(body.products) ? body.products.map((p, i) => checkProduct(p, `products[${i}]`)) : fail('products', 'expected a list')
    return {
      ok: true,
      data: { journalEntries, settings: checkSettings(body.settings, 'settings'), products },
      exportedAt: typeof o.exportedAt === 'string' ? o.exportedAt : undefined,
    }
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: `This backup can’t be restored (${e.message}).` }
    throw e
  }
}

/** Same food at the same moment with the same amount: treat as one entry. */
const signature = (e: JournalEntry) => `${e.consumedAt}|${e.food.name.trim().toLowerCase()}|${e.serving.quantity}|${e.serving.unit}`

export interface RestoreResult {
  added: number
  skipped: number
}

/**
 * Restore validated data in one transaction: either everything is written or
 * nothing is. `merge` keeps existing data and preferences, adding what is new;
 * `replace` clears journal, products and preferences first.
 */
export async function restoreBackup(data: BackupData, mode: 'merge' | 'replace'): Promise<RestoreResult> {
  const db = getDatabase()
  return db.transaction('rw', db.journalEntries, db.settings, db.products, async () => {
    let skipped = 0
    let entries = data.journalEntries
    if (mode === 'replace') {
      await db.journalEntries.clear()
      await db.products.clear()
      const keep = await db.settings.where('key').anyOf([...DEVICE_ONLY_SETTINGS]).toArray()
      await db.settings.clear()
      await db.settings.bulkPut([...keep, ...data.settings])
      await db.products.bulkPut(data.products)
    } else {
      const existing = await db.journalEntries.toArray()
      const ids = new Set(existing.map((e) => e.id))
      const sigs = new Set(existing.map(signature))
      entries = entries.filter((e) => {
        const dup = ids.has(e.id) || sigs.has(signature(e))
        if (dup) skipped++
        sigs.add(signature(e))
        return !dup
      })
      const haveSettings = new Set((await db.settings.toArray()).map((s) => s.key))
      await db.settings.bulkPut(data.settings.filter((s) => !haveSettings.has(s.key)))
      for (const p of data.products) {
        const cur = await db.products.get(p.gtin)
        if (!cur || cur.savedAt < p.savedAt) await db.products.put(p)
      }
    }
    await db.journalEntries.bulkAdd(entries)
    return { added: entries.length, skipped }
  })
}

/** Permanently remove all locally stored Prosper data. */
export async function deleteAllData(): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', db.journalEntries, db.settings, db.products, db.mealDrafts, async () => {
    await db.mealDrafts.clear()
    await db.journalEntries.clear()
    await db.settings.clear()
    await db.products.clear()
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
