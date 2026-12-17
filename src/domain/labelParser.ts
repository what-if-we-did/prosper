import type { FoodReference, PortionOption } from './foodReference'
import { NUTRIENTS, type NutrientKey, type NutrientProfile } from './nutrients'
import { implausible } from './plausibility'
import type { Provenance } from './provenance'
import { convertMass, parseMassUnit, roundAmount } from './units'
import { estimated, verified } from './values'

/**
 * Deterministic parser for US "Nutrition Facts" panels (2016+ and older
 * formats) from OCR text. Only values printed with an amount and unit are
 * taken; %DV-only lines are left unknown, and nothing is inferred.
 */
export interface ParsedLabel {
  servingText?: string
  servingGrams?: number
  servingMl?: number
  servingsPerContainer?: number
  /** Amounts per serving in the catalogue unit of each nutrient. */
  perServing: Partial<Record<NutrientKey, number>>
  /** Keys printed as "less than" (e.g. "<1g"): stored as estimates. */
  lessThan: NutrientKey[]
}

const NUM = String.raw`(<\s*)?(\d+(?:\.\d+)?)`
const UNIT = String.raw`(mcg|mg|µg|μg|ug|g)\b`

/** Nutrient name patterns; more specific names come first so "fat" does not catch "saturated fat". */
const PATTERNS: [NutrientKey, string][] = [
  ['saturatedFat', String.raw`sat(?:urated|\.)?\s*fat`],
  ['transFat', String.raw`trans\.?\s*fat`],
  ['fat', String.raw`(?:total\s*fat|(?<![a-z]\s?)fat)`],
  ['cholesterol', String.raw`cholest\w*`],
  ['sodium', String.raw`sodium`],
  ['fiber', String.raw`(?:dietary\s*)?fib(?:er|re)`],
  ['carbohydrate', String.raw`(?:total\s*)?carb(?:ohydrates?|s?\.?)`],
  ['sugars', String.raw`(?:total\s*)?(?<!added\s)sugars?`],
  ['protein', String.raw`protein`],
  ['vitaminD', String.raw`vit(?:amin|\.)?\s*d\d?`],
  ['vitaminA', String.raw`vit(?:amin|\.)?\s*a`],
  ['vitaminC', String.raw`vit(?:amin|\.)?\s*c`],
  ['vitaminE', String.raw`vit(?:amin|\.)?\s*e`],
  ['vitaminK', String.raw`vit(?:amin|\.)?\s*k\d?`],
  ['vitaminB6', String.raw`vit(?:amin|\.)?\s*b\s*6`],
  ['vitaminB12', String.raw`vit(?:amin|\.)?\s*b\s*12`],
  ['thiamin', String.raw`thiamine?`],
  ['riboflavin', String.raw`riboflavin`],
  ['niacin', String.raw`niacin`],
  // Folate only: "folic acid" amounts are a different form (µg folic acid ≠ µg DFE).
  ['folate', String.raw`folate(?:\s*dfe)?`],
  ['pantothenicAcid', String.raw`pantothenic\s*acid`],
  ['biotin', String.raw`biotin`],
  ['choline', String.raw`choline`],
  ['calcium', String.raw`calcium`],
  ['iron', String.raw`iron`],
  ['potassium', String.raw`potassium`],
  ['magnesium', String.raw`magnesium`],
  ['zinc', String.raw`zinc`],
  ['phosphorus', String.raw`phosphorus`],
  ['copper', String.raw`copper`],
  ['selenium', String.raw`selenium`],
  ['iodine', String.raw`iodine`],
  ['manganese', String.raw`manganese`],
]

/** Undo common OCR confusions inside amounts ("Og" → "0g", "l2mg" → "12mg", "meg" → "mcg"). */
export function normaliseOcr(text: string): string {
  return text
    .replace(/[|]/g, ' ')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/(^|[^a-z])m[ce]g\b/gi, '$1mcg')
    .replace(/\b([0-9OoIl]*[0-9][0-9OoIl]*|[OoIl])(\.\d+)?(\s?)(mcg|mg|g)\b/g, (_m, n: string, dec = '', sp: string, u: string) =>
      n.replace(/[Oo]/g, '0').replace(/[Il]/g, '1') + dec + sp + u,
    )
    .toLowerCase()
}

