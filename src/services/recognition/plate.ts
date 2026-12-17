/**
 * Complete Plate: several foods from one photo, using the installed
 * recognition models on regions of the image (no additional model).
 *
 * The photo's centred square is classified as a whole and as a few
 * overlapping regions (`PLATE_REGIONS`). Each region contributes at most its
 * own top answer; alternative answers for the same region are only offered as
 * corrections, never as separate foods. Regions that agree are merged, and
 * strongly overlapping regions keep the more confident answer. When the whole
 * photo is confidently one dish and the regions mostly agree, it stays one
 * food (a burger is not decomposed into bun and patty).
 */
import type { RecognitionCandidate } from './FoodRecognitionService'

/** Normalised box (0–1) within the analysed square. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

export interface RegionResult {
  box: Box
  isFood: boolean
  candidates: RecognitionCandidate[]
}

export interface PlateItem {
  box: Box
  /** Best first; the rest are this region's alternatives (corrections only). */
  candidates: RecognitionCandidate[]
  confidence: number
  /** Selected by the user rather than found automatically. */
  manual?: boolean
}

export interface PlateResult {
  items: PlateItem[]
  /** The photo was kept as one mixed dish. */
  mixed: boolean
}

/** Four overlapping quadrants and the centre: five extra inferences per photo. */
export const PLATE_REGIONS: Box[] = [
  { x: 0, y: 0, width: 0.6, height: 0.6 },
  { x: 0.4, y: 0, width: 0.6, height: 0.6 },
  { x: 0, y: 0.4, width: 0.6, height: 0.6 },
  { x: 0.4, y: 0.4, width: 0.6, height: 0.6 },
  { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
]
export const WHOLE: Box = { x: 0, y: 0, width: 1, height: 1 }

/** A region's answer must be at least this confident to count as a food. */
export const MIN_REGION_CONFIDENCE = 0.2
/** Whole-photo dish confidence above which the plate is kept as one mixed dish (if regions agree). */
export const MIXED_DISH_CONFIDENCE = 0.45
/** Different foods whose regions overlap more than this are the same spot: keep the more confident. */
export const SAME_SPOT_IOU = 0.6
export const MAX_PLATE_ITEMS = 6

export function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.width, b.x + b.width)
  const y2 = Math.min(a.y + a.height, b.y + b.height)
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  const union = a.width * a.height + b.width * b.height - inter
  return union > 0 ? inter / union : 0
}

function unionBox(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y }
}

const top = (r: RegionResult) => r.candidates[0]
const usable = (r: RegionResult) => r.isFood && (top(r)?.confidence ?? 0) >= MIN_REGION_CONFIDENCE

/** Merge whole-photo and region results into distinct foods. */
export function mergePlate(whole: RegionResult | null, regions: RegionResult[]): PlateResult {
  const found = regions.filter(usable)
  const w = whole && usable(whole) ? top(whole) : undefined

  // One mixed dish: the whole photo is confidently a prepared dish and most regions agree.
  if (w && w.f101 && w.confidence >= MIXED_DISH_CONFIDENCE) {
    const agree = found.filter((r) => top(r).labelId === w.labelId).length
    if (agree * 2 >= found.length) return { items: [{ box: WHOLE, candidates: whole!.candidates, confidence: w.confidence }], mixed: true }
  }

  // Same food in several regions → one item covering them.
  const byLabel = new Map<string, PlateItem>()
  for (const r of found) {
    const c = top(r)
    const prev = byLabel.get(c.labelId)
    if (!prev) byLabel.set(c.labelId, { box: r.box, candidates: r.candidates, confidence: c.confidence })
    else
      byLabel.set(c.labelId, {
        box: unionBox(prev.box, r.box),
        candidates: c.confidence > prev.confidence ? r.candidates : prev.candidates,
        confidence: Math.max(prev.confidence, c.confidence),
      })
  }
  // The whole photo can name something no region isolated (e.g. a drink at the edge of every crop).
  if (w && !byLabel.has(w.labelId) && byLabel.size === 0) byLabel.set(w.labelId, { box: WHOLE, candidates: whole!.candidates, confidence: w.confidence })

  // Different answers for (almost) the same spot: keep the more confident one.
  const items = [...byLabel.values()].sort((a, b) => b.confidence - a.confidence)
  const kept: PlateItem[] = []
  for (const item of items) if (!kept.some((k) => iou(k.box, item.box) > SAME_SPOT_IOU)) kept.push(item)
  return { items: kept.slice(0, MAX_PLATE_ITEMS), mixed: false }
}

/** Add a user-selected region's answer unless that food is already listed. */
export function addManualRegion(result: PlateResult, region: RegionResult): { result: PlateResult; duplicate: boolean } {
  const c = top(region)
  if (!c) return { result, duplicate: false }
  if (result.items.some((i) => i.candidates[0]?.labelId === c.labelId)) return { result, duplicate: true }
  return {
    result: { ...result, items: [...result.items, { box: region.box, candidates: region.candidates, confidence: c.confidence, manual: true }] },
    duplicate: false,
  }
}
