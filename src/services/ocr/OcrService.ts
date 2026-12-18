import type { CapabilityService, ImageInput } from '../types'

export interface OcrLine {
  text: string
  /** 0–100 engine confidence for the line. */
  confidence: number
}

export interface OcrResult {
  text: string
  /** 0–100 mean word confidence reported by the engine. */
  confidence: number
  /** Lines in reading order, with confidence (label profile only). `text` is these joined by newlines. */
  lines?: OcrLine[]
  /** Bright, clipped highlights covered a noticeable part of the label (label profile only). */
  glare?: boolean
  /** Recognition passes run (1 unless the first result was insufficient). */
  passes?: number
}

export interface OcrOptions {
  /**
   * `label`: a printed facts panel. Crops to the text-dense region, keeps
   * more resolution, sharpens, and may run extra passes. Default: the
   * original single pass (food Nutrition Facts scanning is unchanged).
   */
  profile?: 'default' | 'label'
  /** How useful a result is (e.g. rows read). Higher is better. */
  score?: (text: string) => number
  /** A first pass scoring at least this is kept without further passes. */
  enough?: number
  /** Allow extra passes (callers keep them for a deliberate capture, or a frame that nearly read). */
  retry?: boolean
}

/** On-device text recognition. Images never leave the device. */
export interface OcrService extends CapabilityService {
  /** Download (first time) and start the engine. Safe to call repeatedly. */
  prepare(onProgress?: (stage: 'loading' | 'ready') => void): Promise<void>
  recognize(image: ImageInput, options?: OcrOptions): Promise<OcrResult>
  /** Release the engine's memory. */
  dispose?(): Promise<void>
}
