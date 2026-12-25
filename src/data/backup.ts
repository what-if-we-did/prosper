import { JOURNAL_SCHEMA_VERSION, type JournalEntry } from '../domain/journal'
import { mealEntries, type MealDraft } from '../domain/meal'
import { NUTRIENTS } from '../domain/nutrients'
import { toLocalDate } from '../lib/dates'
import { getDatabase, type RecoveryCopy, type SettingRecord, type StoredProduct, type StoredSupplementProduct } from './db'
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
 * Hydration lives in journal entries. Model files and caches are never included. JSON
 * files (the default), encrypted files (vault.ts) and recovery copies hold the same
 * records, including the unfinished meal (`mealDrafts`).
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

/** A record that failed validation and would be left out of a partial restore. */
export interface SkippedRecord {
  section: Section
  /** Name and date where the record has them, for the person to recognise it. */
  label: string
  reason: string
  /** The meal a lost journal entry belonged to. */
  meal?: string
}

export type DraftRow = MealDraft & { slot: string }
export type Section = keyof BackupData | 'mealDrafts'

/** What can still be restored from a file that failed validation (AUDIT F-08). */
export interface Salvage {
  data: BackupData
  drafts: DraftRow[]
  skipped: SkippedRecord[]
  /** Restorable records that refer to something left out. */
  notes: string[]
  /** Sections that couldn't be read at all, and settings left out: a replace keeps this device's. */
  keep: { tables: (keyof BackupData)[]; settings: string[] }
}

export type ParsedBackup = { ok: true; data: BackupData; drafts: DraftRow[]; exportedAt?: string } | { ok: false; error: string; salvage?: Salvage; exportedAt?: string }

/** Settings that describe this device's backup state, not preferences: never restored. */
const DEVICE_ONLY_SETTINGS = new Set(['lastBackupAt', 'lastExternalAt', 'backupDeviceId', 'backupReminderDismissedAt', 'backupReminders', 'backupFolder', 'backupFolderHandle', 'coachHistory'])

/** Every backed-up record. Call inside a transaction so the tables agree with each other. */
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
    data: { journalEntries, settings: settings.filter(isPortableSetting), products, favorites, mealTemplates, portionMemory, corrections, activityPlans, activityOverrides, competitions, plannedFueling, entryLinks, supplementRoutines, routineSkips },
  }
  return payload
}

/** Keys this version doesn't use (or a retired theme) are left out rather than treated as damage. */
function isPortableSetting(s: SettingRecord): boolean {
  if (!(s.key in DEFAULT_SETTINGS) || DEVICE_ONLY_SETTINGS.has(s.key)) return false
  if (s.key === 'theme') return isThemeId(s.value)
  if (s.key === 'view') return isViewMode(s.value)
  return true
}

/** The standard backup: a readable JSON file of everything, the unfinished meal included. */
export async function createBackup(): Promise<Blob> {
  return new Blob([(await capturePayload()).payload], { type: 'application/json' })
}

/** The full contents, including the unfinished meal, and whether all of it can be read back. */
async function readPayload() {
  const file = { ...(await readBackup()), mealDrafts: await getDatabase().mealDrafts.toArray() }
  const payload = JSON.stringify(file)
  const parsed = parseBackup(payload)
  return {
    payload,
    empty: !file.mealDrafts.length && Object.values(file.data).every((rows) => !rows.length),
    damaged: parsed.ok ? 0 : (parsed.salvage?.skipped.length ?? 1),
  }
}

/** A consistent copy for a backup file. Damaged records are included and counted. */
export function capturePayload() {
  const db = getDatabase()
  return db.transaction('r', db.tables, readPayload)
}

// ---------- recovery copies on this device ----------

const DAY = 86_400_000
const DAILY_SLOTS = ['daily-0', 'daily-1', 'daily-2']
/** Sizes are in characters of the stored text. */
export const SNAPSHOT_LIMITS = { each: 15_000_000, total: 40_000_000 }

export type SnapshotResult = 'saved' | 'current' | 'empty' | 'damaged' | 'too-large'

/**
 * Keep up to three daily copies. A copy is only written when everything in it
 * can be read back, so a damaged state never replaces a good copy.
 */
