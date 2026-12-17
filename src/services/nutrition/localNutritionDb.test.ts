import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProsperDatabase, setDatabase } from '../../data/db'
import { saveSetting } from '../../data/settingsRepository'
import { localNutritionDb, resetRateLimit } from './localNutritionDb'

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
