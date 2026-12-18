import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProsperDatabase, setDatabase } from '../../data/db'
import { saveSetting } from '../../data/settingsRepository'
import { draftFromDsld } from '../../features/supplements/draft'
import { dsldByBarcode, dsldToCandidate, resetDsldRateLimit, sameBarcode, type DsldLabel } from './dsld'
import { lookupSupplementLabels, searchSupplementLabels } from './localNutritionDb'

// Trimmed from DSLD label API v9 responses recorded Dec 2026 (labels 1225 and 182723); fields Prosper reads.
const q = (quantity: number, unit: string, operator = '=', percent?: number) => ({ servingSizeOrder: 1, operator, quantity, unit, dailyValueTargetGroup: percent === undefined ? [] : [{ operator: '=', percent }] })
const CAL_D: DsldLabel = {
  id: 1225,
  fullName: 'Calcium With Vitamin D3',
  brandName: 'Vitamin World',
  upcSku: '0 74312 76274 1',
  offMarket: 1,
  entryDate: '2011-10-26',
  servingsPerContainer: 100,
  servingSizes: [{ order: 1, minQuantity: 2, maxQuantity: 2, unit: 'Rapid Release Softgel(s)' }],
  ingredientRows: [
    { name: 'Calories', quantity: [q(15, '{Calories}')] },
    { name: 'Calories from Fat', quantity: [q(10, '{Calories}')] },
    { name: 'Total Fat', quantity: [q(1, 'g', '=', 2)] },
    { name: 'Vitamin D', quantity: [q(1000, 'IU', '=', 250)], forms: [{ name: 'Cholecalciferol', uniiCode: '1C6V77QF41' }, { name: 'Vitamin D3', uniiCode: '1C6V77QF41' }] },
    { name: 'Calcium', quantity: [q(1200, 'mg', '=', 120)], forms: [{ name: 'Calcium Carbonate' }] },
  ],
  otheringredients: { text: null, ingredients: [{ name: 'Soybean Oil' }, { name: 'Gelatin' }] },
}
const PRENATAL: DsldLabel = {
  id: 182723,
  fullName: 'Prenatal Multi',
  upcSku: '',
  servingSizes: [{ order: 1, minQuantity: 1, maxQuantity: 1, unit: 'Prenatal Multivitamin Tablet(s)' }],
  ingredientRows: [
    { name: 'Vitamin A', quantity: [q(1800, 'mcg', '=', 138)], forms: [{ name: 'Beta-Carotene' }, { name: 'Vitamin A Acetate' }] },
    { name: 'Folate', quantity: [q(1333, 'mcg DFE', '=', 222)], nestedRows: [{ name: 'Folic Acid', quantity: [q(800, 'mcg')] }] },
    { name: 'Vitamin A', quantity: [q(3000, 'mcg DFE')] }, // data-entry error seen in DSLD (label 206979)
    { name: 'Proprietary Blend', quantity: [q(0, 'NP')] },
    { name: 'Iron', quantity: [q(27, 'mg', '>=')] },
    { name: 'Sodium', quantity: [q(5, 'mg', '<')] },
  ],
}

