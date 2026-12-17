#!/usr/bin/env node
/**
 * Fetch the food classifier from Hugging Face at a pinned revision, verify
 * it, split it into parts and write public/models/food101/ (git-ignored).
 * Run before `vite build` (CI does this); the app then serves the model
 * from its own origin, so users never contact a third party at runtime.
 *
 * Usage: node tools/fetch-model.mjs [--force]
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MODEL = {
  id: 'swin-food101-int8',
  repo: 'onnx-community/swin-finetuned-food101-ONNX',
  revision: 'e5e50bfc6425aa546f3b4421ca8bd79d0dd610b8',
  file: 'onnx/model_int8.onnx',
  sha256: 'e4ee9f777bd3c25c73e4822cd5a3f0442bf6f74bb7da2a301b4d0056208704e4',
  license: 'Apache-2.0',
  // Calibration temperature for softmax; 1 = model's raw distribution.
  temperature: 1,
}
const PART_BYTES = 10 * 1024 * 1024

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public/models/food101')
const manifestPath = join(outDir, 'manifest.json')
const force = process.argv.includes('--force')

if (!force && existsSync(manifestPath)) {
  const m = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (m.revision === MODEL.revision && m.sha256 === MODEL.sha256) {
    console.log(`model present: ${MODEL.repo}@${MODEL.revision.slice(0, 8)} (${(m.bytes / 1e6).toFixed(1)} MB)`)
    process.exit(0)
  }
}

const url = (path) => `https://huggingface.co/${MODEL.repo}/resolve/${MODEL.revision}/${path}`

async function get(path) {
  const res = await fetch(url(path))
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
  return new Uint8Array(await res.arrayBuffer())
}

console.log(`fetching ${MODEL.repo}@${MODEL.revision.slice(0, 8)} …`)
const config = JSON.parse(new TextDecoder().decode(await get('config.json')))
const pre = JSON.parse(new TextDecoder().decode(await get('preprocessor_config.json')))
const model = await get(MODEL.file)

const sha256 = createHash('sha256').update(model).digest('hex')
if (sha256 !== MODEL.sha256) throw new Error(`checksum mismatch for ${MODEL.file}: ${sha256}`)

const count = Object.keys(config.id2label).length
const labels = Array.from({ length: count }, (_, i) => config.id2label[i] ?? config.id2label[String(i)])
const size = pre.size?.height ?? pre.size?.shortest_edge ?? pre.crop_size?.height ?? 224
if (pre.resample !== undefined && pre.resample !== 3) console.warn(`note: processor resample=${pre.resample} (3 = bicubic)`)

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })
const parts = []
for (let i = 0, off = 0; off < model.length; i++, off += PART_BYTES) {
  const path = `model.onnx.p${String(i).padStart(2, '0')}`
  const chunk = model.subarray(off, off + PART_BYTES)
  writeFileSync(join(outDir, path), chunk)
  parts.push({ path, bytes: chunk.length })
}
const manifest = {
  id: MODEL.id,
  source: `https://huggingface.co/${MODEL.repo}`,
  revision: MODEL.revision,
  file: MODEL.file,
  license: MODEL.license,
  bytes: model.length,
  sha256,
  parts,
  labels,
  input: { size, mean: pre.image_mean ?? [0.485, 0.456, 0.406], std: pre.image_std ?? [0.229, 0.224, 0.225] },
  temperature: MODEL.temperature,
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
console.log(`wrote ${parts.length} parts, ${(model.length / 1e6).toFixed(1)} MB, ${labels.length} labels → public/models/food101/`)
