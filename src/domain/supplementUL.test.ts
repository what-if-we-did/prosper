import { describe, expect, it } from 'vitest'
import { buildSupplementEntry } from '../data/supplementRepository'
import type { JournalEntry } from './journal'
import { buildManualEntry } from './manualEntry'
import type { Profile } from './profile'
import { matchNutrient, type SupplementFacts, type SupplementIngredient } from './supplement'
import { upperLimitContext, upperLimitDays } from './supplementUL'

// Synthetic label rows (software tests only; not real-label validation).
const ing = (i: Partial<SupplementIngredient> & { name: string }): SupplementIngredient => ({ nutrient: matchNutrient(i.name), ...i })
const facts = (...ingredients: SupplementIngredient[]): SupplementFacts => ({ servingSize: { amount: 1, unit: 'tablet' }, ingredients })
let n = 0
function supp(f: SupplementFacts, taken = 1, date = '2026-12-17'): JournalEntry {
  const at = `${date}T08:00:00.000Z`
  const e = buildSupplementEntry({ name: `Supp ${++n}`, facts: f, taken, consumedAt: at, source: 'manual' })
  return { ...e, id: `s${n}`, schemaVersion: 4, localDate: date, createdAt: at, updatedAt: at }
}
function food(nutrients: Record<string, string>, date = '2026-12-17'): JournalEntry {
  const e = buildManualEntry({ name: `Food ${++n}`, kind: 'food', quantity: 1, unit: 'serving', consumedAt: `${date}T12:00:00.000Z`, nutrients, fromLabel: false })
  return { ...e, id: `f${n}`, schemaVersion: 4, localDate: date, createdAt: e.consumedAt, updatedAt: e.consumedAt }
}
const person = (ageYears?: number, sex: Profile['sex'] = 'unspecified'): Profile => ({ ageYears, sex, athleteMode: false }) as Profile

describe('UL context by age group (owner decision 11-1: ages 9–18 included, provisional)', () => {
  const day = [supp(facts(ing({ name: 'Zinc', amount: 30, unit: 'mg' })))]
  it('no age or under 9: withheld, never assumed adult', () => {
    expect(upperLimitContext('zinc', day, person(undefined))).toMatchObject({ status: 'withheld' })
    expect(upperLimitContext('zinc', day, null)).toMatchObject({ status: 'withheld' })
    expect(upperLimitContext('zinc', day, person(8))).toMatchObject({ status: 'withheld' })
  })
  it('uses the band from age alone (NASEM UL table: zinc 23 / 34 / 40 mg)', () => {
    expect(upperLimitContext('zinc', day, person(9))).toMatchObject({ status: 'compared', amount: 30, above: true, ul: { value: 23, band: '9-13' } })
    expect(upperLimitContext('zinc', day, person(13))).toMatchObject({ ul: { value: 23 }, above: true })
    expect(upperLimitContext('zinc', day, person(14))).toMatchObject({ ul: { value: 34, band: '14-18' }, above: false })
    expect(upperLimitContext('zinc', day, person(18))).toMatchObject({ ul: { value: 34 }, above: false })
    expect(upperLimitContext('zinc', day, person(19))).toMatchObject({ ul: { value: 40, band: '19-30' }, above: false })
  })
  it('does not need sex (ULs are the same for females and males)', () => {
    expect(upperLimitContext('iron', [supp(facts(ing({ name: 'Iron', amount: 65, unit: 'mg', form: 'ferrous sulfate' })))], person(30))).toMatchObject({ status: 'compared', above: true, ul: { value: 45 } })
  })
})

