/**
 * Food ideas (1H): candidates from favorites, saved meals, recently logged
 * foods, saved products and the bundled USDA catalogue, ranked for a need.
 *
 * Ranking is a documented product heuristic (coaching.json): it orders foods
 * by their recorded composition per typical portion and by familiarity. It is
 * not a nutritional assessment, and scores are never shown. Unknown values
 * are never treated as zero: a food without the relevant value is not
 * offered for that need.
 */
import type { JournalEntry, MealOccasion } from '../journal'
import { NUTRIENTS, type NutrientKey } from '../nutrients'
import type { Favorite, MealTemplate, SavedItem } from '../saved'
import type { FoodReference } from '../foodReference'
import { foodKey } from '../saved'
import { isKnown } from '../values'
import { heuristic } from './rules'
import { isExcluded, screenFood, type RestrictionSet, type ScreenResult } from './restrictions'

/** The fields of a bundled generic food the coach uses (see services/nutrition). */
export interface GenericFoodData {
  name: string
  category?: string
  fdcId: number | null
  dataset?: string
  common?: boolean
  per?: 'g' | 'ml'
  per100g: Record<string, number>
  portions: { label: string; grams: number }[]
}

export type FoodOrigin = 'favorite' | 'saved-meal' | 'recent' | 'product' | 'generic'
export const ORIGIN_LABELS: Record<FoodOrigin, string> = { favorite: 'Favorite', 'saved-meal': 'Saved meal', recent: 'Logged before', product: 'Saved product', generic: 'USDA food' }

/** Where the displayed values come from — never mixed up with reference values. */
export type ValueBasis = 'label' | 'estimated' | 'user' | 'mixed'
export const BASIS_LABELS: Record<ValueBasis, string> = {
  label: 'Label-reported values',
  estimated: 'Estimated generic composition (USDA)',
  user: 'Values you entered',
  mixed: 'Mix of label, estimated and entered values',
}

export type FoodRef =
  | { kind: 'generic'; id: string; portionIndex: number }
  | { kind: 'favorite'; id: string }
  | { kind: 'template'; id: string }
  | { kind: 'entry'; id: string }
  | { kind: 'product'; gtin: string }

export interface FoodCandidate {
  key: string
  origin: FoodOrigin
  name: string
  category?: string
  portionLabel: string
  /** Known amounts for the portion. Absent = unknown. */
  nutrients: Partial<Record<NutrientKey, number>>
  /** Nutrients summed over a saved meal where some item lacked the value ("at least"). */
  partial: NutrientKey[]
  basis: ValueBasis
  sourceLabel: string
  ingredients?: string
  generic: boolean
  common: boolean
  /** Times logged in the look-back (30 days). */
  timesLogged: number
  /** Local date last logged, if any. */
  lastLogged?: string
  occasions: MealOccasion[]
  favorite: boolean
  itemCount?: number
  portable: boolean
  ref: FoodRef
}

// ---------- building candidates ----------

/** Generic categories never used for nutrient or activity ideas (condiments, oils, sweets…). */
const SKIP_CATEGORIES = new Set(['Spices & herbs', 'Condiments & sauces', 'Fats, oils & dressings', 'Sweeteners & spreads', 'Pantry', 'Other', 'Sweets & desserts'])
const SKIP_NAME = /\b(supplement|formula|infant|baby|meal replacement|energy drink|protein powder|powder|dehydrated|concentrate|alcoholic|beer|wine|liquor|vodka|whiskey|rum|cocktail|nfs)\b/i
const RAW_SENSITIVE = new Set(['Meat & poultry', 'Fish & seafood', 'Eggs', 'Legumes', 'Grains'])
const DRY_SENSITIVE = new Set(['Legumes', 'Grains', 'Dairy'])
const PORTABLE_LABEL = /\b(medium|small|large|bar|piece|slice|container|package|packet|pouch|stick|bagel|muffin|roll|bun|cup, cubes|oz bag)\b/i
const PORTABLE_CATEGORIES = new Set(['Fruit', 'Snacks', 'Baked goods', 'Grains', 'Nuts & seeds', 'Dairy'])

