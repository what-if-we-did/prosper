/**
 * Complete Plate on the page: keeps one photo in memory (never stored),
 * crops regions of its centred square and runs the already-loaded
 * recognition models on them one at a time (no concurrent inference).
 */
import { draftFromReference, type EntryDraft } from '../../domain/entryDraft'
import { getServices, type RecognitionCandidate } from '../../services'
import { mergePlate, PLATE_REGIONS, WHOLE, type Box, type PlateResult, type RegionResult } from '../../services/recognition/plate'

/** Pixels per crop handed to the worker (models resize to 224/256). */
const CROP_SIDE = 336

export interface PlatePhoto {
  bitmap: ImageBitmap
  /** Centred square in bitmap pixels. */
  sx: number
  sy: number
  side: number
}

export async function loadPhoto(blob: Blob): Promise<PlatePhoto> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  const side = Math.min(bitmap.width, bitmap.height)
  return { bitmap, sx: (bitmap.width - side) / 2, sy: (bitmap.height - side) / 2, side }
}

export function releasePhoto(p: PlatePhoto | null) {
  p?.bitmap.close()
}

function crop(p: PlatePhoto, box: Box): ImageData {
  const canvas = new OffscreenCanvas(CROP_SIDE, CROP_SIDE)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  // Regions are square in the square photo; a user-drawn box is padded to a square around its centre.
  const s = Math.max(box.width, box.height)
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const x = Math.min(Math.max(cx - s / 2, 0), 1 - Math.min(s, 1))
  const y = Math.min(Math.max(cy - s / 2, 0), 1 - Math.min(s, 1))
  const side = Math.min(s, 1) * p.side
  ctx.drawImage(p.bitmap, p.sx + x * p.side, p.sy + y * p.side, side, side, 0, 0, CROP_SIDE, CROP_SIDE)
  return ctx.getImageData(0, 0, CROP_SIDE, CROP_SIDE)
}

export async function recognizeRegion(p: PlatePhoto, box: Box): Promise<RegionResult> {
  const r = await getServices().recognition.recognize(crop(p, box), { maxCandidates: 4 })
  return { box, isFood: r.isFood, candidates: r.items[0]?.candidates ?? [] }
}

/** Whole photo plus each region, sequentially. Stops early when `signal` aborts. */
export async function analysePlate(p: PlatePhoto, onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<PlateResult> {
  const total = PLATE_REGIONS.length + 1
  const whole = await recognizeRegion(p, WHOLE)
  onProgress(1, total)
  const regions: RegionResult[] = []
  for (const box of PLATE_REGIONS) {
    if (signal.aborted) break
    regions.push(await recognizeRegion(p, box))
    onProgress(regions.length + 1, total)
  }
  return mergePlate(whole, regions)
}

/** A recognised food as an entry draft: generic USDA values and its first household portion (an estimate). */
export async function draftFor(c: RecognitionCandidate, system: 'us' | 'metric', modelId = 'plate'): Promise<EntryDraft> {
  const generic = await getServices().nutritionDb.genericForLabel?.(c.foodRef?.id ?? c.labelId).catch(() => null)
  return draftFromReference(generic?.name ?? c.displayName, generic?.reference, {
    system,
    identity: { method: 'recognition', labelId: c.labelId, confidence: c.confidence, modelId, ...(c.f101 ? { f101: c.f101 } : {}) },
  })
}
