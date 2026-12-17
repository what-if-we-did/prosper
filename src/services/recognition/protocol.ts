import type { FusedLabel } from './fusion'
import type { ModelKey } from './models'

/** Messages between the page and the recognition worker. */
export type ToWorker =
  | { type: 'init'; models: Array<{ key: ModelKey; manifestUrl: string }>; preferGpu: boolean }
  | { type: 'classify'; id: number; width: number; height: number; data: ArrayBuffer }

export interface LoadedModel {
  key: ModelKey
  modelId: string
  revision: string
  backend: 'webgpu' | 'wasm'
}

export type FromWorker =
  | { type: 'progress'; phase: 'download' | 'prepare'; loaded: number; total: number }
  /** Sent before each model is loaded, so the page knows which model a worker crash belongs to. */
  | { type: 'loading'; key: ModelKey }
  | {
      type: 'ready'
      backend: 'webgpu' | 'wasm'
      downloaded: boolean
      loaded: LoadedModel[]
      /** Models that could not be loaded on this device (e.g. out of memory); the others still run. */
      failed: Array<{ key: ModelKey; message: string }>
      /** WebGPU was available but failed; everything runs on WASM. */
      gpuFailed: boolean
    }
  | { type: 'result'; id: number; top: FusedLabel[]; nonFood: number; elapsedMs: number; models: ModelKey[] }
  /** A loaded model failed while classifying and has been switched off; the others keep running. */
  | { type: 'model-failed'; key: ModelKey; message: string }
  | { type: 'error'; id?: number; message: string }
