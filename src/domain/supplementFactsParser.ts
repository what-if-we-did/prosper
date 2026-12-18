/**
 * Supplement Facts reader (Assignment 11B). Turns on-device OCR text into
 * label rows for the person to confirm. Nothing here is trusted on its own:
 * every row is shown in the form before anything is saved.
 *
 * Layout per 21 CFR 101.36 (FDA Dietary Supplement Labeling Guide, ch. IV):
 * "Serving Size", "Servings Per Container", then rows of name, amount per
 * serving and %DV; source forms in parentheses ("as …"); folate as
 * "mcg DFE (… mcg folic acid)" since 2016; footnotes marked * or †;
 * "Other ingredients" after the panel. Amounts without a unit, and IU
 * parentheticals after a metric amount, are not read.
 */
import { matchNutrient, type LabelUnit, type SupplementFacts, type SupplementIngredient, type SupplementUnit } from './supplement'

export interface ParsedSupplementFacts {
  facts: SupplementFacts
  /** Rows read with an amount. */
  rowCount: number
  /** True when the "Supplement Facts" title was seen (vs. a Nutrition Facts panel). */
  titled: boolean
  /**
   * False when no serving size could be read: `facts.servingSize` is then only a
   * placeholder (1 serving) and must be entered from the label before saving.
   */
  servingRead: boolean
  /** For each ingredient, the index of the text line (split on newlines) it was read from. */
  rowLines: number[]
}

const UNIT_WORDS: Array<[RegExp, SupplementUnit]> = [
  [/^gumm(y|ies)/, 'gummy'],
  [/^(tablet|caplet)s?/, 'tablet'],
  [/^(vegetarian |veggie |vegan )?capsules?|^vcaps?|^caps?\b/, 'capsule'],
  [/^soft ?gels?/, 'softgel'],
  [/^chewables?/, 'chewable'],
  [/^lozenges?/, 'lozenge'],
  [/^(packets?|sachets?|stick ?packs?)/, 'packet'],
  [/^scoops?/, 'scoop'],
  [/^drops?/, 'drop'],
  [/^(tsp|teaspoons?)\b/, 'tsp'],
  [/^(tbsp|tablespoons?)\b/, 'tbsp'],
  [/^(ml|milliliters?|millilitres?)\b/, 'ml'],
  [/^(g|grams?)\b/, 'g'],
]

/** A printed serving unit word ("Tablet(s)", "Vegetable Capsules", "Gummies") as a supplement unit, or undefined. */
export function servingUnitFromWord(raw: string): SupplementUnit | undefined {
  const word = raw.toLowerCase().replace(/\((s|es|ies)\)/g, '').replace(/\s+/g, ' ').trim()
  const last = word.split(' ').at(-1) ?? ''
  return UNIT_WORDS.find(([re]) => re.test(word))?.[1] ?? UNIT_WORDS.find(([re]) => re.test(last))?.[1]
}

/** Common OCR confusions in amounts and units. */
function clean(line: string): string {
  return line
    .replace(/[|]/g, ' ')
    .replace(/\b(meg|mcq|mcgs|ug|µg|μg)\b/gi, 'mcg')
    .replace(/(\d),(\d{3})\b/g, '$1$2')
    .replace(/(\d)\s*,\s*(\d{1,2})\b/g, '$1.$2')
    .replace(/\s+/g, ' ')
    .trim()
}

const FRACTIONS: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8 }
const QTY = String.raw`\d+\s+\d+\/\d+|\d+\/\d+|\d*\s?[½¼¾⅓⅔⅛]|\d+(?:\.\d+)?`

/**
 * A printed serving quantity: "2", "0.5", "1/2", "½", "1½", "1 ½", "1 1/2".
 * Anything ambiguous is undefined, never guessed: a zero denominator, or a
 * fraction whose numerator isn't smaller than its denominator ("11/2" could
 * be 1 1/2 with the space lost, or 5.5).
 */
