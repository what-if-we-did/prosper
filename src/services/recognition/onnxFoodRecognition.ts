import { toImageData } from '../image/frames'
import type { Availability, ImageInput } from '../types'
import type {
  FoodRecognitionService,
  ModelInstallState,
  RecognitionCandidate,
  RecognitionResult,
  RecognitionStatus,
} from './FoodRecognitionService'
import type { FusedLabel, VocabEntry } from './fusion'
import { cachedManifest, deleteModel, downloadModel, isModelCached, manifestBytes } from './modelStore'
import { RECOGNITION_MODELS, modelInfo, type ModelKey } from './models'
import type { FromWorker, LoadedModel } from './protocol'

const manifestUrl = (key: ModelKey) => new URL(`${import.meta.env.BASE_URL}models/${modelInfo(key).dir}/manifest.json`, location.href).href

/** Below this, the top answer is not treated as food at all. */
const MIN_FOOD_PROB = 0.15
/** Above this share of non-food probes, the view is "not food" whatever the top food label. */
const MAX_NON_FOOD = 0.5
/** Pixels handed to the worker; the worker resizes to each model's input size. */
const SAMPLE_SIDE = 448
/** Offered first when no model is installed. */
export const RECOMMENDED_MODEL: ModelKey = 'everyday'

type Listener = (s: RecognitionStatus) => void
type ModelListener = (s: Record<ModelKey, ModelInstallState>) => void

let vocabPromise: Promise<Map<string, VocabEntry>> | null = null
const loadVocab = () =>
  (vocabPromise ??= import('./vocabulary.json').then((m) => new Map((m.default as VocabEntry[]).map((v) => [v.id, v]))))

class OnnxFoodRecognition implements FoodRecognitionService {
  readonly descriptor = {
    id: 'prosper-food-recognition',
    version: 'everyday+dishes',
    license: 'Apache-2.0 (models)',
    onDevice: true,
  }

