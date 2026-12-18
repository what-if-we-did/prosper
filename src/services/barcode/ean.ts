/**
 * EAN-13 / EAN-8 / UPC-A / UPC-E scanline decoder and encoder, with GTIN helpers.
 *
 * Ported to TypeScript from NutriLens `packages/barcode/src/index.js`.
 * Changes: TypeScript types, UPC-E expansion and GTIN-13 normalisation added;
 * UPC-E decoding, adaptive thresholds, line averaging, column scans and a
 * half-resolution pass (Prosper, supplement scanning reliability).
 *
 * Copyright (c) 2026 Thejus Dutt
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

/** Set A ("L"), left-hand odd parity. */
const SET_A = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
/** Set B ("G"), left-hand even parity. */
const SET_B = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111']
/** Set C ("R"), right-hand symbols (complement of set A). */
const SET_C = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100']
/** Which set encodes each of the six left digits, indexed by the implicit first digit. */
const PARITY = ['AAAAAA', 'AABABB', 'AABBAB', 'AABBBA', 'ABAABB', 'ABBAAB', 'ABBBAA', 'ABABAB', 'ABABBA', 'ABBABA']

const START_END = '101'
const MIDDLE = '01010'
/** UPC-E end guard (6 modules). */
const UPCE_END = '010101'
/**
 * UPC-E parity for number system 0, indexed by the check digit (A = odd /
 * set A, B = even / set B). Number system 1 uses the inverse.
 */
const UPCE_PARITY = ['BBBAAA', 'BBABAA', 'BBAABA', 'BBAAAB', 'BABBAA', 'BAABBA', 'BAAABB', 'BABABA', 'BABAAB', 'BAABAB']
const invertParity = (p: string) => p.replace(/[AB]/g, (c) => (c === 'A' ? 'B' : 'A'))

const widthsOf = (bits: string): number[] => {
  const out: number[] = []
  let run = 1
  for (let i = 1; i < bits.length; i++) {
    if (bits[i] === bits[i - 1]) run++
    else {
      out.push(run)
      run = 1
    }
  }
  out.push(run)
  return out
}

const WIDTHS_A = SET_A.map(widthsOf) // identical to set C by construction
const WIDTHS_B = SET_B.map(widthsOf)

export type LinearFormat = 'EAN-13' | 'EAN-8' | 'UPC-A' | 'UPC-E'

export interface RgbaImage {
  data: Uint8ClampedArray | Uint8Array
  width: number
  height: number
}

/** GTIN check digit: from the right of the payload, weights alternate 3, 1, 3, 1… */
export function checkDigit(payload: string): number {
  let sum = 0
  for (let i = 0; i < payload.length; i++) {
    const digit = payload.charCodeAt(payload.length - 1 - i) - 48
    sum += digit * (i % 2 === 0 ? 3 : 1)
  }
  return (10 - (sum % 10)) % 10
}

/** Full code including its check digit (GTIN-8, -12, -13 or -14). */
export function isValidBarcode(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false
  return checkDigit(code.slice(0, -1)) === Number(code.at(-1))
}

/** UPC-A is EAN-13 with a leading zero. */
export function toEan13(code: string): string {
  return code.length === 12 ? `0${code}` : code
}

/** Expand an 8-digit UPC-E (number system + 6 digits + check) to 12-digit UPC-A. */
export function expandUpcE(code: string): string | null {
  if (!/^[01]\d{7}$/.test(code)) return null
  const ns = code[0]
  const d = code.slice(1, 7)
  const check = code[7]
  const last = d[5]
  let body: string
  if ('012'.includes(last)) body = `${d[0]}${d[1]}${last}0000${d[2]}${d[3]}${d[4]}`
  else if (last === '3') body = `${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}`
  else if (last === '4') body = `${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}`
  else body = `${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}0000${last}`
  const upcA = `${ns}${body}${check}`
  return isValidBarcode(upcA) ? upcA : null
}

/**
 * Normalise a retail code to GTIN-13 (GTIN-14 is kept as is). Returns null
 * when the check digit does not validate.
 */
export function normalizeGtin(raw: string, format?: string): string | null {
  const code = raw.replace(/\D/g, '')
  if (format === 'upc_e' || (code.length === 8 && format === undefined && !isValidBarcode(code))) {
    const a = expandUpcE(code)
    return a ? toEan13(a) : null
  }
  if (!isValidBarcode(code)) return null
  if (code.length === 14) return code
  return code.padStart(13, '0')
}

