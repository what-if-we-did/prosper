import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildManualEntry } from '../domain/manualEntry'
import { matchNutrient, type SupplementFacts } from '../domain/supplement'
import { routineEntryId, routineStates } from '../domain/supplementRoutine'
import { BACKUP_VERSION, createBackup, parseBackup, restoreBackup } from './backup'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntry, listEntriesForDate } from './journalRepository'
import {
  confirmRoutine,
  deleteRoutine,
  deleteSupplementProduct,
  inputFromEntry,
  listRoutines,
  listSkips,
  listSupplementProducts,
  logSupplement,
  saveRoutine,
  saveSupplementProduct,
  skipRoutine,
  unskipRoutine,
  updateSupplementEntry,
} from './supplementRepository'
import { deleteEntryUndoable, undoDelete } from './undo'
import { localNutritionDb } from '../services/nutrition/localNutritionDb'

let n = 0
beforeEach(() => setDatabase(new ProsperDatabase(`prosper-supp-${n++}`)))

const D = '2026-12-17'
const at = (h: number) => new Date(2026, 11, 17, h).toISOString()
const facts = (mg = 250): SupplementFacts => ({
  servingSize: { amount: 2, unit: 'tablet' },
  ingredients: [
    { name: 'Magnesium', amount: mg, unit: 'mg', form: 'magnesium oxide', nutrient: matchNutrient('Magnesium') },
    { name: 'Vitamin D3', amount: 25, unit: 'mcg', nutrient: 'vitaminD' },
  ],
})
const input = (over: Partial<Parameters<typeof logSupplement>[0]> = {}) => ({ name: 'Mag + D', facts: facts(), taken: 2, consumedAt: at(8), source: 'manual' as const, ...over })

describe('supplement entries', () => {
  it('logs, edits, deletes, undoes and re-logs a supplement as one journal entry', async () => {
    const e = await logSupplement(input())
    expect(e).toMatchObject({ kind: 'supplement', localDate: D, serving: { quantity: 2, unit: 'tablet' }, nutrients: { magnesium: { amount: 250 }, vitaminD: { amount: 25 } } })
    const edited = await updateSupplementEntry(e.id, input({ taken: 1 }))
    expect(edited).toMatchObject({ id: e.id, createdAt: e.createdAt, nutrients: { magnesium: { amount: 125 } } })
    await deleteEntryUndoable(e.id)
    expect(await listEntriesForDate(D)).toHaveLength(0)
    expect(await undoDelete()).toBe(1)
    const back = await listEntriesForDate(D)
    expect(back).toHaveLength(1)
    expect(back[0].nutrients.magnesium).toMatchObject({ amount: 125 })
    const again = await logSupplement({ ...inputFromEntry(back[0])!, consumedAt: at(20) })
    expect(again.id).not.toBe(e.id)
    expect(await listEntriesForDate(D)).toHaveLength(2)
  })

  it('rejects invalid input without writing', async () => {
    await expect(logSupplement(input({ taken: 0 }))).rejects.toThrow()
    await expect(logSupplement(input({ name: ' ' }))).rejects.toThrow()
    await expect(logSupplement(input({ facts: { servingSize: { amount: 1, unit: 'tablet' }, ingredients: [{ name: 'X', amount: 1 }] } as SupplementFacts }))).rejects.toThrow()
    expect(await getDatabase().journalEntries.count()).toBe(0)
  })

  it('keeps history when a saved product formulation changes', async () => {
    const key = await saveSupplementProduct({ name: 'Mag + D', origin: 'manual', facts: facts(250) })
    const e = await logSupplement(input({ productKey: key }))
    await saveSupplementProduct({ key, name: 'Mag + D', origin: 'manual', facts: facts(400) })
    const stored = await getDatabase().journalEntries.get(e.id)
    expect(stored!.supplement!.facts.ingredients[0].amount).toBe(250)
    expect(stored!.nutrients.magnesium).toMatchObject({ amount: 250 })
    expect((await listSupplementProducts())[0].facts.ingredients[0].amount).toBe(400)
  })

  it('keeps supplements out of food search and food barcode lookups', async () => {
    await saveSupplementProduct({ name: 'Magnesium Plus', barcode: '0123456789012', origin: 'barcode', facts: facts() })
    await logSupplement(input({ name: 'Magnesium Plus' }))
    await addEntry(buildManualEntry({ name: 'Magnesium-rich muffin', kind: 'food', quantity: 1, unit: 'piece', consumedAt: at(9), nutrients: {}, fromLabel: false }))
    const results = await localNutritionDb.search('magnesium')
    const names = results.map((r) => r.food.name)
    expect(names).toContain('Magnesium-rich muffin')
    expect(names).not.toContain('Magnesium Plus')
    expect(results.every((r) => r.entry?.kind !== 'supplement')).toBe(true)
    expect(await localNutritionDb.lookupBarcode('0123456789012')).toMatchObject({ status: 'supplement', name: 'Magnesium Plus' })
  })

  it('deleting a saved product removes its routines but never journal entries', async () => {
    const key = await saveSupplementProduct({ name: 'Mag + D', origin: 'manual', facts: facts() })
    const r = await saveRoutine({ productKey: key, name: '', amount: 2, active: true })
    await confirmRoutine(r.id, D)
    await deleteSupplementProduct(key)
    expect(await listRoutines()).toHaveLength(0)
    expect(await listEntriesForDate(D)).toHaveLength(1)
  })
})

