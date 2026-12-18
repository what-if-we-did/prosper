// Adapted from NutriLens packages/barcode/test/barcode.test.js (MIT, © 2026 Thejus Dutt).
import { describe, expect, it } from 'vitest'
import { checkDigit, decodeImage, encode, encodeUpcE, expandUpcE, isValidBarcode, modulesToImage, normalizeGtin, scanImage, toEan13, toImage, type RgbaImage } from './ean'

const NUTELLA = '3017624010701'
const COCA_COLA = '5449000000996'
const UPC_A = '036000291452'
const EAN_8 = '96385074'

describe('GTIN helpers', () => {
  it('computes and validates check digits', () => {
    expect(checkDigit('301762401070')).toBe(1)
    for (const code of [NUTELLA, COCA_COLA, UPC_A, EAN_8]) expect(isValidBarcode(code)).toBe(true)
    expect(isValidBarcode('3017624010702')).toBe(false)
    expect(isValidBarcode('12345')).toBe(false)
  })

  it('normalises to GTIN-13', () => {
    expect(toEan13(UPC_A)).toBe(`0${UPC_A}`)
    expect(normalizeGtin(UPC_A)).toBe(`0${UPC_A}`)
    expect(normalizeGtin(EAN_8)).toBe(`00000${EAN_8}`)
    expect(normalizeGtin('3017624010702')).toBeNull()
    // UPC-E 04252614 → UPC-A 042100005264
    expect(expandUpcE('04252614')).toBe('042100005264')
    expect(normalizeGtin('04252614', 'upc_e')).toBe('0042100005264')
  })
})

describe('scanline decoding', () => {
  it('round-trips EAN-13, EAN-8 and UPC-A', () => {
    for (const code of [NUTELLA, COCA_COLA, EAN_8]) expect(decodeImage(toImage(code))?.code).toBe(code)
    expect(decodeImage(toImage(UPC_A))).toMatchObject({ code: toEan13(UPC_A), format: 'UPC-A' })
    expect(encode(EAN_8)).toHaveLength(67)
  })

  it('decodes upside down and at several scales', () => {
    for (const moduleWidth of [2, 5, 9]) expect(decodeImage(toImage(NUTELLA, { moduleWidth }))?.code).toBe(NUTELLA)
    const img = toImage(COCA_COLA, { moduleWidth: 4 })
    const flipped = { ...img, data: new Uint8ClampedArray(img.data.length) }
    for (let y = 0; y < img.height; y++)
      for (let x = 0; x < img.width; x++)
        for (let c = 0; c < 4; c++) flipped.data[(y * img.width + x) * 4 + c] = img.data[(y * img.width + img.width - 1 - x) * 4 + c]
    expect(decodeImage(flipped)?.code).toBe(COCA_COLA)
  })

  it('returns null for a blank frame', () => {
    expect(decodeImage({ data: new Uint8ClampedArray(200 * 50 * 4).fill(200), width: 200, height: 50 })).toBeNull()
  })
})

/** Transpose an image (a barcode turned 90°). */
function rotate(img: RgbaImage): RgbaImage {
  const out = new Uint8ClampedArray(img.data.length)
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++)
      for (let c = 0; c < 4; c++) out[(x * img.height + y) * 4 + c] = img.data[(y * img.width + x) * 4 + c]
  return { data: out, width: img.height, height: img.width }
}

/** Apply a left-to-right lighting gradient (shadow on one side, bright on the other) plus fixed pseudo-noise. */
function unevenLight(img: RgbaImage): RgbaImage {
  const out = new Uint8ClampedArray(img.data)
  let seed = 7
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      const light = 0.35 + 0.65 * (x / img.width)
      const noise = (seed % 21) - 10
      for (let c = 0; c < 3; c++) {
        const i = (y * img.width + x) * 4 + c
        out[i] = Math.max(0, Math.min(255, (img.data[i] === 0 ? 40 : 230) * light + noise))
      }
    }
  return { ...img, data: out }
}

describe('reliability passes (supplement scanning)', () => {
  it('decodes UPC-E both ways round and normalises it with its check digit', () => {
    const code = '04252614'
    const img = modulesToImage(encodeUpcE(code))
    expect(decodeImage(img)).toMatchObject({ code, format: 'UPC-E' })
    expect(normalizeGtin(code, 'upc_e')).toBe('0042100005264')
    const flipped = { ...img, data: new Uint8ClampedArray(img.data.length) }
    for (let y = 0; y < img.height; y++)
      for (let x = 0; x < img.width; x++)
        for (let c = 0; c < 4; c++) flipped.data[(y * img.width + x) * 4 + c] = img.data[(y * img.width + img.width - 1 - x) * 4 + c]
    expect(decodeImage(flipped)?.code).toBe(code)
    expect(() => encodeUpcE('04252615')).toThrow()
  })

  it('still reads EAN-13 and UPC-A, not a false UPC-E', () => {
    expect(decodeImage(toImage(NUTELLA))).toMatchObject({ code: NUTELLA, format: 'EAN-13' })
    expect(decodeImage(toImage(UPC_A))).toMatchObject({ format: 'UPC-A' })
  })

  it('reads a barcode under uneven light only with the adaptive threshold', () => {
    const img = unevenLight(toImage(COCA_COLA, { moduleWidth: 3 }))
    expect(decodeImage(img, { adaptive: false })).toBeNull()
    expect(decodeImage(img, { adaptive: true })?.code).toBe(COCA_COLA)
  })

  it('reads a barcode turned 90° by scanning columns', () => {
    const img = rotate(toImage(NUTELLA, { moduleWidth: 3, height: 60 }))
    expect(decodeImage(img)).toBeNull()
    expect(decodeImage(img, { vertical: true })?.code).toBe(NUTELLA)
    expect(scanImage(img, 'live', { vertical: true })?.code).toBe(NUTELLA)
    expect(scanImage(img, 'still')?.code).toBe(NUTELLA)
  })

  it('half-resolution pass keeps large codes readable and rejects bad check digits', () => {
    expect(decodeImage(toImage(EAN_8, { moduleWidth: 8 }), { scale: 2 })?.code).toBe(EAN_8)
    expect(scanImage({ data: new Uint8ClampedArray(900 * 300 * 4).fill(180), width: 900, height: 300 }, 'still')).toBeNull()
    // Every decoded code passes its check digit.
    const hit = scanImage(unevenLight(toImage(UPC_A, { moduleWidth: 4 })), 'still')
    expect(hit && isValidBarcode(hit.code)).toBe(true)
  })
})