/** Encode to a module string ('1' = bar). Used by tests and for rendering. */
export function encode(code: string): string {
  if (!isValidBarcode(code)) throw new Error(`invalid barcode: ${code}`)
  if (code.length === 12) return encode(toEan13(code))
  const d = [...code].map(Number)
  if (code.length === 8) {
    return START_END + d.slice(0, 4).map((x) => SET_A[x]).join('') + MIDDLE + d.slice(4).map((x) => SET_C[x]).join('') + START_END
  }
  if (code.length !== 13) throw new Error(`unsupported length: ${code.length}`)
  const parity = PARITY[d[0]]
  return (
    START_END +
    d.slice(1, 7).map((x, i) => (parity[i] === 'A' ? SET_A[x] : SET_B[x])).join('') +
    MIDDLE +
    d.slice(7).map((x) => SET_C[x]).join('') +
    START_END
  )
}

/** Encode an 8-digit UPC-E (number system 0 or 1, six digits, check digit) to modules. Tests and fixtures. */
export function encodeUpcE(code: string): string {
  if (!expandUpcE(code)) throw new Error(`invalid UPC-E: ${code}`)
  const ns = Number(code[0])
  const check = Number(code[7])
  const parity = ns === 0 ? UPCE_PARITY[check] : invertParity(UPCE_PARITY[check])
  return START_END + [...code.slice(1, 7)].map((x, i) => (parity[i] === 'A' ? SET_A[Number(x)] : SET_B[Number(x)])).join('') + UPCE_END
}

/**
 * Mean squared difference between measured run widths and a symbol pattern,
 * both normalised to modules. Infinity when any single run is wildly off.
 */
function variance(counters: number[], pattern: number[]): number {
  const total = counters.reduce((s, c) => s + c, 0)
  const patternTotal = pattern.reduce((s, c) => s + c, 0)
  if (total < patternTotal) return Infinity
  const unit = total / patternTotal
  const maxPerUnit = unit * 0.75
  let sum = 0
  for (let i = 0; i < counters.length; i++) {
    const diff = Math.abs(counters[i] - pattern[i] * unit)
    if (diff > maxPerUnit) return Infinity
    sum += diff * diff
  }
  return sum / counters.length / (unit * unit)
}

const MAX_VARIANCE = 0.42

function matchDigit(counters: number[], widths: number[][]): number | null {
  let best: number | null = null
  let bestVar = MAX_VARIANCE
  for (let d = 0; d < 10; d++) {
    const v = variance(counters, widths[d])
    if (v < bestVar) {
      bestVar = v
      best = d
    }
  }
  return best
}

const isGuard = (counters: number[], expected: number[]) => variance(counters, expected) < MAX_VARIANCE

/**
 * Run-length encode one luminance line. The default threshold is the line's
 * midpoint; `adaptive` uses a local moving average instead, so uneven light,
 * shadows and glare across a curved pack don't swallow bars.
 */
function rowRuns(luma: ArrayLike<number>, width: number, adaptive = false): { runs: number[]; firstDark: boolean } | null {
  let min = 255
  let max = 0
  for (let i = 0; i < width; i++) {
    const v = luma[i]
    if (v < min) min = v
    if (v > max) max = v
  }
  if (max - min < 40) return null
  const mid = (min + max) / 2
  let local: Float32Array | null = null
  if (adaptive) {
    const half = Math.max(8, Math.round(width / 24))
    const margin = (max - min) * 0.06
    const prefix = new Float64Array(width + 1)
    for (let i = 0; i < width; i++) prefix[i + 1] = prefix[i] + luma[i]
    local = new Float32Array(width)
    for (let i = 0; i < width; i++) {
      const a = Math.max(0, i - half)
      const b = Math.min(width, i + half + 1)
      // A small margin below the local mean keeps sensor noise in the quiet zones from becoming bars.
      local[i] = (prefix[b] - prefix[a]) / (b - a) - margin
    }
  }
  const dark = (i: number) => luma[i] < (local ? local[i] : mid)
  const runs: number[] = []
  const firstDark = dark(0)
  let cur = firstDark
  let len = 0
  for (let i = 0; i < width; i++) {
    const isDark = dark(i)
    if (isDark === cur) len++
    else {
      runs.push(len)
      cur = isDark
      len = 1
    }
  }
  runs.push(len)
  return { runs, firstDark }
}

