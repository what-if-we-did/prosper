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
}

export type FromWorker =
  | { type: 'progress'; phase: 'download' | 'prepare'; loaded: number; total: number }
  | {
      type: 'ready'
      backend: 'webgpu' | 'wasm'
      downloaded: boolean
      loaded: LoadedModel[]
      /** Models that could not be loaded on this device (e.g. out of memory); the others still run. */
      failed: Array<{ key: ModelKey; message: string }>
    }
  | { type: 'result'; id: number; top: FusedLabel[]; nonFood: number; elapsedMs: number }
  | { type: 'error'; id?: number; message: string }
