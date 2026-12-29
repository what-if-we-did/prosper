import { describe, expect, it } from 'vitest'
import { retimedOccasion } from './entryDraft'
import { parseQuantity } from './units'

describe('typed amounts', () => {
  it('reads numbers and fractions', () => {
    expect(['2', '1.5', '1,5', '.5', '1.', '1/2', '1 1/2'].map(parseQuantity)).toEqual([2, 1.5, 1.5, 0.5, 1, 0.5, 1.5])
  })

  it('rejects what it cannot read, and zero', () => {
    for (const t of ['', '0', '0/2', '1/0', '1.5.', '2 cups', '-1', '1/', '1e3']) expect(parseQuantity(t), t).toBeNaN()
  })
})

describe('meal after a time change', () => {
  const at = (hour: number) => new Date(2026, 4, 1, hour).toISOString()

  it('follows the time when it was set by the time', () => {
    expect(retimedOccasion('dinner', at(19), at(7))).toBe('breakfast')
  })

  it('keeps a meal the person chose, or none', () => {
    expect(retimedOccasion('lunch', at(19), at(7))).toBe('lunch')
    expect(retimedOccasion(undefined, at(19), at(7))).toBeUndefined()
  })
})