export interface DecodedCode {
  code: string
  format: LinearFormat
}

/** Decode one row of luminance values (0–255). */
export function decodeRow(luma: ArrayLike<number>, width: number, adaptive = false): DecodedCode | null {
  const rle = rowRuns(luma, width, adaptive)
  if (!rle) return null
  const { runs, firstDark } = rle
  for (const reversed of [false, true]) {
    const seq = reversed ? [...runs].reverse() : runs
    const startsDark = reversed ? (runs.length % 2 === 1 ? firstDark : !firstDark) : firstDark
    for (let i = startsDark ? 0 : 1; i + 3 < seq.length; i += 2) {
      const found = tryDecodeAt(seq, i)
      if (found) return found
    }
  }
  return null
}

function rightHalf13(runs: number[], q: number, left: number[], parity: string[]): DecodedCode | null {
  const right: number[] = []
  for (let k = 0; k < 6; k++) {
    const counters = runs.slice(q + k * 4, q + k * 4 + 4)
    if (counters.length < 4) return null
    const d = matchDigit(counters, WIDTHS_A)
    if (d == null) return null
    right.push(d)
  }
  const firstDigit = PARITY.indexOf(parity.join(''))
  if (firstDigit < 0) return null
  const code = `${firstDigit}${left.join('')}${right.join('')}`
  if (!isValidBarcode(code)) return null
  return { code, format: code.startsWith('0') ? 'UPC-A' : 'EAN-13' }
}

function tryDecodeAt(runs: number[], i: number): DecodedCode | null {
  if (!isGuard(runs.slice(i, i + 3), [1, 1, 1])) return null
  let p = i + 3

  const left: number[] = []
  const parity: string[] = []
  for (let k = 0; k < 6; k++, p += 4) {
    const counters = runs.slice(p, p + 4)
    if (counters.length < 4) return null
    const a = matchDigit(counters, WIDTHS_A)
    const b = matchDigit(counters, WIDTHS_B)
    const va = a == null ? Infinity : variance(counters, WIDTHS_A[a])
    const vb = b == null ? Infinity : variance(counters, WIDTHS_B[b])
    if (va === Infinity && vb === Infinity) break
    if (va <= vb) {
      left.push(a!)
      parity.push('A')
    } else {
      left.push(b!)
      parity.push('B')
    }
  }

  if (left.length === 6 && isGuard(runs.slice(p, p + 5), [1, 1, 1, 1, 1])) {
    const found = rightHalf13(runs, p + 5, left, parity)
    if (found) return found
    // Otherwise it may be a UPC-E, whose end guard starts like a middle guard.
  }

  // UPC-E: six digits, then the 6-module end guard and a quiet zone.
  if (left.length === 6) {
    const unit = runs.slice(i + 3, p).reduce((a, b) => a + b, 0) / 42
    const quiet = runs[p + 6]
    if (isGuard(runs.slice(p, p + 6), [1, 1, 1, 1, 1, 1]) && (quiet === undefined || quiet >= unit * 3)) {
      const pat = parity.join('')
      const ns = UPCE_PARITY.includes(pat) ? 0 : UPCE_PARITY.includes(invertParity(pat)) ? 1 : -1
      if (ns >= 0) {
        const check = (ns === 0 ? UPCE_PARITY : UPCE_PARITY.map(invertParity)).indexOf(pat)
        const code = `${ns}${left.join('')}${check}`
        if (expandUpcE(code)) return { code, format: 'UPC-E' }
      }
    }
  }

  if (left.length >= 4 && parity.slice(0, 4).every((x) => x === 'A')) {
    const mid = i + 3 + 16
    if (!isGuard(runs.slice(mid, mid + 5), [1, 1, 1, 1, 1])) return null
    const q = mid + 5
    const right: number[] = []
    for (let k = 0; k < 4; k++) {
      const counters = runs.slice(q + k * 4, q + k * 4 + 4)
      if (counters.length < 4) return null
      const d = matchDigit(counters, WIDTHS_A)
      if (d == null) return null
      right.push(d)
    }
    const code = `${left.slice(0, 4).join('')}${right.join('')}`
    if (!isValidBarcode(code)) return null
    return { code, format: 'EAN-8' }
  }
  return null
}

