/**
 * Model asset storage: a small manifest plus the model split into parts,
 * served from the app's own origin and cached in Cache Storage part by part
 * (so an interrupted download resumes where it stopped). Used by the page
 * (download, status, removal) and by the inference worker (load).
 *
 * The split/reassemble approach follows NutriLens app/src/model-cache.js
 * (MIT, © 2026 Thejus Dutt).
 */

export const MODEL_CACHE = 'prosper-models-v1'

export interface ModelPart {
  path: string
  bytes: number
  /** Per-part digest (manifests from 1D on); verified as each part downloads. */
  sha256?: string
}

export interface ModelManifest {
  id: string
  /** `classifier`: fixed labels; `zero-shot`: image embedding compared with label embeddings. Absent = classifier (1B manifests). */
  kind?: 'classifier' | 'zero-shot'
  source: string
  revision: string
  file: string
  license: string
  bytes: number
  sha256: string
  parts: ModelPart[]
  labels: string[]
  input: { size: number; mean: number[]; std: number[] }
  temperature: number
  logitScale?: number
  logitBias?: number
  embeddings?: { path: string; bytes: number; sha256: string; dim: number; dtype: 'float16' }
}

type Progress = (loaded: number, total: number) => void

const baseOf = (manifestUrl: string) => new URL('.', new URL(manifestUrl, self.location.href)).href

/** Every file a manifest needs on the device, model parts first. */
function filesOf(manifest: ModelManifest): ModelPart[] {
  return manifest.embeddings ? [...manifest.parts, manifest.embeddings] : manifest.parts
}

/** Bytes the model occupies on the device once downloaded. */
export function manifestBytes(manifest: ModelManifest): number {
  return filesOf(manifest).reduce((n, p) => n + p.bytes, 0)
}

