import { describe, expect, it } from 'vitest'
import { adaptiveThreshold, downsample, GLARE_ABOVE, glareFraction, sharpen, stretch, textRegion, type Grey } from './labelImage'

function plane(w: number, h: number, fill: number): Grey {
  return { data: new Uint8ClampedArray(w * h).fill(fill), width: w, height: h }
}
/** Draw dark "text" strokes: short horizontal bars on alternating rows inside a box. */
function textBlock(g: Grey, x0: number, y0: number, x1: number, y1: number, ink = 30) {
  for (let y = y0; y < y1; y++) {
    if (Math.floor((y - y0) / 3) % 2) continue
    for (let x = x0; x < x1; x++) if (Math.floor((x - x0) / 4) % 3 !== 2) g.data[y * g.width + x] = ink
  }
}

describe('label image helpers', () => {
  it('finds the text-dense region and refuses a crop that gains nothing', () => {
    const g = plane(200, 300, 220)
    textBlock(g, 60, 90, 150, 220)
    const box = textRegion(g)!
    expect(box.x).toBeGreaterThan(40)
    expect(box.x).toBeLessThanOrEqual(60)
    expect(box.y).toBeLessThanOrEqual(90)
    expect(box.x + box.w).toBeGreaterThanOrEqual(149)
    expect(box.y + box.h).toBeGreaterThanOrEqual(219)
    const full = plane(200, 300, 220)
    textBlock(full, 2, 2, 198, 298)
    expect(textRegion(full)).toBeNull()
    expect(textRegion(plane(200, 300, 220))).toBeNull()
  })

  it('stretches between percentiles so a few glare pixels do not flatten contrast', () => {
    const g = plane(100, 100, 150)
    for (let i = 0; i < 4000; i++) g.data[i] = 110
    for (let i = 9950; i < 10000; i++) g.data[i] = 255 // 0.5% clipped glare
    stretch(g)
    expect(g.data[0]).toBe(0)
    expect(g.data[5000]).toBe(255)
  })

  it('separates text from background under a lighting gradient', () => {
    const g = plane(240, 60, 0)
    for (let y = 0; y < 60; y++) for (let x = 0; x < 240; x++) g.data[y * 240 + x] = 90 + x * 0.6
    textBlock(g, 10, 10, 230, 50, 0)
    // Darken ink relative to its local background rather than absolutely.
    for (let y = 10; y < 50; y++) for (let x = 10; x < 230; x++) if (g.data[y * 240 + x] === 0) g.data[y * 240 + x] = (90 + x * 0.6) * 0.45
    const b = adaptiveThreshold(g)
    expect(b.data[30 * 240 + 5]).toBe(255) // background on the dark side
    expect(b.data[30 * 240 + 235]).toBe(255) // background on the bright side
    expect(b.data[10 * 240 + 12]).toBe(0) // ink on the dark side
    expect(b.data[10 * 240 + 220]).toBe(0) // ink on the bright side
  })

  it('flags glare and keeps sizes when sharpening or downsampling', () => {
    const g = plane(100, 100, 200)
    expect(glareFraction(g)).toBe(0)
    for (let i = 0; i < 700; i++) g.data[i] = 255
    expect(glareFraction(g)).toBeGreaterThan(GLARE_ABOVE)
    expect(sharpen(g).data).toHaveLength(10000)
    const d = downsample(plane(1000, 500, 100), 480)
    expect(d.factor).toBe(3)
    expect(d.grey.width).toBe(333)
  })
})
