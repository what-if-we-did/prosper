/** Messages between the page and the recognition worker. */
export type ToWorker =
  | { type: 'init'; manifestUrl: string; preferGpu: boolean }
  | { type: 'classify'; id: number; width: number; height: number; data: ArrayBuffer }

export interface RankedLabel {
  index: number
  label: string
  prob: number
}

export type FromWorker =
  | { type: 'progress'; phase: 'download' | 'prepare'; loaded: number; total: number }
  | { type: 'ready'; backend: 'webgpu' | 'wasm'; downloaded: boolean; modelId: string; revision: string }
  | { type: 'result'; id: number; top: RankedLabel[]; elapsedMs: number }
  | { type: 'error'; id?: number; message: string }
