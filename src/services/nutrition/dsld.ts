/**
 * NIH Office of Dietary Supplements — Dietary Supplement Label Database
 * (DSLD), label API v9: free, no key, public label data transcribed from
 * product labels. Verified Dec 2026 from this project's environment:
 * `access-control-allow-origin: *` on JSON responses (works from GitHub
 * Pages); barcode search via `search-filter?q=<UPC>`; no published rate
 * limit, so requests are limited on this device.
 *
 * DSLD is a transcription, not the bottle in the person's hand: a barcode
 * can match several label versions, formulations change, and entries can
 * carry data-entry errors. So:
 * - a barcode candidate is kept only when its own `upcSku` equals the code;
 * - nothing is chosen automatically, and nothing is saved by a lookup;
 * - amounts are converted only when unit and operator are unambiguous;
 *   anything else stays blank (unknown, never zero) and is flagged;
 * - the person confirms the amounts against their label before saving.
 */
import { matchNutrient, type LabelUnit, type SupplementFacts, type SupplementIngredient } from '../../domain/supplement'
import { servingUnitFromWord } from '../../domain/supplementFactsParser'
import { normalizeGtin } from '../barcode/ean'

export const DSLD_API = 'https://api.ods.od.nih.gov/dsld/v9'
export const DSLD_NAME = 'NIH Dietary Supplement Label Database'

interface DsldQuantity {
  servingSizeOrder?: number
  operator?: string
  quantity?: number | null
  unit?: string
  dailyValueTargetGroup?: Array<{ operator?: string; percent?: number | null }>
}
interface DsldRow {
  name?: string
  quantity?: DsldQuantity[]
  nestedRows?: DsldRow[]
  forms?: Array<{ name?: string; uniiCode?: string | null }>
}
export interface DsldLabel {
  id: number
  fullName?: string
  brandName?: string
  upcSku?: string
  offMarket?: number
  entryDate?: string
  servingsPerContainer?: number | null
  servingSizes?: Array<{ order?: number; minQuantity?: number; maxQuantity?: number; unit?: string }>
  ingredientRows?: DsldRow[]
  otheringredients?: { text?: string | null; ingredients?: Array<{ name?: string }> } | null
}

/** A label from DSLD, converted for review. */
export interface DsldCandidate {
  id: number
  name: string
  brand?: string
  /** Off the market per DSLD (an older label version, usually). */
  offMarket: boolean
  entryDate?: string
  facts: SupplementFacts
  servingRead: boolean
  /** Per ingredient: why it should be checked against the label (undefined = converted cleanly). */
  checks: (string | undefined)[]
}

export interface DsldSummary {
  id: number
  name: string
  brand?: string
  offMarket: boolean
  entryDate?: string
}

export type DsldResult<T> =
  | { status: 'found'; items: T[] }
  | { status: 'not-found' }
  | { status: 'offline' }
  | { status: 'rate-limited'; retryInMs: number }
  | { status: 'error'; message: string }

const UNITS: Record<string, LabelUnit> = {
  mg: 'mg', 'milligram(s)': 'mg', mcg: 'mcg', 'microgram(s)': 'mcg', µg: 'mcg', g: 'g', 'gram(s)': 'g',
  iu: 'IU', 'mcg dfe': 'mcg DFE', 'mcg rae': 'mcg RAE', 'mg ne': 'mg NE',
  kcal: 'kcal', 'calorie(s)': 'kcal', '{calories}': 'kcal', calories: 'kcal',
}
/** Units valid only for one nutrient: anything else is a likely data-entry error. */
const ONLY_FOR: Partial<Record<LabelUnit, string>> = { 'mcg DFE': 'folate', 'mcg RAE': 'vitaminA', 'mg NE': 'niacin' }

const clean = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim()

