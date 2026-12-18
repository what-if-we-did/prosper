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

const num = (s: string): number | undefined => {
  const n = Number(s.replace(/½/, '.5'))
  return Number.isFinite(n) && n >= 0 ? n : undefined
}

function servingSize(text: string): SupplementFacts['servingSize'] | null {
  const m = /serving size[:\s]*([\d.½]+)\s*([a-z ]+)/i.exec(text)
  if (!m) return null
  const amount = num(m[1])
  const word = m[2].trim().toLowerCase()
  const unit = UNIT_WORDS.find(([re]) => re.test(word))?.[1]
  if (amount === undefined || amount <= 0 || !unit) return null
  return { amount, unit }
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
  if (calories) return { name: 'Calories', amount: Number(calories[2]), unit: 'kcal', nutrient: 'energy' }
  const m = AMOUNT.exec(line)
  if (!m || m.index === 0) return null
  let name = line.slice(0, m.index).trim()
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
  }
}

/** Read a Supplement Facts panel from OCR text. Returns null when no serving size or rows were found. */
export function parseSupplementFacts(text: string): ParsedSupplementFacts | null {
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean)
  const whole = lines.join('\n')
  const titled = /supplement\s+facts/i.test(whole)
  const size = servingSize(whole)
  const per = /servings? per container[:\s]*(?:about\s*)?(\d+(?:\.\d+)?)/i.exec(whole)
  const ingredients: SupplementIngredient[] = []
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
    if (r) ingredients.push(r)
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
  }
}
