import { describe, expect, it } from 'vitest'
import { draftFromEntry, draftFromReference, draftToEntry, type EntryDraft } from './entryDraft'
import type { FoodReference } from './foodReference'
import type { JournalEntry, NewJournalEntry } from './journal'
import { relogDraft } from './saved'
import { summarize } from './summary'

const ref = (patch: Partial<FoodReference>): FoodReference => ({
  source: 'usda-fdc', id: 'x', basis: 'per-100ml', nutrients: {}, specificity: 'generic',
  servings: [{ label: '1 cup', grams: 237, kind: 'typical' }],
  provenance: { id: 'usda', method: 'database', source: 'usda-fdc', retrievedAt: '2026-01-01T00:00:00Z' },
  ...patch,
})
const stored = (e: NewJournalEntry) => ({ ...e, id: 'a', schemaVersion: 1, localDate: '2026-01-01', createdAt: '', updatedAt: '' }) as JournalEntry
const ml = (e: NewJournalEntry) => (e.hydration?.fluidMl.status !== 'unknown' ? e.hydration?.fluidMl.amount : undefined)
const custom = (patch: Partial<EntryDraft>): EntryDraft => ({ ...draftFromReference('Tea', undefined, { kind: 'drink' }), ...patch })

describe('drink fluid is the beverage volume', () => {
  it('follows a per-100 mL drink portion', () => {
    const d = draftFromReference('Milk', ref({}))
    expect(d.kind).toBe('drink')
    expect(ml(draftToEntry(d))).toBe(237)
    expect(ml(draftToEntry({ ...d, quantity: 2 }))).toBe(474)
  })
  it('comes from a volume unit or a serving label, never from a weight', () => {
    expect(ml(draftToEntry(custom({ quantity: 12, portion: { type: 'unit', unit: 'fl-oz' } })))).toBe(355)
    const bottle = ref({ basis: 'per-100g', drink: true, specificity: 'specific', servings: [{ label: '591 ml', grams: 591, kind: 'label' }] })
    const d = draftFromReference('Sports drink', bottle)
    expect(d.kind).toBe('drink')
    expect(ml(draftToEntry(d))).toBe(591)
    expect(draftToEntry({ ...d, portion: { type: 'g' }, quantity: 100 }).hydration).toBeUndefined()
    expect(draftToEntry({ ...d, kind: 'food' }).hydration).toBeUndefined()
  })
  it('scales a typed amount with the portion and can be cleared', () => {
    const e = stored(draftToEntry(custom({ fluidMl: '240' })))
    expect(ml(draftToEntry(draftFromEntry(e), e))).toBe(240)
    expect(ml(draftToEntry({ ...draftFromEntry(e), quantity: 2 }, e))).toBe(480)
    expect(ml(draftToEntry({ ...relogDraft(e), quantity: 0.5 }, e))).toBe(120)
    expect(draftToEntry({ ...draftFromEntry(e), fluidMl: '' }, e).hydration).toBeUndefined()
  })
  it('does not backfill an old drink on edit, but a new log derives it', () => {
    const old = stored({ ...draftToEntry(draftFromReference('Milk', ref({}))), hydration: undefined })
    expect(draftToEntry(draftFromEntry(old), old).hydration).toBeUndefined()
    expect(ml(draftToEntry(relogDraft(old), old))).toBe(237)
  })
  it('marks the total partial when a drink has no fluid, and ignores foods', () => {
    const known = stored(draftToEntry(custom({ fluidMl: '240' })))
    const missing = stored(draftToEntry(custom({})))
    const food = stored(draftToEntry(draftFromReference('Bread', undefined)))
    expect(summarize([known, food]).fluidMl).toMatchObject({ knownAmount: 240, complete: true })
    expect(summarize([known, missing]).fluidMl).toMatchObject({ knownAmount: 240, complete: false, unknownCount: 1 })
  })
})
