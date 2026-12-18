import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { draftFromReference, type EntryDraft } from '../domain/entryDraft'
import type { FoodReference } from '../domain/foodReference'
import { addItem, groupEntries, mealSummary, newMeal, removeItem, scaleMeal, setItemQuantity, stepQuantity, type MealDraft } from '../domain/meal'
import { buildManualEntry } from '../domain/manualEntry'
import { summarize } from '../domain/summary'
import { verified } from '../domain/values'
import { createBackup, parseBackup, restoreBackup } from './backup'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntry, countEntries, listEntriesForDate } from './journalRepository'
import { deleteMeal, discardMealDraft, loadMealDraft, mealForEditing, saveMeal, saveMealDraft } from './mealRepository'
import { loadSettings, saveSetting } from './settingsRepository'

let n = 0
let dbName = ''
beforeEach(() => {
  dbName = `prosper-meal-${n++}`
  setDatabase(new ProsperDatabase(dbName))
})

const T = '2026-12-17T12:30:00.000Z'
const ref = (id: string, kcal: number, basis: FoodReference['basis'] = 'per-100g', water?: boolean): FoodReference => ({
  source: 'usda-fdc',
  id,
  basis,
  specificity: 'generic',
  nutrients: { energy: verified(kcal, 'usda'), ...(water ? {} : { protein: verified(10, 'usda') }) },
  servings: [{ label: '1 cup', grams: 200, kind: 'typical' }],
  provenance: { id: 'usda', method: 'database', source: 'usda-fdc', retrievedAt: T },
})
const chicken = () => draftFromReference('Chicken', ref('c', 165), { consumedAt: T, system: 'us', identity: { method: 'recognition', labelId: 'chicken', confidence: 0.6, modelId: 'm' } })
const rice = () => draftFromReference('Rice', ref('r', 130), { consumedAt: T, system: 'us' })
const juice = (): EntryDraft => ({ ...draftFromReference('Orange juice', ref('j', 45, 'per-100ml', true), { consumedAt: T, system: 'us' }), fluidMl: '200' })
const mystery = (): EntryDraft => draftFromReference('Grandma’s stew', undefined, { consumedAt: T, system: 'us' })

let k = 0
const item = (draft: EntryDraft, addedAt = T, extra = {}) => ({ key: `item-${k++}`, draft, addedAt, captureKey: draft.identity ? `recognition:${draft.identity.method}` : undefined, ...extra })
function build(...drafts: EntryDraft[]): MealDraft {
  let m = newMeal('meal-1', T, 'lunch')
  for (const d of drafts) m = addItem(m, item(d), { intentional: true }).meal
  return m
}

describe('logging preference', () => {
  it('defaults to single item and persists the choice', async () => {
    expect((await loadSettings()).loggingMode).toBe('single')
    await saveSetting('loggingMode', 'multiple')
    expect((await loadSettings()).loggingMode).toBe('multiple')
  })
})

describe('meal draft', () => {
  it('survives a restart and can be discarded', async () => {
    await saveMealDraft(build(chicken(), rice()))
    setDatabase(new ProsperDatabase(dbName)) // a fresh connection, as after an app restart
    const back = await loadMealDraft()
    expect(back?.items.map((i) => i.draft.name)).toEqual(['Chicken', 'Rice'])
    await discardMealDraft()
    expect(await loadMealDraft()).toBeNull()
    expect(await countEntries()).toBe(0)
  })

  it('refuses an accidental repeat of the same capture but allows an intentional one', () => {
    const m = addItem(newMeal('m', T), item(chicken(), T)).meal
    const again = addItem(m, item(chicken(), '2026-12-17T12:30:03.000Z'))
    expect(again.added).toBe(false)
    expect(addItem(m, item(chicken(), '2026-12-17T12:30:03.000Z'), { intentional: true }).meal.items).toHaveLength(2)
    // Later, or a different food, is fine.
    expect(addItem(m, item(chicken(), '2026-12-17T12:31:00.000Z')).added).toBe(true)
    expect(addItem(m, item(rice(), '2026-12-17T12:30:03.000Z')).added).toBe(true)
  })
})

