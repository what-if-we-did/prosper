import { describe, expect, it } from 'vitest'
import { draftFromEntry, draftFromReference, draftNutrients, draftToEntry } from './entryDraft'
import type { FoodReference } from './foodReference'
import type { JournalEntry } from './journal'
import { convertMass, massUnitToGrams, parseMassUnit, volumeUnitToMl } from './units'
import { estimated, verified } from './values'

const prov = { id: 'off', method: 'barcode' as const, source: 'open-food-facts', retrievedAt: '2026-12-17T00:00:00Z' }
const product: FoodReference = {
  source: 'open-food-facts',
  id: '3017624010701',
  basis: 'per-100g',
  specificity: 'specific',
  nutrients: { energy: verified(539, 'off'), protein: verified(6.3, 'off'), sodium: verified(41, 'off') },
  servings: [{ label: '1 tbsp', grams: 15, kind: 'label' }],
  provenance: prov,
}
const generic: FoodReference = {
  ...product,
  source: 'usda-fdc',
  specificity: 'generic',
  nutrients: { energy: estimated(250, { provenanceId: 'usda' }) },
  servings: [{ label: '1 cheeseburger', grams: 165, kind: 'typical' }],
  provenance: { ...prov, id: 'usda', method: 'database', source: 'usda-fdc', reference: 'FNDDS 2706897' },
}

const asEntry = (d: ReturnType<typeof draftFromReference>, id = 'e1'): JournalEntry => ({
  ...draftToEntry(d),
  id,
  schemaVersion: 2,
  localDate: '2026-12-17',
  createdAt: d.consumedAt,
  updatedAt: d.consumedAt,
})

describe('units', () => {
  it('converts mass units and household measures', () => {
    expect(parseMassUnit('mcg')).toBe('µg')
    expect(convertMass(2, 'mg', 'µg')).toBe(2000)
    expect(convertMass(1500, 'mg', 'g')).toBe(1.5)
    expect(massUnitToGrams(2, 'oz')).toBeCloseTo(56.7, 1)
    expect(massUnitToGrams(1, 'cup')).toBeNull()
    expect(volumeUnitToMl(1, 'cup')).toBe(240)
  })
})

describe('entry drafts', () => {
  it('scales a product per serving and per gram, keeping verified values verified', () => {
    const d = draftFromReference('Spread', product)
    expect(draftNutrients(d).energy).toEqual(verified(80.9, 'off'))
    expect(draftNutrients({ ...d, quantity: 2 }).energy).toEqual(verified(162, 'off'))
    expect(draftNutrients({ ...d, portion: { type: 'g' }, quantity: 50 }).sodium).toEqual(verified(20.5, 'off'))
    // Unknown stays unknown, never zero.
    expect(draftNutrients(d).fat).toBeUndefined()
  })

  it('marks generic values and typical portions as estimates', () => {
    const d = draftFromReference('Hamburger', generic)
    expect(draftNutrients(d).energy).toMatchObject({ status: 'estimated', amount: 413 })
    const e = draftToEntry(d)
    expect(e.serving).toMatchObject({ quantity: 1, unit: 'serving', description: '1 cheeseburger', grams: { status: 'estimated', amount: 165 } })
    expect(e.food.externalIds).toContainEqual({ source: 'usda-fdc', id: '2706897' })
  })

  it('recalculates nutrients when an entry’s quantity is edited', () => {
    const saved = asEntry(draftFromReference('Spread', product))
    const edit = draftFromEntry(saved)
    expect(edit.portion).toEqual({ type: 'option', index: 0 })
    const updated = draftToEntry({ ...edit, quantity: 3, name: 'Hazelnut spread', occasion: 'snack' }, saved)
    expect(updated.nutrients.energy).toEqual(verified(243, 'off'))
    expect(updated.food.name).toBe('Hazelnut spread')
    expect(updated.occasion).toBe('snack')
    expect(updated.provenance.map((p) => p.id)).toContain('off')
  })

  it('rescales entries without a reference by quantity ratio, preserving certainty', () => {
    const manual: JournalEntry = {
      ...asEntry(draftFromReference('Toast', undefined)),
      serving: { quantity: 2, unit: 'slice' },
      nutrients: { energy: estimated(160, { provenanceId: 'manual' }), protein: verified(6, 'manual') },
    }
    const d = draftFromEntry(manual)
    const n = draftNutrients({ ...d, quantity: 3 })
    expect(n.energy).toMatchObject({ status: 'estimated', amount: 240 })
    expect(n.protein).toEqual(verified(9, 'manual'))
  })

  it('turns corrected values into a new reference so later edits still rescale', () => {
    const d = draftFromReference('Spread', product)
    const e = draftToEntry({ ...d, manual: { energy: '90', protein: '' }, fromLabel: true })
    expect(e.nutrients.energy).toEqual(verified(90, 'manual'))
    expect(e.nutrients.protein).toBeUndefined()
    expect(e.reference?.nutrients.energy).toEqual(verified(600, 'manual'))
    expect(e.provenance.map((p) => p.id)).toContain('manual')
  })
})
