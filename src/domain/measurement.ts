/**
 * Measurement preferences: US customary (default) or metric.
 *
 * Stored values are always canonical metric — grams for food, millilitres for
 * fluids — and never change when the preference changes. Conversion happens
 * only here, for display and for reading what the user types. Nutrient
 * amounts (kcal, g, mg, µg) are not affected by the preference.
 */
import type { Serving, ServingUnit } from './journal'
import { massUnitToGrams, volumeUnitToMl } from './units'

export type MeasurementSystem = 'us' | 'metric'

export const GRAMS_PER_OZ = 28.349523125
export const GRAMS_PER_LB = 453.59237
export const ML_PER_FL_OZ = 29.5735295625

/**
 * Display precision: no more than the measurement supports.
 * ≥ 100 → whole numbers; ≥ 10 → one decimal only for halves and above
 * reasonable resolution; below 10 → one decimal; below 1 → two decimals.
 */
export function displayNumber(v: number): string {
  if (!Number.isFinite(v)) return '—'
  const mag = Math.abs(v)
  const digits = mag >= 100 ? 0 : mag >= 1 ? 1 : 2
  const f = 10 ** digits
  const r = Math.round(v * f) / f
  return String(r)
}

export interface Measure {
  value: number
  unit: string
  text: string
}

const measure = (value: number, unit: string): Measure => ({ value, unit, text: `${displayNumber(value)} ${unit}` })

/** Food weight in the preferred units: oz/lb or g/kg. */
export function formatMass(grams: number, system: MeasurementSystem): Measure {
  if (system === 'us') {
    const oz = grams / GRAMS_PER_OZ
    return oz >= 16 ? measure(grams / GRAMS_PER_LB, 'lb') : measure(oz, 'oz')
  }
  return grams >= 1000 ? measure(grams / 1000, 'kg') : measure(grams, 'g')
}

/** Fluid volume in the preferred units: fl oz, or mL/L. */
export function formatVolume(ml: number, system: MeasurementSystem): Measure {
  if (system === 'us') return measure(ml / ML_PER_FL_OZ, 'fl oz')
  return ml >= 1000 ? measure(ml / 1000, 'L') : measure(ml, 'mL')
}

/** Short unit labels for the entry form and lists. */
export const UNIT_LABEL: Record<ServingUnit, string> = {
  g: 'g',
  kg: 'kg',
  oz: 'oz',
  lb: 'lb',
  ml: 'mL',
  l: 'L',
  'fl-oz': 'fl oz',
  cup: 'cup',
  tbsp: 'tbsp',
  tsp: 'tsp',
  piece: 'piece',
  slice: 'slice',
  serving: 'serving',
  bottle: 'bottle',
  can: 'can',
  scoop: 'scoop',
  tablet: 'tablet',
  capsule: 'capsule',
  softgel: 'softgel',
  gummy: 'gummy',
  chewable: 'chewable',
  lozenge: 'lozenge',
  packet: 'packet',
  drop: 'drop',
}

const COUNT_UNITS: ServingUnit[] = ['serving', 'piece', 'slice', 'cup', 'tbsp', 'tsp', 'bottle', 'can', 'scoop']

/** Units offered when logging without a reference food, preferred system first. */
export function unitChoices(system: MeasurementSystem, kind: 'food' | 'drink'): ServingUnit[] {
  if (system === 'us') {
    return kind === 'drink' ? ['fl-oz', 'cup', 'bottle', 'can', 'serving'] : ['serving', 'piece', 'slice', 'oz', 'lb', 'cup', 'tbsp', 'tsp', 'scoop']
  }
  return kind === 'drink' ? ['ml', 'l', 'cup', 'bottle', 'can', 'serving'] : ['serving', 'piece', 'slice', 'g', 'kg', 'cup', 'tbsp', 'tsp', 'scoop']
}

/** Weight or volume units offered alongside a reference food's portions. */
export function measureUnits(system: MeasurementSystem, basis: 'per-100g' | 'per-100ml'): ServingUnit[] {
  if (basis === 'per-100ml') return system === 'us' ? ['fl-oz', 'cup', 'tbsp', 'tsp'] : ['ml', 'l', 'tbsp', 'tsp']
  return system === 'us' ? ['oz', 'lb'] : ['g', 'kg']
}

/** Default "free" unit for a new entry. */
export function defaultUnit(system: MeasurementSystem, kind: 'food' | 'drink'): ServingUnit {
  return kind === 'drink' ? (system === 'us' ? 'fl-oz' : 'ml') : 'serving'
}