export interface ScanOptions {
  /** Scanlines to sample, from the centre outwards. */
  rows?: number
  /** Fraction of the image (across the scan direction) the scanlines cover. */
  band?: number
  /** Also try a locally adaptive threshold on each line. */
  adaptive?: boolean
  /** Scan columns instead of rows (a barcode turned 90°). */
  vertical?: boolean
  /** Average this many neighbouring pixels along the line (adaptive resolution: 2 halves it). */
  scale?: number
}

/**
 * Luminance along one row (or column), averaged with its neighbours across
 * the line to reduce sensor noise, and optionally binned along it.
 */
function sampleLine(img: RgbaImage, vertical: boolean, index: number, scale: number, out: Float32Array): number {
  const { data, width, height } = img
  const length = vertical ? height : width
  const across = vertical ? width : height
  const n = Math.floor(length / scale)
  const lines = [index - 1, index, index + 1].filter((k) => k >= 0 && k < across)
  for (let x = 0; x < n; x++) {
    let sum = 0
    for (const k of lines) {
      for (let s = 0; s < scale; s++) {
        const along = x * scale + s
        const i = (vertical ? along * width + k : k * width + along) * 4
        sum += data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114
      }
    }
    out[x] = sum / (1000 * lines.length * scale)
  }
  return n
}

/** Decode from an RGBA image by sampling scanlines from the centre outwards. */
export function decodeImage(img: RgbaImage, { rows = 21, band = 0.7, adaptive = false, vertical = false, scale = 1 }: ScanOptions = {}): (DecodedCode & { row: number }) | null {
  const across = vertical ? img.width : img.height
  const length = vertical ? img.height : img.width
  const luma = new Float32Array(Math.ceil(length / scale))
  const half = Math.floor(rows / 2)
  const spacing = Math.max(1, Math.floor((across * band) / rows))
  const centre = Math.floor(across / 2)
  for (let step = 0; step <= half; step++) {
    for (const dir of step === 0 ? [0] : [-1, 1]) {
      const y = centre + dir * step * spacing
      if (y < 0 || y >= across) continue
      const n = sampleLine(img, vertical, y, scale, luma)
      const hit = decodeRow(luma, n) ?? (adaptive ? decodeRow(luma, n, true) : null)
      if (hit) return { ...hit, row: y }
    }
  }
  return null
}

/**
 * Software scan in increasing cost. `live` (camera frames, several a second)
 * stays cheap: horizontal lines with both thresholds, plus columns when asked
 * (the caller alternates them between frames). `still` (a photo or the
 * shutter) also tries columns, wider coverage and a half-resolution pass,
 * which recovers large, soft or noisy barcodes.
 */
export function scanImage(img: RgbaImage, effort: 'live' | 'still' = 'still', { vertical = false } = {}): (DecodedCode & { row: number }) | null {
  if (effort === 'live') {
    return decodeImage(img, { rows: 15, band: 0.6, adaptive: true, vertical })
  }
  const passes: ScanOptions[] = [
    { rows: 25, band: 0.8, adaptive: true },
    { rows: 25, band: 0.8, adaptive: true, vertical: true },
  ]
  if (Math.max(img.width, img.height) >= 800) {
    passes.push({ rows: 15, band: 0.8, adaptive: true, scale: 2 }, { rows: 15, band: 0.8, adaptive: true, vertical: true, scale: 2 })
  }
  for (const p of passes) {
    const hit = decodeImage(img, p)
    if (hit) return hit
  }
  return null
}

/** Render module strings as an RGBA image (tests and fixtures). */
export function modulesToImage(modules: string, { moduleWidth = 3, height = 40, quiet = 10 } = {}): RgbaImage {
  const width = (modules.length + quiet * 2) * moduleWidth
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let x = 0; x < width; x++) {
    const m = Math.floor(x / moduleWidth) - quiet
    if (!(m >= 0 && m < modules.length && modules[m] === '1')) continue
    for (let y = 0; y < height; y++) {
      const i = (y * width + x) * 4
      data[i] = 0
      data[i + 1] = 0
      data[i + 2] = 0
    }
  }
  return { data, width, height }
}

/** Render a code as an RGBA image (tests and fixtures). */
export function toImage(code: string, options: { moduleWidth?: number; height?: number; quiet?: number } = {}): RgbaImage {
  return modulesToImage(encode(code), options)
}
