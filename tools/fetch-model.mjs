#!/usr/bin/env node
/**
 * Fetch the recognition models from Hugging Face at pinned revisions, verify
 * them, split them into parts and write public/models/<dir>/ (git-ignored).
 * Run before `vite build` (CI does this); the app then serves the models
 * from its own origin, so users never contact a third party at runtime.
 *
 *   dishes    Swin-Base fine-tuned on Food-101 (closed set, 101 dishes)
 *   everyday  SigLIP 2 vision tower (open vocabulary) + the label embeddings
 *             committed in tools/recognition/ (built by build-embeddings.mjs)
 *
 * Usage: node tools/fetch-model.mjs [--force] [dishes|everyday …]
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MODELS = [
  {
    id: 'swin-food101-int8',
    key: 'dishes',
    dir: 'food101',
    kind: 'classifier',
    repo: 'onnx-community/swin-finetuned-food101-ONNX',
    revision: 'e5e50bfc6425aa546f3b4421ca8bd79d0dd610b8',
    file: 'onnx/model_int8.onnx',
    sha256: 'e4ee9f777bd3c25c73e4822cd5a3f0442bf6f74bb7da2a301b4d0056208704e4',
    license: 'Apache-2.0',
    // Calibration temperature for softmax; 1 = model's raw distribution.
    temperature: 1,
  },
  {
    id: 'siglip2-b32-256-q4',
    key: 'everyday',
    dir: 'everyday',
    kind: 'zero-shot',
    repo: 'onnx-community/siglip2-base-patch32-256-ONNX',
    revision: '7efccb86b5b6601bfe9e14326e1c11b40b68d44c',
    // 4-bit weights (MatMulNBits): smaller than int8 and, on a spot check of
    // phone photos, closer to the full-precision model's answers.
    file: 'onnx/vision_model_q4.onnx',
    sha256: '9e82237d9a1d89948502aff9df02129c28698d793e01f15f62e2267682615499',
    license: 'Apache-2.0',
    // From google/siglip2-base-patch32-256 model.safetensors (logit_scale is stored as a log).
    logitScale: Math.exp(4.717002868652344),
    logitBias: -16.766876220703125,
    temperature: 1,
    embeddings: 'tools/recognition/everyday-foods.embeddings',
  },
]
const PART_BYTES = 10 * 1024 * 1024

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const force = process.argv.includes('--force')
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function get(model, path) {
  const url = `https://huggingface.co/${model.repo}/resolve/${model.revision}/${path}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
  return new Uint8Array(await res.arrayBuffer())
}

function writeParts(outDir, name, bytes) {
  const parts = []
  for (let i = 0, off = 0; off < bytes.length; i++, off += PART_BYTES) {
    const path = `${name}.p${String(i).padStart(2, '0')}`
    const chunk = bytes.subarray(off, off + PART_BYTES)
    writeFileSync(join(outDir, path), chunk)
    parts.push({ path, bytes: chunk.length, sha256: sha(chunk) })
  }
  return parts
}

for (const MODEL of MODELS) {
  if (only.length && !only.includes(MODEL.key)) continue
  const outDir = join(root, 'public/models', MODEL.dir)
  const manifestPath = join(outDir, 'manifest.json')
  const emb = MODEL.embeddings
    ? { bin: readFileSync(join(root, `${MODEL.embeddings}.bin`)), meta: JSON.parse(readFileSync(join(root, `${MODEL.embeddings}.json`), 'utf8')) }
    : null

  if (!force && existsSync(manifestPath)) {
    const m = JSON.parse(readFileSync(manifestPath, 'utf8'))
    if (m.revision === MODEL.revision && m.sha256 === MODEL.sha256 && (!emb || m.embeddings?.sha256 === emb.meta.sha256)) {
      console.log(`${MODEL.key}: present ${MODEL.repo}@${MODEL.revision.slice(0, 8)} (${(m.bytes / 1e6).toFixed(1)} MB)`)
      continue
    }
  }

  console.log(`${MODEL.key}: fetching ${MODEL.repo}@${MODEL.revision.slice(0, 8)} …`)
  const config = JSON.parse(new TextDecoder().decode(await get(MODEL, 'config.json')))
  const pre = JSON.parse(new TextDecoder().decode(await get(MODEL, 'preprocessor_config.json')))
  const model = await get(MODEL, MODEL.file)
  const digest = sha(model)
  if (digest !== MODEL.sha256) throw new Error(`checksum mismatch for ${MODEL.file}: ${digest}`)

  const size = pre.size?.height ?? pre.size?.shortest_edge ?? pre.crop_size?.height ?? 224
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const manifest = {
    id: MODEL.id,
    kind: MODEL.kind,
    source: `https://huggingface.co/${MODEL.repo}`,
    revision: MODEL.revision,
    file: MODEL.file,
    license: MODEL.license,
    bytes: model.length,
    sha256: digest,
    parts: writeParts(outDir, 'model.onnx', model),
    labels: [],
    input: { size, mean: pre.image_mean ?? [0.485, 0.456, 0.406], std: pre.image_std ?? [0.229, 0.224, 0.225] },
    temperature: MODEL.temperature,
  }
  if (MODEL.kind === 'classifier') {
    const count = Object.keys(config.id2label).length
    manifest.labels = Array.from({ length: count }, (_, i) => config.id2label[i] ?? config.id2label[String(i)])
  } else {
    if (emb.bin.length !== emb.meta.count * emb.meta.dim * 2 || sha(emb.bin) !== emb.meta.sha256) throw new Error('embeddings file does not match its sidecar')
    writeFileSync(join(outDir, 'embeddings.bin'), emb.bin)
    manifest.labels = emb.meta.labels
    manifest.logitScale = MODEL.logitScale
    manifest.logitBias = MODEL.logitBias
    manifest.embeddings = { path: 'embeddings.bin', bytes: emb.bin.length, sha256: emb.meta.sha256, dim: emb.meta.dim, dtype: emb.meta.dtype }
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  const total = (model.length + (emb?.bin.length ?? 0)) / 1e6
  console.log(`${MODEL.key}: wrote ${manifest.parts.length} parts, ${total.toFixed(1)} MB, ${manifest.labels.length} labels → public/models/${MODEL.dir}/`)
}
