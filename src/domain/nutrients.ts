import type { QuantifiedValue } from './values'

/**
 * Nutrient catalogue. Keys are stable identifiers persisted in IndexedDB;
 * labels and units are for display. Units are fixed per key so values are
 * never stored in mixed units (the 1000× mg/µg error class).
 */
export const NUTRIENTS = {
  // Energy
  energy: { label: 'Energy', unit: 'kcal', group: 'energy' },
  // Macronutrients
  protein: { label: 'Protein', unit: 'g', group: 'macro' },
  carbohydrate: { label: 'Carbohydrate', unit: 'g', group: 'macro' },
  fat: { label: 'Fat', unit: 'g', group: 'macro' },
  fiber: { label: 'Fibre', unit: 'g', group: 'macro' },
  sugars: { label: 'Sugars', unit: 'g', group: 'macro' },
  saturatedFat: { label: 'Saturated fat', unit: 'g', group: 'macro' },
  transFat: { label: 'Trans fat', unit: 'g', group: 'macro' },
  addedSugars: { label: 'Added sugars', unit: 'g', group: 'macro' },
  cholesterol: { label: 'Cholesterol', unit: 'mg', group: 'macro' },
  // Micronutrients — minerals
  sodium: { label: 'Sodium', unit: 'mg', group: 'mineral' },
  potassium: { label: 'Potassium', unit: 'mg', group: 'mineral' },
  calcium: { label: 'Calcium', unit: 'mg', group: 'mineral' },
  iron: { label: 'Iron', unit: 'mg', group: 'mineral' },
  magnesium: { label: 'Magnesium', unit: 'mg', group: 'mineral' },
  zinc: { label: 'Zinc', unit: 'mg', group: 'mineral' },
  phosphorus: { label: 'Phosphorus', unit: 'mg', group: 'mineral' },
  copper: { label: 'Copper', unit: 'mg', group: 'mineral' },
  selenium: { label: 'Selenium', unit: 'µg', group: 'mineral' },
  iodine: { label: 'Iodine', unit: 'µg', group: 'mineral' },
  // Micronutrients — vitamins
  vitaminA: { label: 'Vitamin A', unit: 'µg', group: 'vitamin' },
  vitaminC: { label: 'Vitamin C', unit: 'mg', group: 'vitamin' },
  vitaminD: { label: 'Vitamin D', unit: 'µg', group: 'vitamin' },
  vitaminE: { label: 'Vitamin E', unit: 'mg', group: 'vitamin' },
  vitaminK: { label: 'Vitamin K', unit: 'µg', group: 'vitamin' },
  thiamin: { label: 'Thiamin (B1)', unit: 'mg', group: 'vitamin' },
  riboflavin: { label: 'Riboflavin (B2)', unit: 'mg', group: 'vitamin' },
  niacin: { label: 'Niacin (B3)', unit: 'mg', group: 'vitamin' },
  vitaminB6: { label: 'Vitamin B6', unit: 'mg', group: 'vitamin' },
  folate: { label: 'Folate', unit: 'µg', group: 'vitamin' },
  vitaminB12: { label: 'Vitamin B12', unit: 'µg', group: 'vitamin' },
  choline: { label: 'Choline', unit: 'mg', group: 'vitamin' },
} as const

export type NutrientKey = keyof typeof NUTRIENTS
export type NutrientGroup = (typeof NUTRIENTS)[NutrientKey]['group']

export const NUTRIENT_KEYS = Object.keys(NUTRIENTS) as NutrientKey[]
export const MACRO_KEYS: NutrientKey[] = ['protein', 'carbohydrate', 'fat']

/**
 * Nutrient amounts for one record. A key that is absent means "unknown",
 * exactly like an explicit `{ status: 'unknown' }` — never zero.
 */
export type NutrientProfile = Partial<Record<NutrientKey, QuantifiedValue>>

export function nutrientOf(profile: NutrientProfile | undefined, key: NutrientKey): QuantifiedValue {
  return profile?.[key] ?? { status: 'unknown' }
}
