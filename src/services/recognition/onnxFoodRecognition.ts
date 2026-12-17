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
import { cachedManifest, deleteModel, downloadModel, isModelCached, manifestBytes, syncModel } from './modelStore'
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

/**
 * What this device could not do, remembered between visits so a failing model
 * or WebGPU is not retried on every scan (each attempt can cost seconds and a
 * lot of memory). Cleared by Retry / Repair and when the app is updated.
 */
interface DeviceMemory {
  build: string
  gpuFailed?: boolean
  failed?: Partial<Record<ModelKey, string>>
  /** Set while a model loads; still set at the next start means the page was killed loading it (memory). */
  loading?: ModelKey
}
const MEMORY_KEY = 'prosper.recognition.device'
function readMemory(): DeviceMemory {
  try {
    const m = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? 'null') as DeviceMemory | null
    if (m && m.build === __APP_BUILD__) return m
  } catch {
    // unavailable storage: remember nothing
  }
  return { build: __APP_BUILD__ }
}
function writeMemory(m: DeviceMemory) {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(m))
  } catch {
    // ignore
  }
}

/** A script or chunk of this app version is gone from the server: the app was updated while open. */
export const isStaleAssetError = (raw: string) => /dynamically imported module|Importing a module script failed|error loading dynamically|MIME type/i.test(raw)

