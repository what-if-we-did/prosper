/**
 * Supplements (Assignment 11). Pure functions and types; nothing is stored here.
 *
 * Rules (see docs/NUTRITION_SCIENCE.md, "Supplements"):
 * - The label is kept as printed: ingredient name, amount, unit, chemical form
 *   and %DV. %DV is shown as printed only and never used as a personal target.
 * - An ingredient adds to a nutrient total only when its amount is in the form
 *   Prosper records (`NUTRIENT_FORMS`), as printed or through an FDA conversion
 *   factor that applies to the stated form. Anything else is kept, labelled
 *   with the reason, and left out of totals — never guessed, never zero.
 * - Minerals on a Supplement Facts panel are declared as the element, not the
 *   source compound (FDA Dietary Supplement Labeling Guide, 21 CFR
 *   101.36(b)(2)(ii)). A weight the user marks as the whole compound is not
 *   converted.
 * - Nutrients a label does not list are "not on this label": not zero, and not
 *   counted as missing food data either (labels may not declare zero amounts).
 */
import type { JournalEntry, ServingUnit } from './journal'
import { NUTRIENTS, type NutrientKey, type NutrientProfile } from './nutrients'
import { estimated, verified, type QuantifiedValue } from './values'

// ---------- units ----------

/** Units a supplement serving is printed in ("Serving size: 2 gummies"). */
export type SupplementUnit = Extract<
  ServingUnit,
  'tablet' | 'capsule' | 'softgel' | 'gummy' | 'chewable' | 'lozenge' | 'packet' | 'drop' | 'scoop' | 'tsp' | 'tbsp' | 'ml' | 'g' | 'serving'
>

export const SUPPLEMENT_UNITS: SupplementUnit[] = ['tablet', 'capsule', 'softgel', 'gummy', 'chewable', 'lozenge', 'packet', 'scoop', 'drop', 'tsp', 'tbsp', 'ml', 'g', 'serving']

const PLURAL: Record<SupplementUnit, string> = {
  tablet: 'tablets', capsule: 'capsules', softgel: 'softgels', gummy: 'gummies', chewable: 'chewables', lozenge: 'lozenges', packet: 'packets',
  scoop: 'scoops', drop: 'drops', tsp: 'tsp', tbsp: 'tbsp', ml: 'mL', g: 'g', serving: 'servings',
}
const SINGULAR: Record<SupplementUnit, string> = {
  tablet: 'tablet', capsule: 'capsule', softgel: 'softgel', gummy: 'gummy', chewable: 'chewable', lozenge: 'lozenge', packet: 'packet',
  scoop: 'scoop', drop: 'drop', tsp: 'tsp', tbsp: 'tbsp', ml: 'mL', g: 'g', serving: 'serving',
}

export const isSupplementUnit = (u: unknown): u is SupplementUnit => typeof u === 'string' && (SUPPLEMENT_UNITS as string[]).includes(u)

const num = (v: number) => String(Math.round(v * 100) / 100)

/** "1 capsule", "2 gummies", "0.5 scoops". */
export function formatSupplementAmount(amount: number, unit: SupplementUnit): string {
  return `${num(amount)} ${amount === 1 ? SINGULAR[unit] : PLURAL[unit]}`
}

/** Units an ingredient amount may be printed in. */
export type LabelUnit = 'g' | 'mg' | 'mcg' | 'IU' | 'kcal' | 'mcg RAE' | 'mcg DFE' | 'mg NE' | 'mg α-TE'
export const LABEL_UNITS: LabelUnit[] = ['mg', 'mcg', 'g', 'IU', 'kcal', 'mcg RAE', 'mcg DFE', 'mg NE', 'mg α-TE']
export const isLabelUnit = (u: unknown): u is LabelUnit => typeof u === 'string' && (LABEL_UNITS as string[]).includes(u)

// ---------- records ----------