/** Typical portion for a generic food: the first household portion within the heuristic limits. */
export function typicalPortion(g: GenericFoodData): number {
  const lim = heuristic<{ minGrams: number; maxGrams: number; minMl: number; maxMl: number }>('portion-limits')
  const [lo, hi] = g.per === 'ml' ? [lim.minMl, lim.maxMl] : [lim.minGrams, lim.maxGrams]
  return g.portions.findIndex((p) => p.grams >= lo && p.grams <= hi)
}

/** Whether a generic record is an everyday food suitable for ideas (product heuristic). */
export function eligibleGeneric(g: GenericFoodData): boolean {
  if (g.category && SKIP_CATEGORIES.has(g.category)) return false
  if (SKIP_NAME.test(g.name)) return false
  if (g.category && RAW_SENSITIVE.has(g.category) && /\braw\b/i.test(g.name)) return false
  if (g.category && DRY_SENSITIVE.has(g.category) && /\b(dry|dried|uncooked)\b/i.test(g.name)) return false
  return typicalPortion(g) >= 0
}

export function candidateFromGeneric(id: string, g: GenericFoodData): FoodCandidate | null {
  const i = typicalPortion(g)
  if (i < 0) return null
  const p = g.portions[i]
  const nutrients: Partial<Record<NutrientKey, number>> = {}
  for (const [k, v] of Object.entries(g.per100g)) if (k in NUTRIENTS && typeof v === 'number') nutrients[k as NutrientKey] = (v * p.grams) / 100
  const dataset = g.dataset ?? 'FNDDS 2021–2023'
  return {
    key: `ref:usda-fdc:${id}`,
    origin: 'generic',
    name: g.name,
    category: g.category,
    portionLabel: p.label,
    nutrients,
    partial: [],
    basis: 'estimated',
    sourceLabel: `USDA FoodData Central, ${dataset}${g.fdcId ? `, ${dataset.startsWith('FNDDS') ? 'FNDDS' : 'FDC'} ${g.fdcId}` : ''}`,
    generic: true,
    common: Boolean(g.common),
    timesLogged: 0,
    occasions: [],
    favorite: false,
    portable: Boolean(g.category && PORTABLE_CATEGORIES.has(g.category) && PORTABLE_LABEL.test(p.label)),
    ref: { kind: 'generic', id, portionIndex: i },
  }
}

function basisOf(item: SavedItem): ValueBasis {
  const methods = new Set(item.provenance.map((p) => p.method))
  if (methods.has('manual') && !item.reference) return 'user'
  if (item.reference?.specificity === 'generic') return 'estimated'
  const statuses = new Set(Object.values(item.nutrients).map((v) => v?.status))
  if (statuses.has('verified') && !statuses.has('estimated')) return 'label'
  if (statuses.has('estimated') && !statuses.has('verified')) return methods.has('manual') ? 'user' : 'estimated'
  return 'mixed'
}

function itemNutrients(item: SavedItem): Partial<Record<NutrientKey, number>> {
  const out: Partial<Record<NutrientKey, number>> = {}
  for (const [k, v] of Object.entries(item.nutrients)) if (isKnown(v)) out[k as NutrientKey] = v.amount
  return out
}

function sourceLabelOf(item: SavedItem): string {
  const p = item.reference?.provenance ?? item.provenance[0]
  if (!p) return 'Your entry'
  if (p.source === 'usda-fdc') return `USDA FoodData Central${p.reference ? `, ${p.reference}` : ''}`
  if (p.source === 'open-food-facts') return 'Open Food Facts (product database)'
  if (p.method === 'label-ocr') return 'Your scanned label'
  if (p.method === 'manual') return 'Your entry'
  return p.attribution ?? p.source
}

export interface Familiarity {
  count: number
  last?: string
  occasions: MealOccasion[]
}

/** How often each food was logged (by `foodKey`), from recent journal entries. */
export function familiarity(entries: readonly JournalEntry[]): Map<string, Familiarity> {
  const m = new Map<string, Familiarity>()
  for (const e of entries) {
    const k = foodKey(e)
    const f = m.get(k) ?? { count: 0, occasions: [] }
    f.count++
    if (!f.last || e.localDate > f.last) f.last = e.localDate
    if (e.occasion && !f.occasions.includes(e.occasion)) f.occasions.push(e.occasion)
    m.set(k, f)
  }
  return m
}

