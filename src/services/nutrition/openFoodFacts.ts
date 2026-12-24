/**
 * Open Food Facts product → Prosper food record.
 *
 * Field/unit table, serving parsing and plausibility checks are adapted
 * from NutriLens `packages/off-food` (MIT, Copyright (c) 2026 Thejus Dutt;
 * full notice in THIRD_PARTY_LICENSES.md). Changes: Prosper nutrient keys,
 * extra label nutrients, certainty instead of rejection.
 *
 * Open Food Facts data is © Open Food Facts contributors, ODbL-1.0:
 * attribution is shown wherever it is displayed.
 */
import type { FoodReference, PortionOption } from '../../domain/foodReference'
import type { NutrientKey, NutrientProfile } from '../../domain/nutrients'
import type { Provenance } from '../../domain/provenance'
import { roundAmount } from '../../domain/units'
import { estimated, verified } from '../../domain/values'
import type { FoodRecord } from './NutritionDatabaseService'

import { atwaterGap, implausible } from '../../domain/plausibility'

export { atwaterGap, implausible }

export const OFF_ATTRIBUTION = '© Open Food Facts contributors (ODbL)'

/** Prosper key → [Open Food Facts nutriment key, multiplier from OFF unit (g, kcal) to ours]. */
const FIELDS: Partial<Record<NutrientKey, [string, number]>> = {
  energy: ['energy-kcal', 1],
  protein: ['proteins', 1],
  fat: ['fat', 1],
  carbohydrate: ['carbohydrates', 1],
  fiber: ['fiber', 1],
  sugars: ['sugars', 1],
  addedSugars: ['added-sugars', 1],
  saturatedFat: ['saturated-fat', 1],
  transFat: ['trans-fat', 1],
  cholesterol: ['cholesterol', 1000],
  sodium: ['sodium', 1000],
  potassium: ['potassium', 1000],
  calcium: ['calcium', 1000],
  iron: ['iron', 1000],
  magnesium: ['magnesium', 1000],
  phosphorus: ['phosphorus', 1000],
  zinc: ['zinc', 1000],
  copper: ['copper', 1000],
  selenium: ['selenium', 1e6],
  iodine: ['iodine', 1e6],
  vitaminA: ['vitamin-a', 1e6],
  vitaminC: ['vitamin-c', 1000],
  vitaminD: ['vitamin-d', 1e6],
  vitaminE: ['vitamin-e', 1000],
  vitaminK: ['vitamin-k', 1e6],
  thiamin: ['vitamin-b1', 1000],
  riboflavin: ['vitamin-b2', 1000],
  niacin: ['vitamin-pp', 1000],
  vitaminB6: ['vitamin-b6', 1000],
  folate: ['vitamin-b9', 1e6],
  vitaminB12: ['vitamin-b12', 1e6],
  choline: ['choline', 1000],
  pantothenicAcid: ['pantothenic-acid', 1000],
  biotin: ['biotin', 1e6],
  manganese: ['manganese', 1000],
}

const KJ_PER_KCAL = 4.184
const toNumber = (v: unknown) => (typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN)

/** "1 cup (240 g)", "30 g", "250ml" → grams (ml treated as g). */
export function parseServing(text: unknown): { grams: number; label: string } | null {
  if (!text || typeof text !== 'string') return null
  const s = text.trim()
  const bracket = s.match(/\(([^)]*?)([\d.,]+)\s*(g|gram|grams|ml)\)/i)
  const plain = s.match(/([\d.,]+)\s*(g\b|gram|grams|ml\b)/i)
  const m = bracket ? { value: bracket[2] } : plain ? { value: plain[1] } : null
  if (!m) return null
  const grams = parseFloat(m.value.replace(',', '.'))
  if (!(grams > 0) || grams > 5000) return null
  return { grams: roundAmount(grams), label: s.length <= 32 ? s : `${roundAmount(grams)} g` }
}

