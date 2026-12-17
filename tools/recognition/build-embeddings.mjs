#!/usr/bin/env node
/**
 * Build the label embeddings for the everyday-foods recognition model
 * (SigLIP 2, open vocabulary). The text tower runs here, at build time only;
 * the app ships just the vision tower plus this small matrix, so the
 * vocabulary can grow without retraining and without a tokenizer on the phone.
 *
 * Output: tools/recognition/everyday-foods.embeddings.bin (float16, rows
 * index-aligned with VOCABULARY, each row L2-normalised) and a JSON sidecar.
 * Both are committed; tools/fetch-model.mjs copies them into the model folder.
 * Also writes src/services/recognition/vocabulary.json (ids, names, food links)
 * for the app; `--vocabulary-only` refreshes just that file.
 *
 * Run only when vocabulary.mjs changes. Needs (not project dependencies):
 *   npm i --no-save onnxruntime-node @huggingface/transformers
 *   node tools/recognition/build-embeddings.mjs <dir with text_model.onnx + tokenizer files>
 * The directory comes from the pinned revision in tools/fetch-model.mjs
 * (onnx/text_model.onnx, tokenizer.json, tokenizer_config.json, special_tokens_map.json).
 */
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { VOCABULARY } from './vocabulary.mjs'

const here = dirname(fileURLToPath(import.meta.url))

/** The app's copy of the vocabulary (names and food links, no prompts). */
function writeVocabularyJson() {
  const rows = VOCABULARY.map(({ id, name, f101, food, nonFood }) => ({ id, name, ...(f101 ? { f101 } : {}), ...(food ? { food } : {}), ...(nonFood ? { nonFood } : {}) }))
  writeFileSync(join(here, '../../src/services/recognition/vocabulary.json'), JSON.stringify(rows) + '\n')
}
if (process.argv[2] === '--vocabulary-only') {
  writeVocabularyJson()
  process.exit(0)
}

const dir = process.argv[2]
if (!dir) throw new Error('usage: build-embeddings.mjs <model-dir> | --vocabulary-only')

const ort = await import('onnxruntime-node')
const { AutoTokenizer, env } = await import('@huggingface/transformers')
env.allowRemoteModels = false
env.localModelPath = dirname(dir)
const tokenizer = await AutoTokenizer.from_pretrained(dir.split('/').pop())
const session = await ort.InferenceSession.create(join(dir, 'text_model.onnx'))

// SigLIP 2 was trained on lower-cased text padded to 64 tokens.
const FOOD_TEMPLATES = ['a photo of {}.', 'a photo of {}, a type of food.', 'a close-up photo of {}.', 'this is a photo of {}.']
const OTHER_TEMPLATES = ['a photo of {}.', 'this is a photo of {}.']

async function embed(texts) {
  const enc = tokenizer(texts.map((t) => t.toLowerCase()), { padding: 'max_length', max_length: 64, truncation: true })
  const ids = enc.input_ids
  const input = new ort.Tensor('int64', BigInt64Array.from(ids.data, (x) => BigInt(x)), ids.dims)
  const out = await session.run({ input_ids: input })
  const pooled = out.pooler_output
  const [n, d] = pooled.dims
  const rows = []
  for (let i = 0; i < n; i++) rows.push(normalise(Float32Array.from(pooled.data.subarray(i * d, (i + 1) * d))))
  return rows
}

function normalise(v) {
  let s = 0
  for (const x of v) s += x * x
  s = Math.sqrt(s) || 1
  for (let i = 0; i < v.length; i++) v[i] /= s
  return v
}

/** IEEE 754 half precision (round to nearest). */
function toHalf(f) {
  const buf = new DataView(new ArrayBuffer(4))
  buf.setFloat32(0, f)
  const x = buf.getUint32(0)
  const sign = (x >>> 16) & 0x8000
  let exp = ((x >>> 23) & 0xff) - 127 + 15
  let mant = x & 0x7fffff
  if (exp <= 0) return sign
  if (exp >= 31) return sign | 0x7c00
  mant += 0x1000
  if (mant & 0x800000) {
    mant = 0
    exp++
  }
  return sign | (exp << 10) | (mant >>> 13)
}

const rows = []
for (const v of VOCABULARY) {
  const phrases = [v.name, ...(v.syn ?? [])]
  const templates = v.nonFood ? OTHER_TEMPLATES : FOOD_TEMPLATES
  const texts = phrases.flatMap((p) => templates.map((t) => t.replace('{}', p)))
  const embs = await embed(texts)
  const mean = new Float32Array(embs[0].length)
  for (const e of embs) for (let i = 0; i < e.length; i++) mean[i] += e[i] / embs.length
  rows.push(normalise(mean))
  process.stdout.write('.')
}
process.stdout.write('\n')

const dim = rows[0].length
const half = new Uint16Array(rows.length * dim)
rows.forEach((r, i) => r.forEach((x, j) => (half[i * dim + j] = toHalf(x))))
const bytes = new Uint8Array(half.buffer)
writeFileSync(join(here, 'everyday-foods.embeddings.bin'), bytes)
const meta = {
  dim,
  count: rows.length,
  dtype: 'float16',
  sha256: createHash('sha256').update(bytes).digest('hex'),
  labels: VOCABULARY.map((v) => v.id),
  text: 'SigLIP 2 text tower (fp32), prompt-ensembled, lower-cased, padded to 64 tokens',
}
writeFileSync(join(here, 'everyday-foods.embeddings.json'), JSON.stringify(meta, null, 1) + '\n')
writeVocabularyJson()
console.log(`wrote ${rows.length} × ${dim} embeddings (${(bytes.length / 1024).toFixed(0)} KiB)`)
