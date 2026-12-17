import { toImageData } from '../image/frames'
import type { Availability, ImageInput } from '../types'
import type { FoodRecognitionService, RecognitionResult, RecognitionStatus } from './FoodRecognitionService'
import { displayName } from './labels'
import { isModelCached } from './modelStore'
import type { FromWorker, RankedLabel } from './protocol'

/** Approximate one-time model download, disclosed before the user opts in (see tools/fetch-model.mjs). */
export const MODEL_DOWNLOAD_BYTES = 93_000_000

const manifestUrl = () => new URL(`${import.meta.env.BASE_URL}models/food101/manifest.json`, location.href).href

/** Below this, the classifier's top answer is not treated as food at all. */
const MIN_FOOD_PROB = 0.15
/** Pixels handed to the worker; the worker resizes to the model's input size. */
const SAMPLE_SIDE = 448

type Status = RecognitionStatus

type Listener = (s: Status) => void

class OnnxFoodRecognition implements FoodRecognitionService {
  readonly descriptor = {
    id: 'swin-food101-int8',
    version: 'onnx-community/swin-finetuned-food101-ONNX',
    license: 'Apache-2.0',
    onDevice: true,
  }

  readonly downloadBytes = MODEL_DOWNLOAD_BYTES
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private nextId = 1
  private pending = new Map<number, { resolve: (r: { top: RankedLabel[]; elapsedMs: number }) => void; reject: (e: Error) => void }>()
  private listeners = new Set<Listener>()
  status: Status = { state: 'idle' }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    fn(this.status)
    return () => this.listeners.delete(fn)
  }

  private setStatus(s: Status) {
    this.status = s
    for (const fn of this.listeners) fn(s)
  }

  async availability(): Promise<Availability> {
    if (this.status.state === 'ready') return { available: true }
    if (await isModelCached(manifestUrl())) return { available: true }
    return { available: false, reason: 'not-loaded', detail: `One-time download of about ${Math.round(MODEL_DOWNLOAD_BYTES / 1e6)} MB` }
  }

  isCached(): Promise<boolean> {
    return isModelCached(manifestUrl())
  }

  prepare(onProgress?: (fraction: number) => void): Promise<void> {
    if (this.ready) return this.ready
    this.setStatus({ state: 'downloading', fraction: 0 })
    this.worker = new Worker(new URL('./recognition.worker.ts', import.meta.url), { type: 'module' })
    this.ready = new Promise<void>((resolve, reject) => {
      this.worker!.onmessage = (e: MessageEvent<FromWorker>) => {
        const msg = e.data
        if (msg.type === 'progress') {
          if (msg.phase === 'download') {
            const fraction = msg.total ? msg.loaded / msg.total : 0
            onProgress?.(fraction)
            this.setStatus({ state: 'downloading', fraction })
          } else this.setStatus({ state: 'preparing' })
        } else if (msg.type === 'ready') {
          this.setStatus({ state: 'ready', backend: msg.backend })
          resolve()
        } else if (msg.type === 'result') {
          this.pending.get(msg.id)?.resolve(msg)
          this.pending.delete(msg.id)
        } else if (msg.type === 'error') {
          if (msg.id !== undefined) {
            this.pending.get(msg.id)?.reject(new Error(msg.message))
            this.pending.delete(msg.id)
          } else {
            this.setStatus({ state: 'error', message: msg.message })
            this.dispose()
            reject(new Error(msg.message))
          }
        }
      }
      this.worker!.onerror = (e) => {
        this.setStatus({ state: 'error', message: e.message || 'Recognition worker failed' })
        this.dispose()
        reject(new Error(e.message))
      }
    })
    this.worker.postMessage({ type: 'init', manifestUrl: manifestUrl(), preferGpu: true })
    return this.ready
  }

  /** Classify an image (ideally the square the viewfinder frames). */
  async recognize(image: ImageInput, options: { maxCandidates?: number } = {}): Promise<RecognitionResult> {
    if (!this.ready || this.status.state !== 'ready') throw new Error('Food recognition is not ready')
    await this.ready
    const img = image instanceof ImageData && image.width === image.height ? image : await toImageData(image, SAMPLE_SIDE, true)
    if (!img) throw new Error('No image to recognise')
    const id = this.nextId++
    const res = await new Promise<{ top: RankedLabel[]; elapsedMs: number }>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      const copy = img.data.slice().buffer
      this.worker!.postMessage({ type: 'classify', id, width: img.width, height: img.height, data: copy }, [copy])
    })
    const candidates = res.top.slice(0, options.maxCandidates ?? 5).map((t) => ({
      labelId: t.label,
      displayName: displayName(t.label),
      confidence: t.prob,
    }))
    return {
      isFood: (candidates[0]?.confidence ?? 0) >= MIN_FOOD_PROB,
      items: candidates.length ? [{ candidates }] : [],
      modelId: this.descriptor.id,
      elapsedMs: res.elapsedMs,
    }
  }

  dispose() {
    this.worker?.terminate()
    this.worker = null
    this.ready = null
    for (const p of this.pending.values()) p.reject(new Error('Recognition stopped'))
    this.pending.clear()
  }
}

export const foodRecognition = new OnnxFoodRecognition()
