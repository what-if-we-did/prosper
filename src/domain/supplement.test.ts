import { describe, expect, it } from 'vitest'
import type { JournalEntry } from './journal'
import { buildManualEntry } from './manualEntry'
import { analyzeDay, analyzePeriod, macroShare, tally } from './nutritionAnalysis'
import { summarize } from './summary'
import { countIngredient, factsProblem, formatSupplementAmount, matchNutrient, supplementNutrients, type SupplementFacts, type SupplementIngredient } from './supplement'
import { buildSupplementEntry } from '../data/supplementRepository'

const ing = (i: Partial<SupplementIngredient> & { name: string }): SupplementIngredient => ({ nutrient: matchNutrient(i.name), ...i })
const counted = (i: SupplementIngredient) => {
  const c = countIngredient(i)
  return c.counted ? Math.round(c.amount * 1e4) / 1e4 : c.reason
}

/**
 * Expected values from FDA, "Converting Units of Measure for Folate, Niacin, and
 * Vitamins A, D, and E on the Nutrition and Supplement Facts Labels: Guidance for
 * Industry" (August 2019; fda.gov/media/129863), dietary-supplement examples 4, 13,
 * 17 and 19 and Tables 3, 4 and 6 — written from the document, not the code.
 */
describe('supplement label amounts (FDA 2019 conversion guidance examples)', () => {
  it('reads current-format labels as printed', () => {
    expect(counted(ing({ name: 'Folate', amount: 680, unit: 'mcg DFE', folicAcidMcg: 400 }))).toBe(680) // Example 4 label
    expect(counted(ing({ name: 'Folate', amount: 680, unit: 'mcg', folicAcidMcg: 400 }))).toBe(680)
    expect(counted(ing({ name: 'Vitamin A', amount: 1050, unit: 'mcg' }))).toBe(1050) // Example 13 label
    expect(counted(ing({ name: 'Vitamin E', amount: 10, unit: 'mg' }))).toBe(10) // Example 17 label (mg α-tocopherol)
    expect(counted(ing({ name: 'Niacin', amount: 14, unit: 'mg' }))).toBe(14) // Example 9
    expect(counted(ing({ name: 'Vitamin D3', amount: 25, unit: 'mcg', form: 'cholecalciferol' }))).toBe(25)
  })

  it('converts older units only with a factor for the stated form', () => {
    expect(counted(ing({ name: 'Folic acid', amount: 400, unit: 'mcg' }))).toBe(680) // 400 × 1.7
    expect(counted(ing({ name: 'Vitamin D', amount: 1000, unit: 'IU' }))).toBe(25) // × 0.025
    expect(counted(ing({ name: 'Vitamin E', amount: 35, unit: 'IU', form: 'dl-alpha tocopheryl acetate' }))).toBe(15.75) // Example 19
    expect(counted(ing({ name: 'Vitamin E', amount: 30, unit: 'IU', form: 'd-alpha tocopherol' }))).toBe(20.1) // × 0.67
    expect(counted(ing({ name: 'Vitamin A', amount: 500, unit: 'IU', form: 'retinyl palmitate' }))).toBe(150) // × 0.30
  })

  it('never guesses: unknown or mixed forms and compound weights are not counted', () => {
    expect(counted(ing({ name: 'Vitamin E', amount: 30, unit: 'IU' }))).toBe('form-not-stated')
    expect(counted(ing({ name: 'Vitamin A', amount: 5000, unit: 'IU', form: 'retinyl acetate and beta-carotene' }))).toBe('unit')
    expect(counted(ing({ name: 'Vitamin A', amount: 3500, unit: 'IU', form: 'beta-carotene' }))).toBe('unit')
    expect(counted(ing({ name: 'Vitamin K', amount: 90, unit: 'mcg', form: 'menaquinone-7' }))).toBe('other-form')
    expect(counted(ing({ name: 'Vitamin K', amount: 90, unit: 'mcg' }))).toBe('form-not-stated')
    expect(counted(ing({ name: 'Vitamin K', amount: 90, unit: 'mcg', form: 'phytonadione' }))).toBe(90)
    expect(counted(ing({ name: 'Folate', amount: 400, unit: 'mcg' }))).toBe('form-not-stated')
    expect(counted(ing({ name: 'Magnesium', amount: 500, unit: 'mg', basis: 'compound', form: 'magnesium citrate' }))).toBe('compound')
    expect(counted(ing({ name: 'Calcium', amount: 200, unit: 'IU' }))).toBe('unit')
    expect(counted(ing({ name: 'Proprietary blend', amount: 500, unit: 'mg' }))).toBe('not-tracked')
    expect(counted(ing({ name: 'Zinc' }))).toBe('no-amount')
    expect(counted(ing({ name: 'Zinc', amount: 11, unit: 'mcg DFE' }))).toBe('unit')
  })

  it('keeps minerals as the declared element and rescales metric units exactly', () => {
    expect(counted(ing({ name: 'Magnesium', amount: 250, unit: 'mg', form: 'magnesium oxide' }))).toBe(250)
    expect(counted(ing({ name: 'Selenium', amount: 0.055, unit: 'mg' }))).toBe(55) // catalogue µg
    expect(counted(ing({ name: 'Copper', amount: 900, unit: 'mcg' }))).toBe(0.9) // catalogue mg
  })

  it('matches nutrient rows by name only, not source compounds', () => {
    expect(matchNutrient('Vitamin D3')).toBe('vitaminD')
    expect(matchNutrient('Magnesium (as magnesium oxide)')).toBe('magnesium')
    expect(matchNutrient('Magnesium citrate')).toBeUndefined()
    expect(matchNutrient('Beta-carotene')).toBeUndefined()
    expect(matchNutrient('Chromium')).toBeUndefined()
    expect(matchNutrient('Calories')).toBe('energy')
  })
})

