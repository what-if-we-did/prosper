import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import type { NewJournalEntry } from '../domain/journal'
import { buildManualEntry } from '../domain/manualEntry'
import { weekRecap } from '../domain/recap'
import { entryFromItem, itemFromEntry } from '../domain/saved'
import { copyDay, pinnedFirst } from '../domain/usuals'
import { toLocalDate } from '../lib/dates'
import { localNutritionDb } from '../services/nutrition/localNutritionDb'
import { forgetProduct, rememberProduct, savedFoodProduct } from './barcodeProducts'
import { createBackup, parseBackup } from './backup'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntries, addEntry, updateEntry } from './journalRepository'
import { offerUndoLog, scaleLogged, subscribeUndo, undoDelete, type Deleted } from './undo'

const at = (day: number) => new Date(2026, 0, day, 12).toISOString()
const food = (name: string, when = at(1), extra: Partial<NewJournalEntry> = {}): NewJournalEntry => ({
  ...buildManualEntry({ name, kind: 'food', quantity: 2, unit: 'serving', consumedAt: when, nutrients: { protein: '10' }, fromLabel: false }),
  ...extra,
})
const rows = () => getDatabase().journalEntries.toArray()
const protein = async () => (await rows()).map((e) => (e.nutrients.protein as { amount: number }).amount)

beforeEach(() => setDatabase(new ProsperDatabase(crypto.randomUUID())))

describe('portion buttons after a one-tap log', () => {
  const log = async () => offerUndoLog(await addEntries([food('Oats')]), 'Logged Oats')

  it('halves or doubles relative to what was logged, and back', async () => {
    await log()
    await scaleLogged(0.5)
    expect((await rows())[0].serving.quantity).toBe(1)
    expect(await protein()).toEqual([5])
    await scaleLogged(2)
    expect(await protein()).toEqual([20])
    await scaleLogged(2)
    expect(await protein()).toEqual([10])
  })

  it('can still be undone, and leaves an entry edited elsewhere alone', async () => {
    await log()
    await scaleLogged(2)
    await undoDelete()
    expect(await rows()).toEqual([])

    await log()
    await new Promise((r) => setTimeout(r, 2))
    await updateEntry((await rows())[0].id, { notes: 'mine' })
    await scaleLogged(2)
    expect(await protein()).toEqual([10])
    let pending: Deleted | null = null
    subscribeUndo((d) => (pending = d))()
    expect(pending).not.toBeNull()
    await undoDelete()
    expect(await rows()).toHaveLength(1)
  })
})

describe('correcting a barcode product', () => {
  const gtin = '96385074'
  const bar = () => food('Right name', at(1), { food: { name: 'Right name', gtin, identification: { method: 'barcode', status: 'confirmed' } } })

  it('brings the corrected values back on the next scan, until forgotten', async () => {
    expect(await rememberProduct(await addEntry(bar()))).toBe(true)
    const hit = await localNutritionDb.lookupBarcode(gtin)
    expect(hit).toMatchObject({ status: 'found', from: 'device', record: { name: 'Right name', reference: { basis: 'per-serving', nutrients: { protein: { amount: 5 } } } } })
    expect(parseBackup(await (await createBackup()).text()).ok).toBe(true)
    await forgetProduct(gtin)
    expect(await savedFoodProduct(gtin)).toBeNull()
  })

  it('restates an entry by weight per 100 g', async () => {
    const byWeight = bar()
    await rememberProduct({ ...byWeight, serving: { quantity: 40, unit: 'g' } })
    expect((await savedFoodProduct(gtin))?.reference).toMatchObject({ basis: 'per-100g', nutrients: { protein: { amount: 25 } } })
  })

  it('leaves a saved supplement alone', async () => {
    await getDatabase().products.put({ kind: 'supplement', gtin, name: 'Vitamin', origin: 'manual', facts: {}, savedAt: at(1) } as never)
    expect(await rememberProduct(bar())).toBe(false)
    await forgetProduct(gtin)
    expect((await getDatabase().products.get(gtin))?.name).toBe('Vitamin')
  })
})

describe('welcome picks and the weekly look back', () => {
  it('tops up a thin journal with favorites, without repeats', async () => {
    const [a, b] = await addEntries([food('Oats'), food('Eggs')])
    const favorite = entryFromItem(itemFromEntry(a))
    // Pins come first and stay put; a usual food that is already pinned isn't repeated.
    expect(pinnedFirst([favorite, b], [a]).map((e) => e.food.name)).toEqual([favorite, b].map((e) => e.food.name))
    const now = new Date(2026, 4, 2, 9, 0)
    const yesterday = (h: number) => ({ ...a, consumedAt: new Date(2026, 4, 1, h, 0).toISOString(), meal: { id: 'old' } })
    const copied = copyDay([yesterday(19), yesterday(8)], now, () => 'new')
    expect(copied.map((e) => [new Date(e.consumedAt).getHours(), e.meal?.id])).toEqual([[8, 'new'], [9, 'new']])
  })

  it('counts this week and compares it with the one before', async () => {
    await addEntries([food('Rice', at(2)), food('Rice', at(3)), food('Oats', at(3)), ...[9, 10, 11].map((d) => food('Oats', at(d))), food('Soup', at(11))])
    expect(weekRecap(await rows(), toLocalDate(at(14)))).toEqual({ days: 3, top: [{ name: 'Oats', times: 3 }, { name: 'Soup', times: 1 }], added: ['Soup'], dropped: ['Rice'] })
  })
})
