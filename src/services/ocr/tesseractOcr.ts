import type { Worker } from 'tesseract.js'
import { toImageData } from '../image/frames'
import { adaptiveThreshold, downsample, GLARE_ABOVE, glareFraction, sharpen, stretch, textRegion, toGrey, type Grey } from '../image/labelImage'
import type { Availability, ImageInput } from '../types'
import type { OcrLine, OcrOptions, OcrResult, OcrService } from './OcrService'

/** Self-hosted assets (copied by tools/copy-ocr-assets.mjs); never a CDN. */
const assetBase = () => new URL(`${import.meta.env.BASE_URL}ocr/`, location.href).href
/** Long side for OCR input: labels need detail, but more only slows the engine. */
const MAX_SIDE = 1600
/**
 * Label profile: decode the photo with more detail, crop to the text, then
 * size the crop so small print is large enough for the engine (at most 2×
 * upscaling, capped for speed).
 */
const LABEL_SOURCE_SIDE = 2400
const LABEL_MIN_SIDE = 1600
const LABEL_MAX_SIDE = 2200

let worker: Promise<Worker> | null = null
type Psm = '3' | '4' | '6'

async function createEngine(): Promise<Worker> {
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  const base = assetBase()
  const w = await createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: `${base}worker.min.js`,
    corePath: base,
    langPath: base,
    gzip: true,
    // The service worker caches these files; no second copy in IndexedDB.
    cacheMethod: 'none',
  })
  await w.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: '1' })
  return w
}

/** Grey, contrast-stretched canvas: helps Tesseract with glossy, low-contrast packs. */
function toCanvas(img: ImageData): HTMLCanvasElement {
  const d = img.data
  let lo = 255
  let hi = 0
  const grey = new Uint8ClampedArray(d.length / 4)
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000
    grey[j] = g
    if (g < lo) lo = g
    if (g > hi) hi = g
  }
  const span = Math.max(1, hi - lo)
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const v = ((grey[j] - lo) * 255) / span
    d[i] = d[i + 1] = d[i + 2] = v
  }
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  c.getContext('2d')!.putImageData(img, 0, 0)
  return c
}

function greyCanvas(g: Grey): HTMLCanvasElement {
  const img = new ImageData(g.width, g.height)
  for (let i = 0, j = 0; j < g.data.length; i += 4, j++) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g.data[j]
    img.data[i + 3] = 255
  }
  const c = document.createElement('canvas')
  c.width = g.width
  c.height = g.height
  c.getContext('2d')!.putImageData(img, 0, 0)
  return c
}

/** Crop to the label's text and resize it for reading. Returns the stretched grey plane and whether glare was seen. */
function labelPlane(img: ImageData): { grey: Grey; glare: boolean } {
  const full = toGrey(img)
  const { grey: small, factor } = downsample(full, 480)
  const box = textRegion(small)
  const sx = box ? box.x * factor : 0
  const sy = box ? box.y * factor : 0
  const sw = box ? Math.min(img.width - sx, box.w * factor) : img.width
  const sh = box ? Math.min(img.height - sy, box.h * factor) : img.height
  const long = Math.max(sw, sh)
  const scale = Math.min(2, Math.max(1, LABEL_MIN_SIDE / long), LABEL_MAX_SIDE / long)
  const dw = Math.max(1, Math.round(sw * scale))
  const dh = Math.max(1, Math.round(sh * scale))
  const src = document.createElement('canvas')
  src.width = img.width
  src.height = img.height
  src.getContext('2d')!.putImageData(img, 0, 0)
  const dst = document.createElement('canvas')
  dst.width = dw
  dst.height = dh
  const ctx = dst.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh)
  const grey = toGrey(ctx.getImageData(0, 0, dw, dh))
  const glare = glareFraction(grey) > GLARE_ABOVE
  stretch(grey)
  return { grey, glare }
}

async function read(canvas: HTMLCanvasElement, psm: Psm): Promise<OcrResult> {
  const w = await worker!
  if (psm !== '3') await w.setParameters({ tessedit_pageseg_mode: psm as never })
  try {
    const { data } = await w.recognize(canvas, {}, { text: true, blocks: true })
    const lines: OcrLine[] = []
    for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) lines.push({ text: l.text.replace(/\s+$/, ''), confidence: l.confidence })
    return lines.length
      ? { text: lines.map((l) => l.text).join('\n'), confidence: data.confidence ?? 0, lines }
      : { text: data.text ?? '', confidence: data.confidence ?? 0 }
  } finally {
    if (psm !== '3') await w.setParameters({ tessedit_pageseg_mode: '3' as never })
  }
}

/**
 * Label reading in passes, stopping as soon as one is good enough:
 * 1. cropped, stretched, lightly sharpened grey, automatic layout;
 * 2. adaptive threshold (uneven light), read as one block of rows;
 * 3. sharpened grey read as a single column.
 * Passes 2–3 run only when allowed and the earlier result scored below `enough`.
 */
async function recognizeLabel(img: ImageData, options: OcrOptions): Promise<OcrResult> {
  const { grey, glare } = labelPlane(img)
  const score = options.score ?? (() => 0)
  const enough = options.enough ?? Infinity
  const sharp = greyCanvas(sharpen(grey))
  let best = await read(sharp, '3')
  let bestScore = score(best.text)
  let passes = 1
  if (options.retry) {
    const later: Array<() => Promise<OcrResult>> = [() => read(greyCanvas(adaptiveThreshold(grey)), '6'), () => read(sharp, '4')]
    for (const next of later) {
      if (bestScore >= enough) break
      const r = await next()
      passes++
      const s = score(r.text)
      if (s > bestScore || (s === bestScore && r.confidence > best.confidence)) {
        best = r
        bestScore = s
      }
    }
  }
  return { ...best, glare, passes }
}

export const tesseractOcr: OcrService = {
  descriptor: { id: 'tesseract-eng-lstm', version: '7.0.0', onDevice: true },

  async availability(): Promise<Availability> {
    return typeof WebAssembly === 'object' ? { available: true } : { available: false, reason: 'unsupported', detail: 'WebAssembly is not available' }
  },

  async prepare(onProgress) {
    onProgress?.('loading')
    worker ??= createEngine().catch((e) => {
      worker = null
      throw e
    })
    await worker
    onProgress?.('ready')
  },

  async recognize(image: ImageInput, options: OcrOptions = {}) {
    await this.prepare()
    if (options.profile === 'label') {
      const img = await toImageData(image, LABEL_SOURCE_SIDE)
      if (!img) throw new Error('Could not read the image')
      return recognizeLabel(img, options)
    }
    const img = await toImageData(image, MAX_SIDE)
    if (!img) throw new Error('Could not read the image')
    const { data } = await (await worker!).recognize(toCanvas(img))
    return { text: data.text ?? '', confidence: data.confidence ?? 0 }
  },

  async dispose() {
    const w = worker
    worker = null
    if (w) await (await w).terminate()
  },
}
