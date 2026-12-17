import type { CapabilityService, ImageInput } from '../types'
import type { ModelKey } from './models'

export interface RecognitionCandidate {
  /** Stable label id in the model's vocabulary. */
  labelId: string
  displayName: string
  /** 0–1 probability (not calibrated against real-world accuracy). */
  confidence: number
  /** Food-101 class name, when the label is one of the 101 dishes. */
  f101?: string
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
  | { state: 'ready'; backend: 'webgpu' | 'wasm'; models?: string[] }
  | { state: 'error'; message: string }

/** Whether a model is on this device (Settings → Recognition). */
export type ModelInstallState =
  | { state: 'unknown' }
  | { state: 'absent' }
  | { state: 'downloading'; fraction: number }
  /** `loadError`: stored, but this device could not load it (recognition falls back to the other model). */
  | { state: 'installed'; bytes: number; loadError?: string }
  | { state: 'error'; message: string }

export interface FoodRecognitionService extends CapabilityService {
  /**
   * Download/initialise model weights; reports progress 0–1. After a failure
   * it rejects immediately unless `retry` is set (the user's Retry).
   */
  prepare?(onProgress?: (fraction: number) => void, options?: { retry?: boolean }): Promise<void>
  /** Approximate one-time download size in bytes, disclosed before `prepare`. */
  readonly downloadBytes?: number
  /** Whether the model is already stored on this device (no download needed). */
  isCached?(): Promise<boolean>
  /** Observe loading state; returns an unsubscribe function. */
  subscribe?(listener: (status: RecognitionStatus) => void): () => void
  recognize(image: ImageInput, options?: { maxCandidates?: number }): Promise<RecognitionResult>
  /** Model management: observe, download and remove individual models. */
  subscribeModels?(listener: (s: Record<ModelKey, ModelInstallState>) => void): () => void
  installModel?(key: ModelKey): Promise<void>
  removeModel?(key: ModelKey): Promise<void>
  /** Delete a model's files and download them again (journal untouched). */
  repairModel?(key: ModelKey): Promise<void>
  /** Clear a model's load failure so the scanner tries it again. */
  retryModel?(key: ModelKey): void
}
