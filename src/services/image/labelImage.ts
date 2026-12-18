/**
 * Pixel helpers for reading printed labels (Supplement Facts). Pure functions
 * on greyscale planes so they can be tested without a browser.
 */

export interface Grey {
  data: Uint8ClampedArray
  width: number
  height: number
}

export function toGrey(img: { data: Uint8ClampedArray | Uint8Array; width: number; height: number }): Grey {
  const out = new Uint8ClampedArray(img.width * img.height)
  const d = img.data
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000
  return { data: out, width: img.width, height: img.height }
}

/** Fraction of clipped highlights (≥ 254). Specular glare on glossy bottles; white label stock under even light stays below clipping. */
export function glareFraction(g: Grey): number {
  let n = 0
  for (let i = 0; i < g.data.length; i++) if (g.data[i] >= 254) n++
  return n / g.data.length
}
/** A starting value, to be tuned on real photos: it only adds a hint, never changes what is read. */
export const GLARE_ABOVE = 0.05

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/**
 * The text-dense region: rows and columns whose edge density is a useful
 * share of the busiest, padded. Null when the result would barely crop
 * (nothing gained) or is implausibly small (likely wrong).
 */
export function textRegion(g: Grey): Box | null {
  const { data, width: w, height: h } = g
  if (w < 16 || h < 16) return null
  const rows = new Float32Array(h)
  const cols = new Float32Array(w)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const e = Math.abs(data[i + 1] - data[i - 1]) + Math.abs(data[i + w] - data[i - w])
      if (e > 60) {
        rows[y]++
        cols[x]++
      }
    }
  }
  const extent = (p: Float32Array): [number, number] | null => {
    const n = p.length
    const k = Math.max(1, Math.round(n / 50))
    const smooth = new Float32Array(n)
    let max = 0
    for (let i = 0; i < n; i++) {
      let s = 0
      for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) s += p[j]
      smooth[i] = s
      if (s > max) max = s
    }
    if (max === 0) return null
    const t = max * 0.2
    let a = 0
    while (a < n && smooth[a] < t) a++
    let b = n - 1
    while (b > a && smooth[b] < t) b--
    return a < b ? [a, b] : null
  }
  const ys = extent(rows)
  const xs = extent(cols)
  if (!ys || !xs) return null
  const padX = Math.round(w * 0.04)
  const padY = Math.round(h * 0.04)
  const x = Math.max(0, xs[0] - padX)
  const y = Math.max(0, ys[0] - padY)
  const box = { x, y, w: Math.min(w, xs[1] + padX) - x, h: Math.min(h, ys[1] + padY) - y }
  const share = (box.w * box.h) / (w * h)
  return share > 0.12 && share < 0.85 ? box : null
}

/** Contrast stretch between the 1st and 99th percentiles, so a few glare or shadow pixels don't flatten the text. */
export function stretch(g: Grey): void {
  const hist = new Uint32Array(256)
  for (let i = 0; i < g.data.length; i++) hist[g.data[i]]++
  const cut = g.data.length * 0.01
  let lo = 0
  let below = hist[0]
  while (lo < 255 && below < cut) below += hist[++lo]
  let hi = 255
  let above = hist[255]
  while (hi > 0 && above < cut) above += hist[--hi]
  const span = Math.max(1, hi - lo)
  for (let i = 0; i < g.data.length; i++) g.data[i] = ((g.data[i] - lo) * 255) / span
}

/** Mild 3×3 unsharp mask: crisper glyph edges after scaling, without ringing on small print. */
export function sharpen(g: Grey, amount = 0.6): Grey {
  const { data, width: w, height: h } = g
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        out[i] = data[i]
        continue
      }
      const blur = (data[i - w - 1] + data[i - w] + data[i - w + 1] + data[i - 1] + data[i] + data[i + 1] + data[i + w - 1] + data[i + w] + data[i + w + 1]) / 9
      out[i] = data[i] + amount * (data[i] - blur)
    }
  }
  return { data: out, width: w, height: h }
}

/**
 * Adaptive (Bradley) threshold: each pixel against the mean of its
 * neighbourhood, so uneven light across a curved bottle still separates
 * text from background.
 */
export function adaptiveThreshold(g: Grey, t = 0.15): Grey {
  const { data, width: w, height: h } = g
  const half = Math.max(4, Math.round(Math.max(w, h) / 32))
  const integral = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) {
      row += data[y * w + x]
      integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row
    }
  }
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - half)
    const y1 = Math.min(h, y + half + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - half)
      const x1 = Math.min(w, x + half + 1)
      const sum = integral[y1 * (w + 1) + x1] - integral[y0 * (w + 1) + x1] - integral[y1 * (w + 1) + x0] + integral[y0 * (w + 1) + x0]
      const mean = sum / ((x1 - x0) * (y1 - y0))
      out[y * w + x] = data[y * w + x] < mean * (1 - t) ? 0 : 255
    }
  }
  return { data: out, width: w, height: h }
}

/** Box-filter downsample by a whole factor so the long side is at most `maxSide` (for cheap analysis). */
export function downsample(g: Grey, maxSide: number): { grey: Grey; factor: number } {
  const factor = Math.max(1, Math.ceil(Math.max(g.width, g.height) / maxSide))
  if (factor === 1) return { grey: g, factor }
  const w = Math.floor(g.width / factor)
  const h = Math.floor(g.height / factor)
  const out = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0
      for (let dy = 0; dy < factor; dy++) for (let dx = 0; dx < factor; dx++) s += g.data[(y * factor + dy) * g.width + x * factor + dx]
      out[y * w + x] = s / (factor * factor)
    }
  }
  return { grey: { data: out, width: w, height: h }, factor }
}
