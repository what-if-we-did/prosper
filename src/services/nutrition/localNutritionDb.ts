import { entryFromItem } from '../../domain/saved'
import { getDatabase, isFoodProduct, type StoredFoodProduct } from '../../data/db'
import { loadSettings } from '../../data/settingsRepository'
import type { FoodReference } from '../../domain/foodReference'
import type { NutrientKey, NutrientProfile } from '../../domain/nutrients'
import type { Provenance } from '../../domain/provenance'
import type { JournalEntry } from '../../domain/journal'
import { matchScore, normalise } from '../../domain/search'
import { estimated } from '../../domain/values'
import type { Availability } from '../types'
import type { BarcodeLookup, FoodRecord, FoodSearchResult, NutritionDatabaseService } from './NutritionDatabaseService'
import { dsldByBarcode, dsldSearch, type DsldCandidate, type DsldResult, type DsldSummary } from './dsld'
import { fromOffProduct, type OffProduct } from './openFoodFacts'

const OFF_ENDPOINT = 'https://world.openfoodfacts.org/api/v2/product/'
const OFF_FIELDS =
  'code,product_name,generic_name,brands,serving_size,serving_quantity,nutrition_data_per,ingredients_text,ingredients_text_en,quantity,last_modified_t,categories_tags,nutriments'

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