export function parseNutritionLabel(raw: string): ParsedLabel {
  const text = normaliseOcr(raw)
  const out: ParsedLabel = { perServing: {}, lessThan: [] }

  const serving = /serving\s*size\s*[:.]?\s*([^\n]+)/.exec(text)
  if (serving) {
    const s = serving[1].replace(/\s{2,}/g, ' ').trim()
    out.servingText = s.replace(/\s*\(.*$/, '').trim() || s
    const g = /(\d+(?:\.\d+)?)\s*g\b/.exec(s)
    const ml = /(\d+(?:\.\d+)?)\s*ml\b/.exec(s)
    if (g) out.servingGrams = Number(g[1])
    if (ml) out.servingMl = Number(ml[1])
  }
  const spc =
    /(?:about\s*)?(\d+(?:\.\d+)?)\s*servings?\s*per\s*(?:container|package)/.exec(text) ??
    /servings?\s*per\s*(?:container|package)\s*[:.]?\s*(?:about\s*)?(\d+(?:\.\d+)?)/.exec(text)
  if (spc) out.servingsPerContainer = Number(spc[1])

  // "Calories 230" — the number may be on the next line on 2016+ labels; never "Calories from fat".
  const kcal = /calories(?!\s*from)\s*[:.]?\s*(\d{1,4})\b/.exec(text)
  if (kcal) out.perServing.energy = Number(kcal[1])

  // "Includes 10g Added Sugars" (2016+) or "Added Sugars 10g".
  const added =
    new RegExp(String.raw`includes\s*${NUM}\s*g\s*added\s*sugars?`).exec(text) ??
    new RegExp(String.raw`added\s*sugars?\s*[:.]?\s*${NUM}\s*g\b`).exec(text)
  if (added) take(out, 'addedSugars', added[1], added[2], 'g')

  for (const [key, name] of PATTERNS) {
    if (out.perServing[key] !== undefined) continue
    const m = new RegExp(String.raw`(?<![a-z])${name}\s*[:.]?\s*${NUM}\s*${UNIT}`).exec(text)
    if (m) take(out, key, m[1], m[2], m[3])
  }
  return out
}

function take(out: ParsedLabel, key: NutrientKey, lessThan: string | undefined, num: string, unitRaw: string) {
  const from = parseMassUnit(unitRaw)
  const to = parseMassUnit(NUTRIENTS[key].unit)
  if (!from || !to) return
  const amount = convertMass(Number(num), from, to)
  if (!Number.isFinite(amount)) return
  out.perServing[key] = roundAmount(amount)
  if (lessThan) out.lessThan.push(key)
}

/** Number of nutrient values found — a quick "did we read a label?" signal. */
export const labelValueCount = (p: ParsedLabel) => Object.keys(p.perServing).length

/**
 * Turn a parsed label into a reference: per 100 g (or ml) when the serving
 * weight is printed, otherwise per serving. Printed values are verified;
 * "less than" values and implausible panels become estimates.
 */
export function labelToReference(
  p: ParsedLabel,
  id: string,
  retrievedAt = new Date().toISOString(),
): { reference: FoodReference; warning?: string } | null {
  if (labelValueCount(p) === 0) return null
  const weight = p.servingGrams ?? p.servingMl
  const basis: FoodReference['basis'] = p.servingGrams ? 'per-100g' : p.servingMl ? 'per-100ml' : 'per-serving'
  const factor = weight ? 100 / weight : 1
  const per100: Record<string, number> = {}
  for (const [k, v] of Object.entries(p.perServing)) per100[k] = v * factor
  const warning = weight ? implausible(per100) : null

  const provenance: Provenance = {
    id: 'label',
    method: 'label-ocr',
    source: 'nutrition-label',
    retrievedAt,
    note: warning ? `Read on device; looks inconsistent (${warning})` : 'Read on device from the package label',
  }
  const nutrients: NutrientProfile = {}
  for (const [k, v] of Object.entries(per100) as [NutrientKey, number][]) {
    const amount = roundAmount(v)
    nutrients[k] =
      warning || p.lessThan.includes(k)
        ? estimated(p.lessThan.includes(k) ? roundAmount(amount / 2) : amount, {
            provenanceId: provenance.id,
            ...(p.lessThan.includes(k) ? { range: { low: 0, high: amount } } : {}),
          })
        : verified(amount, provenance.id)
  }
  const label = p.servingText ? (p.servingText.length > 40 ? '1 serving' : p.servingText) : '1 serving'
  const servings: PortionOption[] = [{ label, grams: weight ?? 1, kind: 'label' }]
  return { reference: { source: 'nutrition-label', id, basis, nutrients, specificity: 'specific', servings, provenance }, ...(warning ? { warning } : {}) }
}
