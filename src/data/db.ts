import { Dexie, type EntityTable } from 'dexie'
import type { FoodReference } from '../domain/foodReference'
import type { JournalEntry } from '../domain/journal'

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

  constructor(name = 'prosper') {
    super(name)
    this.version(1).stores({
      // Primary key first, then indexed fields. Non-indexed fields are not listed.
      journalEntries: 'id, localDate, consumedAt, [localDate+consumedAt], kind, food.gtin',
      settings: 'key',
    })
    // v2: local product records (barcode lookups and label scans).
    this.version(2).stores({ products: 'gtin, savedAt, name' })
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
