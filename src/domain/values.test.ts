import { describe, expect, it } from 'vitest'
import { estimated, sumValues, unknown, verified } from './values'

describe('sumValues', () => {
  it('reports unknown when nothing is known — not zero', () => {
    expect(sumValues([unknown(), undefined])).toEqual({ knownAmount: null, complete: false, unknownCount: 2, certainty: 'unknown' })
    expect(sumValues([])).toMatchObject({ knownAmount: null, complete: false })
  })

  it('keeps known zeros distinct from unknown', () => {
    expect(sumValues([verified(0)])).toMatchObject({ knownAmount: 0, complete: true, certainty: 'verified' })
  })

  it('downgrades certainty to estimated when any input is estimated', () => {
    expect(sumValues([verified(10), estimated(5)])).toMatchObject({ knownAmount: 15, complete: true, certainty: 'estimated' })
  })

  it('rejects negative or non-finite amounts', () => {
    expect(() => verified(-1)).toThrow(RangeError)
    expect(() => estimated(Number.NaN)).toThrow(RangeError)
  })
})
