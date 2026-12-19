import { mealEntries, type MealDraft } from '../domain/meal'
import { JOURNAL_SCHEMA_VERSION, type JournalEntry } from '../domain/journal'
import { NUTRIENTS } from '../domain/nutrients'
import { toLocalDate } from '../lib/dates'
import { getDatabase, type SettingRecord, type StoredProduct, type StoredSupplementProduct } from './db'
import { DEFAULT_SETTINGS, isViewMode, saveSetting } from './settingsRepository'
import { parseProfile } from '../domain/profile'
import { parseCoachPrefs } from '../domain/coach/preferences'
import type { Correction, Favorite, MealTemplate, PortionMemory, SavedItem } from '../domain/saved'
import { isThemeId } from '../styles/themes'
import { isDate, isTime, SESSION_TYPE_LABELS, INTENSITY_LABELS, type ActivityPlan, type Competition, type OccurrenceOverride } from '../domain/athletic/schedule'
import { PLANNED_KIND_LABELS, type EntryLink, type PlannedItem } from '../domain/athletic/timeline'
import { factsProblem, recordProblem } from '../domain/supplement'
import { routineProblem, skipKey, type RoutineSkip, type SupplementRoutine } from '../domain/supplementRoutine'

/**
 * Backups are files the user downloads and keeps. Prosper never transmits
 * them. Format history:
 *  - 1A export: { app: 'prosper', schemaVersion, exportedAt, journalEntries, settings }
 *  - v2:        { format: 'prosper-backup', version: 2, exportedAt, data: { journalEntries, settings, products } }
 *  - v3 (1E):   v2 + data.favorites, mealTemplates, portionMemory, corrections; settings may hold
 *               the personal profile, theme and hydration shortcuts. v1/v2 files restore unchanged.
 *  - v4 (1G):   v3 + data.activityPlans, activityOverrides, competitions, plannedFueling, entryLinks
 *               (activity schedule; never stored inside journal entries). v1–v3 files restore unchanged.
 *  - 1H:        no format change. Settings may hold `coach` (guidance preferences, validated);
 *               guidance history (`coachHistory`) is device-only and never exported or restored.
 *               1I-A adds the `view` setting (visual / data) and the Floral and Alpine themes;
 *               still v4, and an unknown view or theme from a newer version is skipped.
 *  - v5 (11):   v4 + data.supplementRoutines, routineSkips; journal entries may be `kind: 'supplement'`
 *               with a validated `supplement` record; products may be `kind: 'supplement'`
 *               (records without a kind are food). v1–v4 files restore unchanged.
 * Hydration lives in journal entries. JSON downloads omit models, caches and the unfinished meal.
 * JSON downloads are unencrypted. Vaults wrap the same records plus the draft.
 */
export const BACKUP_FORMAT = 'prosper-backup'
export const BACKUP_VERSION = 5

export interface BackupData {
  journalEntries: JournalEntry[]
  settings: SettingRecord[]
  products: StoredProduct[]
  favorites: Favorite[]
  mealTemplates: MealTemplate[]
  portionMemory: PortionMemory[]
  corrections: Correction[]
  activityPlans: ActivityPlan[]
  activityOverrides: OccurrenceOverride[]
  competitions: Competition[]
  plannedFueling: PlannedItem[]
  entryLinks: EntryLink[]
  supplementRoutines: SupplementRoutine[]
  routineSkips: RoutineSkip[]
}

/** The 1G tables, in backup order. */
const ATHLETIC = ['activityPlans', 'activityOverrides', 'competitions', 'plannedFueling', 'entryLinks'] as const
/** The Assignment 11 tables (products are restored with food products). */
const SUPPLEMENT_TABLES = ['supplementRoutines', 'routineSkips'] as const
const ADDED = [...ATHLETIC, ...SUPPLEMENT_TABLES] as const

export type ParsedBackup = { ok: true; data: BackupData; exportedAt?: string } | { ok: false; error: string }

/** Settings that describe this device's backup state, not preferences: never restored. */
const DEVICE_ONLY_SETTINGS = new Set(['lastBackupAt', 'coachHistory', 'lastExternalAt'])

