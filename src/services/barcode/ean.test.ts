// Adapted from NutriLens packages/barcode/test/barcode.test.js (MIT, © 2026 Thejus Dutt).
import { describe, expect, it } from 'vitest'
import { checkDigit, decodeImage, encode, expandUpcE, isValidBarcode, normalizeGtin, toEan13, toImage } from './ean'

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
