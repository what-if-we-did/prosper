import type { NutrientProfile } from '../../domain/nutrients'
import type { Provenance } from '../../domain/provenance'
import type { CapabilityService } from '../types'

export interface ServingOption {
  label: string
  grams: number
}

/** A reference food: nutrients per 100 g (or 100 ml), with provenance. */
export interface FoodRecord {
  source: string
  id: string
  name: string
  brand?: string
  gtin?: string
  basis: 'per-100g' | 'per-100ml'
  /** Absent keys are unknown — never zero. */
  nutrients: NutrientProfile
  servings: ServingOption[]
  /** Fluid content per 100 g/ml, if known. */
  waterPer100?: number
  provenance: Provenance
}

export interface FoodSearchResult {
  food: FoodRecord
  score: number
}

/**
 * Reference nutrition data. Planned providers: a bundled USDA-derived
 * table (public domain) and an optional Open Food Facts barcode table
 * (ODbL). All lookups must work offline once data is cached.
 */
export interface NutritionDatabaseService extends CapabilityService {
  search(query: string, options?: { limit?: number }): Promise<FoodSearchResult[]>
  getFood(source: string, id: string): Promise<FoodRecord | null>
  lookupBarcode(gtin: string): Promise<FoodRecord | null>
}