function fromItem(item: SavedItem, origin: FoodOrigin, ref: FoodRef, fam: Familiarity | undefined, extra: Partial<FoodCandidate> = {}): FoodCandidate {
  return {
    key: foodKey(item),
    origin,
    name: item.food.name,
    category: item.food.category,
    portionLabel: item.serving.description ?? `${item.serving.quantity} ${item.serving.unit}`,
    nutrients: itemNutrients(item),
    partial: [],
    basis: basisOf(item),
    sourceLabel: sourceLabelOf(item),
    generic: item.reference?.specificity === 'generic',
    common: false,
    timesLogged: fam?.count ?? 0,
    ...(fam?.last ? { lastLogged: fam.last } : {}),
    occasions: fam?.occasions ?? [],
    favorite: origin === 'favorite',
    portable: false,
    ref,
    ...extra,
  }
}

export const candidateFromFavorite = (f: Favorite, fam: Map<string, Familiarity>) => fromItem(f.item, 'favorite', { kind: 'favorite', id: f.id }, fam.get(f.key))

export const candidateFromEntry = (e: JournalEntry, fam: Map<string, Familiarity>, ingredients?: string) =>
  fromItem(e, 'recent', { kind: 'entry', id: e.id }, fam.get(foodKey(e)), ingredients ? { ingredients } : {})

/** A saved meal as one idea: known values summed, and the nutrients some item lacked marked partial. */
export function candidateFromTemplate(t: MealTemplate): FoodCandidate {
  const nutrients: Partial<Record<NutrientKey, number>> = {}
  const partial = new Set<NutrientKey>()
  const keys = new Set<NutrientKey>()
  for (const it of t.items) for (const k of Object.keys(it.nutrients) as NutrientKey[]) keys.add(k)
  for (const k of keys) {
    for (const it of t.items) {
      const v = it.nutrients[k]
      if (isKnown(v)) nutrients[k] = (nutrients[k] ?? 0) + v.amount
      else partial.add(k)
    }
  }
  const bases = new Set(t.items.map(basisOf))
  return {
    key: `template:${t.id}`,
    origin: 'saved-meal',
    name: t.name,
    portionLabel: `${t.items.length} item${t.items.length === 1 ? '' : 's'}: ${t.items.map((i) => i.food.name).join(', ')}`,
    nutrients,
    partial: [...partial],
    basis: bases.size === 1 ? [...bases][0] : 'mixed',
    sourceLabel: 'Your saved meal',
    generic: false,
    common: false,
    timesLogged: 0,
    occasions: t.occasion ? [t.occasion] : [],
    favorite: false,
    itemCount: t.items.length,
    portable: t.occasion === 'snack',
    ref: { kind: 'template', id: t.id },
  }
}

/** A product saved on this device (barcode lookup or label scan), at its label serving when it has one. */
export function candidateFromProduct(p: { gtin: string; name: string; brand?: string; ingredients?: string; origin: string; reference: FoodReference }, fam: Map<string, Familiarity>): FoodCandidate | null {
  const r = p.reference
  const serving = r.servings[0]
  if (r.basis === 'per-serving' && !serving) return null
  const grams = serving?.grams ?? 100
  const factor = r.basis === 'per-serving' ? 1 : grams / 100
  const nutrients: Partial<Record<NutrientKey, number>> = {}
  for (const [k, v] of Object.entries(r.nutrients)) if (isKnown(v)) nutrients[k as NutrientKey] = v.amount * factor
  const key = `gtin:${p.gtin}`
  const f = fam.get(key)
  return {
    key,
    origin: 'product',
    name: p.brand ? `${p.name} (${p.brand})` : p.name,
    portionLabel: serving?.label ?? (r.basis === 'per-100ml' ? '100 mL' : '100 g'),
    nutrients,
    partial: [],
    basis: r.specificity === 'specific' ? 'label' : 'estimated',
    sourceLabel: p.origin === 'open-food-facts' ? 'Open Food Facts (product database)' : 'Your scanned label',
    ...(p.ingredients ? { ingredients: p.ingredients } : {}),
    generic: false,
    common: false,
    timesLogged: f?.count ?? 0,
    ...(f?.last ? { lastLogged: f.last } : {}),
    occasions: f?.occasions ?? [],
    favorite: false,
    portable: true,
    ref: { kind: 'product', gtin: p.gtin },
  }
}

// ---------- ranking ----------

