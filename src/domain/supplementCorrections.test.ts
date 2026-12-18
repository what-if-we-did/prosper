/**
 * Assignment 11E regression tests (audit of 88fd2e3, SUP-01 … SUP-09). Each
 * case failed against the audited implementation. Label rows are synthetic:
 * software tests only, not real-label validation.
 */
import { describe, expect, it } from 'vitest'
import { buildSupplementEntry } from '../data/supplementRepository'
import { draftFromFacts, draftToInput } from '../features/supplements/draft'
import type { JournalEntry } from './journal'
import { buildManualEntry } from './manualEntry'
import { analyzePeriod, entryValue, isPartial, tally } from './nutritionAnalysis'
import { reportCsv } from './nutritionReport'
import type { Profile } from './profile'
import { summarize } from './summary'
import { countIngredient, factsProblem, matchNutrient, type SupplementFacts, type SupplementIngredient } from './supplement'
import { parseSupplementFacts, servingQuantity } from './supplementFactsParser'
import { amountAgainstLimit, scopedRow, upperLimitContext, upperLimitDays } from './supplementUL'

const ing = (i: Partial<SupplementIngredient> & { name: string }): SupplementIngredient => ({ nutrient: matchNutrient(i.name), ...i })
const facts = (...ingredients: SupplementIngredient[]): SupplementFacts => ({ servingSize: { amount: 1, unit: 'tablet' }, ingredients })
let n = 0
function supp(f: SupplementFacts, taken = 1, date = '2026-12-17', name = `Supp ${++n}`): JournalEntry {
  const at = `${date}T08:00:00.000Z`
  const e = buildSupplementEntry({ name, facts: f, taken, consumedAt: at, source: 'manual' })
  return { ...e, id: `s${++n}`, schemaVersion: 4, localDate: date, createdAt: at, updatedAt: at }
}
function food(nutrients: Record<string, string>, date = '2026-12-17'): JournalEntry {
  const e = buildManualEntry({ name: `Food ${++n}`, kind: 'food', quantity: 1, unit: 'serving', consumedAt: `${date}T12:00:00.000Z`, nutrients, fromLabel: false })
  return { ...e, id: `f${++n}`, schemaVersion: 4, localDate: date, createdAt: e.consumedAt, updatedAt: e.consumedAt }
}
const person = (ageYears?: number): Profile => ({ ageYears, sex: 'unspecified', athleteMode: false }) as Profile
const zinc = (mg: number) => facts(ing({ name: 'Zinc', amount: mg, unit: 'mg' }))

describe('SUP-01: under-19 UL context only with a supplement', () => {
  it('adolescent food-only: no comparison (adult still compared)', () => {
    const day = [food({ zinc: '40' })]
    expect(upperLimitContext('zinc', day, person(15))).toMatchObject({ status: 'no-supplement' })
    expect(upperLimitContext('zinc', day, person(10))).toMatchObject({ status: 'no-supplement' })
    expect(upperLimitContext('zinc', day, person(30))).toMatchObject({ status: 'compared', amount: 40, above: false })
    expect(upperLimitDays('zinc', day, person(15))).toBeNull()
  })
  it('adolescent supplement-only and combined: total UL includes that day’s food', () => {
    expect(upperLimitContext('zinc', [supp(zinc(30))], person(15))).toMatchObject({ status: 'compared', amount: 30, above: false, ul: { value: 34 } })
    expect(upperLimitContext('zinc', [food({ zinc: '10' }), supp(zinc(30))], person(15))).toMatchObject({ status: 'compared', amount: 40, above: true })
  })
  it('a supplement listing another nutrient does not open food-only comparisons', () => {
    expect(upperLimitContext('zinc', [food({ zinc: '50' }), supp(facts(ing({ name: 'Vitamin C', amount: 100, unit: 'mg' })))], person(15))).toMatchObject({ status: 'no-supplement' })
  })
  it('unknown age: withheld', () => {
    expect(upperLimitContext('zinc', [supp(zinc(30))], person(undefined))).toMatchObject({ status: 'withheld' })
  })
  it('reports follow the same rule', () => {
    const entries = [food({ zinc: '50' }, '2026-12-16'), supp(zinc(30), 1, '2026-12-17')]
    const csv = reportCsv(analyzePeriod('2026-12-16', '2026-12-17', entries), entries, person(15), { system: 'metric', includeProfile: false })
    const lines = csv.split('\r\n')
    const header = lines.find((l) => l.startsWith('Nutrient,Unit'))!.split(',')
    const row = lines.find((l) => l.startsWith('Zinc,'))!.split(',')
    expect(row[header.indexOf('Days compared with UL')]).toBe('1')
    expect(row[header.indexOf('Days above UL')]).toBe('0')
  })
})

