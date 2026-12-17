import type { CapabilityService, ImageInput } from '../types'

export type BarcodeFormat = 'ean_13' | 'ean_8' | 'upc_a' | 'upc_e' | 'qr_code' | 'other'

export interface BarcodeDetection {
  format: BarcodeFormat
  rawValue: string
  /** Normalised GTIN-13 (zero-padded), present only when the check digit validates. */
  gtin?: string
}

/**
 * Barcode decoding. Planned order of preference: native BarcodeDetector,
 * then a bundled JavaScript EAN/UPC decoder (iOS and desktop lack the
 * native API). Decoding only — product lookup belongs to
 * NutritionDatabaseService.lookupBarcode.
 */
export interface BarcodeService extends CapabilityService {
  detect(image: ImageInput): Promise<BarcodeDetection[]>
}