export type FoodNeed =
  | { kind: 'nutrient'; key: NutrientKey }
  | { kind: 'pre-activity'; comfort: boolean }
  | { kind: 'recovery' }
  | { kind: 'portable' }
  | { kind: 'occasion'; occasion: MealOccasion }
  | { kind: 'variety'; recentKeys: ReadonlySet<string>; recentCategories: ReadonlySet<string> }

export interface RankedFood {
  food: FoodCandidate
  /** Internal ordering value; never displayed. */
  score: number
  /** The nutrient amounts relevant to the need, for display. */
  highlights: NutrientKey[]
  screen: ScreenResult
}

export interface FoodPool {
  candidates: FoodCandidate[]
  /** Per-portion distribution of each nutrient over eligible generic foods (sorted ascending). */
  distribution: Map<NutrientKey, number[]>
}

let lastDistribution: { generic: FoodCandidate[]; distribution: FoodPool['distribution'] } | null = null

/**
 * The catalogue's nutrient distribution. It only depends on the generic foods,
 * which rarely change, so the last one is reused: sorting about 2,000 foods
 * after every logged entry was the slowest part of the Today screen.
 */
function distributionOf(generic: FoodCandidate[]): FoodPool['distribution'] {
  const last = lastDistribution
  if (last && last.generic.length === generic.length && generic.every((c, i) => c === last.generic[i])) return last.distribution
  const distribution = new Map<NutrientKey, number[]>()
  for (const c of generic) {
    for (const [k, v] of Object.entries(c.nutrients) as [NutrientKey, number][]) {
      if (!(v > 0)) continue
      const list = distribution.get(k) ?? []
      list.push(v)
      distribution.set(k, list)
    }
  }
  for (const l of distribution.values()) l.sort((a, b) => a - b)
  lastDistribution = { generic, distribution }
  return distribution
}

export function buildPool(candidates: FoodCandidate[]): FoodPool {
  return { candidates, distribution: distributionOf(candidates.filter((c) => c.origin === 'generic')) }
}

/** Nearest-rank percentile of the pool; undefined when the pool has no values. */
export function percentile(pool: FoodPool, key: NutrientKey, q: number): number | undefined {
  const l = pool.distribution.get(key)
  if (!l?.length) return undefined
  return l[Math.min(l.length - 1, Math.max(0, Math.ceil(q * l.length) - 1))]
}

const familiar = (c: FoodCandidate) => c.origin !== 'generic' && c.origin !== 'product'

function familiarityBonus(c: FoodCandidate): number {
  if (c.origin === 'favorite') return 0.6 + Math.min(c.timesLogged, 5) * 0.05
  if (c.origin === 'saved-meal') return 0.5
  if (c.origin === 'recent') return Math.min(c.timesLogged, 5) * 0.1
  return c.common ? 0.1 : 0
}

/** Whether `c` passes the relevance threshold for `key` (top quarter, or above median for familiar foods). */
function relevant(pool: FoodPool, c: FoodCandidate, key: NutrientKey): number | null {
  const v = c.nutrients[key]
  if (v === undefined || !(v > 0)) return null
  const q = familiar(c) ? heuristic('familiar-percentile') : heuristic('relevance-percentile')
  const threshold = percentile(pool, key, q)
  if (threshold === undefined || v < threshold) return null
  const p90 = percentile(pool, key, 0.9) ?? threshold
  return Math.min(v / (p90 || 1), 2)
}