async function readBackup() {
  const db = getDatabase()
  const [journalEntries, settings, products, favorites, mealTemplates, portionMemory, corrections, activityPlans, activityOverrides, competitions, plannedFueling, entryLinks, supplementRoutines, routineSkips] = await Promise.all([
    db.journalEntries.toArray(),
    db.settings.toArray(),
    db.products.toArray(),
    db.favorites.toArray(),
    db.mealTemplates.toArray(),
    db.portionMemory.toArray(),
    db.corrections.toArray(),
    db.activityPlans.toArray(),
    db.activityOverrides.toArray(),
    db.competitions.toArray(),
    db.plannedFueling.toArray(),
    db.entryLinks.toArray(),
    db.supplementRoutines.toArray(),
    db.routineSkips.toArray(),
  ])
  const payload = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: { journalEntries, settings: settings.filter((s) => !DEVICE_ONLY_SETTINGS.has(s.key)), products, favorites, mealTemplates, portionMemory, corrections, activityPlans, activityOverrides, competitions, plannedFueling, entryLinks, supplementRoutines, routineSkips },
  }
  return payload
}

export async function createBackup(): Promise<Blob> {
  const db = getDatabase()
  const payload = await db.transaction('r', db.tables, readBackup)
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
  if (o.kind !== 'food' && o.kind !== 'drink' && o.kind !== 'supplement') fail(`${path}.kind`, 'must be food, drink or supplement')
  if (o.kind === 'supplement') {
    const problem = recordProblem(o.supplement)
    if (problem) fail(`${path}.supplement`, problem)
  }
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
  if (o.kind !== 'supplement') delete entry.supplement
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
  if (o.kind === 'supplement') {
    if (typeof o.gtin !== 'string' || !/^(\d{8,14}|sup-[\w-]{1,64})$/.test(o.gtin)) fail(`${path}.gtin`, 'invalid key')
    if (o.barcode !== undefined && !(typeof o.barcode === 'string' && /^\d{8,14}$/.test(o.barcode))) fail(`${path}.barcode`, 'invalid barcode')
    if (typeof o.name !== 'string' || !o.name.trim()) fail(`${path}.name`, 'missing')
    if (!['label-scan', 'barcode', 'manual'].includes(o.origin as string)) fail(`${path}.origin`, 'invalid')
    const problem = factsProblem(o.facts)
    if (problem) fail(`${path}.facts`, problem)
    if (o.usualAmount !== undefined && !(isAmount(o.usualAmount) && (o.usualAmount as number) > 0)) fail(`${path}.usualAmount`, 'invalid')
    return { ...o, savedAt: isIso(o.savedAt) ? o.savedAt : new Date(0).toISOString() } as unknown as StoredSupplementProduct
  }
  if (o.kind !== undefined && o.kind !== 'food') fail(`${path}.kind`, 'unknown product kind')
  if (typeof o.gtin !== 'string' || !/^\d{8,14}$/.test(o.gtin)) fail(`${path}.gtin`, 'invalid barcode')
  if (typeof o.name !== 'string') fail(`${path}.name`, 'missing')
  checkReference(o.reference, `${path}.reference`)
  return { ...o, savedAt: isIso(o.savedAt) ? o.savedAt : new Date(0).toISOString() } as unknown as StoredProduct
}

/** Settings with structured values (1E). Returning undefined skips the setting (e.g. a theme this version doesn't have). */
const SETTING_CHECKS: Record<string, (v: unknown, path: string) => unknown> = {
  theme: (v) => (isThemeId(v) ? v : undefined),
  view: (v) => (isViewMode(v) ? v : undefined),
  hydrationShortcuts: (v, path) =>
    v === null || (Array.isArray(v) && v.length <= 8 && v.every((n) => typeof n === 'number' && n > 0 && n <= 3000)) ? v : fail(path, 'invalid hydration shortcuts'),
  profile: (v, path) => (v === null ? null : (parseProfile(v) ?? fail(path, 'invalid profile'))),
  coach: (v, path) => (v === null ? null : (parseCoachPrefs(v) ?? fail(path, 'invalid guidance preferences'))),
}

function checkItem(v: unknown, path: string): SavedItem {
  if (!isObj(v)) return fail(path, 'expected a food')
  const o = v as Record<string, unknown>
  if (o.kind !== 'food' && o.kind !== 'drink') fail(`${path}.kind`, 'must be food or drink')
  if (!isObj(o.food) || typeof (o.food as Record<string, unknown>).name !== 'string') fail(`${path}.food`, 'missing name')
  if (!isObj(o.serving) || !isAmount((o.serving as Record<string, unknown>).quantity)) fail(`${path}.serving`, 'invalid')
  checkNutrients(o.nutrients, `${path}.nutrients`)
  if (o.reference !== undefined) checkReference(o.reference, `${path}.reference`)
  if (!Array.isArray(o.provenance)) fail(`${path}.provenance`, 'expected a list')
  return o as unknown as SavedItem
}

const list = <T,>(v: unknown, path: string, each: (x: unknown, p: string) => T): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v.map((x, i) => each(x, `${path}[${i}]`)) : fail(path, 'expected a list')

