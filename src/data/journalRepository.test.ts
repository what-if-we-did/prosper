import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildManualEntry, buildWaterEntry } from '../domain/manualEntry'
import { summarize } from '../domain/summary'
import { deleteAllData } from './backup'
import { ProsperDatabase, setDatabase } from './db'
import { addEntry, deleteEntry, getEntry, listEntriesForDate, searchEntries, updateEntry } from './journalRepository'
import { loadSettings, saveSetting } from './settingsRepository'

let n = 0
beforeEach(() => {
  setDatabase(new ProsperDatabase(`prosper-test-${n++}`))
})

const at = (iso: string) => new Date(iso).toISOString()

describe('journal persistence', () => {
  it('round-trips an entry and keeps unknown nutrients unknown', async () => {
    const saved = await addEntry(
      buildManualEntry({
        name: 'Oatmeal',
        kind: 'food',
        quantity: 1,
        unit: 'cup',
        consumedAt: at('2026-12-17T08:00:00'),
        nutrients: { energy: '300', protein: '', fat: 'abc' },
        fromLabel: false,
        activityTiming: 'pre-training',
      }),
    )
    const loaded = await getEntry(saved.id)
    expect(loaded?.food.name).toBe('Oatmeal')
    expect(loaded?.localDate).toBe('2026-12-17')
    expect(loaded?.nutrients.energy).toMatchObject({ status: 'estimated', amount: 300 })
    expect(loaded?.nutrients.protein).toBeUndefined()
    expect(loaded?.nutrients.fat).toBeUndefined()
    expect(loaded?.activity?.timing).toBe('pre-training')
    expect(loaded?.provenance[0]).toMatchObject({ method: 'manual', source: 'user' })
  })

  it('lists entries for a day in time order and summarises partial totals as lower bounds', async () => {
    await addEntry(buildManualEntry({
      name: 'Lunch', kind: 'food', quantity: 1, unit: 'serving', consumedAt: at('2026-12-17T12:30:00'),
      nutrients: { energy: '600', protein: '35' }, fromLabel: true,
    }))
    await addEntry(buildManualEntry({
      name: 'Apple', kind: 'food', quantity: 1, unit: 'piece', consumedAt: at('2026-12-17T10:00:00'),
      nutrients: {}, fromLabel: false,
    }))
    await addEntry(buildWaterEntry(500, at('2026-12-17T11:00:00')))
    await addEntry(buildWaterEntry(250, at('2026-12-18T09:00:00')))

    const day = await listEntriesForDate('2026-12-17')
    expect(day.map((e) => e.food.name)).toEqual(['Apple', 'Water', 'Lunch'])

    const s = summarize(day)
    expect(s.nutrients.energy).toMatchObject({ knownAmount: 600, complete: false, unknownCount: 1 })
    expect(s.nutrients.protein).toMatchObject({ knownAmount: 35, complete: false, unknownCount: 1 })
    expect(s.fluidMl).toMatchObject({ knownAmount: 500, complete: true, certainty: 'verified' })
  })

  it('updates, deletes and clears', async () => {
    const e = await addEntry(buildWaterEntry(250, at('2026-12-17T07:00:00')))
    const updated = await updateEntry(e.id, { consumedAt: at('2026-12-16T21:00:00') })
    expect(updated?.localDate).toBe('2026-12-16')
    await deleteEntry(e.id)
    expect(await getEntry(e.id)).toBeUndefined()

    await saveSetting('quickWaterMl', 500)
    expect((await loadSettings()).quickWaterMl).toBe(500)
    await deleteAllData()
    expect((await loadSettings()).quickWaterMl).toBe(null)
  })
})

describe('historical search', () => {
  it('finds entries by name or note across days, newest first, case-insensitive', async () => {
    const add = (name: string, iso: string, extra: { notes?: string } = {}) =>
      addEntry({ ...buildManualEntry({ name, kind: 'food', quantity: 1, unit: 'serving', consumedAt: at(iso), nutrients: {}, fromLabel: false }), ...(extra.notes ? { notes: extra.notes } : {}) })
    await add('Greek yogurt', '2026-11-02T08:00:00')
    await add('Banana', '2026-12-01T10:00:00', { notes: 'after yoga' })
    await add('Yogurt parfait', '2026-12-16T08:00:00')
    expect((await searchEntries('YOG')).map((e) => e.food.name)).toEqual(['Yogurt parfait', 'Banana', 'Greek yogurt'])
    expect(await searchEntries('y')).toEqual([])
    expect(await searchEntries('kale')).toEqual([])
  })
})