const multi: SupplementFacts = {
  servingSize: { amount: 2, unit: 'gummy' },
  ingredients: [
    ing({ name: 'Calories', amount: 15, unit: 'kcal' }),
    ing({ name: 'Total Sugars', amount: 3, unit: 'g' }),
    ing({ name: 'Vitamin D3', amount: 25, unit: 'mcg' }),
    ing({ name: 'Vitamin K', amount: 40, unit: 'mcg' }), // form not stated
    ing({ name: 'Iron', amount: 8, unit: 'mg' }),
    ing({ name: 'Chromium', amount: 35, unit: 'mcg' }),
  ],
}

function supp(facts: SupplementFacts, taken: number, at = '2026-12-17T08:00:00.000Z'): JournalEntry {
  const n = buildSupplementEntry({ name: 'Multi gummies', facts, taken, consumedAt: at, source: 'manual' })
  return { ...n, id: `s-${taken}-${at}`, schemaVersion: 4, localDate: '2026-12-17', createdAt: at, updatedAt: at }
}
function food(nutrients: Record<string, string>, name = 'Spinach'): JournalEntry {
  const n = buildManualEntry({ name, kind: 'food', quantity: 1, unit: 'serving', consumedAt: '2026-12-17T12:00:00.000Z', nutrients, fromLabel: false })
  return { ...n, id: name, schemaVersion: 4, localDate: '2026-12-17', createdAt: n.consumedAt, updatedAt: n.consumedAt }
}

describe('combined food and supplement totals', () => {
  it('scales by the amount taken relative to the printed serving', () => {
    const n = supplementNutrients(multi, 1)
    expect(n.vitaminD).toMatchObject({ status: 'verified', amount: 12.5 })
    expect(n.iron).toMatchObject({ amount: 4 })
    expect(n.vitaminK).toBeUndefined()
    expect(supplementNutrients(multi, 4).iron).toMatchObject({ amount: 16 })
    expect(formatSupplementAmount(1, 'gummy')).toBe('1 gummy')
    expect(formatSupplementAmount(2, 'gummy')).toBe('2 gummies')
  })

  it('adds supplements to totals once, split by source, without zero-filling', () => {
    const entries = [food({ iron: '3', energy: '20', protein: '2', carbohydrate: '3', fat: '0.3' }), supp(multi, 2)]
    const iron = tally(entries, 'iron')
    expect(iron).toMatchObject({ amount: 11, food: 3, supplement: 8, relevant: 2, withData: 2, missing: 0 })
    // Vitamin D: only the supplement lists it; the food has no value → missing, not zero.
    expect(tally(entries, 'vitaminD')).toMatchObject({ amount: 25, food: 0, supplement: 25, missing: 1 })
    // Vitamin K: listed without a form → unknown for the supplement entry, never counted.
    expect(tally(entries, 'vitaminK')).toMatchObject({ amount: null, missing: 2 })
    // Protein: not on the supplement label → not counted as missing for it.
    expect(tally(entries, 'protein')).toMatchObject({ amount: 2, relevant: 1, missing: 0 })
    const s = summarize(entries)
    expect(s.nutrients.iron).toMatchObject({ knownAmount: 11, complete: true })
    expect(s.nutrients.protein).toMatchObject({ knownAmount: 2, complete: true })
    expect(s.nutrients.energy).toMatchObject({ knownAmount: 35, complete: true })
    // Energy split describes food only.
    expect(macroShare(entries)?.of).toBe(1)
    const p = analyzePeriod('2026-12-17', '2026-12-17', entries)
    expect(p.stats.iron).toMatchObject({ total: 11, food: 3, supplement: 8, supplementDays: 1 })
    expect(analyzeDay('2026-12-17', entries).tallies.vitaminD.supplement).toBe(25)
  })

  it('marks a form Prosper does not total as "other form"', () => {
    const k2: SupplementFacts = { servingSize: { amount: 1, unit: 'softgel' }, ingredients: [ing({ name: 'Vitamin K2', amount: 100, unit: 'mcg', form: 'MK-7' })] }
    expect(tally([supp(k2, 1)], 'vitaminK')).toMatchObject({ amount: null, otherForm: 1, missing: 0 })
  })

  it('validates label data', () => {
    expect(factsProblem(multi)).toBeNull()
    expect(factsProblem({ servingSize: { amount: 0, unit: 'gummy' }, ingredients: [] })).toMatch(/serving/)
    expect(factsProblem({ servingSize: { amount: 1, unit: 'cup' }, ingredients: [] })).toMatch(/serving/)
    expect(factsProblem({ servingSize: { amount: 1, unit: 'tablet' }, ingredients: [{ name: 'Iron', amount: -1, unit: 'mg' }] })).toMatch(/amount/)
    expect(factsProblem({ servingSize: { amount: 1, unit: 'tablet' }, ingredients: [{ name: 'Iron', amount: 1 }] })).toMatch(/unit/)
    expect(factsProblem({ servingSize: { amount: 1, unit: 'tablet' }, ingredients: [{ name: 'Iron', amount: 1, unit: 'mg', nutrient: 'kryptonite' }] })).toMatch(/nutrient/)
  })
})