/** Convert one DSLD label. Pure: tested against recorded API shapes. */
export function dsldToCandidate(label: DsldLabel): DsldCandidate {
  const size = label.servingSizes?.find((s) => (s.order ?? 1) === 1) ?? label.servingSizes?.[0]
  const unit = size?.unit ? servingUnitFromWord(size.unit) : undefined
  const exact = size && size.minQuantity !== undefined && size.minQuantity === size.maxQuantity && size.minQuantity > 0
  const servingRead = Boolean(exact && unit)
  const ingredients: SupplementIngredient[] = []
  const checks: (string | undefined)[] = []
  for (const row of label.ingredientRows ?? []) {
    const name = clean(row.name)
    // Not a separate amount (a share of calories; dropped from labels since 2016).
    if (!name || /^calories from fat$/i.test(name)) continue
    const q = row.quantity?.find((x) => (x.servingSizeOrder ?? 1) === 1)
    const nutrient = matchNutrient(name)
    const seen = new Set<string>()
    const forms = (row.forms ?? [])
      .filter((f) => {
        const k = f.uniiCode || clean(f.name).toLowerCase()
        if (!clean(f.name) || seen.has(k)) return false
        seen.add(k)
        return true
      })
      .map((f) => clean(f.name))
    let check: string | undefined
    const ing: SupplementIngredient = { name, ...(forms.length ? { form: forms.join(', ') } : {}), ...(nutrient ? { nutrient } : {}) }
    const u = q?.unit ? UNITS[q.unit.trim().toLowerCase()] : undefined
    const amount = typeof q?.quantity === 'number' && Number.isFinite(q.quantity) && q.quantity >= 0 ? q.quantity : undefined
    if (q && amount !== undefined && u && (q.operator === '=' || q.operator === '<')) {
      ing.amount = amount
      ing.unit = u
      if (q.operator === '<') ing.qualifier = 'less-than'
      const only = ONLY_FOR[u]
      if (only && nutrient !== only) check = `The database lists this in ${u}, which doesn’t fit ${name}`
    } else if (q && q.unit && q.unit !== 'NP') {
      check = 'The database amount couldn’t be used as printed'
    }
    const dv = q?.dailyValueTargetGroup?.find((g) => g.operator === '=' && typeof g.percent === 'number')
    if (dv && ing.amount !== undefined) ing.dailyValuePercent = dv.percent!
    if (nutrient === 'folate') {
      const fa = row.nestedRows?.find((n) => /^folic acid$/i.test(clean(n.name)))?.quantity?.find((x) => (x.servingSizeOrder ?? 1) === 1)
      if (fa && fa.operator === '=' && typeof fa.quantity === 'number' && fa.unit?.toLowerCase() === 'mcg') ing.folicAcidMcg = fa.quantity
    }
    ingredients.push(ing)
    checks.push(check)
  }
  const other = clean(label.otheringredients?.text) || (label.otheringredients?.ingredients ?? []).map((i) => clean(i.name)).filter(Boolean).join(', ')
  return {
    id: label.id,
    name: clean(label.fullName).slice(0, 200) || 'Supplement',
    ...(clean(label.brandName) ? { brand: clean(label.brandName).slice(0, 100) } : {}),
    offMarket: label.offMarket === 1,
    ...(label.entryDate ? { entryDate: label.entryDate } : {}),
    facts: {
      servingSize: servingRead ? { amount: size!.minQuantity!, unit: unit! } : { amount: 1, unit: 'serving' },
      ...(typeof label.servingsPerContainer === 'number' && label.servingsPerContainer > 0 ? { servingsPerContainer: label.servingsPerContainer } : {}),
      ingredients,
      ...(other ? { otherIngredients: other.slice(0, 2000) } : {}),
    },
    servingRead,
    checks,
  }
}

/** Same GTIN-13 for a DSLD `upcSku` ("0 74312 76274 1") and a scanned code. */
export function sameBarcode(upcSku: string | undefined, gtin: string): boolean {
  const digits = (upcSku ?? '').replace(/\D/g, '')
  if (digits.length < 8) return false
  return normalizeGtin(digits) === normalizeGtin(gtin)
}

/** Client-side limit (no published limit): at most 20 requests a minute from this device, 250 ms apart. */
const WINDOW_MS = 60_000
const MAX_PER_WINDOW = 20
const MIN_GAP_MS = 250
const recent: number[] = []
function wait(now = Date.now()): number {
  while (recent.length && now - recent[0] > WINDOW_MS) recent.shift()
  if (recent.length >= MAX_PER_WINDOW) return WINDOW_MS - (now - recent[0])
  const last = recent.at(-1)
  return last && now - last < MIN_GAP_MS ? MIN_GAP_MS - (now - last) : 0
}
export function resetDsldRateLimit(): void {
  recent.length = 0
}