export function snapshot(now = Date.now(), limits = SNAPSHOT_LIMITS): Promise<SnapshotResult> {
  const db = getDatabase()
  return db.transaction('rw', db.tables, async () => {
    const daily = await db.recovery.where('slot').startsWith('daily-').sortBy('at')
    if (daily.length && now - daily[daily.length - 1].at < DAY) return 'current'
    const { payload, empty, damaged } = await readPayload()
    if (empty) return 'empty'
    if (damaged) return 'damaged'
    if (payload.length > limits.each) return 'too-large'
    const slot = DAILY_SLOTS.find((id) => !daily.some((c) => c.slot === id)) ?? daily[0].slot
    await db.recovery.put({ slot, at: now, payload })
    // Over the overall limit: drop the oldest daily copies, never the one just written.
    const all: RecoveryCopy[] = await db.recovery.orderBy('at').toArray()
    let total = all.reduce((n, c) => n + c.payload.length, 0)
    for (const c of all) {
      if (total <= limits.total) break
      if (c.slot === slot || !c.slot.startsWith('daily-')) continue
      await db.recovery.delete(c.slot)
      total -= c.payload.length
    }
    return 'saved'
  })
}

/** Taken inside every restore's transaction. A damaged state never replaces a good "before" copy. */
async function snapshotBeforeRestore() {
  const { payload, empty, damaged } = await readPayload()
  if (!empty) await getDatabase().recovery.put({ slot: damaged ? 'before-damaged' : 'before', at: Date.now(), payload })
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

function checkSetting(s: unknown, path: string): SettingRecord | undefined {
  if (!isObj(s) || typeof s.key !== 'string') return fail(path, 'invalid setting')
  const rec = s as { key: string; value: unknown }
  const def = (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[rec.key]
  // Unknown or device-only keys are ignored; known keys must keep their type.
  if (def === undefined || DEVICE_ONLY_SETTINGS.has(rec.key)) return undefined
  const check = SETTING_CHECKS[rec.key]
  if (check) {
    const value = check(rec.value, `${path}.value`)
    return value === undefined ? undefined : { key: rec.key, value }
  }
  if (def !== null && typeof rec.value !== typeof def) fail(`${path}.value`, `wrong type for ${rec.key}`)
  return { key: rec.key, value: rec.value }
}

function describe(v: unknown): string {
  const o = (isObj(v) ? v : {}) as Record<string, unknown>
  const name = [isObj(o.food) ? (o.food as Record<string, unknown>).name : undefined, o.name, o.label, o.key, o.id].find((x): x is string => typeof x === 'string' && !!x.trim())
  const at = [o.consumedAt, o.date, o.startDate].find(isIso) as string | undefined
  return [name?.slice(0, 60) ?? 'Unnamed record', at?.slice(0, 10)].filter(Boolean).join(' · ')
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

    // Every record is checked on its own, so one bad record can be named and left out.
    const skipped: SkippedRecord[] = []
    const notes: string[] = []
    const keep: Salvage['keep'] = { tables: [], settings: [] }
    /** Primary keys of the records left out, to find what depended on them. */
    const lost = new Map<Section, Set<string>>()
    let first: string | undefined
    const reject = (section: Section, label: string, e: unknown) => {
      const reason = e instanceof Error ? e.message : 'invalid record'
      first ??= reason
      skipped.push({ section, label, reason })
    }
    const mealOf = (x: unknown) => (isObj(x) && isObj(x.meal) && typeof x.meal.id === 'string' ? x.meal.id : undefined)
    const section = <T,>(name: Section, v: unknown, pk: string, each: (x: unknown, p: string) => T): NonNullable<T>[] => {
      if (v === undefined) return []
      if (!Array.isArray(v)) {
        if (name !== 'mealDrafts') keep.tables.push(name)
        reject(name, 'The whole section', new Invalid(`${name}: expected a list`))
        return []
      }
      const seen = new Set<string>()
      return v.flatMap((x, i) => {
        const id = isObj(x) && typeof x[pk] === 'string' ? (x[pk] as string) : undefined
        try {
          const out = each(x, `${name}[${i}]`)
          if (out === undefined || out === null) return []
          if (id !== undefined) {
            if (seen.has(id)) fail(name, `duplicate id ${id}`)
            seen.add(id)
          }
          return [out]
        } catch (e) {
          if (name === 'settings' && id) keep.settings.push(id)
          if (id !== undefined && !seen.has(id)) lost.set(name, (lost.get(name) ?? new Set()).add(id))
          reject(name, describe(x), e)
          if (mealOf(x)) skipped[skipped.length - 1].meal = mealOf(x)
          return []
        }
      })
    }
    const read = <T,>(name: keyof BackupData, pk: string, each: (x: unknown, p: string) => T) => section(name, body[name], pk, each)
    const data: BackupData = {
      journalEntries: read('journalEntries', 'id', checkEntry),
      settings: read('settings', 'key', checkSetting) as SettingRecord[],
      products: read('products', 'gtin', checkProduct),
      favorites: read('favorites', 'id', checkFavorite),
      mealTemplates: read('mealTemplates', 'id', checkTemplate),
      portionMemory: read('portionMemory', 'key', checkPortion),
      corrections: read('corrections', 'key', checkCorrection),
      activityPlans: read('activityPlans', 'id', checkPlan),
      activityOverrides: read('activityOverrides', 'key', checkOverride),
      competitions: read('competitions', 'id', checkCompetition),
      plannedFueling: read('plannedFueling', 'id', checkPlanned),
      entryLinks: read('entryLinks', 'entryId', checkLink),
      supplementRoutines: read('supplementRoutines', 'id', checkRoutine),
      routineSkips: read('routineSkips', 'key', checkSkip),
    }
    const drafts = section('mealDrafts', o.mealDrafts, 'slot', checkDraft)
    checkDependencies(data, lost, skipped, notes)
    const exportedAt = typeof o.exportedAt === 'string' && isIso(o.exportedAt) ? o.exportedAt : undefined
    if (!skipped.length) return { ok: true, data, drafts, exportedAt }
    return { ok: false, error: `This backup can’t be restored (${first}).`, salvage: { data, drafts, skipped, notes, keep }, exportedAt }
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: `This backup can’t be restored (${e.message}).` }
    throw e
  }
}

