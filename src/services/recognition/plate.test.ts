import { describe, expect, it } from 'vitest'
import type { RecognitionCandidate } from './FoodRecognitionService'
import { addManualRegion, iou, mergePlate, PLATE_REGIONS, WHOLE, type RegionResult } from './plate'

const c = (labelId: string, confidence: number, f101?: string): RecognitionCandidate => ({ labelId, displayName: labelId, confidence, ...(f101 ? { f101 } : {}) })
const r = (i: number, ...cands: RecognitionCandidate[]): RegionResult => ({ box: PLATE_REGIONS[i], isFood: true, candidates: cands })

describe('complete plate merging', () => {
  it('finds distinct foods in distinct regions and merges repeats', () => {
    const res = mergePlate({ box: WHOLE, isFood: true, candidates: [c('chicken', 0.3)] }, [
      r(0, c('chicken', 0.5), c('rice', 0.2)),
      r(1, c('rice', 0.6), c('chicken', 0.1)),
      r(2, c('broccoli', 0.7)),
      r(3, c('chicken', 0.4)),
      r(4, c('chicken', 0.35)),
    ])
    expect(res.mixed).toBe(false)
    expect(res.items.map((i) => i.candidates[0].labelId).sort()).toEqual(['broccoli', 'chicken', 'rice'])
    // alternatives of a region are corrections, not extra foods
    expect(res.items).toHaveLength(3)
  })

  it('keeps a confident mixed dish whole when regions agree', () => {
    const res = mergePlate({ box: WHOLE, isFood: true, candidates: [c('hamburger', 0.7, 'hamburger')] }, [
      r(0, c('hamburger', 0.5)),
      r(1, c('bread', 0.3)),
      r(4, c('hamburger', 0.6)),
    ])
    expect(res.mixed).toBe(true)
    expect(res.items).toHaveLength(1)
  })

  it('drops non-food and low-confidence regions, and suppresses overlapping disagreements', () => {
    const res = mergePlate(null, [
      { box: PLATE_REGIONS[0], isFood: false, candidates: [c('apple', 0.5)] },
      r(1, c('pear', 0.1)),
      { box: { x: 0.4, y: 0, width: 0.6, height: 0.6 }, isFood: true, candidates: [c('apple', 0.5)] },
      { box: { x: 0.42, y: 0.02, width: 0.58, height: 0.58 }, isFood: true, candidates: [c('peach', 0.3)] },
    ])
    expect(res.items.map((i) => i.candidates[0].labelId)).toEqual(['apple'])
  })

  it('does not add a manual region twice', () => {
    const base = mergePlate(null, [r(0, c('rice', 0.5))])
    expect(addManualRegion(base, r(2, c('rice', 0.4))).duplicate).toBe(true)
    const added = addManualRegion(base, r(2, c('beans', 0.4)))
    expect(added.result.items).toHaveLength(2)
    expect(added.result.items[1].manual).toBe(true)
  })

  it('computes overlap', () => {
    expect(iou(WHOLE, WHOLE)).toBe(1)
    expect(iou(PLATE_REGIONS[0], { x: 0.7, y: 0.7, width: 0.3, height: 0.3 })).toBe(0)
  })
})
