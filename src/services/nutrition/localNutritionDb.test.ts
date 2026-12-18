import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProsperDatabase, setDatabase } from '../../data/db'
import { saveSetting } from '../../data/settingsRepository'
import { saveSupplementProduct } from '../../data/supplementRepository'
import { localNutritionDb, lookupSupplementBarcode, resetRateLimit } from './localNutritionDb'

// Trimmed Open Food Facts v2 response (fields Prosper requests).
const OFF_BODY = {
  status: 1,
  product: {
    code: '3017624010701',
    product_name: 'Nutella',
    brands: 'Ferrero',
    serving_size: '15 g',
    serving_quantity: 15,
    quantity: '400 g',
    ingredients_text: 'Sugar, palm oil, hazelnuts 13%',
    nutriments: {
      'energy-kcal_100g': 539,
      proteins_100g: 6.3,
      carbohydrates_100g: 57.5,
      sugars_100g: 56.3,
      fat_100g: 30.9,
      'saturated-fat_100g': 10.6,
      salt_100g: 0.107,
    },
  },
}

let n = 0
const fetchMock = vi.fn()
beforeEach(() => {
  setDatabase(new ProsperDatabase(`prosper-nutrition-${n++}`))
  resetRateLimit()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe('barcode lookup', () => {
  it('asks for consent before any network request', async () => {
    expect(await localNutritionDb.lookupBarcode('3017624010701', { allowNetwork: true })).toEqual({ status: 'needs-consent' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('maps Open Food Facts data, then serves it from the device cache', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(OFF_BODY), { status: 200 }))
    const first = await localNutritionDb.lookupBarcode('3017624010701', { allowNetwork: true, consentOnce: true })
    expect(first.status).toBe('found')
    if (first.status !== 'found') return
    expect(first.from).toBe('network')
    expect(fetchMock.mock.calls[0][0]).toMatch(/^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/3017624010701/)
    const r = first.record
    expect(r).toMatchObject({ name: 'Nutella', brand: 'Ferrero', packageQuantity: '400 g' })
    expect(r.reference.nutrients.energy).toMatchObject({ status: 'verified', amount: 539 })
    expect(r.reference.nutrients.sodium).toMatchObject({ status: 'verified', amount: 42.8 })
    expect(r.reference.nutrients.fiber).toBeUndefined()
    expect(r.reference.servings[0]).toMatchObject({ grams: 15, kind: 'label' })
    expect(r.reference.provenance.attribution).toMatch(/Open Food Facts/)

    const second = await localNutritionDb.lookupBarcode('3017624010701')
    expect(second).toMatchObject({ status: 'found', from: 'device' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports not-found, offline and rate limits without throwing', async () => {
    await saveSetting('productLookup', 'allowed')
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ status: 0 }), { status: 404 }))
    expect(await localNutritionDb.lookupBarcode('0000000000000', { allowNetwork: true })).toEqual({ status: 'not-found' })
    // A second request within a second is held back by the client-side limiter.
    expect((await localNutritionDb.lookupBarcode('0000000000001', { allowNetwork: true })).status).toBe('rate-limited')
    resetRateLimit()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await localNutritionDb.lookupBarcode('0000000000002', { allowNetwork: true })).toEqual({ status: 'offline' })
  })

  it('returns generic records only for reliable labels', async () => {
    const burger = await localNutritionDb.genericForLabel!('hamburger')
    expect(burger?.reference.specificity).toBe('generic')
    expect(burger?.reference.nutrients.energy?.status).toBe('estimated')
    expect(await localNutritionDb.genericForLabel!('takoyaki')).toBeNull()
  })
})

