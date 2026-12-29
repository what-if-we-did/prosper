import { buildManualEntry } from './manualEntry'
import { describe, expect, it } from 'vitest'
import { draftNutrients, type EntryDraft } from './entryDraft'
import type { FoodReference } from './foodReference'
import type { JournalEntry } from './journal'
import type { NutrientProfile } from './nutrients'
import { analyzeDay, analyzePeriod, compareStat, coverage, entryValue, isPartial, macroShare, monthOf, overallCoverage, previousRange, rangeEnding, tally, topContributors, weekOf } from './nutritionAnalysis'
import { reportCsv } from './nutritionReport'
import { EMPTY_PROFILE } from './profile'
import { estimated, verified } from './values'
import { convertMass } from './units'

let n = 0
function entry(name: string, date: string, nutrients: NutrientProfile, extra: Partial<JournalEntry> = {}): JournalEntry {
  n++
  return {
    id: `e${n}`,
    schemaVersion: 3,
    kind: 'food',
    food: { name, identification: { method: 'manual', status: 'confirmed' } },
    consumedAt: new Date(`${date}T${String(8 + (n % 10)).padStart(2, '0')}:00:00`).toISOString(),
    localDate: date,
    serving: { quantity: 1, unit: 'serving' },
    nutrients,
    provenance: [{ id: 'manual', method: 'manual', source: 'user', retrievedAt: '' }],
    createdAt: '',
    updatedAt: '',
    ...extra,
  }
}
const water = (date: string, ml: number) =>
  entry('Water', date, { energy: verified(0), protein: verified(0), carbohydrate: verified(0), fat: verified(0), sugars: verified(0) }, { kind: 'drink', hydration: { fluidMl: verified(ml) } })