/** Smallest gap between stated kcal and Atwater energy across fibre conventions. */
export interface OffProduct {
  code?: string
  product_name?: string
  generic_name?: string
  brands?: string
  serving_size?: string
  serving_quantity?: number | string
  nutrition_data_per?: string
  ingredients_text?: string
  ingredients_text_en?: string
  quantity?: string
  last_modified_t?: number
  categories_tags?: unknown
  nutriments?: Record<string, unknown>
}

export type OffMapping = { ok: true; record: FoodRecord; warning?: string } | { ok: false; reason: string }

export function fromOffProduct(product: OffProduct, gtin: string, retrievedAt = new Date().toISOString()): OffMapping {
  const nutriments = product.nutriments ?? {}
  const serving = parseServing(product.serving_size)
  const servingGrams = toNumber(product.serving_quantity) > 0 ? toNumber(product.serving_quantity) : serving?.grams
  // The un-suffixed value is in the basis the contributor entered; only `_100g` is normalised.
  const perServing = product.nutrition_data_per === 'serving'
  const bare = (v: number) => (perServing ? (servingGrams ? (v * 100) / servingGrams : NaN) : v)

  const raw: Partial<Record<NutrientKey, number>> = {}
  for (const [key, [offKey, scale]] of Object.entries(FIELDS) as [NutrientKey, [string, number]][]) {
    let v = toNumber(nutriments[`${offKey}_100g`])
    if (!Number.isFinite(v)) v = bare(toNumber(nutriments[offKey]))
    if (Number.isFinite(v) && v >= 0) raw[key] = roundAmount(v * scale)
  }
  if (raw.energy === undefined) {
    let kj = toNumber(nutriments['energy-kj_100g'] ?? nutriments['energy_100g'])
    if (!Number.isFinite(kj)) kj = bare(toNumber(nutriments['energy-kj'] ?? nutriments['energy']))
    if (Number.isFinite(kj) && kj > 0) raw.energy = roundAmount(kj / KJ_PER_KCAL)
  }
  if (raw.sodium === undefined && Number.isFinite(toNumber(nutriments['salt_100g']))) {
    raw.sodium = roundAmount((toNumber(nutriments['salt_100g']) / 2.5) * 1000)
  }

  const name = (product.product_name || product.generic_name || '').trim()
  if (!name) return { ok: false, reason: 'Product has no name' }

  const warning = implausible(raw) ?? undefined
  const provenance: Provenance = {
    id: 'off',
    method: 'barcode',
    source: 'open-food-facts',
    reference: gtin,
    sourceVersion: product.last_modified_t ? new Date(product.last_modified_t * 1000).toISOString() : undefined,
    attribution: OFF_ATTRIBUTION,
    license: 'ODbL-1.0',
    retrievedAt,
    note: warning ? `Values failed a consistency check (${warning}); treated as estimates` : 'Crowd-sourced label transcription',
  }
  const nutrients: NutrientProfile = {}
  for (const [k, v] of Object.entries(raw) as [NutrientKey, number][]) {
    nutrients[k] = warning ? estimated(v, { provenanceId: provenance.id }) : verified(v, provenance.id)
  }

  const servings: PortionOption[] = []
  if (servingGrams) servings.push({ label: serving?.label ?? `${servingGrams} g`, grams: servingGrams, kind: 'label' })
  const reference: FoodReference = {
    source: 'open-food-facts',
    id: gtin,
    basis: 'per-100g',
    nutrients,
    specificity: 'specific',
    servings,
    provenance,
    ...(Array.isArray(product.categories_tags) && product.categories_tags.includes('en:beverages') ? { drink: true } : {}),
  }
  return {
    ok: true,
    warning,
    record: {
      source: 'open-food-facts',
      id: gtin,
      gtin,
      name,
      brand: (product.brands || '').split(',')[0].trim() || undefined,
      ingredients: (product.ingredients_text_en || product.ingredients_text || '').trim() || undefined,
      packageQuantity: product.quantity?.trim() || undefined,
      reference,
    },
  }
}