export function servingQuantity(raw: string): number | undefined {
  const t = raw.trim()
  let m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(t)
  if (m) {
    const [w, n, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    return d > 0 && n > 0 && n < d ? w + n / d : undefined
  }
  m = /^(\d+)\/(\d+)$/.exec(t)
  if (m) {
    const [n, d] = [Number(m[1]), Number(m[2])]
    return d > 0 && n > 0 && n < d ? n / d : undefined
  }
  m = /^(\d*)\s?([½¼¾⅓⅔⅛])$/.exec(t)
  if (m) return (m[1] ? Number(m[1]) : 0) + FRACTIONS[m[2]]
  if (/^\d+(?:\.\d+)?$/.test(t)) {
    const n = Number(t)
    return Number.isFinite(n) && n > 0 ? n : undefined
  }
  return undefined
}

function servingSize(text: string): SupplementFacts['servingSize'] | null {
  const m = new RegExp(String.raw`serving size[:\s]*(${QTY})\s*([a-z][a-z ]*)`, 'i').exec(text)
  if (!m) return null
  const amount = servingQuantity(m[1])
  const word = m[2].trim().toLowerCase()
  const unit = UNIT_WORDS.find(([re]) => re.test(word))?.[1]
  if (amount === undefined || amount <= 0 || !unit) return null
  // Rounded to 4 places so thirds stay finite and comparable.
  return { amount: Math.round(amount * 1e4) / 1e4, unit }
}

const AMOUNT = /(?<![\w.])(\d+(?:\.\d+)?)\s*(mcg\s*DFE|mcg\s*RAE|mg\s*NE|mcg|mg|g|IU|kcal)\b/i

function unitOf(raw: string): LabelUnit {
  const u = raw.replace(/\s+/g, ' ').toLowerCase()
  if (u === 'mcg dfe') return 'mcg DFE'
  if (u === 'mcg rae') return 'mcg RAE'
  if (u === 'mg ne') return 'mg NE'
  if (u === 'iu') return 'IU'
  return u as LabelUnit
}

const SKIP = /^(supplement facts|nutrition facts|amount per|serving size|servings? per|%\s*daily|% dv|daily value|\*|†|‡|percent daily|calories per gram)/i

function row(line: string): SupplementIngredient | null {
  const calories = /^(calories|energy)\b\s*(\d+(?:\.\d+)?)/i.exec(line)
  if (calories && !/^(calories|energy)\b\s*(<|less than)/i.test(line)) return { name: 'Calories', amount: Number(calories[2]), unit: 'kcal', nutrient: 'energy' }
  const m = AMOUNT.exec(line)
  if (!m || m.index === 0) return null
  let name = line.slice(0, m.index).trim()
  // "<1 g", "Less than 1 g": an upper bound, kept with its qualifier (never an exact amount).
  const bound = /(?:<|less than)\s*$/i.exec(name)
  if (bound) name = name.slice(0, bound.index).trim()
  let form: string | undefined
  const asForm = /\((?:as|from)\s+([^)]+)\)?/i.exec(name)
  if (asForm) {
    form = asForm[1].trim().replace(/[).,;]+$/, '')
    name = name.slice(0, asForm.index).trim()
  }
  name = name.replace(/[.,:;•·-]+$/, '').replace(/^[•·*\-\s]+/, '').trim()
  if (!/[a-z]{2}/i.test(name) || name.length > 80) return null
  const rest = line.slice(m.index + m[0].length)
  const fa = /\(\s*(\d+(?:\.\d+)?)\s*mcg\s+folic acid\s*\)/i.exec(rest)
  const dv = /(\d+(?:\.\d+)?)\s*%/.exec(rest)
  const amount = Number(m[1])
  const unit = unitOf(m[2])
  const nutrient = matchNutrient(name)
  return {
    name,
    amount,
    unit,
    ...(form ? { form } : {}),
    ...(dv ? { dailyValuePercent: Number(dv[1]) } : {}),
    ...(nutrient ? { nutrient } : {}),
    ...(fa && nutrient === 'folate' ? { folicAcidMcg: Number(fa[1]) } : {}),
    ...(bound ? { qualifier: 'less-than' as const } : {}),
  }
}

/** Read a Supplement Facts panel from OCR text. Returns null when no serving size or rows were found. */
export function parseSupplementFacts(text: string): ParsedSupplementFacts | null {
  const numbered = text
    .split(/\r?\n/)
    .map((raw, at) => ({ line: clean(raw), at }))
    .filter((l) => l.line)
  const lines = numbered.map((l) => l.line)
  const whole = lines.join('\n')
  const titled = /supplement\s+facts/i.test(whole)
  const size = servingSize(whole)
  const per = /servings? per container[:\s]*(?:about\s*)?(\d+(?:\.\d+)?)/i.exec(whole)
  const ingredients: SupplementIngredient[] = []
  const rowLines: number[] = []
  let other: string | undefined
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const oth = /^other ingredients?\s*[:.]?\s*(.*)$/i.exec(line)
    if (oth) {
      other = [oth[1], ...lines.slice(i + 1)].join(' ').replace(/\s+/g, ' ').trim().slice(0, 2000)
      break
    }
    if (SKIP.test(line)) continue
    const r = row(line)
    if (r) {
      ingredients.push(r)
      rowLines.push(numbered[i].at)
    }
  }
  if (!size && !ingredients.length) return null
  return {
    facts: {
      servingSize: size ?? { amount: 1, unit: 'serving' },
      ...(per ? { servingsPerContainer: Number(per[1]) } : {}),
      ingredients,
      ...(other ? { otherIngredients: other } : {}),
    },
    rowCount: ingredients.length,
    titled,
    servingRead: size !== null,
    rowLines,
  }
}