describe('food search', () => {
  it('finds generic foods by name, alias and misspelling', async () => {
    const top = async (q: string) => (await localNutritionDb.search(q))[0]?.food.name
    expect(await top('banana')).toBe('Banana')
    expect(await top('bananna')).toBe('Banana')
    expect(await top('garbanzo')).toMatch(/Chickpeas/)
    expect((await localNutritionDb.search('rice')).some((r) => r.food.name === 'White rice, cooked')).toBe(true)
    expect(await localNutritionDb.search('zzzz')).toEqual([])
  })

  it('ranks everyday foods first for common and alias queries', async () => {
    const top = async (q: string, n = 1) => (await localNutritionDb.search(q, { limit: n })).map((r) => r.food.name)
    const expected: Array<[string, RegExp]> = [
      ['Half-and-half', /^Cream, half and half$/],
      ['half & half', /^Cream, half and half$/],
      ['half and half', /^Cream, half and half$/],
      ['heavy cream', /^Cream, heavy/],
      ['heavy whipping cream', /heavy/],
      ['butter', /^Butter$/],
      ['cheddar', /^Cheddar cheese$/],
      ['eggs', /^Egg/],
      ['chicken thighs', /^Chicken thigh/],
      ['ground beef', /^Ground beef/],
      ['hamburger meat', /^Ground beef/],
      ['coffee', /^Coffee, black$/],
      ['olive oil', /^Olive oil$/],
      ['mayonnaise', /^Mayonnaise/],
      ['rice', /rice, cooked$/],
      ['bread', /bread$/],
      ['broccoli', /^Broccoli, (raw|cooked)$/],
      ['apples', /^Apple$/],
      ['protein bars', /^Protein bar$/],
      ['salad dressing', /dressing$/],
      ['scallions', /scallions/],
      ['green onions', /scallions|green/],
      ['garbanzo beans', /^Chickpeas/],
      ['milk', /^Milk/],
      ['chicken', /^Chicken/],
    ]
    for (const [q, re] of expected) expect((await top(q))[0], q).toMatch(re)
    // Broad queries list plain varieties before dishes that mention them.
    expect(await top('milk', 4)).toEqual(expect.arrayContaining(['Milk, whole', 'Milk, skim']))
    expect((await top('chicken', 4)).every((n) => /^Chicken (breast|thigh|drumstick|wing)/.test(n))).toBe(true)
    // Results stay a short list over a ~2,500-food library.
    expect(await localNutritionDb.search('a')).toHaveLength(12)
  })

  it('includes saved products and previously logged foods', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(OFF_BODY), { status: 200 }))
    await saveSetting('productLookup', 'allowed')
    await localNutritionDb.lookupBarcode('3017624010701', { allowNetwork: true })
    const { addEntry } = await import('../../data/journalRepository')
    const { buildManualEntry } = await import('../../domain/manualEntry')
    await addEntry(buildManualEntry({ name: 'Grandma’s banana bread', kind: 'food', quantity: 1, unit: 'slice', consumedAt: new Date().toISOString(), nutrients: { energy: '200' }, fromLabel: false }))
    const nut = await localNutritionDb.search('nutel')
    expect(nut[0]).toMatchObject({ origin: 'product' })
    const bread = await localNutritionDb.search('banana bread')
    expect(bread[0]).toMatchObject({ origin: 'history' })
    expect(bread[0].entry?.food.name).toBe('Grandma’s banana bread')
  })

  it('resolves recognition labels by food id and Food-101 class', async () => {
    expect((await localNutritionDb.genericForLabel!('banana'))?.name).toBe('Banana')
    expect((await localNutritionDb.genericForLabel!('apple-pie'))?.name).toBe('Apple pie')
    expect((await localNutritionDb.genericForLabel!('apple_pie'))?.name).toBe('Apple pie')
    const milk = await localNutritionDb.genericForLabel!('milk')
    expect(milk?.reference.basis).toBe('per-100ml')
    expect(milk?.reference.provenance.sourceVersion).toBe('SR Legacy (2018)')
  })
})

describe('supplement barcode lookup (11B)', () => {
  const facts = { servingSize: { amount: 1, unit: 'tablet' as const }, ingredients: [{ name: 'Zinc', amount: 15, unit: 'mg' as const, nutrient: 'zinc' as const }] }

  it('finds a saved supplement first, with no network request', async () => {
    const key = await saveSupplementProduct({ name: 'Zinc', facts, origin: 'label-scan', barcode: '0123456789012' })
    expect(key).toBe('0123456789012')
    expect(await lookupSupplementBarcode('0123456789012')).toEqual({ status: 'saved', key })
    expect(await localNutritionDb.lookupBarcode('0123456789012', { allowNetwork: true })).toMatchObject({ status: 'supplement', key })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps a food saved under the same barcode and gives the supplement its own key', async () => {
    await saveSetting('productLookup', 'allowed')
    fetchMock.mockResolvedValue(new Response(JSON.stringify(OFF_BODY), { status: 200 }))
    await localNutritionDb.lookupBarcode('3017624010701', { allowNetwork: true })
    expect(await lookupSupplementBarcode('3017624010701')).toEqual({ status: 'saved-as-food', name: 'Nutella' })
    const key = await saveSupplementProduct({ name: 'Zinc', facts, origin: 'barcode', barcode: '3017624010701' })
    expect(key).toMatch(/^sup-/)
    expect(await lookupSupplementBarcode('3017624010701')).toEqual({ status: 'saved', key })
    expect((await localNutritionDb.lookupBarcode('3017624010701')).status).toBe('found')
  })

  it('follows the consent setting and asks only for name and brand', async () => {
    expect(await lookupSupplementBarcode('5000000000001')).toEqual({ status: 'needs-consent' })
    await saveSetting('productLookup', 'off')
    expect(await lookupSupplementBarcode('5000000000001', { consentOnce: true })).toEqual({ status: 'needs-consent' })
    expect(fetchMock).not.toHaveBeenCalled()
    await saveSetting('productLookup', 'ask')
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ status: 1, product: { product_name: 'Daily Multi', brands: 'Acme, Other' } }), { status: 200 }))
    expect(await lookupSupplementBarcode('5000000000001', { consentOnce: true })).toEqual({ status: 'found', name: 'Daily Multi', brand: 'Acme' })
    expect(fetchMock.mock.calls[0][0]).toMatch(/fields=product_name,brands$/)
    expect(await lookupSupplementBarcode('5000000000001')).toEqual({ status: 'needs-consent' }) // nothing saved
  })

  it('reports not found, offline and errors without saving', async () => {
    await saveSetting('productLookup', 'allowed')
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 404 }))
    expect((await lookupSupplementBarcode('5000000000002')).status).toBe('not-found')
    resetRateLimit()
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect((await lookupSupplementBarcode('5000000000002')).status).toBe('offline')
    resetRateLimit()
    fetchMock.mockResolvedValueOnce(new Response('', { status: 500 }))
    expect((await lookupSupplementBarcode('5000000000002')).status).toBe('error')
  })
})
