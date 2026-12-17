import { getDatabase, type StoredProduct } from '../../data/db'
import { loadSettings } from '../../data/settingsRepository'
import type { FoodReference } from '../../domain/foodReference'
import type { NutrientKey, NutrientProfile } from '../../domain/nutrients'
import type { Provenance } from '../../domain/provenance'
import { estimated } from '../../domain/values'
import type { Availability } from '../types'
import type { BarcodeLookup, FoodRecord, FoodSearchResult, NutritionDatabaseService } from './NutritionDatabaseService'
import { fromOffProduct, type OffProduct } from './openFoodFacts'

const OFF_ENDPOINT = 'https://world.openfoodfacts.org/api/v2/product/'
const OFF_FIELDS =
  'code,product_name,generic_name,brands,serving_size,serving_quantity,nutrition_data_per,ingredients_text,ingredients_text_en,quantity,last_modified_t,nutriments'

/**
 * Client-side rate limit, well inside Open Food Facts' published limit for
 * product reads (100 requests/minute per IP): at most 10 lookups a minute
 * and one per second from this device.
 */
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 10
const MIN_GAP_MS = 1000
const recent: number[] = []

function rateLimitWait(now = Date.now()): number {
  while (recent.length && now - recent[0] > WINDOW_MS) recent.shift()
  if (recent.length >= MAX_PER_WINDOW) return WINDOW_MS - (now - recent[0])
  const last = recent.at(-1)
  return last && now - last < MIN_GAP_MS ? MIN_GAP_MS - (now - last) : 0
}

function toRecord(p: StoredProduct): FoodRecord {
  return {
    source: p.reference.source,
    id: p.gtin,
    gtin: p.gtin,
    name: p.name,
    brand: p.brand,
    ingredients: p.ingredients,
    packageQuantity: p.packageQuantity,
    reference: p.reference,
  }
}

interface GenericFile {
  source: string
  foods: Record<string, { name: string; fdcId: number | null; description: string; recipe: boolean; per100g: Record<string, number>; portions: { label: string; grams: number }[] }>
}
let generic: Promise<GenericFile> | null = null
const loadGeneric = () => (generic ??= import('../../data/genericFoods.json').then((m) => m.default as unknown as GenericFile))

function genericRecord(labelId: string, g: GenericFile['foods'][string], source: string): FoodRecord {
  const provenance: Provenance = {
    id: 'usda',
    method: g.recipe ? 'recipe' : 'database',
    source: 'usda-fdc',
    reference: g.fdcId ? `FNDDS ${g.fdcId}` : undefined,
    sourceVersion: 'FNDDS 2021–2023',
    license: 'Public domain',
    attribution: source,
    retrievedAt: new Date().toISOString(),
    note: `Generic record: ${g.description}`,
  }
  const nutrients: NutrientProfile = {}
  // Generic values describe a typical dish, not the one eaten: always estimates.
  for (const [k, v] of Object.entries(g.per100g)) nutrients[k as NutrientKey] = estimated(v, { provenanceId: provenance.id })
  const reference: FoodReference = {
    source: 'usda-fdc',
    id: labelId,
    basis: 'per-100g',
    nutrients,
    specificity: 'generic',
    servings: g.portions.map((p) => ({ label: p.label, grams: p.grams, kind: 'typical' as const })),
    provenance,
  }
  return { source: 'usda-fdc', id: labelId, name: g.name, description: g.description, reference }
}

export const localNutritionDb: NutritionDatabaseService = {
  descriptor: { id: 'local-nutrition-db', version: '1', onDevice: true },

  async availability(): Promise<Availability> {
    return { available: true }
  },

  async lookupBarcode(gtin, options = {}): Promise<BarcodeLookup> {
    const cached = await getDatabase().products.get(gtin)
    if (cached) return { status: 'found', record: toRecord(cached), from: 'device' }
    if (!options.allowNetwork) return { status: 'not-found' }
    const consent = (await loadSettings()).productLookup
    if (consent === 'off' || (consent === 'ask' && !options.consentOnce)) return { status: 'needs-consent' }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { status: 'offline' }
    const wait = rateLimitWait()
    if (wait > 0) return { status: 'rate-limited', retryInMs: wait }
    recent.push(Date.now())

    let res: Response
    try {
      // Only the barcode number is sent; no images, no identifiers.
      res = await fetch(`${OFF_ENDPOINT}${encodeURIComponent(gtin)}.json?fields=${OFF_FIELDS}`, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
    } catch {
      return { status: 'offline' }
    }
    if (res.status === 404) return { status: 'not-found' }
    if (res.status === 429) return { status: 'rate-limited', retryInMs: WINDOW_MS }
    if (!res.ok) return { status: 'error', message: `Open Food Facts returned HTTP ${res.status}` }
    const body = (await res.json().catch(() => null)) as { status?: number; product?: OffProduct } | null
    if (!body || body.status !== 1 || !body.product) return { status: 'not-found' }
    const mapped = fromOffProduct(body.product, gtin)
    if (!mapped.ok) return { status: 'not-found' }
    await saveProductRecord(mapped.record, 'open-food-facts')
    return { status: 'found', record: mapped.record, from: 'network' }
  },

  async saveProduct(record, origin) {
    await saveProductRecord(record, origin)
  },

  async genericForLabel(labelId) {
    const file = await loadGeneric()
    const g = file.foods[labelId]
    return g ? genericRecord(labelId, g, file.source) : null
  },

  async getFood(source, id) {
    if (source === 'usda-fdc') return this.genericForLabel!(id)
    const p = await getDatabase().products.get(id)
    return p ? toRecord(p) : null
  },

  async search(query, options = {}) {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const out: FoodSearchResult[] = []
    for (const p of await getDatabase().products.toArray()) {
      const hay = `${p.name} ${p.brand ?? ''}`.toLowerCase()
      if (hay.includes(q)) out.push({ food: toRecord(p), score: hay.startsWith(q) ? 2 : 1 })
    }
    const file = await loadGeneric()
    for (const [label, g] of Object.entries(file.foods)) {
      const hay = g.name.toLowerCase()
      if (hay.includes(q)) out.push({ food: genericRecord(label, g, file.source), score: hay.startsWith(q) ? 1.5 : 0.5 })
    }
    return out.sort((a, b) => b.score - a.score).slice(0, options.limit ?? 10)
  },
}

async function saveProductRecord(record: FoodRecord, origin: StoredProduct['origin']): Promise<void> {
  if (!record.gtin) return
  await getDatabase().products.put({
    gtin: record.gtin,
    name: record.name,
    brand: record.brand,
    ingredients: record.ingredients,
    packageQuantity: record.packageQuantity,
    origin,
    reference: record.reference,
    savedAt: new Date().toISOString(),
  })
}

/** Test hook. */
export function resetRateLimit(): void {
  recent.length = 0
}