function checkFavorite(v: unknown, path: string): Favorite {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.key !== 'string') return fail(path, 'invalid favorite')
  return { ...(v as object), item: checkItem(v.item, `${path}.item`) } as Favorite
}

function checkTemplate(v: unknown, path: string): MealTemplate {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.name !== 'string') return fail(path, 'invalid saved meal')
  return { ...(v as object), items: list(v.items, `${path}.items`, checkItem) } as MealTemplate
}

function checkPortion(v: unknown, path: string): PortionMemory {
  if (!isObj(v) || typeof v.key !== 'string' || !isAmount(v.quantity) || !isObj(v.portion)) return fail(path, 'invalid portion')
  return v as unknown as PortionMemory
}

function checkCorrection(v: unknown, path: string): Correction {
  if (!isObj(v) || typeof v.key !== 'string' || typeof v.from !== 'string' || typeof v.to !== 'string' || !isAmount(v.count)) return fail(path, 'invalid correction')
  return v as unknown as Correction
}

// ---------- 1G athletic schedule ----------

const optStr = (v: unknown, max: number) => v === undefined || (typeof v === 'string' && v.length <= max)
const isIntensity = (v: unknown) => v === undefined || (typeof v === 'string' && v in INTENSITY_LABELS)
const isMinutes = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 24 * 60)

function checkPlan(v: unknown, path: string): ActivityPlan {
  if (!isObj(v) || typeof v.id !== 'string' || !v.id) return fail(path, 'invalid session')
  if (typeof v.sport !== 'string' || !(typeof v.type === 'string' && v.type in SESSION_TYPE_LABELS)) fail(path, 'invalid sport or type')
  if (!isDate(v.date) || !isTime(v.time) || !isMinutes(v.durationMin) || v.durationMin === undefined) fail(path, 'invalid date, time or duration')
  if (!isIntensity(v.intensity) || !optStr(v.notes, 500) || !optStr(v.competitionId, 100)) fail(path, 'invalid details')
  if (v.recurrence !== undefined) {
    const r = v.recurrence
    if (!isObj(r) || !Array.isArray(r.weekdays) || !r.weekdays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) || (r.until !== undefined && !isDate(r.until))) fail(`${path}.recurrence`, 'invalid')
  }
  return v as unknown as ActivityPlan
}

function checkOverride(v: unknown, path: string): OccurrenceOverride {
  if (!isObj(v) || typeof v.planId !== 'string' || !isDate(v.date) || v.key !== `${v.planId}|${v.date}`) return fail(path, 'invalid session change')
  if (v.status !== undefined && !['scheduled', 'completed', 'cancelled'].includes(v.status as string)) fail(path, 'invalid status')
  if ((v.newDate !== undefined && !isDate(v.newDate)) || (v.newTime !== undefined && !isTime(v.newTime))) fail(path, 'invalid new time')
  if (!isMinutes(v.durationMin) || !isMinutes(v.actualDurationMin) || !isIntensity(v.intensity) || !optStr(v.notes, 500)) fail(path, 'invalid details')
  return v as unknown as OccurrenceOverride
}

function checkCompetition(v: unknown, path: string): Competition {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.name !== 'string' || typeof v.sport !== 'string') return fail(path, 'invalid competition')
  if (!isDate(v.startDate) || !isDate(v.endDate) || (v.endDate as string) < (v.startDate as string)) fail(path, 'invalid dates')
  return v as unknown as Competition
}

function checkPlanned(v: unknown, path: string): PlannedItem {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.label !== 'string' || !(typeof v.kind === 'string' && v.kind in PLANNED_KIND_LABELS)) return fail(path, 'invalid planned item')
  if (!isDate(v.date) || (v.time !== undefined && !isTime(v.time))) fail(path, 'invalid time')
  if (v.anchor !== undefined) {
    const a = v.anchor
    if (!isObj(a) || typeof a.occurrenceKey !== 'string' || (a.relation !== 'before' && a.relation !== 'after') || !isMinutes(a.minutes)) fail(`${path}.anchor`, 'invalid')
  }
  if (v.source !== undefined && !(isObj(v.source) && ['favorite', 'template', 'entry'].includes(v.source.kind as string) && typeof v.source.id === 'string')) fail(`${path}.source`, 'invalid')
  if (v.logged !== undefined && !(isObj(v.logged) && typeof v.logged.at === 'string')) fail(`${path}.logged`, 'invalid')
  return v as unknown as PlannedItem
}

