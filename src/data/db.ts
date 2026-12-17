import { Dexie, type EntityTable } from 'dexie'
import type { FoodReference } from '../domain/foodReference'
import type { JournalEntry } from '../domain/journal'
import type { MealDraft } from '../domain/meal'
import type { Correction, Favorite, MealTemplate, PortionMemory } from '../domain/saved'
import type { ActivityPlan, Competition, OccurrenceOverride } from '../domain/athletic/schedule'
import type { EntryLink, PlannedItem } from '../domain/athletic/timeline'

export interface SettingRecord {
  key: string
  value: unknown
}

/** A packaged product identified by barcode, cached locally after lookup or label scan. */
export interface StoredProduct {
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
 * Local IndexedDB database. Everything stays on the device; there is no
 * sync and no server. Schema changes must add a new `version()` with an
 * upgrade function — never edit an existing version block.
 */
export class ProsperDatabase extends Dexie {
  journalEntries!: EntityTable<JournalEntry, 'id'>
  settings!: EntityTable<SettingRecord, 'key'>
  products!: EntityTable<StoredProduct, 'gtin'>
  /** The meal being built (device-only, never in backups). Key 'current'. */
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
  }
}

let instance: ProsperDatabase | null = null

export function getDatabase(): ProsperDatabase {
  instance ??= new ProsperDatabase()
  return instance
}

/** Test hook: use a separate database instance (e.g. backed by fake-indexeddb). */
export function setDatabase(db: ProsperDatabase): void {
  instance = db
}
