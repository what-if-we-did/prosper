import type { FoodReference } from './foodReference'
import type { NutrientProfile } from './nutrients'
import type { Provenance } from './provenance'
import type { QuantifiedValue } from './values'
import type { SupplementRecord } from './supplement'

/**
 * v2 adds the optional `reference`; v3 the optional `meal` group and
 * `serving.amountSource`; v4 (Assignment 11) the `supplement` kind and its
 * `supplement` record. No migration: earlier entries remain valid.
 */
export const JOURNAL_SCHEMA_VERSION = 4

/** Units a serving may be recorded in. Conversion to grams is optional and may be estimated. */
export type ServingUnit =
  | 'g'
  | 'kg'
  | 'oz'
  | 'lb'
  | 'ml'
  | 'l'
  | 'fl-oz'
  | 'cup'
  | 'tbsp'
  | 'tsp'
  | 'piece'
  | 'slice'
  | 'serving'
  | 'bottle'
  | 'can'
  | 'scoop'
  // Supplement serving units (Assignment 11). Never offered for foods.
  | 'tablet'
  | 'capsule'
  | 'softgel'
  | 'gummy'
  | 'chewable'
  | 'lozenge'
  | 'packet'
  | 'drop'

/** Food and drink units (supplement units are listed in `domain/supplement.ts`). */
export const SERVING_UNITS: ServingUnit[] = [
  'g', 'kg', 'oz', 'lb', 'ml', 'l', 'fl-oz', 'cup', 'tbsp', 'tsp',
  'piece', 'slice', 'serving', 'bottle', 'can', 'scoop',
]

export interface Serving {
  /** How much was consumed, in `unit`. */
  quantity: number
  unit: ServingUnit
  /** Free-text description, e.g. "1 medium banana". */
  description?: string
  /** Mass equivalent, if known or estimated. */
  grams?: QuantifiedValue
  /** Volume equivalent, if known or estimated (drinks). */
  millilitres?: QuantifiedValue
  /**
   * `suggested`: a starting portion Prosper proposed (e.g. for a food found on
   * a plate) that the user did not change; `user`: an amount the user set.
   * Absent on entries logged one by one (the form always shows the amount).
   */
  amountSource?: 'suggested' | 'user'
}

export type IdentificationMethod = 'manual' | 'search' | 'barcode' | 'label-ocr' | 'recognition'

/** What was eaten, and how sure we are of that. */
export interface FoodIdentity {
  name: string
  brand?: string
  /** Normalised GTIN-13/14 when resolved from a barcode. */
  gtin?: string
  /** Identifiers in external databases, e.g. { source: 'usda-fdc', id: '1102653' }. */
  externalIds?: Array<{ source: string; id: string }>
  category?: string
  identification: {
    method: IdentificationMethod
    /** `suggested` until the user confirms an automated identification. */
    status: 'confirmed' | 'suggested'
    /** 0–1, from recognition or matching. */
    confidence?: number
  }
}

/** Fluid contribution of an entry. Water, milk, soup and fruit all count. */
export interface Hydration {
  fluidMl: QuantifiedValue
}

/** Optional training context — never required, never inferred without consent. */
export type ActivityTiming =
  | 'pre-training'
  | 'during-training'
  | 'post-training'
  | 'pre-competition'
  | 'during-competition'
  | 'post-competition'
  | 'rest-day'
  | 'recovery'

export const ACTIVITY_TIMING_LABELS: Record<ActivityTiming, string> = {
  'pre-training': 'Pre-training',
  'during-training': 'During training',
  'post-training': 'Post-training',
  'pre-competition': 'Pre-competition',
  'during-competition': 'During competition',
  'post-competition': 'Post-competition',
  'rest-day': 'Rest day',
  recovery: 'Recovery',
}

export interface ActivityContext {
  timing: ActivityTiming
  /** e.g. "swim practice", "track meet". */
  activity?: string
  /** Groups entries around one session (future activity log). */
  sessionId?: string
  intensity?: 'light' | 'moderate' | 'hard'
  durationMinutes?: number
  note?: string
}

export type EntryKind = 'food' | 'drink' | 'supplement'
/** Kinds the food entry form, favorites and saved meals handle. */
export type FoodKind = 'food' | 'drink'

export type MealOccasion = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'other'

export interface JournalEntry {
  /** UUID, generated on device. */
  id: string
  schemaVersion: number
  kind: EntryKind
  food: FoodIdentity
  /** ISO-8601 instant the food was consumed. */
  consumedAt: string
  /** Local calendar day of consumption (YYYY-MM-DD), for day views across time zones. */
  localDate: string
  occasion?: MealOccasion
  serving: Serving
  /** Totals for the consumed serving (not per 100 g). Absent keys are unknown. */
  nutrients: NutrientProfile
  hydration?: Hydration
  /**
   * Per-100 g reference the nutrients were calculated from (product, label or
   * generic food). Lets edits recalculate nutrients when the portion changes.
   */
  reference?: FoodReference
  provenance: Provenance[]
  activity?: ActivityContext
  notes?: string
  /**
   * Meal group: entries logged together share a stable id. Each entry keeps
   * its own nutrients; a meal has no totals of its own (no double counting).
   */
  meal?: { id: string }
  /**
   * Supplement entries only: what the label said (snapshot at logging time, so
   * later edits to a saved product never change history) and how much was taken.
   */
  supplement?: SupplementRecord
  /** Reference to a locally stored photo (future; never uploaded). */
  photoId?: string
  createdAt: string
  updatedAt: string
}

/** Fields a caller provides; ids, schema version and timestamps are filled in by the repository. */
export type NewJournalEntry = Omit<JournalEntry, 'id' | 'schemaVersion' | 'createdAt' | 'updatedAt' | 'localDate'> & {
  localDate?: string
}
