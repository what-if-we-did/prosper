import { describe, expect, it } from 'vitest'
import { draftFromEntry, draftNutrients, type EntryDraft } from './entryDraft'
import { recipeItem } from './recipe'
import { entryFromItem } from './saved'

const part = (name: string, manual: EntryDraft['manual']): EntryDraft => ({ kind: 'food', name, quantity: 1, portion: { type: 'unit', unit: 'serving' }, consumedAt: '2026-05-01T12:00:00.000Z', fromLabel: false, manual })

describe('recipeItem', () => {
  const item = recipeItem('Chili', [part('Beans', { energy: '300', fiber: '12' }), part('Beef', { energy: '500' })], 4)

  it('divides totals by servings and leaves out what any ingredient lacks', () => {
    expect(item.nutrients.energy).toMatchObject({ status: 'estimated', amount: 200 })
    expect(item.nutrients.fiber).toBeUndefined()
  })

  it('scales when more than one serving is logged', () => {
    const draft = draftFromEntry(entryFromItem(item))
    expect(draftNutrients({ ...draft, quantity: 2 }).energy).toMatchObject({ amount: 400 })
  })

  it('needs a name, an ingredient and servings', () => {
    expect(() => recipeItem('', [part('Beans', {})], 1)).toThrow()
    expect(() => recipeItem('x', [], 1)).toThrow()
    expect(() => recipeItem('x', [part('Beans', {})], 0)).toThrow()
  })
})
