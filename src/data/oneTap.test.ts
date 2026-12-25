import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildManualEntry, buildWaterEntry } from '../domain/manualEntry'
import type { NewJournalEntry } from '../domain/journal'
import { logAgain, sameAsYesterday, usuals } from '../domain/usuals'
import { toLocalDate } from '../lib/dates'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntries, addEntry, updateEntry } from './journalRepository'
import { offerUndoLog, undoDelete } from './undo'

/** Local time on a day of January 2026. */
const at = (day: number, hour: number) => new Date(2026, 0, day, hour).toISOString()
const food = (name: string, when: string, extra: Partial<NewJournalEntry> = {}): NewJournalEntry => ({
  ...buildManualEntry({ name, kind: 'food', quantity: 1, unit: 'serving', consumedAt: when, nutrients: { protein: '10' }, fromLabel: false }),
  ...extra,
})
const all = () => getDatabase().journalEntries.toArray()
const names = (rows: { food: { name: string } }[]) => rows.map((e) => e.food.name)

beforeEach(async () => {
  setDatabase(new ProsperDatabase(crypto.randomUUID()))
  await addEntries([food('Oats', at(1, 8)), food('Eggs', at(2, 8)), food('Oats', at(3, 8)), food('Soup', at(3, 19)), food('Toast', at(4, 8))])
  await addEntry(buildWaterEntry(250, at(4, 8)))
})

describe('usuals', () => {
  it('puts what is most often had at this time of day first, without water', async () => {
    expect(names(usuals(await all(), 'breakfast'))).toEqual(['Oats', 'Toast', 'Eggs', 'Soup'])
    expect(names(usuals(await all(), 'dinner', 2))).toEqual(['Soup', 'Toast'])
  })

  it('offers yesterday’s meal only until something is logged for it today', async () => {
    expect(names(sameAsYesterday(await all(), toLocalDate(at(5, 8)), 'breakfast'))).toEqual(['Toast'])
    await addEntry(food('Oats', at(5, 8)))
    expect(sameAsYesterday(await all(), toLocalDate(at(5, 8)), 'breakfast')).toEqual([])
  })
})

describe('one tap', () => {
  it('logs the same food and portion now, without the old notes or training context', async () => {
    const old = await addEntry(food('Bar', at(1, 8), { notes: 'felt great', activity: { timing: 'before' } as never, meal: { id: 'm1' } }))
    const next = logAgain(old, at(6, 12))
    expect(next).toMatchObject({ consumedAt: at(6, 12), occasion: 'lunch', serving: old.serving, nutrients: old.nutrients })
    for (const k of ['notes', 'activity', 'meal', 'photoId']) expect((next as unknown as Record<string, unknown>)[k]).toBeUndefined()
  })

  it('undoes the log, but keeps an entry edited since', async () => {
    const before = (await all()).length
    const rows = await addEntries([food('A', at(6, 8)), food('B', at(6, 8))])
    offerUndoLog(rows, 'Logged')
    await new Promise((r) => setTimeout(r, 2))
    await updateEntry(rows[1].id, food('B edited', at(6, 8)))
    await undoDelete()
    expect((await all()).length).toBe(before + 1)
    expect(names(await all())).toContain('B edited')
    expect(names(await all())).not.toContain('A')
  })
})