describe('SUP-02: known and unknown parts of one supplement', () => {
  const mixed = facts(ing({ name: 'Zinc', amount: 15, unit: 'mg' }), ing({ name: 'Zinc', amount: 50, unit: 'mg', form: 'zinc citrate', basis: 'compound' }))
  it('keeps the counted amount but marks the value and totals as minimums', () => {
    const e = supp(mixed)
    expect(entryValue(e, 'zinc')).toMatchObject({ status: 'known', amount: 15, incomplete: true })
    const t = tally([e], 'zinc')
    expect(t).toMatchObject({ amount: 15, withData: 0, missing: 1, incomplete: 1 })
    expect(isPartial(t)).toBe(true)
    expect(summarize([e]).nutrients.zinc).toMatchObject({ knownAmount: 15, complete: false })
  })
  it('across entries: one partial supplement makes the day partial; complete ones stay complete', () => {
    const t = tally([supp(zinc(10)), food({ zinc: '5' }), supp(mixed)], 'zinc')
    expect(t).toMatchObject({ amount: 30, withData: 2, relevant: 3 })
    expect(isPartial(t)).toBe(true)
    expect(isPartial(tally([supp(zinc(10)), food({ zinc: '5' })], 'zinc'))).toBe(false)
  })
  it('a form outside the total (vitamin K2) is not an unknown contribution', () => {
    const e = supp(facts(ing({ name: 'Vitamin K', amount: 90, unit: 'mcg', form: 'phylloquinone' }), ing({ name: 'Vitamin K2', amount: 45, unit: 'mcg', form: 'menaquinone-7' })))
    expect(entryValue(e, 'vitaminK')).toEqual({ status: 'known', amount: 90, certainty: 'reported' })
  })
  it('UL comparisons treat it as a minimum', () => {
    expect(upperLimitContext('zinc', [supp(mixed)], person(30))).toMatchObject({ status: 'compared', amount: 15, atLeast: true, above: false })
  })
})

describe('SUP-03: folate UL validation', () => {
  const adult = person(30)
  const fol = (i: Partial<SupplementIngredient>) => upperLimitContext('folate', [supp(facts(ing({ name: 'Folate', ...i })))], adult)
  it('printed folic acid is compared', () => {
    expect(fol({ amount: 1700, unit: 'mcg DFE', folicAcidMcg: 1000 })).toMatchObject({ status: 'compared', amount: 1000, above: false, atLeast: false })
    expect(upperLimitContext('folate', [supp(facts(ing({ name: 'Folic Acid', amount: 1.2, unit: 'mg' })))], adult)).toMatchObject({ amount: 1200, above: true })
  })
  it('compound weights, missing amounts and "less than" rows are not compared', () => {
    expect(fol({ amount: 1700, unit: 'mcg DFE', folicAcidMcg: 1000, basis: 'compound' })).toMatchObject({ status: 'withheld' })
    expect(fol({ folicAcidMcg: 1000 })).toMatchObject({ status: 'withheld' })
    expect(fol({ amount: 1700, unit: 'mcg DFE', folicAcidMcg: 1000, qualifier: 'less-than' })).toMatchObject({ status: 'withheld' })
  })
  it('folic acid is never derived from DFE or from an ambiguous plain-mcg folate row', () => {
    expect(fol({ amount: 680, unit: 'mcg DFE', form: 'folic acid' })).toMatchObject({ status: 'withheld' })
    expect(fol({ amount: 400, unit: 'mcg', form: 'folic acid' })).toMatchObject({ status: 'withheld' })
    expect(countIngredient(ing({ name: 'Folate', amount: 400, unit: 'mcg', form: 'folic acid' }))).toMatchObject({ counted: false })
    expect(countIngredient(ing({ name: 'Folic acid', amount: 400, unit: 'mcg' }))).toMatchObject({ counted: true, amount: 680 })
  })
  it('mixed forms keep printed folic acid as a minimum; methylfolate alone is withheld', () => {
    expect(fol({ amount: 1360, unit: 'mcg DFE', form: 'folic acid and L-methylfolate', folicAcidMcg: 400 })).toMatchObject({ status: 'compared', amount: 400, atLeast: true })
    expect(scopedRow('folate', ing({ name: 'Folate', amount: 1360, unit: 'mcg DFE', form: 'L-5-MTHF' }))).toEqual({ unknown: expect.any(String) })
  })
})

