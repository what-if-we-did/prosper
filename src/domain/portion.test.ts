import { describe, expect, it } from 'vitest'
import generic from '../data/genericFoods.json'
import { defaultPortionIndex } from './portion'

const pick = (id: string) => {
  const { portions } = (generic.foods as unknown as Record<string, { portions: { label: string; grams: number }[] }>)[id]
  return portions[defaultPortionIndex(portions.map((p) => ({ ...p, kind: 'typical' as const })))].label
}

describe('default portion', () => {
  it('starts on the measure a person likely means', () => {
    expect(['coffee', 'banana', 'apple', 'egg-raw', 'orange', 'milk', 'white-bread', 'bagel', 'cheddar-cheese'].map(pick)).toEqual([
      '1 cup (8 fl oz)',
      '1 medium (7" to 7-7/8" long)',
      '1 medium (3" dia)',
      '1 large',
      '1 fruit (2-7/8" dia)',
      '1 cup',
      '1 slice',
      expect.stringMatching(/^1 (medium )?bagel/),
      '1 cup, diced',
    ])
  })

  it('never swaps a piece for a cup', () => {
    for (const f of Object.values(generic.foods as unknown as Record<string, { name: string; portions: { label: string; grams: number }[] }>)) {
      if (!f.portions.length) continue
      const chosen = f.portions[defaultPortionIndex(f.portions.map((p) => ({ ...p, kind: 'typical' as const })))].label
      const first = f.portions[0].label
      if (/^1 cup/.test(chosen) && !/^1 (cup|fl oz|fry)/.test(first)) expect(chosen, f.name).toBe(first)
    }
  })

  it('keeps a label’s own serving', () => {
    expect(defaultPortionIndex([{ label: '2 cookies', grams: 30, kind: 'label' }, { label: '1 medium', grams: 15, kind: 'typical' }])).toBe(0)
  })
})
