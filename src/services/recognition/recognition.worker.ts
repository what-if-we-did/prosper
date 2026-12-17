/// <reference lib="webworker" />
/**
 * Food recognition worker: loads the classifier once and classifies frames
 * off the main thread. Images arrive as raw pixels, are classified and
 * discarded — nothing is stored or sent anywhere.
 */
import type { InferenceSession, Tensor } from 'onnxruntime-web'
import { fetchManifest, loadModelBytes, type ModelManifest } from './modelStore'
import { resizeBicubic, softmax, toTensor } from './preprocess'
import type { FromWorker, ToWorker } from './protocol'

type Ort = typeof import('onnxruntime-web')

const post = (msg: FromWorker) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg)

let ort: Ort | null = null
let session: InferenceSession | null = null
let manifest: ModelManifest | null = null
let initPromise: Promise<void> | null = null

async function hasWebGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
    return Boolean(gpu && (await gpu.requestAdapter()))
  } catch {
    return false
  }
}

async function init(manifestUrl: string, preferGpu: boolean): Promise<void> {
  manifest = await fetchManifest(manifestUrl)
  const { bytes, downloaded } = await loadModelBytes(manifestUrl, manifest, (loaded, total) =>
    post({ type: 'progress', phase: 'download', loaded, total }),
  )
  post({ type: 'progress', phase: 'prepare', loaded: 0, total: 1 })

  const gpu = preferGpu && (await hasWebGpu())
  // The WebGPU build carries a larger runtime (~29 MB); CPU-only devices load the ~15 MB one.
  ort = gpu ? await import('onnxruntime-web/webgpu') : await import('onnxruntime-web/wasm')
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1

  let backend: 'webgpu' | 'wasm' = 'wasm'
  if (gpu) {
    try {
      session = await ort.InferenceSession.create(bytes, { executionProviders: ['webgpu', 'wasm'], graphOptimizationLevel: 'all' })
      backend = 'webgpu'
    } catch {
      session = null
    }
  }
  session ??= await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
  post({ type: 'ready', backend, downloaded, modelId: manifest.id, revision: manifest.revision })
}

async function classify(id: number, width: number, height: number, data: ArrayBuffer): Promise<void> {
  if (!session || !manifest || !ort) throw new Error('Model not ready')
  const t0 = performance.now()
  const { size, mean, std } = manifest.input
  const resized = resizeBicubic({ data: new Uint8ClampedArray(data), width, height }, size, size)
  const t = toTensor(resized, mean, std)
  const input = new ort.Tensor('float32', t.data, t.dims)
  const out = await session.run({ [session.inputNames[0]]: input })
  const logits = (out[session.outputNames[0]] as Tensor).data as Float32Array
  const probs = softmax(logits, manifest.temperature)
  const top = [...probs.keys()]
    .sort((a, b) => probs[b] - probs[a])
    .slice(0, 5)
    .map((i) => ({ index: i, label: manifest!.labels[i], prob: probs[i] }))
  post({ type: 'result', id, top, elapsedMs: Math.round(performance.now() - t0) })
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const msg = e.data
  if (msg.type === 'init') {
    initPromise ??= init(msg.manifestUrl, msg.preferGpu)
    initPromise.catch((err: Error) => {
      initPromise = null
      post({ type: 'error', message: err.message })
    })
  } else if (msg.type === 'classify') {
    classify(msg.id, msg.width, msg.height, msg.data).catch((err: Error) => post({ type: 'error', id: msg.id, message: err.message }))
  }
}