describe('supplement routines', () => {
  it('only offers: nothing is logged until confirmed, and a double confirm logs once', async () => {
    const key = await saveSupplementProduct({ name: 'Mag + D', origin: 'manual', facts: facts() })
    const r = await saveRoutine({ productKey: key, name: '', amount: 2, active: true, time: '08:00' })
    expect(await getDatabase().journalEntries.count()).toBe(0)
    expect(routineStates([r], [], [], D)[0].status).toBe('pending')
    const [a, b] = await Promise.all([confirmRoutine(r.id, D), confirmRoutine(r.id, D)])
    expect([a.status, b.status].sort()).toEqual(['already-logged', 'logged'])
    const day = await listEntriesForDate(D)
    expect(day).toHaveLength(1)
    expect(day[0].id).toBe(routineEntryId(r.id, D))
    expect(routineStates([r], day, [], D)[0].status).toBe('logged')
    // An intentional further serving is allowed.
    expect((await confirmRoutine(r.id, D, { another: true, amount: 1 })).status).toBe('logged')
    expect(await listEntriesForDate(D)).toHaveLength(2)
  })

  it('paused routines are not offered; undo skip; an adjusted amount scales the label', async () => {
    const key = await saveSupplementProduct({ name: 'Mag + D', origin: 'manual', facts: facts() })
    const r = await saveRoutine({ productKey: key, name: '', amount: 2, active: true })
    const paused = await saveRoutine({ ...r, active: false })
    expect(paused.id).toBe(r.id)
    expect(paused.createdAt).toBe(r.createdAt)
    expect(routineStates([paused], [], [], D)).toHaveLength(0)
    const resumed = await saveRoutine({ ...paused, active: true })
    await skipRoutine(r.id, D)
    await unskipRoutine(r.id, D)
    expect(routineStates([resumed], [], await listSkips(D), D)[0].status).toBe('pending')
    const res = await confirmRoutine(r.id, D, { amount: 1 }) // half the 2-tablet serving
    expect(res.status).toBe('logged')
    if (res.status !== 'logged') return
    expect(res.entry.serving.quantity).toBe(1)
    expect(res.entry.supplement?.routineId).toBe(r.id)
    expect(res.entry.nutrients.magnesium).toMatchObject({ status: 'verified', amount: 125 })
  })

  it('skip is per day and cleared by a later confirmation; weekdays limit offers', async () => {
    const key = await saveSupplementProduct({ name: 'Mag + D', origin: 'manual', facts: facts() })
    const r = await saveRoutine({ productKey: key, name: '', amount: 1, active: true, weekdays: [4] }) // Thursday (2026-12-17)
    await skipRoutine(r.id, D)
    expect(routineStates([r], [], await listSkips(D), D)[0].status).toBe('skipped')
    expect(routineStates([r], [], [], '2026-12-18')).toHaveLength(0)
    await confirmRoutine(r.id, D, { amount: 0.5 })
    expect(await listSkips(D)).toHaveLength(0)
    expect((await listEntriesForDate(D))[0].serving.quantity).toBe(0.5)
  })

  it('confirming after a delete logs again; undo of the old delete never duplicates', async () => {
    const key = await saveSupplementProduct({ name: 'Mag + D', origin: 'manual', facts: facts() })
    const r = await saveRoutine({ productKey: key, name: '', amount: 2, active: true })
    await confirmRoutine(r.id, D)
    await deleteEntryUndoable(routineEntryId(r.id, D))
    expect((await confirmRoutine(r.id, D)).status).toBe('logged')
    expect(await undoDelete()).toBe(0)
    expect(await listEntriesForDate(D)).toHaveLength(1)
  })

  it('a failed confirmation writes nothing', async () => {
    const key = await saveSupplementProduct({ name: 'Mag + D', origin: 'manual', facts: facts() })
    const r = await saveRoutine({ productKey: key, name: '', amount: 2, active: true })
    await skipRoutine(r.id, D)
    const db = getDatabase()
    const spy = vi.spyOn(db.routineSkips, 'delete').mockRejectedValueOnce(new Error('disk full'))
    await expect(confirmRoutine(r.id, D)).rejects.toThrow('disk full')
    spy.mockRestore()
    expect(await db.journalEntries.count()).toBe(0)
    expect(await listSkips(D)).toHaveLength(1)
    await deleteRoutine(r.id)
    expect(await listSkips(D)).toHaveLength(0)
  })
})

