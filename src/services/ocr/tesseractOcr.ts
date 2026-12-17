import type { Worker } from 'tesseract.js'
import { toImageData } from '../image/frames'
import type { Availability, ImageInput } from '../types'
import type { OcrService } from './OcrService'

/** Self-hosted assets (copied by tools/copy-ocr-assets.mjs); never a CDN. */
const assetBase = () => new URL(`${import.meta.env.BASE_URL}ocr/`, location.href).href
/** Long side for OCR input: labels need detail, but more only slows the engine. */
const MAX_SIDE = 1600

let worker: Promise<Worker> | null = null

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

  async recognize(image: ImageInput) {
    await this.prepare()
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
