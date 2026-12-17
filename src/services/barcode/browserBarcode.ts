import { toImageData } from '../image/frames'
import type { Availability, ImageInput } from '../types'
import type { BarcodeDetection, BarcodeFormat, BarcodeService } from './BarcodeService'
import { decodeImage, normalizeGtin } from './ean'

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
}

/**
 * Retail barcode decoding: the native BarcodeDetector where it exists
 * (Android Chrome), otherwise the bundled EAN/UPC scanline decoder
 * (iOS, desktop). Only check-digit-valid codes are returned.
 */
export const browserBarcode: BarcodeService & { usesNativeDetector(): Promise<boolean> } = {
  descriptor: { id: 'browser-barcode', version: '1', license: 'MIT (decoder ported from NutriLens)', onDevice: true },

  async availability(): Promise<Availability> {
    return { available: true }
  },

  async usesNativeDetector() {
    return (await nativeDetector()) !== null
  },

  async detect(image: ImageInput): Promise<BarcodeDetection[]> {
    const det = await nativeDetector()
    if (det) {
      const source = 'blob' in image && 'capturedAt' in image ? image.blob : image
      const found = await det.detect(source as ImageBitmapSource)
      return found
        .map((c) => {
          const format = FORMAT_MAP[c.format] ?? 'other'
          return { format, rawValue: c.rawValue, gtin: normalizeGtin(c.rawValue, c.format) ?? undefined }
        })
        .filter((d) => d.gtin)
    }
    // Software path: sample the central band at a moderate width.
    const img = await toImageData(image, 960)
    if (!img) return []
    const hit = decodeImage(img, { rows: 25 })
    if (!hit) return []
    const gtin = normalizeGtin(hit.code) ?? undefined
    return gtin ? [{ format: FORMAT_MAP[hit.format], rawValue: hit.code, gtin }] : []
  },
}