  readonly downloadBytes = modelInfo(RECOMMENDED_MODEL).approxBytes
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private loaded: LoadedModel[] = []
  private nextId = 1
  private pending = new Map<number, { resolve: (r: { top: FusedLabel[]; nonFood: number; elapsedMs: number }) => void; reject: (e: Error) => void }>()
  private listeners = new Set<Listener>()
  private modelListeners = new Set<ModelListener>()
  private installs = Object.fromEntries(RECOGNITION_MODELS.map((m) => [m.key, { state: 'unknown' }])) as Record<ModelKey, ModelInstallState>
  status: RecognitionStatus = { state: 'idle' }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    fn(this.status)
    return () => this.listeners.delete(fn)
  }

  private setStatus(s: RecognitionStatus) {
    this.status = s
    for (const fn of this.listeners) fn(s)
  }

  // ── Model management (Settings → Recognition) ───────────────────────────

  subscribeModels(fn: ModelListener): () => void {
    this.modelListeners.add(fn)
    fn(this.installs)
    void this.refreshModels()
    return () => this.modelListeners.delete(fn)
  }

  private setInstall(key: ModelKey, s: ModelInstallState) {
    this.installs = { ...this.installs, [key]: s }
    for (const fn of this.modelListeners) fn(this.installs)
  }

  async refreshModels(): Promise<void> {
    for (const m of RECOGNITION_MODELS) {
      const cur = this.installs[m.key]
      if (cur.state === 'downloading') continue
      const url = manifestUrl(m.key)
      const installed = await isModelCached(url)
      const manifest = installed ? await cachedManifest(url) : null
      const failed = cur.state === 'error' && !installed
      this.setInstall(m.key, installed ? { state: 'installed', bytes: manifest ? manifestBytes(manifest) : m.approxBytes } : failed ? cur : { state: 'absent' })
    }
  }

  async installedModels(): Promise<ModelKey[]> {
    const out: ModelKey[] = []
    for (const m of RECOGNITION_MODELS) if (await isModelCached(manifestUrl(m.key))) out.push(m.key)
    return out
  }

  async installModel(key: ModelKey): Promise<void> {
    if (this.installs[key].state === 'downloading') return
    this.setInstall(key, { state: 'downloading', fraction: 0 })
    try {
      const manifest = await downloadModel(manifestUrl(key), (loaded, total) => this.setInstall(key, { state: 'downloading', fraction: total ? loaded / total : 0 }))
      this.setInstall(key, { state: 'installed', bytes: manifestBytes(manifest) })
      this.restart()
    } catch (e) {
      this.setInstall(key, { state: 'error', message: e instanceof Error ? e.message : String(e) })
      throw e
    }
  }

  async removeModel(key: ModelKey): Promise<void> {
    await deleteModel(manifestUrl(key))
    this.setInstall(key, { state: 'absent' })
    this.restart()
  }

  /** Reload the worker with the current set of installed models next time recognition is needed. */
  private restart() {
    if (!this.worker) return
    this.dispose()
    this.setStatus({ state: 'idle' })
  }

  // ── Recognition ──────────────────────────────────────────────────────────

  async availability(): Promise<Availability> {
    if (this.status.state === 'ready') return { available: true }
    if ((await this.installedModels()).length) return { available: true }
    return { available: false, reason: 'not-loaded', detail: `One-time download of about ${Math.round(this.downloadBytes / 1e6)} MB` }
  }

  async isCached(): Promise<boolean> {
    return (await this.installedModels()).length > 0
  }

  /**
   * Load the installed models into the worker. With none installed, downloads
   * the recommended model first (the scanner's one-tap opt-in).
   */
  prepare(onProgress?: (fraction: number) => void): Promise<void> {
    if (this.ready) return this.ready
    this.setStatus({ state: 'downloading', fraction: 0 })
    this.ready = this.start(onProgress)
    this.ready.catch(() => {})
    return this.ready
  }

  private async start(onProgress?: (fraction: number) => void): Promise<void> {
    let keys = await this.installedModels()
    if (!keys.length) {
      await this.installModel(RECOMMENDED_MODEL).catch((e: Error) => {
        this.setStatus({ state: 'error', message: e.message })
        this.ready = null
        throw e
      })
      keys = [RECOMMENDED_MODEL]
    }
    const worker = new Worker(new URL('./recognition.worker.ts', import.meta.url), { type: 'module' })
    this.worker = worker
    await new Promise<void>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<FromWorker>) => {
        const msg = e.data
        if (msg.type === 'progress') {
          if (msg.phase === 'download') {
            const fraction = msg.total ? msg.loaded / msg.total : 0
            onProgress?.(fraction)
            this.setStatus({ state: 'downloading', fraction })
          } else this.setStatus({ state: 'preparing' })
        } else if (msg.type === 'ready') {
          this.loaded = msg.loaded
          for (const f of msg.failed) this.setInstall(f.key, { state: 'installed', bytes: modelInfo(f.key).approxBytes, loadError: f.message })
          this.setStatus({ state: 'ready', backend: msg.backend, models: msg.loaded.map((m) => m.key) })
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
      worker.onerror = (e) => {
        this.setStatus({ state: 'error', message: e.message || 'Recognition worker failed' })
        this.dispose()
        reject(new Error(e.message))
      }
      worker.postMessage({ type: 'init', models: keys.map((key) => ({ key, manifestUrl: manifestUrl(key) })), preferGpu: true })
    })
  }

  /** Classify an image (ideally the square the viewfinder frames). */
  async recognize(image: ImageInput, options: { maxCandidates?: number } = {}): Promise<RecognitionResult> {
    if (!this.ready || this.status.state !== 'ready') throw new Error('Food recognition is not ready')
    await this.ready
    const img = image instanceof ImageData && image.width === image.height ? image : await toImageData(image, SAMPLE_SIDE, true)
    if (!img) throw new Error('No image to recognise')
    const id = this.nextId++
    const [res, vocab] = await Promise.all([
      new Promise<{ top: FusedLabel[]; nonFood: number; elapsedMs: number }>((resolve, reject) => {
        this.pending.set(id, { resolve, reject })
        const copy = img.data.slice().buffer
        this.worker!.postMessage({ type: 'classify', id, width: img.width, height: img.height, data: copy }, [copy])
      }),
      loadVocab(),
    ])
    const candidates: RecognitionCandidate[] = res.top.slice(0, options.maxCandidates ?? 5).map((t) => {
      const v = vocab.get(t.id)
      return {
        labelId: t.id,
        displayName: v?.name ?? t.id,
        confidence: t.prob,
        ...(v?.f101 ? { f101: v.f101 } : {}),
        foodRef: { source: 'prosper-generic', id: v?.food ?? t.id },
      }
    })
    return {
      isFood: (candidates[0]?.confidence ?? 0) >= MIN_FOOD_PROB && res.nonFood < MAX_NON_FOOD,
      items: candidates.length ? [{ candidates }] : [],
      modelId: this.loaded.map((m) => m.modelId).join('+'),
      elapsedMs: res.elapsedMs,
    }
  }

  dispose() {
    this.worker?.terminate()
    this.worker = null
    this.ready = null
    this.loaded = []
    for (const p of this.pending.values()) p.reject(new Error('Recognition stopped'))
    this.pending.clear()
  }
}

export const foodRecognition = new OnnxFoodRecognition()
