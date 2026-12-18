import { toImageData } from '../image/frames'
import type { Availability, ImageInput } from '../types'
import type { BarcodeDetection, BarcodeFormat, BarcodeService, DetectOptions } from './BarcodeService'
import { normalizeGtin, scanImage } from './ean'

interface NativeDetector {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string; format: string }>>
}
declare const BarcodeDetector: {
  new (opts: { formats: string[] }): NativeDetector
  getSupportedFormats(): Promise<string[]>
}

const RETAIL = ['ean_13', 'ean_8', 'upc_a', 'upc_e']
let native: Promise<NativeDetector | null> | null = null

function nativeDetector(): Promise<NativeDetector | null> {
  native ??= (async () => {
    try {
      if (!('BarcodeDetector' in globalThis)) return null
      const supported = await BarcodeDetector.getSupportedFormats()
      const formats = RETAIL.filter((f) => supported.includes(f))
      return formats.length ? new BarcodeDetector({ formats }) : null
    } catch {
      return null
    }
  })()
  return native
}

const FORMAT_MAP: Record<string, BarcodeFormat> = {
  ean_13: 'ean_13',
  ean_8: 'ean_8',
  upc_a: 'upc_a',
  upc_e: 'upc_e',
  'EAN-13': 'ean_13',
  'EAN-8': 'ean_8',
  'UPC-A': 'upc_a',
  'UPC-E': 'upc_e',
}

/** Long side for software decoding: live frames stay moderate; stills keep more detail for small codes. */
const LIVE_SIDE = 1280
const STILL_SIDE = 1600

/**
 * Retail barcode decoding: the native BarcodeDetector where it exists
 * (Android Chrome), falling back to the bundled EAN/UPC scanline decoder when
 * it finds nothing valid or fails, and on its own elsewhere (iOS, desktop).
 * Only check-digit-valid codes are returned.
 */
export const browserBarcode: BarcodeService & { usesNativeDetector(): Promise<boolean> } = {
  descriptor: { id: 'browser-barcode', version: '2', license: 'MIT (decoder ported from NutriLens)', onDevice: true },

  async availability(): Promise<Availability> {
    return { available: true }
  },

  async usesNativeDetector() {
    return (await nativeDetector()) !== null
  },

  async detect(image: ImageInput, options: DetectOptions = {}): Promise<BarcodeDetection[]> {
    const effort = options.effort ?? 'still'
    const det = await nativeDetector()
    if (det) {
      try {
        const source = 'blob' in image && 'capturedAt' in image ? image.blob : image
        const found = (await det.detect(source as ImageBitmapSource))
          .map((c): BarcodeDetection => {
            const format = FORMAT_MAP[c.format] ?? 'other'
            return { format, rawValue: c.rawValue, gtin: normalizeGtin(c.rawValue, c.format) ?? undefined, decoder: 'native' }
          })
          .filter((d) => d.gtin)
        if (found.length) return found
      } catch {
        // Fall through to the software decoder.
      }
      if (effort === 'live' && options.fallback === false) return []
    }
    const img = await toImageData(image, effort === 'live' ? LIVE_SIDE : STILL_SIDE)
    if (!img) return []
    const hit = scanImage(img, effort, { vertical: options.vertical })
    if (!hit) return []
    const format = FORMAT_MAP[hit.format]
    const gtin = normalizeGtin(hit.code, format) ?? undefined
    return gtin ? [{ format, rawValue: hit.code, gtin, decoder: 'software' }] : []
  },
}