function checkLink(v: unknown, path: string): EntryLink {
  if (!isObj(v) || typeof v.entryId !== 'string' || !(v.occurrenceKey === null || typeof v.occurrenceKey === 'string')) return fail(path, 'invalid association')
  return v as unknown as EntryLink
}

function checkRoutine(v: unknown, path: string): SupplementRoutine {
  const problem = routineProblem(v)
  if (problem) fail(path, problem)
  const o = v as Record<string, unknown>
  const at = isIso(o.updatedAt) ? (o.updatedAt as string) : new Date(0).toISOString()
  return { ...(o as object), createdAt: isIso(o.createdAt) ? o.createdAt : at, updatedAt: at } as SupplementRoutine
}

function checkSkip(v: unknown, path: string): RoutineSkip {
  if (!isObj(v) || typeof v.routineId !== 'string' || !isDate(v.date) || v.key !== skipKey(v.routineId, v.date as string)) return fail(path, 'invalid skipped routine')
  return { key: v.key as string, routineId: v.routineId, date: v.date as string, at: isIso(v.at) ? (v.at as string) : new Date(0).toISOString() }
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
    const check = SETTING_CHECKS[rec.key]
    if (check) {
      const value = check(rec.value, `${path}[${i}].value`)
      if (value !== undefined) out.push({ key: rec.key, value })
      return
    }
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
      data: {
        journalEntries,
        settings: checkSettings(body.settings, 'settings'),
        products,
        favorites: list(body.favorites, 'favorites', checkFavorite),
        mealTemplates: list(body.mealTemplates, 'mealTemplates', checkTemplate),
        portionMemory: list(body.portionMemory, 'portionMemory', checkPortion),
        corrections: list(body.corrections, 'corrections', checkCorrection),
        activityPlans: list(body.activityPlans, 'activityPlans', checkPlan),
        activityOverrides: list(body.activityOverrides, 'activityOverrides', checkOverride),
        competitions: list(body.competitions, 'competitions', checkCompetition),
        plannedFueling: list(body.plannedFueling, 'plannedFueling', checkPlanned),
        entryLinks: list(body.entryLinks, 'entryLinks', checkLink),
        supplementRoutines: list(body.supplementRoutines, 'supplementRoutines', checkRoutine),
        routineSkips: list(body.routineSkips, 'routineSkips', checkSkip),
      },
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
export async function restoreBackup(data: BackupData, mode: 'merge' | 'replace', drafts?: DraftRow[]): Promise<RestoreResult> {
  const db = getDatabase()
  const saved = [db.favorites, db.mealTemplates, db.portionMemory, db.corrections]
  return db.transaction('rw', db.tables, async () => {
    await snapshot(true)
    if (drafts) {
      await db.mealDrafts.clear()
      await db.mealDrafts.bulkAdd(drafts)
    }
    let skipped = 0
    let entries = data.journalEntries
    if (mode === 'replace') {
      await db.journalEntries.clear()
      await db.products.clear()
      const keep = await db.settings.where('key').anyOf([...DEVICE_ONLY_SETTINGS]).toArray()
      await db.settings.clear()
      await db.settings.bulkPut([...keep, ...data.settings])
      await db.products.bulkPut(data.products)
      for (const t of saved) await t.clear()
      await db.favorites.bulkPut(data.favorites)
      await db.mealTemplates.bulkPut(data.mealTemplates)
      await db.portionMemory.bulkPut(data.portionMemory)
      await db.corrections.bulkPut(data.corrections)
      for (const t of ADDED) {
        await db[t].clear()
        await (db[t] as unknown as { bulkPut: (x: unknown[]) => Promise<unknown> }).bulkPut(data[t])
      }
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
      // Shortcuts: add what this device doesn't have; never overwrite local ones.
      const favKeys = new Set((await db.favorites.toArray()).map((f) => f.key))
      await db.favorites.bulkPut(data.favorites.filter((f) => !favKeys.has(f.key) && favKeys.add(f.key)))
      const templateIds = new Set(await db.mealTemplates.toCollection().primaryKeys())
      await db.mealTemplates.bulkPut(data.mealTemplates.filter((t) => !templateIds.has(t.id)))
      const portionKeys = new Set(await db.portionMemory.toCollection().primaryKeys())
      await db.portionMemory.bulkPut(data.portionMemory.filter((p) => !portionKeys.has(p.key)))
      const correctionKeys = new Set(await db.corrections.toCollection().primaryKeys())
      await db.corrections.bulkPut(data.corrections.filter((c) => !correctionKeys.has(c.key)))
      // Schedule: add records this device doesn't have; local edits win.
      for (const t of ADDED) {
        const table = db[t] as unknown as { toCollection: () => { primaryKeys: () => Promise<unknown[]> }; bulkPut: (x: unknown[]) => Promise<unknown>; schema: { primKey: { keyPath: string } } }
        const have = new Set(await table.toCollection().primaryKeys())
        const pk = table.schema.primKey.keyPath
        await table.bulkPut((data[t] as unknown as Record<string, unknown>[]).filter((r) => !have.has(r[pk])))
      }
    }
    await db.journalEntries.bulkAdd(entries)
    return { added: entries.length, skipped }
  })
}

/** Permanently remove all locally stored Prosper data. */
export async function deleteAllData(): Promise<void> {
  const db = getDatabase()
  const athletic = ADDED.map((t) => db[t])
  await db.transaction('rw', [db.recovery, db.journalEntries, db.settings, db.products, db.mealDrafts, db.favorites, db.mealTemplates, db.portionMemory, db.corrections, ...athletic], async () => {
    for (const t of [db.favorites, db.mealTemplates, db.portionMemory, db.corrections, ...athletic]) await t.clear()
    await db.recovery.clear()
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

type DraftRow = MealDraft & { slot: string }

export function validatePayload(payload: string) {
  const file = JSON.parse(payload)
  const parsed = parseBackup(payload)
  if (!parsed.ok || file.format !== BACKUP_FORMAT || !Number.isInteger(file.version) || file.version < 1)
    throw Error('Invalid backup')
  const drafts: DraftRow[] = file.mealDrafts
  if (!Array.isArray(drafts) || drafts.length > 1) throw Error('Invalid draft list')
  for (const m of drafts) {
    if (m.slot !== 'current' || typeof m.id !== 'string' || !m.id || !isIso(m.consumedAt) || !isIso(m.updatedAt) ||
      !Array.isArray(m.items) || new Set(m.items.map(i => i.key)).size !== m.items.length)
      throw Error('Invalid meal')
    for (const i of m.items) {
      const d = i.draft
      if (!isIso(i.addedAt) || !isIso(d.consumedAt) || typeof d.name !== 'string' ||
        !Number.isFinite(d.quantity) || d.quantity <= 0 || !['unit','option','g'].includes(d.portion.type)) throw Error('Invalid item')
      if (i.prior) checkEntry(i.prior, 'prior')
    }
    for (const entry of mealEntries(m)) checkEntry({ ...entry, schemaVersion: JOURNAL_SCHEMA_VERSION }, 'draft')
  }
  for (const [name, rows] of Object.entries(parsed.data)) {
    const needed = SUPPLEMENT_TABLES.some(t => t === name) ? 5 : ATHLETIC.some(t => t === name) ? 4 :
      ['favorites','mealTemplates','portionMemory','corrections'].includes(name) ? 3 : name === 'products' ? 2 : 1
    if (file.version >= needed && !Array.isArray(file.data[name])) throw Error('Incomplete backup')
    if (rows.length !== (file.data[name]?.length ?? 0)) throw Error('Unsupported records')
    const key = getDatabase().table(name).schema.primKey.keyPath as string
    const ids = rows.map((r: Record<string, unknown>) => r[key])
    if (ids.some((id: unknown) => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) throw Error('Invalid keys')
  }
  return { data: parsed.data, drafts, version: file.version as number }
}

async function readPayload() {
  const file = { ...await readBackup(), mealDrafts: await getDatabase().mealDrafts.toArray() }
  const payload = JSON.stringify(file)
  validatePayload(payload)
  const empty = !file.mealDrafts.length && Object.values(file.data).every(rows => !rows.length)
  return { payload, empty }
}

export function capturePayload() {
  const db = getDatabase()
  return db.transaction('r', db.tables, async () => (await readPayload()).payload)
}

// Keep the pre-restore copy separate so scheduled writes cannot evict it.
export function snapshot(beforeRestore = false) {
  const db = getDatabase()
  return db.transaction('rw', db.tables, async () => {
    const at = Date.now()
    const recent = await db.recovery.where('slot').startsWith('daily-').sortBy('at')
    if (!beforeRestore && recent.length && at - recent[recent.length - 1].at < 86400000) return
    const { payload, empty } = await readPayload()
    if (!beforeRestore && empty) return
    const unused = ['daily-0', 'daily-1', 'daily-2'].find(id => !recent.some(row => row.slot === id))
    const slot = beforeRestore ? 'before' : unused ?? recent[0].slot
    await db.recovery.put({ slot, at, payload })
  })
}

export function restorePayload(payload: string) {
  const { data, drafts } = validatePayload(payload)
  return restoreBackup(data, 'replace', drafts)
}