describe('DSLD label conversion', () => {
  it('keeps amounts, units, forms and serving size as listed', () => {
    const c = dsldToCandidate(CAL_D)
    expect(c).toMatchObject({ id: 1225, name: 'Calcium With Vitamin D3', brand: 'Vitamin World', offMarket: true, servingRead: true })
    expect(c.facts.servingSize).toEqual({ amount: 2, unit: 'softgel' })
    expect(c.facts.servingsPerContainer).toBe(100)
    expect(c.facts.ingredients.map((i) => i.name)).toEqual(['Calories', 'Total Fat', 'Vitamin D', 'Calcium']) // "Calories from Fat" dropped
    expect(c.facts.ingredients[0]).toMatchObject({ amount: 15, unit: 'kcal' })
    expect(c.facts.ingredients[2]).toMatchObject({ amount: 1000, unit: 'IU', form: 'Cholecalciferol', dailyValuePercent: 250, nutrient: 'vitaminD' })
    expect(c.facts.otherIngredients).toBe('Soybean Oil, Gelatin')
    expect(c.checks.every((x) => x === undefined)).toBe(true)
  })

  it('takes folic acid only from its own nested row, and flags or blanks anything ambiguous', () => {
    const c = dsldToCandidate(PRENATAL)
    const [a, folate, badA, blend, iron, sodium] = c.facts.ingredients
    expect(a).toMatchObject({ amount: 1800, unit: 'mcg', form: 'Beta-Carotene, Vitamin A Acetate' })
    expect(folate).toMatchObject({ amount: 1333, unit: 'mcg DFE', folicAcidMcg: 800 })
    expect(badA).toMatchObject({ amount: 3000, unit: 'mcg DFE' })
    expect(c.checks[2]).toMatch(/doesn’t fit Vitamin A/)
    expect(blend.amount).toBeUndefined() // "NP": not present, never zero
    expect(c.checks[3]).toBeUndefined()
    expect(iron.amount).toBeUndefined() // ">=" isn't an exact printed amount
    expect(c.checks[4]).toMatch(/couldn’t be used/)
    expect(sodium).toMatchObject({ amount: 5, qualifier: 'less-than' })
  })

  it('leaves a range or unknown serving unit unread', () => {
    expect(dsldToCandidate({ ...CAL_D, servingSizes: [{ minQuantity: 1, maxQuantity: 2, unit: 'Tablet(s)' }] }).servingRead).toBe(false)
    expect(dsldToCandidate({ ...CAL_D, servingSizes: [{ minQuantity: 1, maxQuantity: 1, unit: 'Bar(s)' }] }).servingRead).toBe(false)
  })

  it('requires confirmation in the draft and flags the rows to check', () => {
    const d = draftFromDsld(dsldToCandidate(PRENATAL), { barcode: '0074312762741' })
    expect(d.confirmLabel).toMatch(/label 182723/)
    expect(d.source).toBe('barcode')
    expect(d.rows[2].check).toMatch(/doesn’t fit/)
    expect(draftFromDsld(dsldToCandidate(CAL_D)).source).toBe('manual')
  })

  it('matches barcodes by GTIN, not by text', () => {
    expect(sameBarcode('0 74312 76274 1', '0074312762741')).toBe(true)
    expect(sameBarcode('0 74312 76274 1', '074312762741')).toBe(true)
    expect(sameBarcode('0 74312 76274 2', '0074312762741')).toBe(false)
    expect(sameBarcode('', '0074312762741')).toBe(false)
  })
})

let n = 0
const fetchMock = vi.fn()
beforeEach(() => {
  setDatabase(new ProsperDatabase(`prosper-dsld-${n++}`))
  resetDsldRateLimit()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('DSLD lookups', () => {
  it('keeps only labels whose own barcode matches, on-market and newer first', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ hits: [{ _id: '1225' }, { _id: '999' }, { _id: '66207' }] }))
      .mockResolvedValueOnce(json(CAL_D))
      .mockResolvedValueOnce(json({ ...CAL_D, id: 999, upcSku: '0 12345 67890 5' }))
      .mockResolvedValueOnce(json({ ...CAL_D, id: 66207, offMarket: 0, entryDate: '2016-11-21' }))
    const r = await dsldByBarcode('0074312762741')
    expect(r.status).toBe('found')
    expect(r.status === 'found' && r.items.map((c) => c.id)).toEqual([66207, 1225])
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.ods.od.nih.gov/dsld/v9/search-filter?q=074312762741&size=4')
  })

  it('follows the product-lookup consent and reports failures distinctly', async () => {
    expect(await lookupSupplementLabels('0074312762741')).toEqual({ status: 'needs-consent' })
    await saveSetting('productLookup', 'off')
    expect(await lookupSupplementLabels('0074312762741', { consentOnce: true })).toEqual({ status: 'needs-consent' })
    expect(await searchSupplementLabels('nature made d3')).toEqual({ status: 'needs-consent' })
    expect(fetchMock).not.toHaveBeenCalled()
    await saveSetting('productLookup', 'allowed')
    fetchMock.mockResolvedValueOnce(json({ hits: [] }))
    expect((await lookupSupplementLabels('0074312762741')).status).toBe('not-found')
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect((await lookupSupplementLabels('0074312762741')).status).toBe('offline')
    fetchMock.mockResolvedValueOnce(json({}, 500))
    expect((await lookupSupplementLabels('0074312762741')).status).toBe('error')
    fetchMock.mockResolvedValueOnce(json({ hits: [{ _id: '5', _source: { fullName: 'D3 2000 IU', brandName: 'Acme', offMarket: 1 } }, { _id: '6', _source: { fullName: 'D3 1000 IU', offMarket: 0 } }] }))
    const s = await searchSupplementLabels('acme d3')
    expect(s.status === 'found' && s.items.map((i) => i.id)).toEqual([6, 5])
  })
})
