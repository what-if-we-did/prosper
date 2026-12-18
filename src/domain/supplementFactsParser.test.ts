import { describe, expect, it } from 'vitest'
import { parseSupplementFacts } from './supplementFactsParser'
import { supplementNutrients } from './supplement'

/**
 * SYNTHETIC fixtures written for software testing, modelled on the layouts in
 * FDA's Dietary Supplement Labeling Guide (ch. IV) and the 2019 unit guidance
 * examples. They are not real-label validation: owner-supplied label photos
 * (reference/Supplements/) are still needed for that.
 */
const MULTI = `Supplement Facts
Serving Size 2 Gummies
Servings Per Container 30
Amount Per Serving % Daily Value
Calories 15
Total Carbohydrate 4 g 1%*
Total Sugars 3 g †
Vitamin A (as retinyl palmitate) 300 mcg 33%
Vitamin C (as ascorbic acid) 30 mg 33%
Vitamin D3 (as cholecalciferol) 25 meg (1,000 IU) 125%
Vitamin B12 (as cyanocobalamin) 2.4 mcg 100%
Folate 680 mcg DFE (400 mcg folic acid) 170%
Zinc (as zinc citrate) 5 mg 45%
Chromium 35 mcg 100%
* Percent Daily Values are based on a 2,000 calorie diet.
† Daily Value not established.
Other ingredients: Glucose syrup, sugar, water,
pectin, citric acid.`

const SINGLE = `SUPPLEMENT FACTS
Serving Size: 1 Softgel
Servings Per Container: 90
Amount Per Serving %DV
Vitamin E (as dl-alpha tocopheryl acetate) 180 mg 1200%`

const BLEND = `Supplement Facts
Serving Size 1 Capsule
Magnesium (as magnesium oxide) 250 mg 60%
Proprietary Blend 500 mg †
Ashwagandha root, Rhodiola root
† Daily Value not established.`

describe('Supplement Facts reader (synthetic fixtures)', () => {
  it('reads serving, rows, forms, %DV, folic acid and other ingredients', () => {
    const p = parseSupplementFacts(MULTI)!
    expect(p.titled).toBe(true)
    expect(p.facts.servingSize).toEqual({ amount: 2, unit: 'gummy' })
    expect(p.facts.servingsPerContainer).toBe(30)
    const by = Object.fromEntries(p.facts.ingredients.map((i) => [i.name, i]))
    expect(by['Calories']).toMatchObject({ amount: 15, unit: 'kcal', nutrient: 'energy' })
    expect(by['Vitamin A']).toMatchObject({ amount: 300, unit: 'mcg', form: 'retinyl palmitate', dailyValuePercent: 33, nutrient: 'vitaminA' })
    expect(by['Vitamin D3']).toMatchObject({ amount: 25, unit: 'mcg', form: 'cholecalciferol', dailyValuePercent: 125, nutrient: 'vitaminD' })
    expect(by['Vitamin B12']).toMatchObject({ amount: 2.4, unit: 'mcg' })
    expect(by['Folate']).toMatchObject({ amount: 680, unit: 'mcg DFE', folicAcidMcg: 400, dailyValuePercent: 170 })
    expect(by['Zinc']).toMatchObject({ amount: 5, form: 'zinc citrate', nutrient: 'zinc' })
    expect(by['Chromium']).toMatchObject({ amount: 35, unit: 'mcg' })
    expect(by['Chromium'].nutrient).toBeUndefined()
    expect(p.facts.otherIngredients).toBe('Glucose syrup, sugar, water, pectin, citric acid.')
    // Footnotes are not rows.
    expect(p.facts.ingredients.some((i) => /percent|daily value/i.test(i.name))).toBe(false)
    // Per gummy: half of every counted amount; chromium kept but not counted.
    const n = supplementNutrients(p.facts, 1)
    expect(n.vitaminD).toMatchObject({ amount: 12.5 })
    expect(n.folate).toMatchObject({ amount: 340 })
  })

  it('reads a single-nutrient softgel; synthetic vitamin E mg is the label claim', () => {
    const p = parseSupplementFacts(SINGLE)!
    expect(p.facts.servingSize).toEqual({ amount: 1, unit: 'softgel' })
    expect(p.facts.ingredients[0]).toMatchObject({ name: 'Vitamin E', amount: 180, unit: 'mg', form: 'dl-alpha tocopheryl acetate', dailyValuePercent: 1200 })
  })

  it('keeps blends and unit-less lines out of counted rows', () => {
    const p = parseSupplementFacts(BLEND)!
    expect(p.facts.ingredients.map((i) => i.name)).toEqual(['Magnesium', 'Proprietary Blend'])
    expect(p.facts.ingredients[1].nutrient).toBeUndefined()
    expect(supplementNutrients(p.facts, 1)).toEqual({ magnesium: { status: 'verified', amount: 250 } })
  })

  it('returns null for text without a panel; falls back to a generic serving', () => {
    expect(parseSupplementFacts('Hello world\nnothing here')).toBeNull()
    const p = parseSupplementFacts('Iron 18 mg 100%')!
    expect(p.facts.servingSize).toEqual({ amount: 1, unit: 'serving' })
    expect(p.rowCount).toBe(1)
  })
})
