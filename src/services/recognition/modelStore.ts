/**
 * Model asset storage: a small manifest plus the model split into parts,
 * served from the app's own origin and cached in Cache Storage part by part
 * (so an interrupted download resumes where it stopped). Used by both the
 * page (is it cached?) and the inference worker (load it).
 *
 * The split/reassemble approach follows NutriLens app/src/model-cache.js
 * (MIT, © 2026 Thejus Dutt).
 */

export const MODEL_CACHE = 'prosper-models-v1'

export interface ModelManifest {
  id: string
  source: string
  revision: string
  file: string
  license: string
  bytes: number
  sha256: string
  parts: Array<{ path: string; bytes: number }>
  labels: string[]
  input: { size: number; mean: number[]; std: number[] }
  temperature: number
}

export async function fetchManifest(manifestUrl: string): Promise<ModelManifest> {
  const cache = await openCache()
  let res = await cache?.match(manifestUrl)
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

/** True when the manifest and every part are already on the device. */
export async function isModelCached(manifestUrl: string): Promise<boolean> {
  const cache = await openCache()
  if (!cache) return false
  const m = await cache.match(manifestUrl)
  if (!m) return false
  try {
    const manifest = (await m.json()) as ModelManifest
    const base = new URL('.', new URL(manifestUrl, self.location.href)).href
    for (const p of manifest.parts) if (!(await cache.match(base + p.path))) return false
    return true
  } catch {
    return false
  }
}

/** Load model bytes: cached parts first, network for the rest; verifies size and SHA-256 after a download. */
export async function loadModelBytes(
  manifestUrl: string,
  manifest: ModelManifest,
  onProgress?: (loaded: number, total: number) => void,
): Promise<{ bytes: Uint8Array; downloaded: boolean }> {
  const cache = await openCache()
  const base = new URL('.', new URL(manifestUrl, self.location.href)).href
  const out = new Uint8Array(manifest.bytes)
  let offset = 0
  let downloaded = false
  for (const part of manifest.parts) {
    const url = base + part.path
    let res = await cache?.match(url)
    if (!res) {
      downloaded = true
      res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) throw new Error(`Model download failed (HTTP ${res.status})`)
      const buf = new Uint8Array(await res.arrayBuffer())
      if (buf.length !== part.bytes) throw new Error('Model download was incomplete')
      await cache?.put(url, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } }))
      out.set(buf, offset)
    } else {
      out.set(new Uint8Array(await res.arrayBuffer()), offset)
    }
    offset += part.bytes
    onProgress?.(offset, manifest.bytes)
  }
  if (offset !== manifest.bytes) throw new Error('Model size mismatch')
  if (downloaded) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', out))
    const hex = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('')
    if (hex !== manifest.sha256) {
      await deleteModel(manifestUrl, manifest)
      throw new Error('Model failed its integrity check; it will be downloaded again')
    }
  }
  return { bytes: out, downloaded }
}

export async function deleteModel(manifestUrl: string, manifest?: ModelManifest): Promise<void> {
  const cache = await openCache()
  if (!cache) return
  const base = new URL('.', new URL(manifestUrl, self.location.href)).href
  for (const p of manifest?.parts ?? []) await cache.delete(base + p.path)
  await cache.delete(manifestUrl)
}

async function openCache(): Promise<Cache | null> {
  try {
    return await caches.open(MODEL_CACHE)
  } catch {
    return null
  }
}