describe('day aggregation', () => {
  it('sums known values, keeps unknown out and counts it', () => {
    const d = '2026-12-01'
    const es = [entry('Yogurt', d, { calcium: verified(250), protein: verified(10) }), entry('Apple', d, { calcium: estimated(10) }), entry('Mystery bar', d, {})]
    const t = tally(es, 'calcium')
    expect(t).toMatchObject({ amount: 260, reported: 250, estimated: 10, relevant: 3, withData: 2, missing: 1, missingFoods: ['Mystery bar'] })
    expect(isPartial(t)).toBe(true)
    expect(coverage(t)).toBeCloseTo(2 / 3)
    // Nothing known → null (never 0).
    expect(tally(es, 'vitaminK').amount).toBeNull()
    expect(tally([], 'iron')).toMatchObject({ amount: null, relevant: 0 })
    expect(coverage(tally([], 'iron'))).toBeNull()
  })

  it('distinguishes no food logged from logged food with unknown values', () => {
    const empty = analyzeDay('2026-12-02', [])
    const unknown = analyzeDay('2026-12-02', [entry('Soup', '2026-12-02', {})])
    expect(empty.entryCount).toBe(0)
    expect(empty.tallies.iron).toMatchObject({ amount: null, relevant: 0 })
    expect(unknown.entryCount).toBe(1)
    expect(unknown.tallies.iron).toMatchObject({ amount: null, relevant: 1, missing: 1 })
  })

  it('does not count plain water as missing micronutrient data, and counts fluids once', () => {
    const d = '2026-12-03'
    const milk = entry('Milk', d, { calcium: verified(300), energy: verified(120) }, { kind: 'drink', hydration: { fluidMl: estimated(220) } })
    const es = [water(d, 500), milk, entry('Toast', d, { energy: estimated(90) })]
    expect(tally(es, 'calcium')).toMatchObject({ amount: 300, relevant: 2, missing: 1 })
    expect(tally(es, 'fluids')).toMatchObject({ amount: 720, relevant: 2, withData: 2 })
    // A drink with no fluid amount is missing fluid data; food is not.
    const tea = entry('Tea', d, {}, { kind: 'drink' })
    expect(tally([...es, tea], 'fluids')).toMatchObject({ amount: 720, relevant: 3, missing: 1 })
    // Water in a food is not beverage intake (compared with the beverage AI).
    const soup = entry('Soup', d, {}, { hydration: { fluidMl: estimated(200) } })
    expect(tally([...es, soup], 'fluids')).toMatchObject({ amount: 720, relevant: 2 })
  })

  it('never counts a grouped meal twice', () => {
    const d = '2026-12-04'
    const meal = { id: 'm1' }
    const es = [entry('Rice', d, { energy: estimated(200) }, { meal }), entry('Chicken', d, { energy: estimated(250) }, { meal }), entry('Juice', d, { energy: verified(110) })]
    expect(analyzeDay(d, es).tallies.energy.amount).toBe(560)
  })

  it('leaves values of another chemical form out of totals', () => {
    const d = '2026-12-05'
    const off = { id: 'off', method: 'barcode' as const, source: 'open-food-facts', retrievedAt: '' }
    const cereal = entry('Cereal', d, { vitaminA: verified(300, 'off'), iron: verified(8, 'off'), folate: verified(200, 'off') }, { provenance: [off] })
    const carrot = entry('Carrot', d, { vitaminA: estimated(500, { provenanceId: 'usda' }) }, { provenance: [{ id: 'usda', method: 'database', source: 'usda-fdc', retrievedAt: '' }] })
    expect(entryValue(cereal, 'vitaminA')).toEqual({ status: 'other-form' })
    expect(entryValue(cereal, 'iron')).toMatchObject({ status: 'known', amount: 8 })
    expect(tally([cereal, carrot], 'vitaminA')).toMatchObject({ amount: 500, otherForm: 1, withData: 1, relevant: 2 })
    expect(tally([cereal], 'folate')).toMatchObject({ amount: null, otherForm: 1 })
  })

  it('ranks contributing foods, combining repeats', () => {
    const d = '2026-12-06'
    const es = [entry('Milk', d, { calcium: verified(300) }), entry('milk', d, { calcium: verified(300) }), entry('Cheese', d, { calcium: verified(400) }), entry('Bread', d, {})]
    expect(topContributors(es, 'calcium')).toEqual([
      { name: 'Milk', amount: 600, count: 2 },
      { name: 'Cheese', amount: 400, count: 1 },
    ])
  })

  it('computes the energy split only when every entry has macronutrient data', () => {
    const d = '2026-12-07'
    const es = [entry('A', d, { energy: estimated(400), protein: estimated(25), carbohydrate: estimated(50), fat: estimated(10) }), entry('B', d, { energy: estimated(100), protein: estimated(5) })]
    // One entry lacks carbohydrate and fat → the split is suppressed (1F.1).
    expect(macroShare(es)).toBeNull()
    const s = macroShare([es[0]])!
    // 100 + 200 + 90 kcal = 390
    expect(s.protein).toBeCloseTo((100 / 390) * 100)
    expect(s.fat).toBeCloseTo((90 / 390) * 100)
    expect(s).toMatchObject({ entries: 1, of: 1 })
    expect(macroShare([entry('C', d, { energy: estimated(5) })])).toBeNull()
  })
})

describe('portion scaling and units', () => {
  const ref: FoodReference = {
    source: 'usda-fdc',
    id: 'x',
    basis: 'per-100g',
    nutrients: { calcium: estimated(120), iron: estimated(1.5), vitaminD: estimated(1.1) },
    specificity: 'generic',
    servings: [{ label: '1 cup', grams: 245, kind: 'typical' }],
    provenance: { id: 'usda', method: 'database', source: 'usda-fdc', retrievedAt: '' },
  }
  const draft = (quantity: number): EntryDraft => ({ kind: 'food', name: 'Yogurt', quantity, portion: { type: 'option', index: 0 }, consumedAt: '2026-12-08T08:00:00Z', reference: ref, fromLabel: false })

  it('scales with the portion and leaves unknown nutrients absent', () => {
    const one = draftNutrients(draft(1))
    const two = draftNutrients(draft(2))
    expect(one.calcium).toMatchObject({ status: 'estimated', amount: 294 })
    expect(two.calcium).toMatchObject({ amount: 588 })
    expect(two.iron).toMatchObject({ amount: 7.35 })
    expect(two.zinc).toBeUndefined()
  })

  it('converts mass units exactly and does not mix µg and mg', () => {
    expect(convertMass(890, 'µg', 'mg')).toBeCloseTo(0.89)
    expect(convertMass(0.9, 'mg', 'µg')).toBeCloseTo(900)
  })
})

