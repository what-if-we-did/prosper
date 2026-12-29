import type { ServingUnit } from './journal'

export type MassUnit = 'g' | 'mg' | 'µg'

/** Powers of ten relative to grams; integer exponents avoid float drift (2 mg → exactly 2000 µg). */
const EXP: Record<MassUnit, number> = { g: 0, mg: -3, 'µg': -6 }

/** Normalise unit spellings found on labels and in databases ("mcg", "ug", "μg"). */
export function parseMassUnit(raw: string): MassUnit | null {
  const u = raw.trim().toLowerCase().replace('μ', 'µ')
  if (u === 'g' || u === 'gram' || u === 'grams') return 'g'
  if (u === 'mg' || u === 'milligram' || u === 'milligrams') return 'mg'
  if (u === 'µg' || u === 'mcg' || u === 'ug' || u === 'microgram' || u === 'micrograms') return 'µg'
  return null
}

export function convertMass(value: number, from: MassUnit, to: MassUnit): number {
  const shift = EXP[from] - EXP[to]
  return shift >= 0 ? value * 10 ** shift : value / 10 ** -shift
}

/** Grams for a quantity in a mass unit; null for units that need a density or portion size. */
export function massUnitToGrams(quantity: number, unit: ServingUnit): number | null {
  switch (unit) {
    case 'g':
      return quantity
    case 'kg':
      return quantity * 1000
    case 'oz':
      return quantity * 28.349523125
    case 'lb':
      return quantity * 453.59237
    default:
      return null
  }
}

/** Millilitres for a volume unit; null otherwise. */
export function volumeUnitToMl(quantity: number, unit: ServingUnit): number | null {
  switch (unit) {
    case 'ml':
      return quantity
    case 'l':
      return quantity * 1000
    case 'fl-oz':
      return quantity * 29.5735295625
    case 'cup':
      return quantity * 240 // US nutrition-labelling cup
    case 'tbsp':
      return quantity * 15
    case 'tsp':
      return quantity * 5
    default:
      return null
  }
}

/** Round for storage/display without losing meaningful precision. */
export function roundAmount(v: number): number {
  if (v === 0) return 0
  const mag = Math.abs(v)
  const digits = mag >= 100 ? 0 : mag >= 10 ? 1 : mag >= 1 ? 2 : 3
  const f = 10 ** digits
  return Math.round(v * f) / f
}

/**
 * An amount typed by the person: "2", "1.5", "1,5", "1/2" or "1 1/2".
 * Anything else, or zero, is NaN: it is never guessed at or swapped for an
 * earlier value.
 */
export function parseQuantity(text: string): number {
  const t = text.trim().replace(',', '.')
  const fraction = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(t)
  const n = fraction ? Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3]) : /^(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN
  return Number.isFinite(n) && n > 0 ? n : NaN
}