describe('UL scope', () => {
  const adult = person(35)
  it('total ULs add food and supplements, without double counting', () => {
    const c = upperLimitContext('vitaminD', [food({ vitaminD: '20' }), supp(facts(ing({ name: 'Vitamin D3', amount: 100, unit: 'mcg' })))], adult)
    expect(c).toMatchObject({ status: 'compared', scope: 'total', amount: 120, above: true, atLeast: false })
  })
  it('a total amount with missing values is a minimum; "above" only when the minimum exceeds the UL', () => {
    const c = upperLimitContext('vitaminD', [food({}), supp(facts(ing({ name: 'Vitamin D3', amount: 50, unit: 'mcg' })))], adult)
    expect(c).toMatchObject({ status: 'compared', amount: 50, atLeast: true, above: false })
  })
  it('magnesium: supplements only, food never included', () => {
    const c = upperLimitContext('magnesium', [food({ magnesium: '300' }), supp(facts(ing({ name: 'Magnesium', amount: 400, unit: 'mg', form: 'magnesium citrate' })))], adult)
    expect(c).toMatchObject({ status: 'compared', scope: 'supplement', amount: 400, above: true, atLeast: false, ul: { value: 350 } })
    expect(upperLimitContext('magnesium', [food({ magnesium: '500' })], adult)).toMatchObject({ status: 'no-supplement' })
  })
  it('magnesium compound weight is not read as elemental magnesium', () => {
    const c = upperLimitContext('magnesium', [supp(facts(ing({ name: 'Magnesium', amount: 500, unit: 'mg', basis: 'compound' })))], adult)
    expect(c).toMatchObject({ status: 'withheld' })
  })
  it('vitamin A: preformed only; carotenoids add nothing; mixed or unstated forms make it a minimum', () => {
    expect(upperLimitContext('vitaminA', [supp(facts(ing({ name: 'Vitamin A', amount: 3300, unit: 'mcg', form: 'retinyl palmitate' })))], adult)).toMatchObject({ status: 'compared', amount: 3300, above: true })
    expect(upperLimitContext('vitaminA', [supp(facts(ing({ name: 'Vitamin A', amount: 5000, unit: 'mcg', form: 'beta-carotene' })))], adult)).toMatchObject({ status: 'compared', amount: 0, above: false, atLeast: false })
    expect(upperLimitContext('vitaminA', [supp(facts(ing({ name: 'Vitamin A', amount: 900, unit: 'mcg' })))], adult)).toMatchObject({ status: 'withheld' })
    const mixed = upperLimitContext('vitaminA', [supp(facts(ing({ name: 'Vitamin A', amount: 900, unit: 'mcg', form: 'retinyl acetate' }), ing({ name: 'Vitamin A', amount: 600, unit: 'mcg', form: 'retinyl palmitate and beta-carotene' })))], adult)
    expect(mixed).toMatchObject({ status: 'compared', amount: 900, atLeast: true })
  })
  it('vitamin A, E, niacin, folate: food with the nutrient makes the supplement amount a minimum (fortificants not separable)', () => {
    const c = upperLimitContext('niacin', [food({ niacin: '10' }), supp(facts(ing({ name: 'Niacin', amount: 50, unit: 'mg', form: 'nicotinic acid' })))], adult)
    expect(c).toMatchObject({ status: 'compared', amount: 50, atLeast: true, above: true, ul: { value: 35 } })
  })
  it('vitamin E: natural forms compared (IU × 0.67); synthetic and unstated forms not compared', () => {
    expect(upperLimitContext('vitaminE', [supp(facts(ing({ name: 'Vitamin E', amount: 1000, unit: 'IU', form: 'd-alpha tocopherol' })))], adult)).toMatchObject({ status: 'compared', amount: 670, above: false, converted: true })
    expect(upperLimitContext('vitaminE', [supp(facts(ing({ name: 'Vitamin E', amount: 1000, unit: 'mg', form: 'dl-alpha tocopheryl acetate' })))], adult)).toMatchObject({ status: 'withheld' })
    expect(upperLimitContext('vitaminE', [supp(facts(ing({ name: 'Vitamin E', amount: 400, unit: 'mg' })))], adult)).toMatchObject({ status: 'withheld' })
  })
  it('folate: printed folic acid only (never derived from DFE); methylfolate not compared', () => {
    expect(upperLimitContext('folate', [supp(facts(ing({ name: 'Folate', amount: 1700, unit: 'mcg DFE', folicAcidMcg: 1000 })), 2)], adult)).toMatchObject({ status: 'compared', amount: 2000, above: true, ul: { value: 1000 } })
    expect(upperLimitContext('folate', [supp(facts(ing({ name: 'Folate', amount: 680, unit: 'mcg DFE', form: 'folic acid' })))], adult)).toMatchObject({ status: 'withheld' }) // 11E: folic acid isn't derived from DFE
    expect(upperLimitContext('folate', [supp(facts(ing({ name: 'Folic acid', amount: 800, unit: 'mcg' })))], adult)).toMatchObject({ amount: 800 })
    expect(upperLimitContext('folate', [supp(facts(ing({ name: 'Folate', amount: 1360, unit: 'mcg DFE', form: 'L-methylfolate' })))], adult)).toMatchObject({ status: 'withheld' })
  })
  it('scales by the amount taken; nutrients without a UL give nothing', () => {
    expect(upperLimitContext('zinc', [supp(facts(ing({ name: 'Zinc', amount: 15, unit: 'mg' })), 3)], adult)).toMatchObject({ amount: 45, above: true })
    expect(upperLimitContext('vitaminB12', [supp(facts(ing({ name: 'Vitamin B12', amount: 1000, unit: 'mcg' })))], adult)).toEqual({ status: 'none' })
  })
})