function checkDraft(v: unknown, path: string): DraftRow {
  if (!isObj(v) || v.slot !== 'current' || typeof v.id !== 'string' || !v.id || !isIso(v.consumedAt) || !isIso(v.updatedAt) || !Array.isArray(v.items)) return fail(path, 'invalid unfinished meal')
  const meal = v as unknown as DraftRow
  for (const item of meal.items) {
    const d = item?.draft
    if (!d || typeof item.key !== 'string' || !isIso(d.consumedAt) || typeof d.name !== 'string' || !(d.quantity > 0) || !['unit', 'option', 'g'].includes(d.portion?.type)) fail(path, 'invalid item in the unfinished meal')
    if (item.prior) checkEntry(item.prior, `${path}.prior`)
  }
  if (new Set(meal.items.map((i) => i.key)).size !== meal.items.length) fail(path, 'repeated item in the unfinished meal')
  for (const e of mealEntries(meal)) checkEntry({ ...e, schemaVersion: JOURNAL_SCHEMA_VERSION }, path)
  return meal
}

/**
 * Follow the links from records that were left out. A record that means nothing
 * without its parent is left out too; one that stands alone is kept and noted.
 * A link to something that was never in the file is left as it is.
 */
function checkDependencies(data: BackupData, lost: Map<Section, Set<string>>, skipped: SkippedRecord[], notes: string[]) {
  if (!lost.size) return
  const gone = (s: Section, id: string | undefined) => id !== undefined && !!lost.get(s)?.has(id)
  const drop = <T,>(rows: T[], name: keyof BackupData, parent: Section, ref: (r: T) => string, what: string): T[] =>
    rows.filter((r) => {
      if (!gone(parent, ref(r))) return true
      skipped.push({ section: name, label: describe(r), reason: `belongs to a ${what} that can’t be read` })
      return false
    })
  data.activityOverrides = drop(data.activityOverrides, 'activityOverrides', 'activityPlans', (r) => r.planId, 'session')
  data.routineSkips = drop(data.routineSkips, 'routineSkips', 'supplementRoutines', (r) => r.routineId, 'routine')
  data.entryLinks = drop(data.entryLinks, 'entryLinks', 'journalEntries', (r) => r.entryId, 'journal entry')
  const note = (rows: unknown[], parent: Section, ref: (r: never) => string | undefined, what: string) => {
    for (const r of rows) if (gone(parent, ref(r as never))) notes.push(`${describe(r)} is restored, but its ${what} can’t be read.`)
  }
  note(data.activityPlans, 'competitions', (r: ActivityPlan) => r.competitionId, 'competition')
  note(data.plannedFueling, 'competitions', (r: PlannedItem) => r.competitionId, 'competition')
  note(data.plannedFueling, 'journalEntries', (r: PlannedItem) => r.logged?.entryId, 'logged journal entry')
  note(data.supplementRoutines, 'products', (r: SupplementRoutine) => r.productKey, 'saved product')
  for (const id of new Set(skipped.map((s) => s.meal).filter(Boolean))) {
    const rest = data.journalEntries.filter((e) => e.meal?.id === id).length
    if (rest) notes.push(`Part of a meal can’t be read; its other ${rest} ${rest === 1 ? 'item is' : 'items are'} restored.`)
  }
}

