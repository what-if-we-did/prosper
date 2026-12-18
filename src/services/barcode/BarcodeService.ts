import type { CapabilityService, ImageInput } from '../types'

export type BarcodeFormat = 'ean_13' | 'ean_8' | 'upc_a' | 'upc_e' | 'qr_code' | 'other'

export interface BarcodeDetection {
  format: BarcodeFormat
  rawValue: string
  /** Normalised GTIN-13 (zero-padded), present only when the check digit validates. */
  gtin?: string
  /** Which decoder read it: software reads are confirmed by a second agreeing frame. */
  decoder?: 'native' | 'software'
}

export interface DetectOptions {
  /** `live`: a camera frame (cheap passes). `still`: a photo or shutter capture (every pass). Default `still`. */
  effort?: 'live' | 'still'
  /** Live frames: whether software decoding may run when the native detector finds nothing. Default true. */
  fallback?: boolean
  /** Live frames: scan columns this time (callers alternate, to spread the cost). */
  vertical?: boolean
}

/**
 * Barcode decoding: native BarcodeDetector where it exists, with the bundled
 * JavaScript EAN/UPC decoder as the fallback (iOS and desktop lack the native
 * API, and the native one can miss). Decoding only — product lookup belongs to
 * NutritionDatabaseService.lookupBarcode.
 */
export interface BarcodeService extends CapabilityService {
  detect(image: ImageInput, options?: DetectOptions): Promise<BarcodeDetection[]>
}