function toRecord(p: StoredFoodProduct): FoodRecord {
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

export interface GenericFood {
  name: string
  aliases?: string[]
  category?: string
  fdcId: number | null
  /** USDA dataset the record comes from, e.g. "SR Legacy", "FNDDS 2021–2023". */
  dataset?: string
  description: string
  recipe: boolean
  /** Food-101 class this record serves for recognition. */
  f101?: string
  /** Hand-curated everyday food: ranked a little ahead of the bulk USDA selection. */
  common?: boolean
  /** `ml`: values are per 100 mL (drinks). Default per 100 g. */
  per?: 'g' | 'ml'
  per100g: Record<string, number>
  /** Drinks: mL of water per 100 mL (for hydration). */
  waterPer100?: number
  portions: { label: string; grams: number }[]
}
export interface GenericFile {
  source: string
  foods: Record<string, GenericFood>
}
let generic: Promise<{ file: GenericFile; byF101: Map<string, string> }> | null = null
const loadGenericIndex = () =>
  (generic ??= import('../../data/genericFoods.json').then((m) => {
    const file = m.default as unknown as GenericFile
    const byF101 = new Map<string, string>()
    for (const [id, g] of Object.entries(file.foods)) if (g.f101) byF101.set(g.f101, id)
    return { file, byF101 }
  }))
const loadGeneric = async () => (await loadGenericIndex()).file

/** The bundled USDA catalogue (lazy; shared with search). Used by the 1H coach for food ideas. */
export const loadGenericFoods = loadGeneric

/** A catalogue food as a reference record, e.g. to open the entry form for a suggested food. */
export async function genericFoodRecord(id: string): Promise<FoodRecord | null> {
  const file = await loadGeneric()
  const g = file.foods[id]
  return g ? genericRecord(id, g, file.source) : null
}

/** Generic record by food id, Food-101 class or (1B/1C) Food-101 label. */
export async function findGeneric(id: string): Promise<[string, GenericFood] | null> {
  const { file, byF101 } = await loadGenericIndex()
  const key = file.foods[id] ? id : byF101.get(id) ?? byF101.get(id.replace(/-/g, '_'))
  return key ? [key, file.foods[key]] : null
}

function genericRecord(labelId: string, g: GenericFood, source: string): FoodRecord {
  const dataset = g.dataset ?? 'FNDDS 2021–2023'
  const provenance: Provenance = {
    id: 'usda',
    method: g.recipe ? 'recipe' : 'database',
    source: 'usda-fdc',
    reference: g.fdcId ? `${dataset.startsWith('FNDDS') ? 'FNDDS' : 'FDC'} ${g.fdcId}` : undefined,
    sourceVersion: dataset,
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
    basis: g.per === 'ml' ? 'per-100ml' : 'per-100g',
    nutrients,
    specificity: 'generic',
    servings: g.portions.map((p) => ({ label: p.label, grams: p.grams, kind: 'typical' as const })),
    provenance,
    ...(g.waterPer100 !== undefined ? { waterPer100: g.waterPer100 } : {}),
  }
  return { source: 'usda-fdc', id: labelId, name: g.name, description: g.description, category: g.category, reference }
}

export const localNutritionDb: NutritionDatabaseService = {
  descriptor: { id: 'local-nutrition-db', version: '1', onDevice: true },

  async availability(): Promise<Availability> {
    return { available: true }
  },

  async lookupBarcode(gtin, options = {}): Promise<BarcodeLookup> {
    const cached = await getDatabase().products.get(gtin)
    // Saved as a supplement on this device: kept apart from food (Assignment 11).
    if (cached && !isFoodProduct(cached)) return { status: 'supplement', key: cached.gtin, name: cached.name }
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
    const hit = await findGeneric(labelId)
    return hit ? genericRecord(hit[0], hit[1], file.source) : null
  },

  async getFood(source, id) {
    if (source === 'usda-fdc') return this.genericForLabel!(id)
    const p = await getDatabase().products.get(id)
    return p && isFoodProduct(p) ? toRecord(p) : null
  },

  async search(query, options = {}) {
    if (!normalise(query).length) return []
    const out: FoodSearchResult[] = []
    // Favorites, then previously logged foods (more often = a little higher), first among equals:
    // they are what people eat again. The bonuses stay below the exact-name bonus, so an exact
    // match is never buried under a favorite that merely contains the words.
    const seen = new Set<string>()
    const keyOf = (e: Pick<JournalEntry, 'food'>) => e.food.gtin ?? e.food.name.trim().toLowerCase()
    for (const f of await getDatabase().favorites.toArray()) {
      const e = entryFromItem(f.item)
      if (seen.has(keyOf(e))) continue
      seen.add(keyOf(e))
      const score = matchScore(query, e.food.name, e.food.brand ? [e.food.brand] : [])
      if (score > 0) out.push({ food: historyRecord(e), score: score + 0.18, origin: 'favorite', entry: e })
    }
    const recent = await getDatabase().journalEntries.orderBy('consumedAt').reverse().limit(500).toArray()
    const counts = new Map<string, number>()
    for (const e of recent) counts.set(keyOf(e), (counts.get(keyOf(e)) ?? 0) + 1)
    for (const e of recent) {
      if (e.kind === 'supplement') continue // supplements never appear in food search
      const key = keyOf(e)
      if (seen.has(key) || (e.food.name === 'Water' && e.food.identification.method === 'manual')) continue
      seen.add(key)
      const score = matchScore(query, e.food.name, e.food.brand ? [e.food.brand] : [])
      const often = Math.min((counts.get(key) ?? 1) - 1, 5) * 0.01
      if (score > 0) out.push({ food: historyRecord(e), score: score + 0.15 + often, origin: 'history', entry: e })
    }
    for (const p of await getDatabase().products.toArray()) {
      if (!isFoodProduct(p) || seen.has(p.gtin)) continue
      const score = matchScore(query, p.name, p.brand ? [p.brand, `${p.brand} ${p.name}`] : [])
      if (score > 0) out.push({ food: toRecord(p), score: score + 0.05, origin: 'product' })
    }
    const file = await loadGeneric()
    for (const [id, g] of Object.entries(file.foods)) {
      const score = matchScore(query, g.name, g.aliases)
      if (score > 0) out.push({ food: genericRecord(id, g, file.source), score: score + (g.common ? 0.06 : 0), origin: 'generic' })
    }
    return out.sort((a, b) => b.score - a.score).slice(0, options.limit ?? 12)
  },
}

export type SupplementLookup =
  | { status: 'saved'; key: string }
  | { status: 'found'; name: string; brand?: string }
  | { status: 'saved-as-food'; name: string }
  | Extract<BarcodeLookup, { status: 'not-found' | 'needs-consent' | 'offline' | 'rate-limited' | 'error' }>

/**
 * Barcode lookup for supplements (Assignment 11B). A supplement saved on this
 * device is found first. Otherwise, following the same consent setting as food
 * lookups, Open Food Facts is asked for the product name and brand only (just
 * the barcode number is sent). Nutrient amounts always come from the label the
 * person scans or types; nothing is saved by the lookup.
 */
export async function lookupSupplementBarcode(gtin: string, options: { consentOnce?: boolean } = {}): Promise<SupplementLookup> {
  const db = getDatabase()
  const cached = await db.products.get(gtin)
  if (cached && !isFoodProduct(cached)) return { status: 'saved', key: cached.gtin }
  const byBarcode = (await db.products.where('kind').equals('supplement').toArray()).find((p) => !isFoodProduct(p) && p.barcode === gtin)
  if (byBarcode) return { status: 'saved', key: byBarcode.gtin }
  if (cached) return { status: 'saved-as-food', name: cached.name }
  const consent = (await loadSettings()).productLookup
  if (consent === 'off' || (consent === 'ask' && !options.consentOnce)) return { status: 'needs-consent' }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { status: 'offline' }
  const wait = rateLimitWait()
  if (wait > 0) return { status: 'rate-limited', retryInMs: wait }
  recent.push(Date.now())
  let res: Response
  try {
    res = await fetch(`${OFF_ENDPOINT}${encodeURIComponent(gtin)}.json?fields=product_name,brands`, { credentials: 'omit', referrerPolicy: 'no-referrer' })
  } catch {
    return { status: 'offline' }
  }
  if (res.status === 404) return { status: 'not-found' }
  if (res.status === 429) return { status: 'rate-limited', retryInMs: WINDOW_MS }
  if (!res.ok) return { status: 'error', message: `Open Food Facts returned HTTP ${res.status}` }
  const body = (await res.json().catch(() => null)) as { status?: number; product?: { product_name?: string; brands?: string } } | null
  const name = body?.product?.product_name?.trim()
  if (!body || body.status !== 1 || !name) return { status: 'not-found' }
  const brand = body.product?.brands?.split(',')[0]?.trim()
  return { status: 'found', name: name.slice(0, 200), ...(brand ? { brand: brand.slice(0, 100) } : {}) }
}

/**
 * Supplement label data by barcode from the NIH Dietary Supplement Label
 * Database, under the same consent setting as other product lookups (only
 * the barcode number is sent). Saved supplements are found by
 * `lookupSupplementBarcode` first; this never saves anything.
 */
export async function lookupSupplementLabels(gtin: string, options: { consentOnce?: boolean } = {}): Promise<DsldResult<DsldCandidate> | { status: 'needs-consent' }> {
  const consent = (await loadSettings()).productLookup
  if (consent === 'off' || (consent === 'ask' && !options.consentOnce)) return { status: 'needs-consent' }
  return dsldByBarcode(gtin)
}

/** Supplement brand or product name search in DSLD (when a barcode isn't found). Off when product lookups are set to Never. */
export async function searchSupplementLabels(text: string): Promise<DsldResult<DsldSummary> | { status: 'needs-consent' }> {
  if ((await loadSettings()).productLookup === 'off') return { status: 'needs-consent' }
  return dsldSearch(text)
}

/** A previous journal entry as a search result (re-logged through its own reference or totals). */
function historyRecord(e: JournalEntry): FoodRecord {
  return {
    source: 'journal',
    id: e.id,
    name: e.food.name,
    brand: e.food.brand,
    gtin: e.food.gtin,
    reference: e.reference ?? {
      source: 'journal',
      id: e.id,
      basis: 'per-serving',
      nutrients: {},
      specificity: 'specific',
      servings: [],
      provenance: e.provenance[0],
    },
  }
}

async function saveProductRecord(record: FoodRecord, origin: StoredFoodProduct['origin']): Promise<void> {
  if (!record.gtin) return
  const existing = await getDatabase().products.get(record.gtin)
  if (existing && !isFoodProduct(existing)) return // never replace a saved supplement with food data
  const product: StoredFoodProduct = {
    gtin: record.gtin,
    name: record.name,
    brand: record.brand,
    ingredients: record.ingredients,
    packageQuantity: record.packageQuantity,
    origin,
    reference: record.reference,
    savedAt: new Date().toISOString(),
  }
  await getDatabase().products.put(product)
}

/** Test hook. */
export function resetRateLimit(): void {
  recent.length = 0
}
