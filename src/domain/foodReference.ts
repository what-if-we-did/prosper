import type { NutrientKey, NutrientProfile } from './nutrients'
import type { Provenance } from './provenance'
import { roundAmount } from './units'
import { estimated, verified, type QuantifiedValue } from './values'

/**
 * Reference nutrition for one food, per 100 g (or 100 ml), kept on a journal
 * entry so nutrients can be recalculated whenever the portion changes.
 */
export interface FoodReference {
  source: string
  id: string
  /**
   * `per-serving` is used when a label gives no gram weight: amounts are per
   * one stated serving and the only portion option has `grams: 1` (one serving).
   */
  basis: 'per-100g' | 'per-100ml' | 'per-serving'
  /** Absent keys are unknown. */
  nutrients: NutrientProfile
  /**
   * `specific`: data for this exact product (label, product database).
   * `generic`: a typical food of this kind — values are estimates for what was actually eaten.
   */
  specificity: 'specific' | 'generic'
  servings: PortionOption[]
  provenance: Provenance
  /** The source classes this food as a beverage. */
  drink?: boolean
  /** Fluid per 100 g/ml, when known (drinks). */
  waterPer100?: number
}

export interface PortionOption {
  label: string
  grams: number
  /** `label`: the pack's stated serving; `typical`: a household or typical portion (estimate). */
  kind: 'label' | 'typical'
}

export type PortionCertainty = 'verified' | 'estimated'

/**
 * Scale reference values to an amount in grams (or ml; or servings for `per-serving`).
 * Certainty is the weaker of the reference value and the portion:
 * generic records and unmeasured portions always yield `estimated`.
 * Unknown reference values stay unknown (absent).
 */
export function scaleReference(ref: FoodReference, amount: number, portion: PortionCertainty): NutrientProfile {
  const out: NutrientProfile = {}
  const factor = ref.basis === 'per-serving' ? amount : amount / 100
  for (const [key, v] of Object.entries(ref.nutrients) as [NutrientKey, QuantifiedValue][]) {
    if (!v || v.status === 'unknown') continue
    const amountScaled = roundAmount(v.amount * factor)
    const isVerified = v.status === 'verified' && portion === 'verified' && ref.specificity === 'specific'
    out[key] = isVerified
      ? verified(amountScaled, ref.provenance.id)
      : estimated(amountScaled, { provenanceId: ref.provenance.id, ...(v.status === 'estimated' && v.confidence !== undefined ? { confidence: v.confidence } : {}) })
  }
  return out
}

/** Grams for a selection of `quantity` × portion option, or raw grams. */
export function portionGrams(quantity: number, option: PortionOption | 'g'): number {
  return option === 'g' ? quantity : quantity * option.grams
}

/** Portion certainty: the label's stated serving or weighed grams are verified; typical portions are estimates. */
export function portionCertainty(option: PortionOption | 'g'): PortionCertainty {
  return option === 'g' || option.kind === 'label' ? 'verified' : 'estimated'
}