function scoreFor(pool: FoodPool, c: FoodCandidate, need: FoodNeed): { score: number; highlights: NutrientKey[] } | null {
  switch (need.kind) {
    case 'nutrient': {
      const s = relevant(pool, c, need.key)
      return s === null ? null : { score: s + familiarityBonus(c), highlights: [need.key] }
    }
    case 'pre-activity': {
      const s = relevant(pool, c, 'carbohydrate')
      if (s === null) return null
      if (need.comfort) {
        const { carbohydrate: cho = 0, fat, fiber } = c.nutrients
        const r = heuristic<{ fatPerCarbohydrate: number; fiberPerCarbohydrate: number }>('comfort-proxy')
        // Unknown fat or fibre can't be judged lighter, so the food isn't offered.
        if (fat === undefined || fiber === undefined || fat > cho * r.fatPerCarbohydrate || fiber > cho * r.fiberPerCarbohydrate) return null
      }
      return { score: s + familiarityBonus(c), highlights: ['carbohydrate'] }
    }
    case 'recovery': {
      const p = relevant(pool, c, 'protein')
      const cho = relevant(pool, c, 'carbohydrate')
      const median = (k: NutrientKey) => percentile(pool, k, 0.5) ?? Infinity
      if (p === null && cho === null) return null
      // Both carbohydrate and protein, each at least at the catalogue median.
      if (!((c.nutrients.protein ?? 0) >= median('protein') && (c.nutrients.carbohydrate ?? 0) >= median('carbohydrate'))) return null
      return { score: (p ?? 0) + (cho ?? 0) + familiarityBonus(c), highlights: ['carbohydrate', 'protein'] }
    }
    case 'portable': {
      if (!c.portable && !(c.origin === 'favorite' || c.origin === 'saved-meal')) return null
      const v = c.nutrients.carbohydrate
      const median = percentile(pool, 'carbohydrate', 0.5)
      if (v === undefined || median === undefined || v < median) return null
      return { score: v / ((percentile(pool, 'carbohydrate', 0.9) ?? v) || 1) + familiarityBonus(c), highlights: ['carbohydrate'] }
    }
    case 'occasion': {
      if (!familiar(c) || !c.occasions.includes(need.occasion)) return null
      return { score: familiarityBonus(c) + (c.origin === 'saved-meal' ? 0.3 : 0), highlights: [] }
    }
    case 'variety': {
      if (need.recentKeys.has(c.key)) return null
      if (familiar(c)) return { score: 1 + familiarityBonus(c), highlights: [] }
      if (c.origin === 'generic' && c.common && c.category && !need.recentCategories.has(c.category) && !MIXED_FOR_VARIETY.has(c.category)) return { score: 0.5, highlights: [] }
      return null
    }
  }
}

const MIXED_FOR_VARIETY = new Set(['Dishes', 'Meals', 'Snacks', 'Baked goods', 'Drinks'])
const SWEET_DRINK = /\b(soda|cola|soft drink|sports drink|energy drink|sweetened|lemonade|fruit drink|punch|smoothie|shake|frappe|tea, iced)\b/i

export interface RankResult {
  foods: RankedFood[]
  /** Foods left out because of a known conflict with a listed restriction. */
  conflicts: number
  /** Mixed foods left out because their ingredients aren't known. */
  unknownIngredients: number
}

/**
 * Rank candidates for a need. Deterministic: ties break on name. At most one
 * catalogue food per category and no repeated food, so ideas stay varied;
 * familiar foods are always allowed.
 */
export function rankFoods(pool: FoodPool, need: FoodNeed, restrictions: RestrictionSet, opts: { exclude?: ReadonlySet<string> } = {}): RankResult {
  let conflicts = 0
  let unknownIngredients = 0
  const scored: RankedFood[] = []
  const seen = new Set<string>()
  for (const c of pool.candidates) {
    if (seen.has(c.key) || opts.exclude?.has(c.key)) continue
    // Catalogue drinks are offered only for a nutrient or before activity, and never sweetened soft,
    // sports or energy drinks (product heuristic; familiar drinks still come through favorites).
    if (c.origin === 'generic' && c.category === 'Drinks' && (!(need.kind === 'nutrient' || need.kind === 'pre-activity') || SWEET_DRINK.test(c.name))) continue
    const s = scoreFor(pool, c, need)
    if (!s) continue
    const screen = screenFood(c, restrictions)
    if (isExcluded(screen)) {
      if (screen.status === 'conflict') conflicts++
      else unknownIngredients++
      continue
    }
    seen.add(c.key)
    scored.push({ food: c, score: s.score, highlights: s.highlights, screen })
  }
  scored.sort((a, b) => b.score - a.score || a.food.name.localeCompare(b.food.name))
  const out: RankedFood[] = []
  const categories = new Set<string>()
  const stems = new Set<string>()
  for (const r of scored) {
    const stem = r.food.name.toLowerCase().split(/[ ,]+/).slice(0, 2).join(' ')
    if (r.food.origin === 'generic') {
      if (r.food.category && categories.has(r.food.category)) continue
      if (stems.has(stem)) continue
      if (r.food.category) categories.add(r.food.category)
    }
    stems.add(stem)
    out.push(r)
  }
  return { foods: out, conflicts, unknownIngredients }
}
