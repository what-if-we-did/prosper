import { Dexie, type EntityTable } from 'dexie'
import type { FoodReference } from '../domain/foodReference'
import type { JournalEntry } from '../domain/journal'
import type { MealDraft } from '../domain/meal'
import type { Correction, Favorite, MealTemplate, PortionMemory } from '../domain/saved'
import type { ActivityPlan, Competition, OccurrenceOverride } from '../domain/athletic/schedule'
import type { EntryLink, PlannedItem } from '../domain/athletic/timeline'
import type { SupplementFacts } from '../domain/supplement'
import type { RoutineSkip, SupplementRoutine } from '../domain/supplementRoutine'

export interface RecoveryCopy {
  /** daily-0…2, before (the last restore), before-damaged. */
  slot: string
  at: number
  /** A complete backup file, including the unfinished meal. */
  payload: string
}

export interface SettingRecord {
  key: string
  value: unknown
}

/** A packaged product identified by barcode, cached locally after lookup or label scan. */
export interface StoredFoodProduct {
  /** Absent on records saved before Assignment 11: always food. */
  kind?: 'food'
  gtin: string
  name: string
  brand?: string
  ingredients?: string
  packageQuantity?: string
  origin: 'open-food-facts' | 'label-scan' | 'user'
  reference: FoodReference
  savedAt: string
}

/**
 * A saved supplement (Assignment 11), in the same table as food products
 * (owner decision): one barcode path and one backup table. Food search never
 * shows these. Keyed by barcode when known, else `sup-<id>`.
 */
export interface StoredSupplementProduct {
  kind: 'supplement'
  gtin: string
  /** Barcode digits, when the product has one. */
  barcode?: string
  name: string
  brand?: string
  origin: 'label-scan' | 'barcode' | 'manual'
  /** Label per printed serving, as confirmed by the user. */
  facts: SupplementFacts
  /** Amount usually taken, in the printed serving unit (prefills logging). */
  usualAmount?: number
  savedAt: string
}

export type StoredProduct = StoredFoodProduct | StoredSupplementProduct

export const isFoodProduct = (p: StoredProduct): p is StoredFoodProduct => p.kind !== 'supplement'
export const isSupplementProduct = (p: StoredProduct): p is StoredSupplementProduct => p.kind === 'supplement'

/**
 * Local IndexedDB database. Everything stays on the device; there is no
 * sync and no server. Schema changes must add a new `version()` with an
 * upgrade function — never edit an existing version block.
 */
export class ProsperDatabase extends Dexie {
  journalEntries!: EntityTable<JournalEntry, 'id'>
  settings!: EntityTable<SettingRecord, 'key'>
  products!: EntityTable<StoredProduct, 'gtin'>
  /** The meal being built (in encrypted backups and recovery copies, not JSON files). Key 'current'. */
  mealDrafts!: EntityTable<MealDraft & { slot: string }, 'slot'>
  favorites!: EntityTable<Favorite, 'id'>
  mealTemplates!: EntityTable<MealTemplate, 'id'>
  portionMemory!: EntityTable<PortionMemory, 'key'>
  corrections!: EntityTable<Correction, 'key'>
  /** 1G athletic schedule. Separate from the journal: deleting it never touches entries. */
  activityPlans!: EntityTable<ActivityPlan, 'id'>
  activityOverrides!: EntityTable<OccurrenceOverride, 'key'>
  competitions!: EntityTable<Competition, 'id'>
  plannedFueling!: EntityTable<PlannedItem, 'id'>
  entryLinks!: EntityTable<EntryLink, 'entryId'>
  /** Assignment 11: optional supplement routines (offers only; nothing is logged automatically). */
  supplementRoutines!: EntityTable<SupplementRoutine, 'id'>
  /** A routine skipped on a day (`routineId|date`). */
  routineSkips!: EntityTable<RoutineSkip, 'key'>

  /** Recovery copies on this device (v7). Never in backups. */
  recovery!: EntityTable<RecoveryCopy, 'slot'>

  constructor(name = 'prosper') {
    super(name)
    this.version(1).stores({
      // Primary key first, then indexed fields. Non-indexed fields are not listed.
      journalEntries: 'id, localDate, consumedAt, [localDate+consumedAt], kind, food.gtin',
      settings: 'key',
    })
    // v2: local product records (barcode lookups and label scans).
    this.version(2).stores({ products: 'gtin, savedAt, name' })
    // v3: meal groups (index only; existing entries need no change) and the unfinished meal draft.
    this.version(3).stores({
      journalEntries: 'id, localDate, consumedAt, [localDate+consumedAt], kind, food.gtin, meal.id',
      mealDrafts: 'slot',
    })
    // v4 (1E): everyday shortcuts. New tables only; existing data is untouched.
    this.version(4).stores({
      favorites: 'id, &key, updatedAt',
      mealTemplates: 'id, name, updatedAt',
      portionMemory: 'key',
      corrections: 'key, from',
    })
    // v5 (1G): activity schedule, competitions, planned fueling and manual
    // journal associations. New tables only; journal entries are untouched.
    this.version(5).stores({
      activityPlans: 'id, competitionId, date, updatedAt',
      activityOverrides: 'key, planId',
      competitions: 'id, startDate',
      plannedFueling: 'id, date, competitionId',
      entryLinks: 'entryId, occurrenceKey',
    })
    // v6 (Assignment 11): products gain a `kind` index (records without one are
    // food), supplement routines and their skips. New tables and an index only;
    // existing records are untouched.
    this.version(6).stores({
      products: 'gtin, savedAt, name, kind',
      supplementRoutines: 'id, productKey, updatedAt',
      routineSkips: 'key, routineId, date',
    })
    // v7: local recovery copies. A new table only; existing data is untouched.
    this.version(7).stores({ recovery: 'slot, at' })
  }
}

let instance: ProsperDatabase | null = null

// Each tab stays on its own journal until explicitly switched and reloaded.
export function secondJournal() {
  return typeof sessionStorage !== 'undefined' && sessionStorage.getItem('prosper.journal') === '2'
}

export function getDatabase(): ProsperDatabase {
  instance ??= new ProsperDatabase(secondJournal() ? 'prosper-secondary' : 'prosper')
  return instance
}

/** Test hook: use a separate database instance (e.g. backed by fake-indexeddb). */
export function setDatabase(db: ProsperDatabase): void {
  instance = db
}
