import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildManualEntry, buildWaterEntry } from '../domain/manualEntry'
import { analyzeDay, analyzePeriod } from '../domain/nutritionAnalysis'
import { ProsperDatabase, setDatabase } from './db'
import { addEntry, listEntriesBetween, listEntriesForDate, updateEntry } from './journalRepository'
import { saveMeal } from './mealRepository'
import { deleteEntryUndoable, deleteMealUndoable, undoDelete } from './undo'

let n = 0
beforeEach(() => setDatabase(new ProsperDatabase(`prosper-nutrition-${n++}`)))

const D = '2026-12-10'
const at = (h: number) => new Date(`${D}T${String(h).padStart(2, '0')}:00:00`).toISOString()
const food = (name: string, h: number, iron: string, energy = '') =>
  buildManualEntry({ name, kind: 'food', quantity: 1, unit: 'serving', consumedAt: at(h), nutrients: { iron, energy }, fromLabel: true })
const day = async () => analyzeDay(D, await listEntriesForDate(D))

describe('nutrition recalculates from the journal', () => {
  it('after edit, delete, undo and re-log', async () => {
    const a = await addEntry(food('Cereal', 8, '8', '200'))
    await addEntry(food('Lentils', 12, '3'))
    expect((await day()).tallies.iron.amount).toBe(11)

    await updateEntry(a.id, { nutrients: { ...a.nutrients, iron: { status: 'verified', amount: 4 } } })
    expect((await day()).tallies.iron.amount).toBe(7)

    await deleteEntryUndoable(a.id)
    expect((await day()).tallies.iron).toMatchObject({ amount: 3, relevant: 1 })
    await undoDelete()
    expect((await day()).tallies.iron.amount).toBe(7)

    // Re-log = a new entry with the same values.
    const again = (await listEntriesForDate(D)).find((e) => e.id === a.id)!
    await addEntry({ ...again, consumedAt: at(18) })
    expect((await day()).tallies.iron.amount).toBe(11)
  })

  it('keeps a saved meal to one count per item, before and after delete + undo', async () => {
    const meal = {
      id: 'meal-1',
      consumedAt: at(13),
      occasion: 'lunch',
      items: [
        { key: 'i1', draft: { kind: 'food', name: 'Rice', quantity: 1, portion: { type: 'unit', unit: 'serving' }, consumedAt: at(13), fromLabel: true, manual: { iron: '2', energy: '200' } } },
        { key: 'i2', draft: { kind: 'food', name: 'Beans', quantity: 1, portion: { type: 'unit', unit: 'serving' }, consumedAt: at(13), fromLabel: true, manual: { iron: '4', energy: '220' } } },
      ],
      updatedAt: at(13),
    } as never
    await saveMeal(meal)
    await saveMeal(meal)
    await addEntry(buildWaterEntry(500, at(14)))
    let d = await day()
    expect(d.tallies.iron.amount).toBe(6)
    expect(d.tallies.energy.amount).toBe(420)
    expect(d.tallies.fluids.amount).toBe(500)
    // Saving the same meal twice (retry) did not duplicate.
    expect(d.entryCount).toBe(3)
    await deleteMealUndoable('meal-1')
    expect((await day()).tallies.iron.amount).toBeNull()
    await undoDelete()
    d = await day()
    expect(d.tallies.iron.amount).toBe(6)
  })

  it('aggregates a period across local dates', async () => {
    await addEntry(food('Cereal', 8, '8'))
    await addEntry(buildManualEntry({ name: 'Steak', kind: 'food', quantity: 1, unit: 'serving', consumedAt: new Date('2026-12-12T19:00:00').toISOString(), nutrients: { iron: '3' }, fromLabel: false }))
    const p = analyzePeriod('2026-12-06', '2026-12-12', await listEntriesBetween('2026-12-06', '2026-12-12'))
    expect(p.loggedDays).toBe(2)
    expect(p.stats.iron).toMatchObject({ average: 5.5, reported: 8, estimated: 3 })
  })
})