/** Default amount of a reference food without servings: 100 g, or 3 oz. */
export function defaultMeasure(system: MeasurementSystem, basis: 'per-100g' | 'per-100ml'): { quantity: number; unit: ServingUnit } {
  if (basis === 'per-100ml') return system === 'us' ? { quantity: 8, unit: 'fl-oz' } : { quantity: 250, unit: 'ml' }
  return system === 'us' ? { quantity: 3, unit: 'oz' } : { quantity: 100, unit: 'g' }
}

/** Typed amount in the user's units → canonical grams or millilitres (null when not a weight/volume unit). */
export function toCanonical(quantity: number, unit: ServingUnit): { grams?: number; ml?: number } | null {
  const g = massUnitToGrams(quantity, unit)
  if (g !== null) return { grams: g }
  const ml = volumeUnitToMl(quantity, unit)
  if (ml !== null) return { ml }
  return null
}

/** Fluid typed in the preferred unit (fl oz or mL) → millilitres, rounded to 0.1 mL. */
export function fluidInputToMl(value: number, system: MeasurementSystem): number {
  return Math.round((system === 'us' ? value * ML_PER_FL_OZ : value) * 10) / 10
}

/** Millilitres → the number shown in a fluid input field. */
export function mlToFluidInput(ml: number, system: MeasurementSystem): string {
  return displayNumber(system === 'us' ? ml / ML_PER_FL_OZ : ml)
}

export const fluidUnitLabel = (system: MeasurementSystem) => (system === 'us' ? 'fl oz' : 'mL')

/** Quick-water presets, stored as millilitres. */
export function waterPresetsMl(system: MeasurementSystem): number[] {
  return system === 'us' ? [8, 12, 16, 20, 24, 32].map((oz) => fluidInputToMl(oz, 'us')) : [150, 200, 250, 330, 500, 750]
}

/** Default quick-water amount when the user has not chosen one: 8 fl oz or 250 mL. */
export function defaultWaterMl(system: MeasurementSystem): number {
  return system === 'us' ? fluidInputToMl(8, 'us') : 250
}

/**
 * How a recorded serving reads in the preferred system. Household and count
 * units (cups, slices, servings…) stay as recorded in US customary; metric
 * shows cups and spoons as mL. Weights and volumes convert either way.
 */
export function formatServing(s: Pick<Serving, 'quantity' | 'unit' | 'description'>, system: MeasurementSystem): string {
  // One of "1 cup" or "1 medium" needs no "1 ×" in front of it.
  if (s.description) return s.quantity === 1 && /^[\d½¼¾⅓⅔]/.test(s.description) ? s.description : `${displayNumber(s.quantity)} × ${s.description}`
  const g = massUnitToGrams(s.quantity, s.unit)
  if (g !== null) return formatMass(g, system).text
  const keepHousehold = system === 'us' && (s.unit === 'cup' || s.unit === 'tbsp' || s.unit === 'tsp')
  const ml = volumeUnitToMl(s.quantity, s.unit)
  if (ml !== null && !keepHousehold) return formatVolume(ml, system).text
  return `${displayNumber(s.quantity)} ${UNIT_LABEL[s.unit] ?? s.unit}`
}

/** A portion option's weight for its label, e.g. "(1.8 oz)" / "(50 g)". */
export function portionWeight(grams: number, basis: 'per-100g' | 'per-100ml', system: MeasurementSystem): string {
  return basis === 'per-100ml' ? formatVolume(grams, system).text : formatMass(grams, system).text
}

export { COUNT_UNITS }

/** At most this many hydration shortcuts on Today. */
export const MAX_HYDRATION_SHORTCUTS = 4

/**
 * Today's water shortcuts in mL. Before 1E there was one configurable amount
 * (`quickWaterMl`); it remains the first shortcut until the user sets a list.
 */
export function hydrationShortcuts(s: { hydrationShortcuts: number[] | null; quickWaterMl: number | null; measurement: MeasurementSystem }): number[] {
  const list = (s.hydrationShortcuts ?? []).filter((ml) => ml > 0 && ml <= 3000)
  if (list.length) return list.slice(0, MAX_HYDRATION_SHORTCUTS)
  return [s.quickWaterMl ?? defaultWaterMl(s.measurement)]
}

/** A shortcut amount typed in the user's unit (fl oz or mL) → mL, or null when not a sensible drink size. */
export function parseShortcut(text: string, system: MeasurementSystem): number | null {
  const n = Number(text.replace(',', '.'))
  if (!text.trim() || !Number.isFinite(n) || n <= 0) return null
  const ml = fluidInputToMl(n, system)
  return ml >= 10 && ml <= 3000 ? ml : null
}