describe('SUP-04 / SUP-09: serving sizes', () => {
  it('reads fractions and decimals; ambiguous quantities are not guessed', () => {
    const cases: Array<[string, number | undefined]> = [['1/2', 0.5], ['1/4', 0.25], ['½', 0.5], ['1½', 1.5], ['1 ½', 1.5], ['1 1/2', 1.5], ['0.5', 0.5], ['2', 2], ['11/2', undefined], ['1/0', undefined], ['0', undefined], ['1 3/2', undefined]]
    for (const [raw, want] of cases) expect(servingQuantity(raw), raw).toBe(want)
  })
  it('parses fractional serving lines', () => {
    for (const [line, amount] of [['Serving Size 1/2 teaspoon', 0.5], ['Serving Size 1/4 teaspoon', 0.25], ['Serving Size ½ teaspoon', 0.5], ['Serving Size 1½ teaspoons', 1.5], ['Serving Size 1 ½ teaspoons', 1.5], ['Serving Size 1 1/2 teaspoons', 1.5], ['Serving Size 0.5 teaspoon', 0.5]] as const) {
      const p = parseSupplementFacts(`Supplement Facts\n${line}\nVitamin C 100 mg 111%`)!
      expect(p.facts.servingSize, line).toEqual({ amount, unit: 'tsp' })
      expect(p.servingRead).toBe(true)
    }
  })
  it('an unread serving size is flagged and must be entered before saving', () => {
    const p = parseSupplementFacts('Supplement Facts\nServing Size 11/2 teaspoons\nVitamin C 100 mg 111%')!
    expect(p.servingRead).toBe(false)
    const d = draftFromFacts(p.facts, { name: 'C', source: 'label-scan', servingAmount: '', taken: '', servingUnread: true })
    expect(draftToInput(d)).toBeNull()
    expect(draftToInput({ ...d, servingAmount: '1.5', taken: '1.5' })).not.toBeNull()
  })
})

describe('SUP-05: "less than" amounts', () => {
  it('keeps the qualifier and never adds the bound', () => {
    const p = parseSupplementFacts('Supplement Facts\nServing Size 2 Gummies\nTotal Carbohydrate <1 g <1%\nSugars Less than 1 g\nVitamin D3 25 mcg 125%')!
    expect(p.facts.ingredients[0]).toMatchObject({ name: 'Total Carbohydrate', amount: 1, unit: 'g', qualifier: 'less-than' })
    expect(p.facts.ingredients[1]).toMatchObject({ name: 'Sugars', amount: 1, qualifier: 'less-than' })
    expect(p.facts.ingredients[2].qualifier).toBeUndefined()
    expect(countIngredient(p.facts.ingredients[0])).toMatchObject({ counted: false, reason: 'upper-bound' })
    const e = supp(p.facts, 2)
    expect(e.nutrients.carbohydrate).toBeUndefined()
    expect(entryValue(e, 'carbohydrate')).toEqual({ status: 'unknown' })
    expect(upperLimitContext('zinc', [supp(facts(ing({ name: 'Zinc', amount: 50, unit: 'mg', qualifier: 'less-than' })))], person(30))).toMatchObject({ status: 'withheld' })
  })
  it('backups accept the qualifier and reject anything else; older records without it stay valid', () => {
    expect(factsProblem(facts(ing({ name: 'Sugars', amount: 1, unit: 'g', qualifier: 'less-than' })))).toBeNull()
    expect(factsProblem(facts({ ...ing({ name: 'Sugars', amount: 1, unit: 'g' }), qualifier: 'about' } as unknown as SupplementIngredient))).toMatch(/qualifier/)
    expect(factsProblem(zinc(10))).toBeNull()
  })
})