export interface SupplementIngredient {
  /** Name as printed, e.g. "Vitamin D3". */
  name: string
  /** Amount per printed serving, as printed. Absent: not stated (e.g. inside a proprietary blend). */
  amount?: number
  unit?: LabelUnit
  /** Chemical form or source as printed, e.g. "cholecalciferol", "magnesium oxide". */
  form?: string
  /** %DV as printed. Display only; never a personal target. */
  dailyValuePercent?: number
  /** The nutrient this row declares, when Prosper tracks it. */
  nutrient?: NutrientKey
  /**
   * `declared` (default): the amount of the nutrient itself, as Supplement Facts
   * declare it (minerals as the element). `compound`: the weight of the whole
   * source compound (e.g. 500 mg magnesium citrate) — not counted, never converted.
   */
  basis?: 'declared' | 'compound'
  /** Folate rows: the folic acid amount printed in parentheses, in mcg. */
  folicAcidMcg?: number
  /**
   * `less-than`: printed as an upper bound ("<1 g", "Less than 1 g"). The amount
   * is the bound, not the content: it is kept as printed and never added to totals.
   */
  qualifier?: 'less-than'
}

export interface SupplementFacts {
  /** Printed serving, e.g. 2 gummies. */
  servingSize: { amount: number; unit: SupplementUnit }
  servingsPerContainer?: number
  ingredients: SupplementIngredient[]
  /** "Other ingredients" as printed (fillers, capsule shell). Never counted. */
  otherIngredients?: string
}

export type SupplementSource = 'label-scan' | 'barcode' | 'manual'

/** Stored on a supplement journal entry. */
export interface SupplementRecord {
  /** Saved product it was logged from, if any (link only; `facts` is the record). */
  productKey?: string
  /** The label at the time of logging. */
  facts: SupplementFacts
  /** How the label data was obtained. Barcode lookups supply only name and brand. */
  source: SupplementSource
  /** Routine it was confirmed from, if any. */
  routineId?: string
}

// ---------- nutrient matching ----------

const NAME_MAP: Array<[RegExp, NutrientKey]> = [
  [/^(calories|energy)\b/, 'energy'],
  [/^total carb/, 'carbohydrate'],
  [/^(dietary )?fib(er|re)\b/, 'fiber'],
  [/^added sugars?\b/, 'addedSugars'],
  [/^(total )?sugars?\b/, 'sugars'],
  [/^protein\b/, 'protein'],
  [/^saturated fat\b/, 'saturatedFat'],
  [/^trans fat\b/, 'transFat'],
  [/^total fat\b|^fat\b/, 'fat'],
  [/^cholesterol\b/, 'cholesterol'],
  [/^vitamin a\b/, 'vitaminA'],
  [/^vitamin c\b|^ascorbic acid\b/, 'vitaminC'],
  [/^vitamin d[23]?\b|^cholecalciferol\b|^ergocalciferol\b/, 'vitaminD'],
  [/^vitamin e\b/, 'vitaminE'],
  [/^vitamin k[12]?\b/, 'vitaminK'],
  [/^thiamin(e)?\b|^vitamin b-?1\b/, 'thiamin'],
  [/^riboflavin\b|^vitamin b-?2\b/, 'riboflavin'],
  [/^niacin(amide)?\b|^vitamin b-?3\b|^nicotin/, 'niacin'],
  [/^vitamin b-?6\b|^pyridox/, 'vitaminB6'],
  [/^folate\b|^folic acid\b|^folacin\b|^vitamin b-?9\b/, 'folate'],
  [/^vitamin b-?12\b|^(cyano|methyl)?cobalamin\b/, 'vitaminB12'],
  [/^biotin\b|^vitamin b-?7\b/, 'biotin'],
  [/^pantothen|^vitamin b-?5\b/, 'pantothenicAcid'],
  [/^choline\b/, 'choline'],
  [/^calcium\b/, 'calcium'],
  [/^iron\b/, 'iron'],
  [/^phosphorus\b/, 'phosphorus'],
  [/^iodine\b/, 'iodine'],
  [/^magnesium\b/, 'magnesium'],
  [/^zinc\b/, 'zinc'],
  [/^selenium\b/, 'selenium'],
  [/^copper\b/, 'copper'],
  [/^manganese\b/, 'manganese'],
  [/^potassium\b/, 'potassium'],
  [/^sodium\b/, 'sodium'],
]

/**
 * The nutrient a printed row declares, by its name only ("Vitamin D3",
 * "Magnesium"). Compound names such as "magnesium citrate" or "beta-carotene"
 * are deliberately not matched: their weight is not the nutrient's amount.
 */
