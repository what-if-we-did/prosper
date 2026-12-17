import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteModel, downloadModel, halfToFloat, isModelCached, loadEmbeddings, loadModelBytes, staleFiles, syncModel, type ModelManifest } from './modelStore'

/** Minimal Cache Storage for Node. */
class MemoryCache {
  store = new Map<string, ArrayBuffer>()
  async match(url: string) {
    const b = this.store.get(url)
    return b ? new Response(b.slice(0)) : undefined
  }
  async put(url: string, res: Response) {
    this.store.set(url, await res.arrayBuffer())
  }
  async delete(url: string) {
    return this.store.delete(url)
  }
}

/** SHA-256 hex digests, precomputed lazily with Web Crypto (same as the app). */
const digests = new Map<Uint8Array, string>()
const sha = (b: Uint8Array) => digests.get(b) ?? 'pending'
async function hashAll(list: Uint8Array[]) {
  for (const b of list) {
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', b.slice()))
    digests.set(b, [...d].map((x) => x.toString(16).padStart(2, '0')).join(''))
  }
}
const BASE = 'https://app.test/models/everyday/'
const model = Uint8Array.from({ length: 25 }, (_, i) => i)
const half = new Uint16Array([0x3c00, 0xbc00, 0x3800, 0x0000]) // 1, -1, 0.5, 0
const emb = new Uint8Array(half.buffer)
const p0 = model.subarray(0, 10)
const p1 = model.subarray(10)
let manifest: ModelManifest
let files: Record<string, Uint8Array>
function build() {
  manifest = {
  id: 'test', kind: 'zero-shot', source: 's', revision: 'r', file: 'f', license: 'Apache-2.0',
  bytes: model.length, sha256: sha(model),
  parts: [
    { path: 'model.onnx.p00', bytes: 10, sha256: sha(p0) },
    { path: 'model.onnx.p01', bytes: 15, sha256: sha(p1) },
  ],
  labels: ['a', 'b'], input: { size: 4, mean: [0, 0, 0], std: [1, 1, 1] }, temperature: 1,
  embeddings: { path: 'embeddings.bin', bytes: emb.length, sha256: sha(emb), dim: 2, dtype: 'float16' },
}
  files = {
    'manifest.json': new TextEncoder().encode(JSON.stringify(manifest)),
    'model.onnx.p00': p0,
    'model.onnx.p01': p1,
    'embeddings.bin': emb,
  }
}

let cache: MemoryCache
const fetchMock = vi.fn(async (url: string) => {
  const name = url.slice(BASE.length)
  return files[name] ? new Response(files[name].slice(), { headers: { 'Content-Type': 'application/json' } }) : new Response('', { status: 404 })
})
beforeAll(async () => {
  await hashAll([model, p0, p1, emb])
  build()
})
beforeEach(() => {
  cache = new MemoryCache()
  vi.stubGlobal('caches', { open: async () => cache })
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('self', { location: { href: 'https://app.test/' } })
  fetchMock.mockClear()
})
afterEach(() => vi.unstubAllGlobals())

describe('model installation and removal', () => {
  it('downloads, verifies, works offline, and removes', async () => {
    const url = BASE + 'manifest.json'
    expect(await isModelCached(url)).toBe(false)
    const progress: number[] = []
    await downloadModel(url, (l) => progress.push(l))
    expect(progress.at(-1)).toBe(model.length + emb.length)
    expect(await isModelCached(url)).toBe(true)

    fetchMock.mockClear()
    const { bytes, downloaded } = await loadModelBytes(url, manifest)
    expect(downloaded).toBe(false)
    expect([...bytes]).toEqual([...model])
    expect([...(await loadEmbeddings(url, manifest))]).toEqual([1, -1, 0.5, 0])
    expect(fetchMock).not.toHaveBeenCalled()

    await deleteModel(url)
    expect(await isModelCached(url)).toBe(false)
    expect(cache.store.size).toBe(0)
  })

  it('rejects a corrupted part and keeps nothing from it', async () => {
    const good = files['model.onnx.p01']
    files['model.onnx.p01'] = new Uint8Array(15)
    await expect(downloadModel(BASE + 'manifest.json')).rejects.toThrow(/integrity/)
    files['model.onnx.p01'] = good
    expect(await isModelCached(BASE + 'manifest.json')).toBe(false)
    // Re-download resumes: the good first part is reused.
    fetchMock.mockClear()
    await downloadModel(BASE + 'manifest.json')
    expect(fetchMock.mock.calls.map((c) => String(c[0]).slice(BASE.length))).not.toContain('model.onnx.p00')
  })

  it('replaces only changed files when a deployment updates the labels (no stale embeddings)', async () => {
    const url = BASE + 'manifest.json'
    await downloadModel(url)
    const oldFiles = files
    const newEmb = new Uint8Array(new Uint16Array([0x3c00, 0x3c00, 0x3800, 0x3800]).buffer)
    await hashAll([newEmb])
    const next = { ...manifest, labels: ['a', 'c'], embeddings: { ...manifest.embeddings!, sha256: sha(newEmb) } }
    files = { ...files, 'manifest.json': new TextEncoder().encode(JSON.stringify(next)), 'embeddings.bin': newEmb }
    fetchMock.mockClear()
    expect(await syncModel(url)).toBe(true)
    const fetched = fetchMock.mock.calls.map((c) => String(c[0]).slice(BASE.length))
    expect(fetched).toContain('embeddings.bin')
    expect(fetched).not.toContain('model.onnx.p00')
    expect([...(await loadEmbeddings(url, next))]).toEqual([1, 1, 0.5, 0.5])
    fetchMock.mockClear()
    expect(await syncModel(url)).toBe(false)
    expect(fetchMock.mock.calls.map((c) => String(c[0]).slice(BASE.length))).toEqual(['manifest.json'])
    files = oldFiles
  })

  it('keeps 1B-era parts (no per-part digest) when the model is unchanged', () => {
    const legacy = { ...manifest, kind: undefined, parts: manifest.parts.map(({ path, bytes }) => ({ path, bytes })), embeddings: undefined }
    const current = { ...manifest, embeddings: undefined }
    expect(staleFiles(legacy, current)).toEqual([])
    expect(staleFiles(legacy, { ...current, sha256: 'other' })).toHaveLength(2)
  })

  it('decodes half precision', () => {
    expect([...halfToFloat(new Uint16Array([0x7c00, 0x3555]))].map((x) => Math.round(x * 1000) / 1000)).toEqual([Infinity, 0.333])
  })
})