/** Short, actionable wording for errors from the runtime, the network or the worker. */
export function friendlyError(raw: string, model?: string): string {
  const what = model ? model : 'Food recognition'
  if (isStaleAssetError(raw)) return 'Food recognition couldn’t start because Prosper was updated. Restart Prosper (Settings → About → Update) to finish.'
  if (/memory|allocat|out of range|RangeError|Aborted/i.test(raw)) return `${what} needs more memory than this device has free. Close other apps and tap Retry, or keep one model installed.`
  if (/integrity|incomplete|size mismatch|do not match|Invalid model manifest|protobuf|parse/i.test(raw)) return `${what} files are damaged. Repair it in Settings → Recognition.`
  if (/HTTP|fetch|network|Load failed/i.test(raw)) return `${what} couldn’t be downloaded. Check your connection and tap Retry.`
  if (/not deployed/i.test(raw)) return `${what} isn’t available on this server.`
  return `${what} couldn’t start on this device (${raw.slice(0, 80)}). Tap Retry, or repair it in Settings → Recognition.`
}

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
  private pending = new Map<number, { resolve: (r: { top: FusedLabel[]; nonFood: number; elapsedMs: number; models: ModelKey[] }) => void; reject: (e: Error) => void }>()
  /** Model being loaded by the worker, to attribute a worker crash. */
  private loadingKey: ModelKey | null = null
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
      const loadError = readMemory().failed?.[m.key]
      this.setInstall(
        m.key,
        installed
          ? { state: 'installed', bytes: manifest ? manifestBytes(manifest) : m.approxBytes, ...(loadError ? { loadError } : {}) }
          : failed
            ? cur
            : { state: 'absent' },
      )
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
    this.forget(key)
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
    this.forget(key)
    this.setInstall(key, { state: 'absent' })
    this.restart()
  }

  /** Delete a model's stored files and download them again. Journal data (IndexedDB) is not touched. */
  async repairModel(key: ModelKey): Promise<void> {
    await deleteModel(manifestUrl(key))
    await this.installModel(key)
  }

  /** Allow a model that failed to load to be tried again (next time the scanner starts recognition). */
  retryModel(key: ModelKey): void {
    this.forget(key)
    this.dispose()
    this.setStatus({ state: 'idle' })
    void this.refreshModels()
  }

  /** Forget earlier failures (one model, or all and WebGPU) so the next start tries again. */
  private forget(key?: ModelKey) {
    const m = readMemory()
    if (key) delete m.failed?.[key]
    else {
      delete m.failed
      delete m.gpuFailed
    }
    writeMemory(m)
  }

  private rememberFailure(key: ModelKey, message: string) {
    const m = readMemory()
    m.failed = { ...m.failed, [key]: message }
    writeMemory(m)
    const cur = this.installs[key]
    this.setInstall(key, { state: 'installed', bytes: cur.state === 'installed' ? cur.bytes : modelInfo(key).approxBytes, loadError: message })
  }

  /** Reload the worker with the current set of installed models next time recognition is needed. */
  private restart() {
    if (!this.worker && this.status.state !== 'error') return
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
   * the recommended model first (the scanner's one-tap opt-in). After a
   * failure, nothing is retried until `retry` is passed (the user's Retry).
   */
  prepare(onProgress?: (fraction: number) => void, options: { retry?: boolean } = {}): Promise<void> {
    if (this.ready) return this.ready
    if (this.status.state === 'error' && !options.retry) return Promise.reject(new Error(this.status.message))
    if (options.retry) this.forget()
    this.setStatus({ state: 'downloading', fraction: 0 })
    this.ready = this.start(onProgress)
    this.ready.catch(() => {})
    return this.ready
  }

  private fail(message: string): never {
    this.dispose()
    this.setStatus({ state: 'error', message })
    throw new Error(message)
  }

  private async start(onProgress?: (fraction: number) => void): Promise<void> {
    let installed = await this.installedModels()
    if (!installed.length) {
      await this.installModel(RECOMMENDED_MODEL).catch((e: Error) => this.fail(friendlyError(e.message)))
      installed = [RECOMMENDED_MODEL]
    }
    // Keep stored models in step with this deployment (online; small manifest check).
    for (const key of installed) await syncModel(manifestUrl(key)).catch(() => false)
    const interrupted = readMemory().loading
    if (interrupted) {
      writeMemory({ ...readMemory(), loading: undefined })
      // Prosper was closed or ran out of memory while this model loaded: don't load it again automatically.
      if (installed.includes(interrupted))
        this.rememberFailure(interrupted, `${modelInfo(interrupted).title} didn’t finish loading last time (usually not enough memory). Tap Retry to try again${installed.length > 1 ? ', or keep one model installed' : ''}.`)
    }
    const memory = readMemory()
    const keys = installed.filter((k) => !memory.failed?.[k])
    if (!keys.length) {
      const key = installed[0]
      this.fail(memory.failed?.[key] ?? friendlyError('', modelInfo(key).title))
    }
    try {
      await this.runWorker(keys, !memory.gpuFailed, onProgress)
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      // A crash while one model loads (typically memory): skip that model and start the others once.
      const crashed = this.loadingKey
      const rest = keys.filter((k) => k !== crashed)
      if (crashed && rest.length) {
        this.rememberFailure(crashed, friendlyError(message, modelInfo(crashed).title))
        this.dispose()
        try {
          await this.runWorker(rest, !readMemory().gpuFailed, onProgress)
          return
        } catch (e2) {
          this.fail(friendlyError(e2 instanceof Error ? e2.message : String(e2)))
        }
      }
      if (crashed) {
        const reason = friendlyError(message, modelInfo(crashed).title)
        this.rememberFailure(crashed, reason)
        this.fail(reason)
      }
      this.fail(message)
    }
  }

  private runWorker(keys: ModelKey[], preferGpu: boolean, onProgress?: (fraction: number) => void): Promise<void> {
    this.loadingKey = null
    const worker = new Worker(new URL('./recognition.worker.ts', import.meta.url), { type: 'module' })
    this.worker = worker
    return new Promise<void>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<FromWorker>) => {
        const msg = e.data
        if (msg.type === 'progress') {
          if (msg.phase === 'download') {
            const fraction = msg.total ? msg.loaded / msg.total : 0
            onProgress?.(fraction)
            this.setStatus({ state: 'downloading', fraction })
          } else this.setStatus({ state: 'preparing' })
        } else if (msg.type === 'loading') {
          this.loadingKey = msg.key
          writeMemory({ ...readMemory(), loading: msg.key })
          this.setStatus({ state: 'preparing' })
        } else if (msg.type === 'ready') {
          this.loadingKey = null
          writeMemory({ ...readMemory(), loading: undefined })
          this.loaded = msg.loaded
          if (msg.gpuFailed) writeMemory({ ...readMemory(), gpuFailed: true })
          for (const f of msg.failed) this.rememberFailure(f.key, friendlyError(f.message, modelInfo(f.key).title))
          this.setStatus({ state: 'ready', backend: msg.backend, models: msg.loaded.map((m) => m.key) })
          resolve()
        } else if (msg.type === 'model-failed') {
          this.loaded = this.loaded.filter((m) => m.key !== msg.key)
          this.rememberFailure(msg.key, friendlyError(msg.message, modelInfo(msg.key).title))
        } else if (msg.type === 'result') {
          this.pending.get(msg.id)?.resolve(msg)
          this.pending.delete(msg.id)
        } else if (msg.type === 'error') {
          if (msg.id !== undefined) {
            this.pending.get(msg.id)?.reject(new Error(msg.message))
            this.pending.delete(msg.id)
          } else {
            // Nothing could start. Not remembered per model (it may be the network or an
            // update in progress); the error state itself stops automatic retries.
            this.loadingKey = null
            if (isStaleAssetError(msg.message)) window.dispatchEvent(new Event('prosper:stale-assets'))
            reject(new Error(friendlyError(msg.message)))
          }
        }
      }
      worker.onerror = (e) => {
        e.preventDefault?.()
        const started = this.loadingKey !== null || this.loaded.length > 0
        if (!started && this.status.state !== 'ready') {
          // The worker script itself did not load: almost always an app update that replaced
          // its files while this page was open. Ask the app to finish updating.
          window.dispatchEvent(new Event('prosper:stale-assets'))
          reject(new Error('Food recognition couldn’t start because Prosper was updated. Restart Prosper (Settings → About → Update) to finish.'))
          this.loadingKey = null
          return
        }
        if (this.status.state === 'ready') {
          // Crashed while running (e.g. memory): stop cleanly; the next scan visit needs Retry.
          this.dispose()
          this.setStatus({ state: 'error', message: friendlyError((e as ErrorEvent).message || 'worker stopped') })
          return
        }
        reject(new Error((e as ErrorEvent).message || 'Recognition worker stopped'))
      }
      worker.postMessage({ type: 'init', models: keys.map((key) => ({ key, manifestUrl: manifestUrl(key) })), preferGpu })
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
      new Promise<{ top: FusedLabel[]; nonFood: number; elapsedMs: number; models: ModelKey[] }>((resolve, reject) => {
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
      // The models that analysed this frame (Prepared dishes only runs when a dish is in view).
      modelId: this.loaded.filter((m) => res.models.includes(m.key)).map((m) => m.modelId).join('+'),
      elapsedMs: res.elapsedMs,
    }
  }

  dispose() {
    if (this.loadingKey) writeMemory({ ...readMemory(), loading: undefined })
    this.loadingKey = null
    this.worker?.terminate()
    this.worker = null
    this.ready = null
    this.loaded = []
    for (const p of this.pending.values()) p.reject(new Error('Recognition stopped'))
    this.pending.clear()
  }
}

export const foodRecognition = new OnnxFoodRecognition()