export function matchNutrient(name: string): NutrientKey | undefined {
  const n = name.trim().toLowerCase().replace(/\s+/g, ' ')
  // The part before any "(as …)" / "as …" source: a declared nutrient with its source stays a declaration.
  const head = n.split(/\(|\bas\b|\bfrom\b/)[0].trim()
  if (/\b(oxide|citrate|carbonate|glycinate|gluconate|sulfate|chloride|picolinate|bisglycinate|malate|fumarate|aspartate|lactate|phosphate|threonate)\b/.test(head)) return undefined
  // Retinyl esters named as the row ("Vitamin A palmitate 1 mg") are compound weights, not mcg RAE.
  if (/^(vitamin a|retinyl|retinol) ?(palmitate|acetate|propionate)\b|^retinyl\b/.test(head)) return undefined
  // A carotenoid named on its own ("Beta-carotene 3 mg") is a compound weight; "Vitamin A (as beta-carotene)" is a vitamin A declaration.
  if (/carot|cryptoxanthin|lutein|lycopene|zeaxanthin/.test(head)) return undefined
  for (const [re, key] of NAME_MAP) if (re.test(n)) return key
  return undefined
}

// ---------- chemical forms ----------

export type FormClass =
  | 'preformed' // vitamin A: retinol / retinyl esters
  | 'carotenoid' // vitamin A: beta-carotene etc.
  | 'mixed'
  | 'natural' // vitamin E: RRR- (d-alpha) tocopherol and esters
  | 'synthetic' // vitamin E: all-rac (dl-alpha) tocopherol and esters
  | 'k1'
  | 'k2'
  | 'folic-acid'
  | 'other-folate' // methylfolate, L-5-MTHF, folinic acid, food folate
  | 'unknown'

/** Classify the printed form (and name) of a row for the nutrients where form matters. */
export function formClass(key: NutrientKey, ing: Pick<SupplementIngredient, 'name' | 'form'>): FormClass {
  const t = `${ing.name} ${ing.form ?? ''}`.toLowerCase()
  switch (key) {
    case 'vitaminA': {
      const pre = /retin(ol|yl)/.test(t)
      const car = /carot|cryptoxanthin/.test(t)
      return pre && car ? 'mixed' : pre ? 'preformed' : car ? 'carotenoid' : 'unknown'
    }
    case 'vitaminE': {
      const syn = /\bdl-|all-rac|\bdl alpha/.test(t)
      const nat = /\bd-alpha|\brrr-|\bd alpha|natural/.test(t.replace(/\bdl-alpha|\bdl alpha/g, ''))
      return syn && nat ? 'mixed' : syn ? 'synthetic' : nat ? 'natural' : 'unknown'
    }
    case 'vitaminK': {
      const k2 = /menaquin|\bmk-?\d|\bk2\b|\bk-2\b/.test(t)
      const k1 = /phyllo|phyton|\bk1\b|\bk-1\b/.test(t)
      return k1 && k2 ? 'mixed' : k2 ? 'k2' : k1 ? 'k1' : 'unknown'
    }
    case 'folate': {
      const fa = /folic acid/.test(t)
      const other = /methyl|mthf|folinic|food folate|folate from/.test(t)
      return fa && other ? 'mixed' : fa ? 'folic-acid' : other ? 'other-folate' : 'unknown'
    }
    default:
      return 'unknown'
  }
}

// ---------- counting ----------

/** Conversion factors, each tied to a registry source and the form it applies to. */
export const CONVERSIONS = {
  vitaminD_IU: { factor: 0.025, text: '1 IU vitamin D = 0.025 mcg (D2 or D3)', source: 'fda-unit-conversion-2019' },
  vitaminA_IU_preformed: { factor: 0.3, text: '1 IU preformed vitamin A (retinol) = 0.3 mcg RAE', source: 'fda-unit-conversion-2019' },
  vitaminE_IU_natural: { factor: 0.67, text: '1 IU natural vitamin E (RRR-α-tocopherol and its esters) = 0.67 mg α-tocopherol', source: 'fda-unit-conversion-2019' },
  vitaminE_IU_synthetic: { factor: 0.45, text: '1 IU synthetic vitamin E (all-rac-α-tocopherol and its esters) = 0.45 mg α-tocopherol', source: 'fda-unit-conversion-2019' },
  folicAcid_DFE: { factor: 1.7, text: '1 mcg folic acid = 1.7 mcg DFE', source: 'fda-unit-conversion-2019' },
} as const

export type NotCountedReason =
  | 'not-tracked' // Prosper has no catalogue entry for it (e.g. chromium, omega-3)
  | 'no-amount' // amount not printed (e.g. in a proprietary blend)
  | 'compound' // weight of the source compound, not the nutrient
  | 'form-not-stated' // form needed for this nutrient/unit but not printed
  | 'other-form' // a form Prosper does not record (e.g. vitamin K2)
  | 'unit' // a unit that cannot be read for this nutrient (e.g. IU of a mixed form)
  | 'upper-bound' // printed as "less than" an amount

export const NOT_COUNTED_TEXT: Record<NotCountedReason, string> = {
  'not-tracked': 'Kept as printed; Prosper doesn’t track this ingredient.',
  'no-amount': 'No amount printed, so it isn’t added to totals.',
  compound: 'This is the weight of the whole compound, not the nutrient, so it isn’t added to totals.',
  'form-not-stated': 'Form not stated, so it isn’t added to totals.',
  'other-form': 'A form Prosper doesn’t total with food values, so it isn’t added.',
  unit: 'This unit can’t be converted for the form printed, so it isn’t added.',
  'upper-bound': 'Printed as “less than” this amount: the actual amount isn’t known, so it isn’t added.',
}

/**
 * Reasons that leave a nutrient's total incomplete (an unknown amount of the
 * nutrient itself). `not-tracked` and `other-form` rows are outside the total
 * by definition (another nutrient, or a form Prosper doesn't record).
 */
export const UNKNOWN_CONTRIBUTION: ReadonlySet<NotCountedReason> = new Set(['no-amount', 'compound', 'form-not-stated', 'unit', 'upper-bound'])

export type IngredientCount =
  | { counted: true; key: NutrientKey; amount: number; method: 'as-printed' | 'converted'; conversion?: (typeof CONVERSIONS)[keyof typeof CONVERSIONS] }
  | { counted: false; key?: NutrientKey; reason: NotCountedReason }

const METRIC: Record<string, number> = { g: 1e6, mg: 1e3, mcg: 1, 'mcg RAE': 1, 'mcg DFE': 1, 'mg NE': 1e3, 'mg α-TE': 1e3 }
const TARGET: Record<string, number> = { g: 1e6, mg: 1e3, 'µg': 1 }

/** Form-specific units are only read for their own nutrient. */
const FORM_UNIT: Partial<Record<LabelUnit, NutrientKey>> = { 'mcg RAE': 'vitaminA', 'mcg DFE': 'folate', 'mg NE': 'niacin', 'mg α-TE': 'vitaminE' }

/** Exact metric rescaling (g ↔ mg ↔ µg). Null for anything else. */
function rescale(amount: number, from: LabelUnit, key: NutrientKey): number | null {
  const to = NUTRIENTS[key].unit
  if (to === 'kcal') return from === 'kcal' ? amount : null
  const f = METRIC[from]
  const t = TARGET[to]
  if (f === undefined || t === undefined) return null
  return (amount * f) / t
}

/** The row is named folic acid itself ("Folic Acid 400 mcg"), not folate with a folic-acid source. */
export const isFolicAcidRow = (ing: Pick<SupplementIngredient, 'name'>) => /^folic acid\b/i.test(ing.name.trim())

/**
 * How one printed row (per printed serving) adds to Prosper's totals, in the
 * nutrient's catalogue unit and form. Pure and deterministic.
 */
export function countIngredient(ing: SupplementIngredient): IngredientCount {
  const key = ing.nutrient
  if (!key) return { counted: false, reason: 'not-tracked' }
  if (ing.amount === undefined || !ing.unit || !Number.isFinite(ing.amount) || ing.amount < 0) return { counted: false, key, reason: 'no-amount' }
  if (ing.basis === 'compound') return { counted: false, key, reason: 'compound' }
  if (ing.qualifier === 'less-than') return { counted: false, key, reason: 'upper-bound' }
  const unit = ing.unit
  const owner = FORM_UNIT[unit]
  if (owner && owner !== key) return { counted: false, key, reason: 'unit' }
  const form = formClass(key, ing)
  const asPrinted = (amount: number | null): IngredientCount => (amount === null ? { counted: false, key, reason: 'unit' } : { counted: true, key, amount, method: 'as-printed' })
  const converted = (c: (typeof CONVERSIONS)[keyof typeof CONVERSIONS], amount: number): IngredientCount => ({ counted: true, key, amount: amount * c.factor, method: 'converted', conversion: c })

  switch (key) {
    case 'vitaminA':
      // Current labels declare vitamin A in mcg RAE ("mcg" on the panel). IU only for a single stated preformed form.
      if (unit === 'IU') return form === 'preformed' ? converted(CONVERSIONS.vitaminA_IU_preformed, ing.amount) : { counted: false, key, reason: form === 'unknown' ? 'form-not-stated' : 'unit' }
      return asPrinted(rescale(ing.amount, unit, key))
    case 'vitaminD':
      if (unit === 'IU') return converted(CONVERSIONS.vitaminD_IU, ing.amount)
      return asPrinted(rescale(ing.amount, unit, key))
    case 'vitaminE':
      if (unit === 'IU') {
        if (form === 'natural') return converted(CONVERSIONS.vitaminE_IU_natural, ing.amount)
        if (form === 'synthetic') return converted(CONVERSIONS.vitaminE_IU_synthetic, ing.amount)
        return { counted: false, key, reason: form === 'unknown' ? 'form-not-stated' : 'unit' }
      }
      return asPrinted(rescale(ing.amount, unit, key))
    case 'vitaminK':
      if (form === 'k2' || form === 'mixed') return { counted: false, key, reason: 'other-form' }
      if (form === 'unknown') return { counted: false, key, reason: 'form-not-stated' }
      return asPrinted(rescale(ing.amount, unit, key))
    case 'folate':
      if (unit === 'mcg DFE') return asPrinted(ing.amount)
      // Current format: "Folate 680 mcg DFE (400 mcg folic acid)" — the main amount is DFE when folic acid is given separately.
      if (unit === 'mcg' && ing.folicAcidMcg !== undefined) return asPrinted(ing.amount)
      // A plain mcg/mg amount is read as folic acid only when the row itself is "Folic acid" (the pre-2016
      // declaration); "Folate (as folic acid) 400 mcg" could be a current DFE amount whose unit was lost, so it
      // isn't guessed. Folic acid mass → DFE with FDA's factor 1.7.
      if ((unit === 'mcg' || unit === 'mg') && isFolicAcidRow(ing) && form === 'folic-acid' && ing.folicAcidMcg === undefined)
        return converted(CONVERSIONS.folicAcid_DFE, rescale(ing.amount, unit, key)!)
      return { counted: false, key, reason: form === 'unknown' ? 'form-not-stated' : 'unit' }
    default:
      if (unit === 'IU') return { counted: false, key, reason: 'unit' }
      return asPrinted(rescale(ing.amount, unit, key))
  }
}

/** Amount taken as a multiple of the printed serving (e.g. 1 of 2 gummies = 0.5). */
export const servingFactor = (facts: SupplementFacts, taken: number): number => (facts.servingSize.amount > 0 && taken >= 0 ? taken / facts.servingSize.amount : 0)

/**
 * Nutrients an amount taken adds, in Prosper's catalogue forms. Values read as
 * printed are `verified` (label-reported); converted ones are `estimated`.
 * Several rows for one nutrient add up. Nothing is added for a row that isn't counted.
 */
export function supplementNutrients(facts: SupplementFacts, taken: number, provenanceId?: string): NutrientProfile {
  const factor = servingFactor(facts, taken)
  const sums = new Map<NutrientKey, { amount: number; converted: boolean }>()
  for (const ing of facts.ingredients) {
    const c = countIngredient(ing)
    if (!c.counted) continue
    const cur = sums.get(c.key) ?? { amount: 0, converted: false }
    cur.amount += c.amount * factor
    cur.converted ||= c.method === 'converted'
    sums.set(c.key, cur)
  }
  const out: NutrientProfile = {}
  for (const [k, v] of sums) {
    const amount = Math.round(v.amount * 1e4) / 1e4
    out[k] = v.converted ? estimated(amount, provenanceId ? { provenanceId } : {}) : verified(amount, provenanceId)
  }
  return out
}

/** Nutrients the label lists (counted or not). */
export function listedNutrients(facts: SupplementFacts): Set<NutrientKey> {
  return new Set(facts.ingredients.map((i) => i.nutrient).filter((k): k is NutrientKey => !!k))
}

/**
 * How a supplement entry relates to one nutrient:
 * `value` — a counted amount; `unknown` — the label lists it but it couldn't be
 * counted; `other-form` — listed in a form Prosper doesn't total; `not-listed`.
 */
export function supplementStatus(e: JournalEntry, key: NutrientKey): 'value' | 'unknown' | 'other-form' | 'not-listed' {
  const v: QuantifiedValue | undefined = e.nutrients[key]
  if (v && v.status !== 'unknown') return 'value'
  const rows = e.supplement?.facts.ingredients.filter((i) => i.nutrient === key) ?? []
  if (!rows.length) return 'not-listed'
  return rows.some((r) => { const c = countIngredient(r); return !c.counted && c.reason === 'other-form' }) ? 'other-form' : 'unknown'
}

/**
 * True when a supplement entry's value for a nutrient is only part of what the
 * label lists: another row for the same nutrient couldn't be counted (no amount,
 * compound weight, unstated form, unreadable unit or a "less than" amount). Such
 * totals are minimums. Rows in a form outside the total (vitamin K2) don't count here.
 */
export function supplementIncomplete(e: Pick<JournalEntry, 'supplement'>, key: NutrientKey): boolean {
  const rows = e.supplement?.facts.ingredients ?? []
  return rows.some((r) => {
    if (r.nutrient !== key) return false
    const c = countIngredient(r)
    return !c.counted && UNKNOWN_CONTRIBUTION.has(c.reason)
  })
}

export const isSupplement = (e: Pick<JournalEntry, 'kind'>) => e.kind === 'supplement'

// ---------- validation (forms and backups) ----------

const isAmount = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0

/** Null when valid; otherwise a short description of the first problem. */
export function factsProblem(f: unknown): string | null {
  if (typeof f !== 'object' || f === null) return 'missing label data'
  const o = f as Record<string, unknown>
  const s = o.servingSize as Record<string, unknown> | undefined
  if (!s || typeof s.amount !== 'number' || !(s.amount > 0) || !Number.isFinite(s.amount) || !isSupplementUnit(s.unit)) return 'invalid serving size'
  if (o.servingsPerContainer !== undefined && !isAmount(o.servingsPerContainer)) return 'invalid servings per container'
  if (!Array.isArray(o.ingredients) || o.ingredients.length > 200) return 'invalid ingredients'
  for (const [i, raw] of (o.ingredients as unknown[]).entries()) {
    if (typeof raw !== 'object' || raw === null) return `ingredient ${i + 1} invalid`
    const g = raw as Record<string, unknown>
    if (typeof g.name !== 'string' || !g.name.trim() || g.name.length > 200) return `ingredient ${i + 1}: missing name`
    if (g.amount !== undefined && !isAmount(g.amount)) return `ingredient ${i + 1}: invalid amount`
    if (g.unit !== undefined && !isLabelUnit(g.unit)) return `ingredient ${i + 1}: invalid unit`
    if (g.amount !== undefined && g.unit === undefined) return `ingredient ${i + 1}: amount without unit`
    if (g.form !== undefined && (typeof g.form !== 'string' || g.form.length > 200)) return `ingredient ${i + 1}: invalid form`
    if (g.dailyValuePercent !== undefined && !isAmount(g.dailyValuePercent)) return `ingredient ${i + 1}: invalid %DV`
    if (g.nutrient !== undefined && !(typeof g.nutrient === 'string' && g.nutrient in NUTRIENTS)) return `ingredient ${i + 1}: unknown nutrient`
    if (g.basis !== undefined && g.basis !== 'declared' && g.basis !== 'compound') return `ingredient ${i + 1}: invalid basis`
    if (g.folicAcidMcg !== undefined && !isAmount(g.folicAcidMcg)) return `ingredient ${i + 1}: invalid folic acid`
    if (g.qualifier !== undefined && g.qualifier !== 'less-than') return `ingredient ${i + 1}: invalid qualifier`
  }
  if (o.otherIngredients !== undefined && (typeof o.otherIngredients !== 'string' || o.otherIngredients.length > 2000)) return 'invalid other ingredients'
  return null
}

export function recordProblem(r: unknown): string | null {
  if (typeof r !== 'object' || r === null) return 'missing supplement record'
  const o = r as Record<string, unknown>
  if (o.source !== 'label-scan' && o.source !== 'barcode' && o.source !== 'manual') return 'invalid source'
  if (o.productKey !== undefined && typeof o.productKey !== 'string') return 'invalid product'
  if (o.routineId !== undefined && typeof o.routineId !== 'string') return 'invalid routine'
  return factsProblem(o.facts)
}
