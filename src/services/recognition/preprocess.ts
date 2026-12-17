/**
 * Image preprocessing for the food classifier.
 *
 * Adapted from NutriLens `packages/image-preprocess/src/index.js` (MIT,
 * Copyright (c) 2026 Thejus Dutt; full notice in THIRD_PARTY_LICENSES.md):
 * same Keys a = −0.5 bicubic kernel and NCHW normalisation, with the kernel
 * widened when downscaling (antialiasing, as PIL does) — the Hugging Face
 * image processor the model was trained with resizes through PIL bicubic.
 */

export interface RawImage {
  data: Uint8ClampedArray | Uint8Array
  width: number
  height: number
}

function cubic(x: number): number {
  const a = -0.5
  x = Math.abs(x)
  if (x <= 1) return (a + 2) * x ** 3 - (a + 3) * x ** 2 + 1
  if (x < 2) return a * x ** 3 - 5 * a * x ** 2 + 8 * a * x - 4 * a
  return 0
}

/** Bicubic (Keys, a = −0.5) resize of an RGBA image. Downscales with a widened kernel (antialiasing). */
export function resizeBicubic(img: RawImage, dstW: number, dstH: number): RawImage {
  const horizontal = resample1d(img, dstW, img.height, true)
  return resample1d(horizontal, dstW, dstH, false)
}

function resample1d(img: RawImage, dstW: number, dstH: number, horizontal: boolean): RawImage {
  const srcLen = horizontal ? img.width : img.height
  const dstLen = horizontal ? dstW : dstH
  const scale = srcLen / dstLen
  const support = scale > 1 ? 2 * scale : 2
  const out = new Uint8ClampedArray(dstW * dstH * 4)
  const lines = horizontal ? img.height : img.width
  for (let d = 0; d < dstLen; d++) {
    const center = (d + 0.5) * scale - 0.5
    const lo = Math.max(0, Math.floor(center - support))
    const hi = Math.min(srcLen - 1, Math.ceil(center + support))
    const weights: number[] = []
    let wsum = 0
    for (let s = lo; s <= hi; s++) {
      const w = cubic((s - center) / (scale > 1 ? scale : 1))
      weights.push(w)
      wsum += w
    }
    for (let line = 0; line < lines; line++) {
      for (let c = 0; c < 4; c++) {
        let acc = 0
        for (let s = lo; s <= hi; s++) {
          const si = horizontal ? (line * img.width + s) * 4 + c : (s * img.width + line) * 4 + c
          acc += img.data[si] * weights[s - lo]
        }
        const di = horizontal ? (line * dstW + d) * 4 + c : (d * dstW + line) * 4 + c
        out[di] = acc / wsum
      }
    }
  }
  return { data: out, width: dstW, height: dstH }
}

/** RGBA → planar float32 NCHW tensor data, rescaled to 0–1 and normalised. */
export function toTensor(img: RawImage, mean: number[], std: number[]): { data: Float32Array; dims: [number, number, number, number] } {
  const { width: w, height: h, data } = img
  const plane = w * h
  const out = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) out[c * plane + i] = (data[i * 4 + c] / 255 - mean[c]) / std[c]
  }
  return { data: out, dims: [1, 3, h, w] }
}

/** Numerically stable softmax with optional temperature. */
export function softmax(logits: ArrayLike<number>, temperature = 1): Float32Array {
  const out = new Float32Array(logits.length)
  let max = -Infinity
  for (let i = 0; i < logits.length; i++) max = Math.max(max, logits[i])
  let sum = 0
  for (let i = 0; i < logits.length; i++) {
    out[i] = Math.exp((logits[i] - max) / temperature)
    sum += out[i]
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum
  return out
}