describe('backup v5', () => {
  it('round-trips supplement entries, products and routines', async () => {
    const key = await saveSupplementProduct({ name: 'Mag + D', origin: 'manual', facts: facts(), usualAmount: 2 })
    const r = await saveRoutine({ productKey: key, name: '', amount: 2, active: true })
    await confirmRoutine(r.id, D)
    await skipRoutine(r.id, '2026-12-18')
    await addEntry(buildManualEntry({ name: 'Toast', kind: 'food', quantity: 1, unit: 'slice', consumedAt: at(9), nutrients: { energy: '80' }, fromLabel: false }))
    const text = await (await createBackup()).text()
    expect(JSON.parse(text).version).toBe(BACKUP_VERSION)
    const parsed = parseBackup(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    setDatabase(new ProsperDatabase(`prosper-supp-restore-${n++}`))
    await restoreBackup(parsed.data, 'replace')
    const db = getDatabase()
    expect(await db.journalEntries.count()).toBe(2)
    expect((await listSupplementProducts())[0]).toMatchObject({ gtin: key, usualAmount: 2 })
    expect(await db.supplementRoutines.count()).toBe(1)
    expect(await db.routineSkips.count()).toBe(1)
    // Merge adds nothing twice.
    expect(await restoreBackup(parsed.data, 'merge')).toMatchObject({ added: 0, skipped: 2 })
  })

  it('restores v4 backups (no supplement data; products default to food)', async () => {
    const v4 = {
      format: 'prosper-backup',
      version: 4,
      data: {
        journalEntries: [{ ...buildManualEntry({ name: 'Rice', kind: 'food', quantity: 1, unit: 'cup', consumedAt: at(12), nutrients: { energy: '200' }, fromLabel: false }), id: 'old', schemaVersion: 3 }],
        products: [{ gtin: '3017624010701', name: 'Spread', origin: 'label-scan', reference: { source: 'nutrition-label', id: 'x', basis: 'per-100g', specificity: 'specific', nutrients: {}, servings: [], provenance: { id: 'p' } } }],
      },
    }
    const parsed = parseBackup(JSON.stringify(v4))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data.supplementRoutines).toEqual([])
    await restoreBackup(parsed.data, 'replace')
    expect(await listSupplementProducts()).toEqual([])
    expect(await localNutritionDb.lookupBarcode('3017624010701')).toMatchObject({ status: 'found' })
  })

  it('rejects malformed supplement data', async () => {
    const e = await logSupplement(input())
    const good = JSON.parse(await (await createBackup()).text())
    const bad1 = structuredClone(good)
    bad1.data.journalEntries[0].supplement.facts.ingredients[0].unit = 'teaspoons'
    expect(parseBackup(JSON.stringify(bad1))).toMatchObject({ ok: false })
    const bad2 = structuredClone(good)
    bad2.data.journalEntries[0].kind = 'supplement'
    delete bad2.data.journalEntries[0].supplement
    expect(parseBackup(JSON.stringify(bad2))).toMatchObject({ ok: false })
    const bad3 = structuredClone(good)
    bad3.data.products = [{ kind: 'supplement', gtin: '../x', name: 'X', origin: 'manual', facts: facts() }]
    expect(parseBackup(JSON.stringify(bad3))).toMatchObject({ ok: false })
    const bad4 = structuredClone(good)
    bad4.data.supplementRoutines = [{ id: 'r', productKey: 'p', name: 'x', amount: -1, active: true }]
    expect(parseBackup(JSON.stringify(bad4))).toMatchObject({ ok: false })
    expect(await getDatabase().journalEntries.get(e.id)).toBeDefined()
  })
})