/** Same food at the same moment with the same amount: treat as one entry. */
// Tolerant of a damaged record already on the device: that must not block a restore.
const signature = (e: JournalEntry) => `${e.consumedAt}|${e.food?.name?.trim().toLowerCase() ?? e.id}|${e.serving?.quantity}|${e.serving?.unit}`

export interface RestoreOptions {
  /** From a partial recovery: what this device keeps because the file couldn't supply it. */
  keep?: Salvage['keep']
  /** The file's unfinished meal. */
  drafts?: DraftRow[]
  /** Recovering part of a damaged file: a merge never overwrites anything here. */
  partial?: boolean
}

export interface RestoreResult {
  added: number
  skipped: number
}

/**
 * Restore validated data in one transaction: either everything is written or
 * nothing is. `merge` keeps existing data and preferences, adding what is new;
 * `replace` clears journal, products and preferences first.
 */
export async function restoreBackup(data: BackupData, mode: 'merge' | 'replace', options: RestoreOptions = {}): Promise<RestoreResult> {
  const db = getDatabase()
  const kept = new Set<string>(options.keep?.tables)
  return db.transaction('rw', db.tables, async () => {
    await snapshotBeforeRestore()
    // An unfinished meal on this device is never discarded or overwritten.
    if (options.drafts?.length && !(await db.mealDrafts.count())) await db.mealDrafts.bulkAdd(options.drafts)
    let skipped = 0
    let entries = data.journalEntries
    if (mode === 'replace') {
      // `kept`: sections a damaged file couldn't supply at all stay as they are here.
      await db.journalEntries.clear()
      if (!kept.has('settings')) {
        const local = await db.settings.where('key').anyOf([...DEVICE_ONLY_SETTINGS, ...(options.keep?.settings ?? [])]).toArray()
        await db.settings.clear()
        await db.settings.bulkPut([...local, ...data.settings])
      }
      for (const name of ['products', 'favorites', 'mealTemplates', 'portionMemory', 'corrections'] as const) {
        if (kept.has(name)) continue
        await db[name].clear()
        await (db[name] as unknown as { bulkPut: (x: unknown[]) => Promise<unknown> }).bulkPut(data[name])
      }
      for (const t of ADDED) {
        if (kept.has(t)) continue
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
        if (!cur || (!options.partial && cur.savedAt < p.savedAt)) await db.products.put(p)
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

/** What a merge would do, for the preview. Reads only. */
export async function previewMerge(data: BackupData, options: Pick<RestoreOptions, 'drafts' | 'partial'> = {}) {
  const db = getDatabase()
  const existing = await db.journalEntries.toArray()
  const ids = new Set(existing.map((e) => e.id))
  const sigs = new Set(existing.map(signature))
  let newEntries = 0
  for (const e of data.journalEntries) {
    if (ids.has(e.id) || sigs.has(signature(e))) continue
    sigs.add(signature(e))
    newEntries++
  }
  let updatedProducts = 0
  if (!options.partial)
    for (const p of data.products) {
      const cur = await db.products.get(p.gtin)
      if (cur && cur.savedAt < p.savedAt) updatedProducts++
    }
  return { newEntries, alreadyHere: data.journalEntries.length - newEntries, updatedProducts, keepsDraft: !!options.drafts?.length && (await db.mealDrafts.count()) > 0 }
}

/** Permanently remove all locally stored Prosper data. */
export async function deleteAllData(): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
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
