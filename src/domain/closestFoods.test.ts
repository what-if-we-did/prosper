import { describe, expect, it } from 'vitest'
import { closestFoods } from './closestFoods'

const db: Record<string, string[]> = { oat: ['oatmeal', 'oat milk'], milk: ['milk', 'oat milk'], latte: ['latte'] }
const search = async (w: string) => (w === 'bowl' ? ['ramen bowl'] : (db[w] ?? []))

describe('closestFoods', () => {
  it('puts foods matching the most words first, then each word’s best', async () => {
    expect(await closestFoods('oat milk latte', search, (x) => x)).toEqual(['oat milk', 'latte', 'milk', 'oatmeal'])
  })
  it('ignores containers', async () => {
    expect(await closestFoods('oat bowl', search, (x) => x)).toEqual(['oatmeal', 'oat milk'])
  })
  it('offers nothing for one word or unknown words', async () => {
    expect(await closestFoods('latte', search, (x) => x)).toEqual([])
    expect(await closestFoods('zzz qqq', search, (x) => x)).toEqual([])
  })
})
