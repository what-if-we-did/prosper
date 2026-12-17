import type { CapabilityService, ImageInput } from '../types'

export interface RecognitionCandidate {
  /** Stable label id in the model's vocabulary. */
  labelId: string
  displayName: string
  /** Calibrated 0–1 probability. */
  confidence: number
  /** Link into the nutrition database, when the label maps to a food. */
  foodRef?: { source: string; id: string }
}

export interface RecognizedItem {
  candidates: RecognitionCandidate[]
  /** Normalised region of the image, when the item was localised. */
  region?: { x: number; y: number; width: number; height: number }
  /** Estimated portion, always a suggestion the user can change. */
  portion?: { grams: number; low: number; high: number }
}

export interface RecognitionResult {
  isFood: boolean
  items: RecognizedItem[]
  modelId: string
  elapsedMs: number
}

/**
 * Food recognition from a photo. Must run on the device; results are
 * always suggestions that the user confirms (FoodIdentity.identification
 * status 'suggested' until confirmed). Models load lazily and are cached
 * — never fetched before the user opts in.
 */
export type RecognitionStatus =
  | { state: 'idle' }
  | { state: 'downloading'; fraction: number }
  | { state: 'preparing' }
  | { state: 'ready'; backend: 'webgpu' | 'wasm' }
  | { state: 'error'; message: string }

export interface FoodRecognitionService extends CapabilityService {
  /** Download/initialise model weights; reports progress 0–1. */
  prepare?(onProgress?: (fraction: number) => void): Promise<void>
  /** Approximate one-time download size in bytes, disclosed before `prepare`. */
  readonly downloadBytes?: number
  /** Whether the model is already stored on this device (no download needed). */
  isCached?(): Promise<boolean>
  /** Observe loading state; returns an unsubscribe function. */
  subscribe?(listener: (status: RecognitionStatus) => void): () => void
  recognize(image: ImageInput, options?: { maxCandidates?: number }): Promise<RecognitionResult>
}