describe('periods', () => {
  const es = [
    entry('Oats', '2026-11-29', { iron: estimated(4), energy: estimated(300) }),
    entry('Beans', '2026-11-30', { iron: estimated(6), energy: estimated(400) }),
    entry('Mystery', '2026-12-01', { energy: estimated(500) }),
    entry('Spinach', '2026-12-01', { iron: estimated(3) }),
    entry('Outside range', '2026-12-09', { iron: estimated(100) }),
  ]

  it('excludes unlogged days from averages and flags partial days', () => {
    const w = weekOf('2026-12-01')
    expect(w).toEqual({ from: '2026-11-29', to: '2026-12-05' })
    const p = analyzePeriod(w.from, w.to, es)
    expect(p.days).toHaveLength(7)
    expect(p.loggedDays).toBe(3)
    expect(p.stats.iron).toMatchObject({ daysWithData: 3, average: 13 / 3, min: 3, max: 6, total: 13, partialDays: 1 })
    expect(p.stats.energy).toMatchObject({ daysWithData: 3, average: 1200 / 3, partialDays: 1 })
    expect(p.stats.vitaminC).toMatchObject({ daysWithData: 0, average: null })
  })

  it('handles month boundaries', () => {
    expect(monthOf('2026-02-14')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(monthOf('2028-02-03')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    const m = analyzePeriod('2026-12-01', '2026-12-31', es)
    expect(m.days).toHaveLength(31)
    expect(m.loggedDays).toBe(2)
    expect(m.stats.iron.average).toBe(51.5)
  })

  it('computes overall coverage from entries with data', () => {
    const p = analyzePeriod('2026-11-29', '2026-12-01', es)
    expect(overallCoverage([p.stats.iron])).toBeCloseTo(3 / 4)
    expect(overallCoverage([])).toBeNull()
  })

  it('exports totals that match the aggregation, with blanks for unknown', () => {
    const p = analyzePeriod('2026-11-29', '2026-12-01', es)
    const csv = reportCsv(p, es, { ...EMPTY_PROFILE, ageYears: 16, sex: 'female', heightCm: 170, weightKg: 60 }, { system: 'metric', includeProfile: false })
    expect(csv).toContain('Days logged,3')
    expect(csv).not.toContain('Height')
    expect(csv).not.toContain('170')
    const summary = csv.split('\r\n').find((l) => l.startsWith('Iron,'))!.split(',')
    expect(summary.slice(0, 8)).toEqual(['Iron', 'mg', '4.33', '3', '1', '3', '6', '13'])
    expect(summary[13]).toBe('RDA')
    expect(summary[14]).toBe('15')
    expect(summary[15]).toBe('45')
    // The entry without iron has a blank iron cell, not 0.
    const header = csv.split('\r\n').find((l) => l.startsWith('Date,Time'))!.split(',')
    const mystery = csv.split('\r\n').find((l) => l.includes(',Mystery,'))!.split(',')
    expect(mystery[header.indexOf('Iron (mg)')]).toBe('')
    const withProfile = reportCsv(p, es, { ...EMPTY_PROFILE, ageYears: 16, sex: 'female', heightCm: 170 }, { system: 'us', includeProfile: true })
    expect(withProfile).toContain('Height (cm),170')
  })

  it('reports fluids in the chosen measurement system', () => {
    const p = analyzePeriod('2026-12-03', '2026-12-03', [water('2026-12-03', 591.47)])
    const us = reportCsv(p, [], null, { system: 'us', includeProfile: false })
    expect(us.split('\r\n').find((l) => l.startsWith('Fluids,'))).toMatch(/^Fluids,fl oz,20,/)
    const metric = reportCsv(p, [], null, { system: 'metric', includeProfile: false })
    expect(metric.split('\r\n').find((l) => l.startsWith('Fluids,'))).toMatch(/^Fluids,mL,591.47,/)
  })
})

describe('trend periods and comparisons', () => {
  it('builds ranges across month and year boundaries', () => {
    expect(rangeEnding('2026-03-02', 7)).toEqual({ from: '2026-02-24', to: '2026-03-02' })
    expect(rangeEnding('2027-01-03', 30)).toEqual({ from: '2026-12-05', to: '2027-01-03' })
    expect(previousRange('2026-02-24', '2026-03-02')).toEqual({ from: '2026-02-17', to: '2026-02-23' })
    expect(previousRange('2026-12-01', '2026-12-31')).toEqual({ from: '2026-10-31', to: '2026-11-30' })
  })

  it('averages over days with data and never compares a gap with zero', () => {
    // Current: 2 logged days with energy (1800, 2200), 1 logged day without energy, 4 unlogged days.
    const cur = analyzePeriod('2026-12-10', '2026-12-16', [
      entry('A', '2026-12-10', { energy: verified(1800) }),
      entry('B', '2026-12-12', { energy: verified(2200) }),
      entry('C', '2026-12-14', { calcium: verified(100) }),
    ])
    expect(cur.loggedDays).toBe(3)
    expect(cur.stats.energy).toMatchObject({ daysWithData: 2, average: 2000, min: 1800, max: 2200, total: 4000 })
    const prev = analyzePeriod('2026-12-03', '2026-12-09', [entry('D', '2026-12-05', { energy: verified(1600) })])
    expect(compareStat(cur.stats.energy, prev.stats.energy)).toEqual({ current: 2000, previous: 1600, change: 0.25 })
    const empty = analyzePeriod('2026-12-03', '2026-12-09', [])
    expect(compareStat(cur.stats.energy, empty.stats.energy)).toEqual({ current: 2000, previous: null, change: null })
    // Iron has no data in either period: unknown, not zero.
    expect(compareStat(cur.stats.iron, prev.stats.iron)).toEqual({ current: null, previous: null, change: null })
  })

  it('ranks contributors by recorded amount, combining the same food, ignoring unknown values', () => {
    const es = [
      entry('Oats', '2026-12-10', { iron: verified(4) }),
      entry('oats ', '2026-12-11', { iron: verified(4) }),
      entry('Spinach', '2026-12-11', { iron: verified(6) }),
      entry('Bread', '2026-12-11', {}),
    ]
    const top = topContributors(es, 'iron', 10)
    expect(top).toEqual([{ name: 'Oats', amount: 8, count: 2 }, { name: 'Spinach', amount: 6, count: 1 }])
    expect(top.reduce((a, c) => a + c.amount, 0)).toBe(analyzePeriod('2026-12-10', '2026-12-11', es).stats.iron.total)
  })
})


describe('a day still in progress', () => {
  const at = (localDate: string, kcal: string) => ({ ...buildManualEntry({ name: 'Rice', kind: 'food', quantity: 1, unit: 'serving', consumedAt: `${localDate}T12:00:00.000Z`, nutrients: { energy: kcal }, fromLabel: false }), id: localDate, localDate }) as JournalEntry

  it('is left out of averages, lows and highs but not totals', () => {
    const p = analyzePeriod('2026-12-20', '2026-12-22', [at('2026-12-20', '2000'), at('2026-12-21', '1800'), at('2026-12-22', '200')], '2026-12-22')
    expect(p.stats.energy).toMatchObject({ average: 1900, min: 1800, max: 2000, total: 4000, daysWithData: 2 })
    expect(p).toMatchObject({ loggedDays: 3, averagedDays: 2, todayLeftOut: true, todayOnly: false })
  })

  it('is shown so far when it is the only logged day, and on its own day view', () => {
    const week = analyzePeriod('2026-12-20', '2026-12-26', [at('2026-12-22', '200')], '2026-12-22')
    expect(week).toMatchObject({ todayOnly: true, todayLeftOut: false })
    expect(week.stats.energy.average).toBe(200)
    expect(analyzePeriod('2026-12-22', '2026-12-22', [at('2026-12-22', '200')], '2026-12-22')).toMatchObject({ todayOnly: false, todayLeftOut: false })
  })
})
