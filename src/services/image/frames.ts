import type { CapturedImage, ImageInput } from '../types'

type Drawable = CanvasImageSource & { width?: number; height?: number }

function sourceSize(src: Drawable): { w: number; h: number } {
  if (src instanceof HTMLVideoElement) return { w: src.videoWidth, h: src.videoHeight }
  return { w: Number(src.width), h: Number(src.height) }
}

let scratch: HTMLCanvasElement | null = null
function canvas2d(w: number, h: number): CanvasRenderingContext2D {
  scratch ??= document.createElement('canvas')
  scratch.width = w
  scratch.height = h
  return scratch.getContext('2d', { willReadFrequently: true })!
}

/** A centred region of the frame, as fractions of its width and height. */
export interface CentreCrop {
  w: number
  h: number
}

/**
 * Draw a source into ImageData, scaled to fit `maxSide`. With `square`,
 * only the centred square is used (what the viewfinder reticle frames);
 * with `crop`, only a centred region (kept at full detail before scaling).
 */
export function drawToImageData(src: Drawable, maxSide: number, square = false, crop?: CentreCrop): ImageData | null {
  const { w, h } = sourceSize(src)
  if (!w || !h) return null
  const side = Math.min(w, h)
  let sw = square ? side : w
  let sh = square ? side : h
  if (!square && crop) {
    sw = Math.max(1, Math.round(w * Math.min(1, crop.w)))
    sh = Math.max(1, Math.round(h * Math.min(1, crop.h)))
  }
  const sx = (w - sw) / 2
  const sy = (h - sh) / 2
  const scale = Math.min(1, maxSide / Math.max(sw, sh))
  const dw = Math.max(1, Math.round(sw * scale))
  const dh = Math.max(1, Math.round(sh * scale))
  const ctx = canvas2d(dw, dh)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh)
  return ctx.getImageData(0, 0, dw, dh)
}

/** Convert any supported input into ImageData, honouring EXIF orientation for files. */
export async function toImageData(input: ImageInput, maxSide: number, square = false): Promise<ImageData | null> {
  if (input instanceof ImageData) {
    if (!square && Math.max(input.width, input.height) <= maxSide) return input
    const bmp = await createImageBitmap(input)
    try {
      return drawToImageData(bmp, maxSide, square)
    } finally {
      bmp.close()
    }
  }
  if (input instanceof Blob || isCaptured(input)) {
    const blob = input instanceof Blob ? input : input.blob
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
    try {
      return drawToImageData(bmp, maxSide, square)
    } finally {
      bmp.close()
    }
  }
  return drawToImageData(input as Drawable, maxSide, square)
}

function isCaptured(x: unknown): x is CapturedImage {
  return typeof x === 'object' && x !== null && 'blob' in x && 'capturedAt' in x
}

/** 32×32 greyscale thumbnail for cheap motion / scene-change checks. */
export function thumbnail(img: ImageData, size = 32): Uint8Array {
  const out = new Uint8Array(size * size)
  for (let y = 0; y < size; y++) {
    const sy = Math.floor(((y + 0.5) * img.height) / size)
    for (let x = 0; x < size; x++) {
      const sx = Math.floor(((x + 0.5) * img.width) / size)
      const i = (sy * img.width + sx) * 4
      out[y * size + x] = (img.data[i] * 299 + img.data[i + 1] * 587 + img.data[i + 2] * 114) / 1000
    }
  }
  return out
}

/** Mean absolute difference (0–255) between two equal-size thumbnails. */
export function difference(a: Uint8Array, b: Uint8Array): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}
