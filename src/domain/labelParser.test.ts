import { describe, expect, it } from 'vitest'
import { labelToReference, parseNutritionLabel } from './labelParser'

// 2016+ format, as Tesseract typically returns it (with a few OCR slips).
const MODERN = `Nutrition Facts
8 servings per container
Serving size 2/3 cup (55g)
Amount per serving
Calories
230
% Daily Value*
Total Fat 8g 10%
Saturated Fat lg 5%
Trans Fat Og
Cholesterol Omg 0%
Sodium 160mg 7%
Total Carbohydrate 37g 13%
Dietary Fiber 4g 14%
Total Sugars 12g
Includes 10g Added Sugars 20%
Protein 3g
Vitamin D 2meg 10%
Calcium 260mg 20%
Iron 8mg 45%
Potassium 240mg 6%`

// Pre-2016 format: %DV-only vitamins, "Calories from Fat", "about" servings, "<1g".
const CLASSIC = `Nutrition Facts
Serving Size 1 cup (228g)
Servings Per Container about 2
Calories 250 Calories from Fat 110
Total Fat 12g 18%
Sat. Fat 3g 15%
Trans Fat 1.5g
Cholesterol 30mg 10%
Sodium 470mg 20%
Total Carbohydrate 31g 10%
Dietary Fiber 0g 0%
Sugars 5g
Protein 5g
Vitamin A 4% • Vitamin C 2%
Calcium 20% • Iron 4%`

// A drink measured in ml, with a "less than" value.
const DRINK = `Nutrition Facts
Serving Size 1 can (355 mL)
Calories 140
Total Fat 0g
Sodium 45mg
Total Carbohydrate 39g
Total Sugars 39g
Includes 39g Added Sugars
Protein <1g`

describe('parseNutritionLabel', () => {
  it('reads a 2016+ label, fixing OCR digit slips and converting mcg', () => {
    const p = parseNutritionLabel(MODERN)
    expect(p.servingText).toBe('2/3 cup')
    expect(p.servingGrams).toBe(55)
    expect(p.servingsPerContainer).toBe(8)
    expect(p.perServing).toEqual({
      energy: 230,
      addedSugars: 10,
      saturatedFat: 1,
      transFat: 0,
      fat: 8,
      cholesterol: 0,
      sodium: 160,
      fiber: 4,
      carbohydrate: 37,
      sugars: 12,
      protein: 3,
      vitaminD: 2,
      calcium: 260,
      iron: 8,
      potassium: 240,
    })
  })

  it('reads a classic label and leaves %DV-only nutrients unknown', () => {
    const p = parseNutritionLabel(CLASSIC)
    expect(p.servingGrams).toBe(228)
    expect(p.servingsPerContainer).toBe(2)
    expect(p.perServing.energy).toBe(250)
    expect(p.perServing.fat).toBe(12)
    expect(p.perServing.saturatedFat).toBe(3)
    expect(p.perServing.transFat).toBe(1.5)
    expect(p.perServing.fiber).toBe(0)
    expect(p.perServing.sugars).toBe(5)
    for (const k of ['vitaminA', 'vitaminC', 'calcium', 'iron', 'addedSugars'] as const) expect(p.perServing[k]).toBeUndefined()
  })

  it('normalises per 100 ml and marks "less than" values as estimates', () => {
    const p = parseNutritionLabel(DRINK)
    expect(p.servingMl).toBe(355)
    const { reference } = labelToReference(p, 'x')!
    expect(reference.basis).toBe('per-100ml')
    expect(reference.nutrients.energy).toMatchObject({ status: 'verified', amount: 39.4 })
    expect(reference.nutrients.sodium).toMatchObject({ status: 'verified', amount: 12.7 })
    expect(reference.nutrients.protein).toMatchObject({ status: 'estimated' })
    expect(reference.nutrients.fiber).toBeUndefined()
  })

  it('normalises per 100 g and keeps the label serving as a portion', () => {
    const { reference, warning } = labelToReference(parseNutritionLabel(MODERN), 'x')!
    expect(warning).toBeUndefined()
    expect(reference.nutrients.energy).toMatchObject({ status: 'verified', amount: 418 })
    expect(reference.nutrients.vitaminD).toMatchObject({ status: 'verified', amount: 3.64 })
    expect(reference.servings).toEqual([{ label: '2/3 cup', grams: 55, kind: 'label' }])
  })

  it('falls back to per-serving when no weight is printed', () => {
    const { reference } = labelToReference(parseNutritionLabel('Serving size 1 bar\nCalories 190\nProtein 10g'), 'x')!
    expect(reference.basis).toBe('per-serving')
    expect(reference.nutrients.energy).toMatchObject({ amount: 190 })
  })

  it('returns null when nothing was read', () => {
    expect(labelToReference(parseNutritionLabel('INGREDIENTS: oats, sugar'), 'x')).toBeNull()
  })
})
