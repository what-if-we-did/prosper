// Copies the self-hosted Tesseract.js assets into public/ocr/ (git-ignored).
// Nothing is fetched from a CDN at runtime; the browser downloads these only
// when the user first scans a nutrition label.
import { copyFileSync, mkdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)
const out = new URL('../public/ocr/', import.meta.url).pathname
mkdirSync(out, { recursive: true })

const tess = dirname(require.resolve('tesseract.js/package.json'))
const core = dirname(require.resolve('tesseract.js-core/package.json'))
const eng = dirname(require.resolve('@tesseract.js-data/eng/package.json'))

const files = [
  [join(tess, 'dist/worker.min.js'), 'worker.min.js'],
  // LSTM-only cores; the worker picks one by the device's SIMD support.
  ...['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'].map((f) => [join(core, f), f]),
  // Integerised "best" English model (≈3 MB gzipped).
  [join(eng, '4.0.0_best_int/eng.traineddata.gz'), 'eng.traineddata.gz'],
]
let total = 0
for (const [from, to] of files) {
  copyFileSync(from, join(out, to))
  total += statSync(from).size
}
console.log(`OCR assets copied to public/ocr (${(total / 1e6).toFixed(1)} MB across ${files.length} files)`)