type Got<T> = { ok: true; body: T } | { ok: false; result: DsldResult<never> }
async function get<T>(path: string): Promise<Got<T>> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, result: { status: 'offline' } }
  const w = wait()
  if (w > MIN_GAP_MS) return { ok: false, result: { status: 'rate-limited', retryInMs: w } }
  if (w > 0) await new Promise((r) => setTimeout(r, w))
  recent.push(Date.now())
  let res: Response
  try {
    res = await fetch(`${DSLD_API}${path}`, { credentials: 'omit', referrerPolicy: 'no-referrer' })
  } catch {
    return { ok: false, result: { status: 'offline' } }
  }
  if (res.status === 404) return { ok: false, result: { status: 'not-found' } }
  if (res.status === 429) return { ok: false, result: { status: 'rate-limited', retryInMs: WINDOW_MS } }
  if (!res.ok) return { ok: false, result: { status: 'error', message: `DSLD returned HTTP ${res.status}` } }
  const body = (await res.json().catch(() => null)) as T | null
  return body === null ? { ok: false, result: { status: 'error', message: 'DSLD returned an unreadable response' } } : { ok: true, body }
}

interface SearchBody {
  hits?: Array<{ _id?: string; _source?: { fullName?: string; brandName?: string; offMarket?: number; entryDate?: string } }>
}
const summaries = (body: SearchBody): DsldSummary[] =>
  (body.hits ?? [])
    .filter((h) => h._id && /^\d+$/.test(h._id))
    .map((h) => ({
      id: Number(h._id),
      name: clean(h._source?.fullName) || 'Supplement',
      ...(clean(h._source?.brandName) ? { brand: clean(h._source?.brandName) } : {}),
      offMarket: h._source?.offMarket === 1,
      ...(h._source?.entryDate ? { entryDate: h._source.entryDate } : {}),
    }))

export async function dsldLabel(id: number): Promise<DsldResult<DsldCandidate>> {
  const r = await get<DsldLabel>(`/label/${encodeURIComponent(String(id))}`)
  if (!r.ok) return r.result
  return typeof r.body.id === 'number' ? { status: 'found', items: [dsldToCandidate(r.body)] } : { status: 'not-found' }
}

/**
 * Labels whose own barcode equals `gtin`. Search matches text across all
 * label fields, so each hit's label is fetched and its `upcSku` compared;
 * on-market and newer labels first. Only the barcode number is sent.
 */
export async function dsldByBarcode(gtin: string, max = 4): Promise<DsldResult<DsldCandidate>> {
  const g = normalizeGtin(gtin)
  if (!g) return { status: 'not-found' }
  const q = g.startsWith('0') ? g.slice(1) : g
  const s = await get<SearchBody>(`/search-filter?q=${encodeURIComponent(q)}&size=${max}`)
  if (!s.ok) return s.result
  const items: DsldCandidate[] = []
  for (const hit of summaries(s.body).slice(0, max)) {
    const r = await get<DsldLabel>(`/label/${hit.id}`)
    if (!r.ok) {
      if (items.length) break
      return r.result
    }
    if (sameBarcode(r.body.upcSku, g)) items.push(dsldToCandidate(r.body))
  }
  items.sort((a, b) => Number(a.offMarket) - Number(b.offMarket) || (b.entryDate ?? '').localeCompare(a.entryDate ?? ''))
  return items.length ? { status: 'found', items } : { status: 'not-found' }
}

/** Brand and product name search (when the barcode isn't found). The search text is sent to DSLD. */
export async function dsldSearch(text: string, size = 8): Promise<DsldResult<DsldSummary>> {
  const q = clean(text).slice(0, 120)
  if (q.length < 3) return { status: 'not-found' }
  const s = await get<SearchBody>(`/search-filter?q=${encodeURIComponent(q)}&size=${size}&sort_by=_score`)
  if (!s.ok) return s.result
  const items = summaries(s.body).sort((a, b) => Number(a.offMarket) - Number(b.offMarket))
  return items.length ? { status: 'found', items } : { status: 'not-found' }
}
