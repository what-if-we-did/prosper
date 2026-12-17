/// <reference lib="webworker" />
/**
 * Food recognition worker: loads the installed models once and classifies
 * frames off the main thread. Images arrive as raw pixels, are classified and
 * discarded — nothing is stored or sent anywhere.
 *
 * Each model is optional. If one fails to load (for example, not enough
 * memory on an older phone) the others keep working.
 */
import type { InferenceSession, Tensor } from 'onnxruntime-web'
import { fuse, zeroShotProbs, type VocabEntry } from './fusion'
import { fetchManifest, loadEmbeddings, loadModelBytes, manifestBytes, type ModelManifest } from './modelStore'
import type { ModelKey } from './models'
import { resizeBicubic, softmax, toTensor } from './preprocess'
import type { FromWorker, LoadedModel, ToWorker } from './protocol'
import vocabulary from './vocabulary.json'

type Ort = typeof import('onnxruntime-web')

interface Head {
  key: ModelKey
  manifest: ModelManifest
  session: InferenceSession
  embeddings?: Float32Array
}

const post = (msg: FromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg)

let ort: Ort | null = null
let heads: Head[] = []
let initPromise: Promise<void> | null = null
const vocab = vocabulary as VocabEntry[]

async function hasWebGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
    return Boolean(gpu && (await gpu.requestAdapter()))
  } catch {
    return false
  }
}

async function createSession(bytes: Uint8Array, gpu: boolean): Promise<{ session: InferenceSession; backend: 'webgpu' | 'wasm' }> {
  if (gpu) {
    try {
      return { session: await ort!.InferenceSession.create(bytes, { executionProviders: ['webgpu', 'wasm'], graphOptimizationLevel: 'all' }), backend: 'webgpu' }
    } catch {
      // fall through to WASM
    }
  }
  return { session: await ort!.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }), backend: 'wasm' }
}

async function init(models: Array<{ key: ModelKey; manifestUrl: string }>, preferGpu: boolean): Promise<void> {
  const manifests = await Promise.all(models.map(async (m) => ({ ...m, manifest: await fetchManifest(m.manifestUrl) })))
  const total = manifests.reduce((n, m) => n + manifestBytes(m.manifest), 0)
  let done = 0
  let downloaded = false
  const gpu = preferGpu && (await hasWebGpu())
  // The WebGPU build carries a larger runtime (~29 MB); CPU-only devices load the ~15 MB one.
  ort = gpu ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm')
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1

  let backend: 'webgpu' | 'wasm' = 'wasm'
  const loaded: LoadedModel[] = []
  const failed: Array<{ key: ModelKey; message: string }> = []
  for (const { key, manifestUrl, manifest } of manifests) {
    try {
      const r = await loadModelBytes(manifestUrl, manifest, (loadedBytes) => post({ type: 'progress', phase: 'download', loaded: done + loadedBytes, total }))
      downloaded ||= r.downloaded
      const embeddings = manifest.kind === 'zero-shot' ? await loadEmbeddings(manifestUrl, manifest) : undefined
      done += manifestBytes(manifest)
      post({ type: 'progress', phase: 'prepare', loaded: done, total })
      const s = await createSession(r.bytes, gpu)
      if (s.backend === 'webgpu') backend = 'webgpu'
      heads.push({ key, manifest, session: s.session, embeddings })
      loaded.push({ key, modelId: manifest.id, revision: manifest.revision })
    } catch (err) {
      failed.push({ key, message: err instanceof Error ? err.message : String(err) })
    }
  }
  if (!heads.length) throw new Error(failed[0]?.message ?? 'No recognition model is installed')
  post({ type: 'ready', backend, downloaded, loaded, failed })
}

async function runHead(head: Head, pixels: { data: Uint8ClampedArray; width: number; height: number }): Promise<Float32Array> {
  const { size, mean, std } = head.manifest.input
  const resized = resizeBicubic(pixels, size, size)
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

async function classify(id: number, width: number, height: number, data: ArrayBuffer): Promise<void> {
  if (!heads.length || !ort) throw new Error('Model not ready')
  const t0 = performance.now()
  const pixels = { data: new Uint8ClampedArray(data), width, height }
  let dishes: { labels: string[]; probs: Float32Array } | null = null
  let everyday: { labels: string[]; probs: Float32Array } | null = null
  for (const head of heads) {
    const probs = await runHead(head, pixels)
    if (head.manifest.kind === 'zero-shot') everyday = { labels: head.manifest.labels, probs }
    else dishes = { labels: head.manifest.labels, probs }
  }
  const { top, nonFood } = fuse(vocab, dishes, everyday, 5)
  post({ type: 'result', id, top, nonFood, elapsedMs: Math.round(performance.now() - t0) })
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data
  if (msg.type === 'init') {
    initPromise ??= init(msg.models, msg.preferGpu)
    initPromise.catch((err: Error) => {
      initPromise = null
      heads = []
      post({ type: 'error', message: err.message })
    })
  } else if (msg.type === 'classify') {
    classify(msg.id, msg.width, msg.height, msg.data).catch((err: Error) => post({ type: 'error', id: msg.id, message: err.message }))
  }
}
