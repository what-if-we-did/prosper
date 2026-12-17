import type { CapabilityService, ImageInput } from '../types'

export interface OcrResult {
  text: string
  /** 0–100 mean word confidence reported by the engine. */
  confidence: number
}

/** On-device text recognition. Images never leave the device. */
export interface OcrService extends CapabilityService {
  /** Download (first time) and start the engine. Safe to call repeatedly. */
  prepare(onProgress?: (stage: 'loading' | 'ready') => void): Promise<void>
  recognize(image: ImageInput): Promise<OcrResult>
  /** Release the engine's memory. */
  dispose?(): Promise<void>
}
