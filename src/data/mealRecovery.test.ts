import { buildWaterEntry } from '../domain/manualEntry'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { draftFromReference, type EntryDraft } from '../domain/entryDraft'
import type { FoodReference } from '../domain/foodReference'
import { addItem, newMeal, type MealDraft } from '../domain/meal'
import { buildManualEntry } from '../domain/manualEntry'
import { verified } from '../domain/values'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { isConnectionError, resetDbRecovery } from './dbRecovery'
import { addEntry, countEntries, listEntriesForDate } from './journalRepository'
import { loadMealDraft, saveMeal, saveMealDraft } from './mealRepository'

// Data-reliability regression tests: failed and interrupted meal saves, draft
// preservation across a restart, reconnecting a broken connection.
let n = 0
let name = ''
beforeEach(() => {
  name = `prosper-meal-recovery-${n++}`
  setDatabase(new ProsperDatabase(name))
  resetDbRecovery()
})

const T = '2026-12-17T12:30:00.000Z'
const DAY = '2026-12-17'
const ref = (id: string, kcal: number): FoodReference => ({
  source: 'usda-fdc', id, basis: 'per-100g', specificity: 'generic',
  nutrients: { energy: verified(kcal, 'usda') },
  servings: [{ label: '1 cup', grams: 200, kind: 'typical' }],
  provenance: { id: 'usda', method: 'database', source: 'usda-fdc', retrievedAt: T },
})
const food = (label: string): EntryDraft => draftFromReference(label, ref(label, 100), { consumedAt: T, system: 'us' })
function meal(id: string, ...labels: string[]): MealDraft {
  let m = newMeal(id, T, 'lunch')
  labels.forEach((l, i) => (m = addItem(m, { key: `${id}-${i}`, draft: food(l), addedAt: T }, { intentional: true }).meal))
  return m
}
/** What WebKit reports when the IndexedDB connection drops. */
const lost = () => Object.assign(new Error('Connection to Indexed Database server lost. Refresh the page to try again'), { name: 'UnknownError' })
async function existing() {
  await addEntry(buildManualEntry({ name: 'Logged earlier', kind: 'food', quantity: 1, unit: 'piece', consumedAt: T, nutrients: { energy: '95' }, fromLabel: false }))
}

describe('meal saves that fail', () => {
  it('a failed save logs nothing, keeps every existing entry, and the whole draft survives a restart', async () => {
    await existing()
    const m = meal('m1', 'Chicken', 'Rice', 'Beans', 'Salsa')
    await saveMealDraft(m)
    const spy = vi.spyOn(getDatabase().journalEntries, 'bulkPut').mockRejectedValue(lost())
    await expect(saveMeal(m)).rejects.toSatisfy(isConnectionError)
    expect(spy).toHaveBeenCalledTimes(2) // retried once after reconnecting
    spy.mockRestore()
    expect(await countEntries()).toBe(1)
    // Restart: a fresh connection to the same database.
    getDatabase().close()
    setDatabase(new ProsperDatabase(name))
    expect((await loadMealDraft())?.items.map((i) => i.draft.name)).toEqual(['Chicken', 'Rice', 'Beans', 'Salsa'])
    expect((await listEntriesForDate(DAY)).map((e) => e.food.name)).toEqual(['Logged earlier'])
    // Retry after reopening: logged once, draft cleared.
    await saveMeal((await loadMealDraft())!)
    expect(await countEntries()).toBe(5)
    expect(await loadMealDraft()).toBeNull()
  })

  it('an interrupted save is retried after reconnecting, atomically and without duplicates', async () => {
    await existing()
    const m = meal('m2', 'Eggs', 'Toast', 'Juice')
    await saveMealDraft(m)
    const spy = vi.spyOn(getDatabase().journalEntries, 'bulkPut').mockRejectedValueOnce(lost())
    expect(await saveMeal(m)).toHaveLength(3)
    spy.mockRestore()
    await saveMeal(m) // a user retry or double tap rewrites the same rows
    expect(await countEntries()).toBe(4)
    expect(await loadMealDraft()).toBeNull()
  })

  it('recovers a broken connection by reopening the same database (nothing deleted)', async () => {
    await existing()
    const m = meal('m3', 'Soup', 'Bread')
    await saveMealDraft(m)
    // Every transaction on this connection now fails, as after a dropped IndexedDB connection.
    const idb = getDatabase().backendDB()
    let failed = 0
    getDatabase().core.transaction = () => {
      failed++
      throw lost()
    }
    await expect(listEntriesForDate(DAY)).rejects.toSatisfy(isConnectionError) // plain Dexie: stays broken
    expect(await saveMeal(m)).toHaveLength(2)
    expect(failed).toBeGreaterThan(1)
    expect(getDatabase().backendDB()).not.toBe(idb)
    expect(await countEntries()).toBe(3)
  })

  it('a single entry still counts as saved when remembering its portion fails', async () => {
    vi.spyOn(getDatabase().portionMemory, 'bulkPut').mockImplementation(() => {
      throw new Error('boom')
    })
    await expect(addEntry(buildWaterEntry(250))).resolves.toMatchObject({ kind: 'drink' })
    expect(await getDatabase().journalEntries.count()).toBeGreaterThan(0)
  })

  it('a post-commit failure (remembered portions) never makes a logged meal look failed', async () => {
    const m = meal('m4', 'Oats')
    vi.spyOn(getDatabase().portionMemory, 'bulkPut').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(await saveMeal(m)).toHaveLength(1)
    expect(await countEntries()).toBe(1)
  })

  it('a draft write never overwrites a different unfinished meal: its items are added instead', async () => {
    await saveMealDraft(meal('stored', 'Apple', 'Yogurt'))
    // e.g. a scan made before the stored draft had loaded, or after a failed load.
    const stored = await saveMealDraft(meal('new', 'Granola'))
    expect(stored.id).toBe('stored')
    expect((await loadMealDraft())?.items.map((i) => i.draft.name)).toEqual(['Apple', 'Yogurt', 'Granola'])
  })

  it('does not treat data errors as connection failures', () => {
    expect(isConnectionError(lost())).toBe(true)
    expect(isConnectionError(Object.assign(new Error('Key already exists'), { name: 'ConstraintError' }))).toBe(false)
  })
})
