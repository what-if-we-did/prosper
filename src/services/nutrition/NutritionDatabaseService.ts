import type { FoodReference } from '../../domain/foodReference'
import type { JournalEntry } from '../../domain/journal'
import type { CapabilityService } from '../types'

/** A reference food: identity plus per-100 g nutrition with provenance. */
export interface FoodRecord {
  source: string
  id: string
  name: string
  brand?: string
  gtin?: string
  ingredients?: string
  /** Free-text pack size, e.g. "400 g". */
  packageQuantity?: string
  /** Human-readable description of the matched database record. */
  description?: string
  /** Generic foods: food group, for display. */
  category?: string
  reference: FoodReference
}

export interface FoodSearchResult {
  food: FoodRecord
  score: number
  /** `generic`: bundled USDA food; `product`: saved on this device; `history`: something logged before; `favorite`: a saved favorite. */
  origin: 'generic' | 'product' | 'history' | 'favorite'
  /** For `history` and `favorite`: the entry to re-log exactly. */
  entry?: JournalEntry
}

export type BarcodeLookup =
  | { status: 'found'; record: FoodRecord; from: 'device' | 'network' }
  | { status: 'not-found' }
  /** Saved on this device as a supplement (Assignment 11); handled by supplement logging, never as food. */
  | { status: 'supplement'; key: string; name: string }
  /** No local record, and the user has not agreed to online lookups. */
  | { status: 'needs-consent' }
  | { status: 'offline' }
  | { status: 'rate-limited'; retryInMs: number }
  | { status: 'error'; message: string }

/**
 * Reference nutrition data. Providers: local product cache, generic USDA
 * records for recognised dishes, and Open Food Facts (online, with consent).
 */
export interface NutritionDatabaseService extends CapabilityService {
  search(query: string, options?: { limit?: number }): Promise<FoodSearchResult[]>
  getFood(source: string, id: string): Promise<FoodRecord | null>
  /** Local cache first; the network only when `allowNetwork` and the user has consented. */
  lookupBarcode(gtin: string, options?: { allowNetwork?: boolean; consentOnce?: boolean }): Promise<BarcodeLookup>
  /** Generic nutrition for a recognition label, or null when no reliable match exists. */
  genericForLabel?(labelId: string): Promise<FoodRecord | null>
  /** Save a product locally (e.g. created from a scanned label). */
  saveProduct?(record: FoodRecord, origin: 'label-scan' | 'user'): Promise<void>
}