describe('portions and totals', () => {
  it('scales nutrients with quick portion changes and marks suggested portions', async () => {
    let m = newMeal('m', T, 'dinner')
    m = addItem(m, item(chicken(), T, { suggestedPortion: true })).meal
    expect(mealSummary(m).nutrients.energy.knownAmount).toBe(330) // 1 cup = 200 g × 165/100
    m = setItemQuantity(m, m.items[0].key, 1.5)
    expect(mealSummary(m).nutrients.energy.knownAmount).toBe(495)
    expect(m.items[0].suggestedPortion).toBe(false)
    const [entry] = await saveMeal(m)
    expect(entry.serving.amountSource).toBe('user')
    expect(entry.nutrients.energy).toMatchObject({ status: 'estimated' })
  })

  it('scales the whole meal through each item, keeping individual edits and suggested flags', () => {
    let m = newMeal('m', T, 'dinner')
    m = addItem(m, item(chicken(), T, { suggestedPortion: true })).meal
    m = addItem(m, item(rice()), { intentional: true }).meal
    m = setItemQuantity(m, m.items[1].key, 2) // user's own edit: 2 cups of rice
    const before = mealSummary(m).nutrients.energy.knownAmount! // 330 + 520
    const up = scaleMeal(m, 1.5)
    expect(up.items.map((i) => i.draft.quantity)).toEqual([1.5, 3])
    expect(mealSummary(up).nutrients.energy.knownAmount).toBeCloseTo(before * 1.5)
    expect(up.items[0].suggestedPortion).toBe(true)
    expect(up.items[1].suggestedPortion).toBe(false)
    // Back to the original multiplier returns the same quantities; invalid factors change nothing.
    expect(scaleMeal(up, 1 / 1.5).items.map((i) => i.draft.quantity)).toEqual([1, 2])
    expect(scaleMeal(m, 0)).toBe(m)
    expect(scaleMeal(m, Number.NaN)).toBe(m)
    // Unknown nutrition stays unknown when scaled.
    const s = mealSummary(scaleMeal(build(chicken(), mystery()), 2))
    expect(s.nutrients.energy.unknownCount).toBe(1)
    expect(s.nutrients.energy.knownAmount).toBe(660)
  })

  it('steps item amounts in sensible increments and never to zero', () => {
    const cup = chicken() // 1 × "1 cup" option
    expect(stepQuantity(cup, 1)).toBe(1.5)
    expect(stepQuantity(cup, -1)).toBe(0.75)
    expect(stepQuantity({ ...cup, quantity: 0.25 }, -1)).toBe(0.25)
    const grams = { ...cup, portion: { type: 'g' as const }, quantity: 150 }
    expect(stepQuantity(grams, 1)).toBe(160)
    expect(stepQuantity({ ...grams, quantity: 10 }, -1)).toBe(10)
  })

  it('keeps missing nutrition unknown (never zero) and reports incomplete totals', () => {
    const s = mealSummary(build(chicken(), mystery()))
    expect(s.nutrients.energy.complete).toBe(false)
    expect(s.nutrients.energy.unknownCount).toBe(1)
    expect(s.nutrients.energy.knownAmount).toBe(330)
  })
})

describe('saving meals', () => {
  it('saves all items in one transaction, once, and counts each value once', async () => {
    await addEntry(buildManualEntry({ name: 'Water', kind: 'drink', quantity: 1, unit: 'cup', consumedAt: T, nutrients: {}, fluidMl: '250', fromLabel: false }))
    const m = build(chicken(), rice(), juice())
    await saveMealDraft(m)
    await Promise.all([saveMeal(m), saveMeal(m)]) // double tap
    expect(await countEntries()).toBe(4)
    expect(await loadMealDraft()).toBeNull()
    const day = await listEntriesForDate('2026-12-17')
    const s = summarize(day)
    expect(s.nutrients.energy.knownAmount).toBe(330 + 260 + 90) // juice: 1 cup (200 mL) × 45/100
    expect(s.fluidMl.knownAmount).toBe(450)
    const groups = groupEntries(day)
    expect(groups.filter((g) => g.type === 'meal')).toHaveLength(1)
    expect(groups.filter((g) => g.type === 'entry')).toHaveLength(1)
  })

  it('writes nothing if the save fails part-way', async () => {
    const m = build(chicken(), rice())
    await saveMealDraft(m)
    const spy = vi.spyOn(getDatabase().mealDrafts, 'delete').mockRejectedValueOnce(new Error('disk full'))
    await expect(saveMeal(m)).rejects.toThrow()
    spy.mockRestore()
    expect(await countEntries()).toBe(0)
    expect((await loadMealDraft())?.items).toHaveLength(2)
  })

  it('edits and deletes a meal without touching other entries', async () => {
    const other = await addEntry(buildManualEntry({ name: 'Apple', kind: 'food', quantity: 1, unit: 'piece', consumedAt: T, nutrients: { energy: '95' }, fromLabel: false }))
    await saveMeal(build(chicken(), rice(), mystery()))
    let edit = (await mealForEditing('meal-1'))!
    expect(edit.items).toHaveLength(3)
    edit = removeItem(edit, edit.items[2].key)
    edit = setItemQuantity(edit, edit.items[1].key, 2)
    await saveMeal(edit)
    const day = await listEntriesForDate('2026-12-17')
    expect(day).toHaveLength(3)
    expect(summarize(day.filter((e) => e.meal)).nutrients.energy.knownAmount).toBe(330 + 520)
    expect(day.find((e) => e.id === other.id)?.food.name).toBe('Apple')
    expect(await deleteMeal('meal-1')).toBe(2)
    expect((await listEntriesForDate('2026-12-17')).map((e) => e.food.name)).toEqual(['Apple'])
  })
})

describe('backup compatibility', () => {
  it('round-trips meal groups and still accepts entries without them', async () => {
    await addEntry(buildManualEntry({ name: 'Apple', kind: 'food', quantity: 1, unit: 'piece', consumedAt: T, nutrients: {}, fromLabel: false }))
    await saveMeal(build(chicken(), rice()))
    const parsed = parseBackup(await (await createBackup()).text())
    if (!parsed.ok) throw new Error(parsed.error)
    // A malformed group is dropped; the entry itself stays valid.
    parsed.data.journalEntries[0] = { ...parsed.data.journalEntries[0], meal: 'oops' as unknown as { id: string } }
    const reparsed = parseBackup(JSON.stringify({ format: 'prosper-backup', version: 2, data: parsed.data }))
    if (!reparsed.ok) throw new Error(reparsed.error)
    setDatabase(new ProsperDatabase(`${dbName}-restore`))
    expect(await restoreBackup(reparsed.data, 'replace')).toEqual({ added: 3, skipped: 0 })
    const day = await listEntriesForDate('2026-12-17')
    expect(day.filter((e) => e.meal?.id === 'meal-1')).toHaveLength(2)
    expect(day.filter((e) => !e.meal)).toHaveLength(1)
  })
})