describe('SUP-06: vitamin A matching', () => {
  it('declarations with a source are vitamin A; standalone compounds are not', () => {
    expect(matchNutrient('Vitamin A')).toBe('vitaminA')
    expect(matchNutrient('Vitamin A (as beta-carotene)')).toBe('vitaminA')
    expect(matchNutrient('Vitamin A (as retinyl palmitate and beta-carotene)')).toBe('vitaminA')
    expect(matchNutrient('Vitamin A as retinyl acetate')).toBe('vitaminA')
    expect(matchNutrient('Beta-carotene')).toBeUndefined()
    expect(matchNutrient('Mixed carotenoids')).toBeUndefined()
    expect(matchNutrient('Vitamin A palmitate')).toBeUndefined()
    expect(matchNutrient('Retinyl acetate')).toBeUndefined()
    expect(matchNutrient('Magnesium (as magnesium citrate)')).toBe('magnesium')
    expect(matchNutrient('Magnesium citrate')).toBeUndefined()
  })
  it('a carotenoid-source declaration counts as RAE in totals but adds nothing to preformed vitamin A', () => {
    const row = ing({ name: 'Vitamin A (as beta-carotene)', amount: 900, unit: 'mcg' })
    expect(countIngredient(row)).toMatchObject({ counted: true, amount: 900 })
    expect(countIngredient({ ...row, amount: 5000, unit: 'IU' })).toMatchObject({ counted: false })
    expect(upperLimitContext('vitaminA', [supp(facts(row))], person(30))).toMatchObject({ status: 'compared', amount: 0, atLeast: false })
  })
})

describe('SUP-08: displayed amounts never contradict the comparison', () => {
  it('shows enough precision at the boundary', () => {
    expect(amountAgainstLimit(350.004, 350)).toBe('350.004')
    expect(amountAgainstLimit(350, 350)).toBe('350')
    expect(amountAgainstLimit(349.996, 350)).toBe('350')
    expect(amountAgainstLimit(40.04, 40)).toBe('40.04')
    expect(amountAgainstLimit(2.5, 2)).toBe('2.5')
    const c = upperLimitContext('magnesium', [supp(facts(ing({ name: 'Magnesium', amount: 350.004, unit: 'mg' })))], person(30))
    expect(c).toMatchObject({ status: 'compared', above: true })
    if (c.status === 'compared') expect(Number(amountAgainstLimit(c.amount, c.ul.value))).toBeGreaterThan(350)
    expect(upperLimitContext('magnesium', [supp(facts(ing({ name: 'Magnesium', amount: 350, unit: 'mg' })))], person(30))).toMatchObject({ above: false })
  })
})

describe('related checks', () => {
  it('CSV quotes supplement names with commas and quotes', () => {
    const e = supp(zinc(10), 1, '2026-12-17', 'Zinc, chelated "max"')
    const csv = reportCsv(analyzePeriod('2026-12-17', '2026-12-17', [e]), [e], null, { system: 'metric', includeProfile: false })
    expect(csv).toContain('"Zinc, chelated ""max"""')
  })
  it('serving multiplication: amount taken ÷ printed serving, fractional servings included', () => {
    const f: SupplementFacts = { servingSize: { amount: 0.5, unit: 'tsp' }, ingredients: [ing({ name: 'Magnesium', amount: 100, unit: 'mg' })] }
    expect(supp(f, 1.5).nutrients.magnesium).toMatchObject({ amount: 300 })
  })
})
