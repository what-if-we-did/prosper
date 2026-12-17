/// <reference lib="webworker" />
/**
 * Food recognition worker: loads the installed models once and classifies
 * frames off the main thread. Images arrive as raw pixels, are classified and
 * discarded — nothing is stored or sent anywhere.
 *
 * Each model is isolated: it is loaded, warmed up and run on its own, and a
 * model that fails (out of memory, an operator the GPU backend cannot run…)
 * is switched off while the others keep working. WebGPU is tried first when
 * available; any WebGPU failure falls back to WASM for that model.
 */
import type { InferenceSession, Tensor } from 'onnxruntime-web'
import { fuse, seesDish, zeroShotProbs, type VocabEntry } from './fusion'
import { fetchManifest, loadEmbeddings, loadModelBytes, manifestBytes, type ModelManifest } from './modelStore'
import type { ModelKey } from './models'
import { resizeBicubic, softmax, toTensor } from './preprocess'
import type { FromWorker, LoadedModel, ToWorker } from './protocol'
import vocabulary from './vocabulary.json'

type Ort = typeof import('onnxruntime-web')
type Backend = 'webgpu' | 'wasm'

interface Head {
  key: ModelKey
  manifestUrl: string
  manifest: ModelManifest
  session: InferenceSession
  backend: Backend
  embeddings?: Float32Array
}

const post = (msg: FromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg)

let ort: Ort | null = null
let gpu = false
let gpuFailed = false
let heads: Head[] = []
let initPromise: Promise<void> | null = null
const vocab = vocabulary as VocabEntry[]

/** Everyday foods' top labels checked for a dish before the dishes model is run. */
const DISH_CHECK_TOP = 5

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err))

async function hasWebGpu(): Promise<boolean> {
  try {
    const g = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
    return Boolean(g && (await g.requestAdapter()))
  } catch {
    return false
  }
}

/** Load ONNX Runtime: the WebGPU build when it can start, otherwise the smaller WASM-only build. */
async function loadRuntime(preferGpu: boolean): Promise<void> {
  gpu = preferGpu && (await hasWebGpu())
  if (gpu) {
    try {
      ort = await import('onnxruntime-web/webgpu')
    } catch {
      gpu = false
      gpuFailed = true
    }
  }
  ort ??= await import('onnxruntime-web/wasm')
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
}

/** One inference on a blank image: proves the model runs on this backend before the first real frame. */
async function warmUp(head: Omit<Head, 'backend'>): Promise<void> {
  const { size } = head.manifest.input
  const blank = new Uint8ClampedArray(size * size * 4).fill(128)
  await runHead(head, { data: blank, width: size, height: size })
}

async function createSession(bytes: Uint8Array, backend: Backend): Promise<InferenceSession> {
  return ort!.InferenceSession.create(bytes, { executionProviders: [backend], graphOptimizationLevel: 'all' })
}

async function loadHead(key: ModelKey, manifestUrl: string, manifest: ModelManifest, onBytes: (n: number) => void): Promise<{ head: Head; downloaded: boolean }> {
  const r = await loadModelBytes(manifestUrl, manifest, onBytes)
  const embeddings = manifest.kind === 'zero-shot' ? await loadEmbeddings(manifestUrl, manifest) : undefined
  const base = { key, manifestUrl, manifest, embeddings }
  if (gpu) {
    let session: InferenceSession | null = null
    try {
      session = await createSession(r.bytes, 'webgpu')
      await warmUp({ ...base, session })
      return { head: { ...base, session, backend: 'webgpu' }, downloaded: r.downloaded }
    } catch {
      // WebGPU could not build or run this model (e.g. an unsupported operator): use WASM.
      await session?.release().catch(() => {})
      gpuFailed = true
    }
  }
  const session = await createSession(r.bytes, 'wasm')
  try {
    await warmUp({ ...base, session })
  } catch (err) {
    await session.release().catch(() => {})
    throw err
  }
  return { head: { ...base, session, backend: 'wasm' }, downloaded: r.downloaded }
}

async function init(models: Array<{ key: ModelKey; manifestUrl: string }>, preferGpu: boolean): Promise<void> {
  const manifests: Array<{ key: ModelKey; manifestUrl: string; manifest: ModelManifest }> = []
  const failed: Array<{ key: ModelKey; message: string }> = []
  for (const m of models) {
    try {
      manifests.push({ ...m, manifest: await fetchManifest(m.manifestUrl) })
    } catch (err) {
      failed.push({ key: m.key, message: errorText(err) })
    }
  }
  const total = manifests.reduce((n, m) => n + manifestBytes(m.manifest), 0)
  let done = 0
  let downloaded = false
  if (manifests.length) await loadRuntime(preferGpu)

  const loaded: LoadedModel[] = []
  for (const { key, manifestUrl, manifest } of manifests) {
    post({ type: 'loading', key })
    try {
      const r = await loadHead(key, manifestUrl, manifest, (n) => post({ type: 'progress', phase: 'download', loaded: done + n, total }))
      downloaded ||= r.downloaded
      heads.push(r.head)
      loaded.push({ key, modelId: manifest.id, revision: manifest.revision, backend: r.head.backend })
    } catch (err) {
      failed.push({ key, message: errorText(err) })
    }
    done += manifestBytes(manifest)
    post({ type: 'progress', phase: 'prepare', loaded: done, total })
  }
  if (!heads.length) throw new Error(failed[0]?.message ?? 'No recognition model is installed')
  const backend: Backend = heads.some((h) => h.backend === 'webgpu') ? 'webgpu' : 'wasm'
  post({ type: 'ready', backend, downloaded, loaded, failed, gpuFailed })
}