async function sha256Hex(data: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function fetchManifest(manifestUrl: string, opts: { network?: boolean } = {}): Promise<ModelManifest> {
  const cache = await openCache()
  let res = opts.network ? undefined : await cache?.match(manifestUrl)
  if (!res) {
    res = await fetch(manifestUrl, { cache: 'no-cache' })
    if (!res.ok) throw new Error(`Model manifest unavailable (HTTP ${res.status})`)
    const type = res.headers.get('Content-Type') ?? ''
    if (type.includes('text/html')) throw new Error('Model files are not deployed on this server')
  }
  const manifest = (await res.clone().json()) as ModelManifest
  if (!Array.isArray(manifest.parts) || !Number.isInteger(manifest.bytes)) throw new Error('Invalid model manifest')
  await cache?.put(manifestUrl, res).catch(() => {})
  return manifest
}

/** The cached manifest, when the model has been downloaded (or partly downloaded). */
export async function cachedManifest(manifestUrl: string): Promise<ModelManifest | null> {
  const cache = await openCache()
  const m = await cache?.match(manifestUrl)
  if (!m) return null
  try {
    return (await m.json()) as ModelManifest
  } catch {
    return null
  }
}

/** True when the manifest and every file are already on the device. */
export async function isModelCached(manifestUrl: string): Promise<boolean> {
  const cache = await openCache()
  const manifest = await cachedManifest(manifestUrl)
  if (!cache || !manifest) return false
  const base = baseOf(manifestUrl)
  for (const p of filesOf(manifest)) if (!(await cache.match(base + p.path))) return false
  return true
}

/** Download one file into the cache, checking its size and (when the manifest has it) its digest. */
async function downloadFile(cache: Cache | null, url: string, part: ModelPart): Promise<Uint8Array> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Model download failed (HTTP ${res.status})`)
  const buf = new Uint8Array(await res.arrayBuffer())
  if (buf.length !== part.bytes) throw new Error('Model download was incomplete')
  if (part.sha256 && (await sha256Hex(buf)) !== part.sha256) throw new Error('Model failed its integrity check; try again')
  await cache?.put(url, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } }))
  return buf
}

/**
 * Download a model to the device without loading it (Settings → Recognition).
 * Fetches the current manifest, keeps parts already cached, verifies each new part.
 */
export async function downloadModel(manifestUrl: string, onProgress?: Progress): Promise<ModelManifest> {
  const cache = await openCache()
  if (!cache) throw new Error('This browser cannot store models for offline use')
  const old = await cachedManifest(manifestUrl)
  const manifest = await fetchManifest(manifestUrl, { network: true })
  // A newer model revision or label set replaces the changed files rather than mixing with them.
  if (old) await deleteFiles(cache, manifestUrl, staleFiles(old, manifest))
  const base = baseOf(manifestUrl)
  const total = manifestBytes(manifest)
  let loaded = 0
  for (const part of filesOf(manifest)) {
    if (!(await cache.match(base + part.path))) await downloadFile(cache, base + part.path, part)
    loaded += part.bytes
    onProgress?.(loaded, total)
  }
  return manifest
}

/** Load model bytes: cached parts first, network for the rest; verifies size and SHA-256 after a download. */
export async function loadModelBytes(
  manifestUrl: string,
  manifest: ModelManifest,
  onProgress?: Progress,
): Promise<{ bytes: Uint8Array; downloaded: boolean }> {
  const cache = await openCache()
  const base = baseOf(manifestUrl)
  const out = new Uint8Array(manifest.bytes)
  let offset = 0
  let downloaded = false
  for (const part of manifest.parts) {
    const url = base + part.path
    const res = await cache?.match(url)
    if (!res) {
      downloaded = true
      out.set(await downloadFile(cache, url, part), offset)
    } else {
      out.set(new Uint8Array(await res.arrayBuffer()), offset)
    }
    offset += part.bytes
    onProgress?.(offset, manifest.bytes)
  }
  if (offset !== manifest.bytes) throw new Error('Model size mismatch')
  if (downloaded && (await sha256Hex(out)) !== manifest.sha256) {
    await deleteModel(manifestUrl, manifest)
    throw new Error('Model failed its integrity check; it will be downloaded again')
  }
  return { bytes: out, downloaded }
}

/** Label embeddings of a zero-shot model, decoded to float32 rows. */
export async function loadEmbeddings(manifestUrl: string, manifest: ModelManifest): Promise<Float32Array> {
  const e = manifest.embeddings
  if (!e) throw new Error('Model has no label embeddings')
  const cache = await openCache()
  const url = baseOf(manifestUrl) + e.path
  const res = await cache?.match(url)
  const buf = res ? new Uint8Array(await res.arrayBuffer()) : await downloadFile(cache, url, e)
  if (buf.length !== manifest.labels.length * e.dim * 2) throw new Error('Label embeddings do not match the model')
  return halfToFloat(new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2))
}

/** IEEE 754 half → single precision. */
export function halfToFloat(h: Uint16Array): Float32Array {
  const out = new Float32Array(h.length)
  for (let i = 0; i < h.length; i++) {
    const x = h[i]
    const sign = x & 0x8000 ? -1 : 1
    const exp = (x >> 10) & 0x1f
    const mant = x & 0x3ff
    out[i] = exp === 0 ? sign * mant * 2 ** -24 : exp === 31 ? (mant ? NaN : sign * Infinity) : sign * (1 + mant / 1024) * 2 ** (exp - 15)
  }
  return out
}

/**
 * Files of the old manifest that the new one does not use as they are: all of
 * them for a different model file, otherwise any part or embeddings file whose
 * size or digest changed. Parts cached by 1B (no per-part digest) are kept
 * when the model itself is unchanged.
 */
export function staleFiles(old: ModelManifest, next: ModelManifest): ModelPart[] {
  if (old.sha256 !== next.sha256) return filesOf(old)
  const byPath = new Map(filesOf(next).map((p) => [p.path, p]))
  return filesOf(old).filter((p) => {
    const n = byPath.get(p.path)
    return !n || n.bytes !== p.bytes || (n.sha256 !== undefined && p.sha256 !== undefined && n.sha256 !== p.sha256)
  })
}

/** Whether two manifests describe the same files and labels (the app can keep using the cached copy). */
export function sameModel(a: ModelManifest, b: ModelManifest): boolean {
  return staleFiles(a, b).length === 0 && filesOf(a).length === filesOf(b).length && a.labels.join('\n') === b.labels.join('\n')
}

/**
 * Bring an installed model in line with the manifest this version of the app
 * deploys (online only; a no-op offline or when nothing changed). Returns true
 * when files were replaced.
 */
export async function syncModel(manifestUrl: string, onProgress?: Progress): Promise<boolean> {
  const cached = await cachedManifest(manifestUrl)
  if (!cached || (typeof navigator !== 'undefined' && navigator.onLine === false)) return false
  let current: ModelManifest
  try {
    const res = await fetch(manifestUrl, { cache: 'no-cache' })
    if (!res.ok || (res.headers.get('Content-Type') ?? '').includes('text/html')) return false
    current = (await res.json()) as ModelManifest
  } catch {
    return false
  }
  if (!Array.isArray(current.parts) || sameModel(cached, current)) return false
  await downloadModel(manifestUrl, onProgress)
  return true
}

async function deleteFiles(cache: Cache, manifestUrl: string, files: ModelPart[]): Promise<void> {
  const base = baseOf(manifestUrl)
  for (const p of files) await cache.delete(base + p.path)
}

/** Remove a model's files from the device. Journal data is in IndexedDB and is never touched. */
export async function deleteModel(manifestUrl: string, manifest?: ModelManifest): Promise<void> {
  const cache = await openCache()
  if (!cache) return
  const m = manifest ?? (await cachedManifest(manifestUrl))
  if (m) await deleteFiles(cache, manifestUrl, filesOf(m))
  await cache.delete(manifestUrl)
}

async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open(MODEL_CACHE)
  } catch {
    return null
  }
}