describe('UL days across a period', () => {
  it('counts compared days and days above, per day', () => {
    const z = (mg: number, d: string) => supp(facts(ing({ name: 'Zinc', amount: mg, unit: 'mg' })), 1, d)
    const out = upperLimitDays('zinc', [z(30, '2026-12-15'), z(20, '2026-12-16'), z(25, '2026-12-16'), z(10, '2026-12-17')], person(40))
    expect(out).toMatchObject({ compared: 3, above: 1, ul: { value: 40 } })
  })
})

describe('nutrition report with supplements', () => {
  it('splits totals by source, counts UL days and lists label rows as printed', async () => {
    const { analyzePeriod } = await import('./nutritionAnalysis')
    const { reportCsv } = await import('./nutritionReport')
    const entries = [
      food({ zinc: '10' }, '2026-12-16'),
      supp(facts(ing({ name: 'Zinc', amount: 40, unit: 'mg', form: 'zinc gluconate', dailyValuePercent: 364 }), ing({ name: 'Vitamin K', amount: 90, unit: 'mcg' })), 1, '2026-12-16'),
      supp(facts(ing({ name: 'Zinc', amount: 15, unit: 'mg' })), 1, '2026-12-17'),
    ]
    const csv = reportCsv(analyzePeriod('2026-12-16', '2026-12-17', entries), entries, person(40), { system: 'metric', includeProfile: false })
    const lines = csv.split('\r\n')
    const header = lines.find((l) => l.startsWith('Nutrient,Unit'))!.split(',')
    const zinc = lines.find((l) => l.startsWith('Zinc,'))!.split(',')
    const col = (name: string) => zinc[header.indexOf(name)]
    expect(col('Total recorded')).toBe('65')
    expect(col('From food and drinks (total)')).toBe('10')
    expect(col('From supplements (total)')).toBe('55')
    expect(col('Days with a supplement amount')).toBe('2')
    expect(col('Upper limit (UL)')).toBe('40')
    expect(col('Days compared with UL')).toBe('2')
    expect(col('Days above UL')).toBe('1')
    expect(csv).toContain('Supplement labels (as printed, per label serving)')
    expect(lines.some((l) => l.includes(',Zinc,40,mg,amount,zinc gluconate,,364,yes (as printed)'))).toBe(true)
    expect(lines.some((l) => l.includes(',Vitamin K,90,mcg,amount,,,,') && l.includes('no — Form not stated'))).toBe(true)
  })
})

describe('insights with supplements', () => {
  it('describes supplement days by nutrient and source; supplements are not foods in variety or timing', async () => {
    const { supplementObservation, varietyObservation, timingObservation } = await import('./coach/observations')
    const d = (i: number) => `2026-12-${String(10 + i).padStart(2, '0')}`
    const entries: JournalEntry[] = []
    for (let i = 0; i < 7; i++) {
      entries.push(food({ vitaminD: i < 3 ? '2' : '0', iron: '3' }, d(i)))
      if (i % 2 === 0) entries.push(supp(facts(ing({ name: 'Vitamin D3', amount: 25, unit: 'mcg' })), 1, d(i)))
    }
    const o = supplementObservation(entries, d(6))
    expect(o.status).toBe('ok')
    if (o.status !== 'ok') return
    expect(o.value).toMatchObject({ loggedDays: 7, supplementDays: 4, entries: 4, distinct: 4 })
    expect(o.value.nutrients).toEqual([{ key: 'vitaminD', supplementDays: 4, foodDays: 3, bothDays: 2 }])
    expect(supplementObservation(entries.filter((e) => e.kind !== 'supplement'), d(6))).toMatchObject({ status: 'insufficient' })
    const v = varietyObservation(entries, d(6), () => undefined)
    expect(v.status).toBe('ok')
    if (v.status === 'ok') expect(v.value.distinctFoods).toBe(7) // the 7 foods only
    const t = timingObservation(entries, d(6))
    expect(t.status).toBe('ok')
    if (t.status === 'ok') expect(t.value.firstMedian).toBe(new Date('2026-12-10T12:00:00.000Z').getHours() * 60) // supplements at 08:00 UTC ignored
  })
})