async function runHead(head: Omit<Head, 'backend'>, pixels: { data: Uint8ClampedArray; width: number; height: number }): Promise<Float32Array> {
  const { size, mean, std } = head.manifest.input
  const resized = pixels.width === size && pixels.height === size ? pixels : resizeBicubic(pixels, size, size)
  const t = toTensor(resized, mean, std)
  const input = new ort!.Tensor('float32', t.data, t.dims)
  const out = await head.session.run({ [head.session.inputNames[0]]: input })
  if (head.manifest.kind === 'zero-shot') {
    // SigLIP vision tower: the pooled image embedding.
    const name = head.session.outputNames.includes('pooler_output') ? 'pooler_output' : head.session.outputNames.at(-1)!
    const emb = (out[name] as Tensor).data as Float32Array
    const dim = head.manifest.embeddings!.dim
    return zeroShotProbs(emb, head.embeddings!, dim, head.manifest.logitScale ?? 100, head.manifest.temperature)
  }
  const logits = (out[head.session.outputNames[0]] as Tensor).data as Float32Array
  return softmax(logits, head.manifest.temperature)
}

/** Run one head; a head that fails is switched off (after one WASM retry for WebGPU) so the others keep working. */
async function tryHead(head: Head, pixels: { data: Uint8ClampedArray; width: number; height: number }): Promise<Float32Array | null> {
  try {
    return await runHead(head, pixels)
  } catch (err) {
    if (head.backend === 'webgpu') {
      try {
        const { bytes } = await loadModelBytes(head.manifestUrl, head.manifest)
        await head.session.release().catch(() => {})
        head.session = await createSession(bytes, 'wasm')
        head.backend = 'wasm'
        gpuFailed = true
        return await runHead(head, pixels)
      } catch {
        // fall through: switch the model off
      }
    }
    heads = heads.filter((h) => h !== head)
    await head.session.release().catch(() => {})
    post({ type: 'model-failed', key: head.key, message: errorText(err) })
    return null
  }
}

/**
 * Classify one frame. Everyday foods runs first; the prepared-dishes model
 * only adds information about its 101 dishes, so it runs only when Everyday
 * foods sees one of them among its top answers (or when Everyday foods is not
 * installed). Plain foods, drinks and non-food scenes cost one inference.
 */
async function classify(id: number, width: number, height: number, data: ArrayBuffer): Promise<void> {
  if (!heads.length || !ort) throw new Error('Recognition is not ready')
  const t0 = performance.now()
  const pixels = { data: new Uint8ClampedArray(data), width, height }
  let dishes: { labels: string[]; probs: Float32Array } | null = null
  let everyday: { labels: string[]; probs: Float32Array } | null = null
  const used: ModelKey[] = []
  const zeroShot = heads.find((h) => h.manifest.kind === 'zero-shot')
  if (zeroShot) {
    const probs = await tryHead(zeroShot, pixels)
    if (probs) {
      everyday = { labels: zeroShot.manifest.labels, probs }
      used.push(zeroShot.key)
    }
  }
  const classifier = heads.find((h) => h.manifest.kind !== 'zero-shot')
  if (classifier && (!everyday || seesDish(vocab, everyday, DISH_CHECK_TOP))) {
    const probs = await tryHead(classifier, pixels)
    if (probs) {
      dishes = { labels: classifier.manifest.labels, probs }
      used.push(classifier.key)
    }
  }
  if (!used.length) throw new Error('Recognition is unavailable on this device')
  const { top, nonFood } = fuse(vocab, dishes, everyday, 5)
  post({ type: 'result', id, top, nonFood, elapsedMs: Math.round(performance.now() - t0), models: used })
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data
  if (msg.type === 'init') {
    initPromise ??= init(msg.models, msg.preferGpu)
    initPromise.catch((err: unknown) => {
      initPromise = null
      heads = []
      post({ type: 'error', message: errorText(err) })
    })
  } else if (msg.type === 'classify') {
    classify(msg.id, msg.width, msg.height, msg.data).catch((err: unknown) => post({ type: 'error', id: msg.id, message: errorText(err) }))
  }
}
