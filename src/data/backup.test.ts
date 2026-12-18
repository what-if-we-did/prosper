import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildManualEntry, buildWaterEntry } from '../domain/manualEntry'
import { verified } from '../domain/values'
import { createBackup, parseBackup, restoreBackup } from './backup'
import { getDatabase, ProsperDatabase, setDatabase, type StoredFoodProduct } from './db'
import { addEntry, countEntries } from './journalRepository'
import { loadSettings, saveSetting } from './settingsRepository'

let n = 0
beforeEach(() => setDatabase(new ProsperDatabase(`prosper-backup-${n++}`)))

const oats = () =>
  buildManualEntry({
    name: 'Oats',
    kind: 'food',
    quantity: 1,
    unit: 'cup',
    consumedAt: '2026-12-17T08:00:00.000Z',
    nutrients: { energy: '300' },
    fromLabel: false,
  })

async function seed() {
  await addEntry(oats())
  await addEntry(buildWaterEntry(250, '2026-12-17T09:00:00.000Z'))
  await saveSetting('appearance', 'dark')
  await getDatabase().products.put({
    gtin: '3017624010701',
    name: 'Spread',
    origin: 'label-scan',
    savedAt: '2026-12-17T00:00:00.000Z',
    reference: {
      source: 'nutrition-label',
      id: '3017624010701',
      basis: 'per-100g',
      specificity: 'specific',
      nutrients: { energy: verified(539, 'label') },
      servings: [{ label: '1 tbsp', grams: 15, kind: 'label' }],
      provenance: { id: 'label', method: 'label-ocr', source: 'nutrition-label', retrievedAt: '2026-12-17T00:00:00.000Z' },
    },
  } as StoredFoodProduct)
}

describe('backup and restore', () => {
  it('round-trips journal, hydration, preferences and products', async () => {
    await seed()
    const text = await (await createBackup()).text()
    setDatabase(new ProsperDatabase(`prosper-backup-${n++}`))
    const parsed = parseBackup(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(await restoreBackup(parsed.data, 'replace')).toEqual({ added: 2, skipped: 0 })
    expect(await countEntries()).toBe(2)
    expect((await loadSettings()).appearance).toBe('dark')
    expect(await getDatabase().products.get('3017624010701')).toMatchObject({ name: 'Spread' })
    const water = (await getDatabase().journalEntries.toArray()).find((e) => e.food.name === 'Water')
    expect(water?.hydration?.fluidMl).toMatchObject({ status: 'verified', amount: 250 })
  })

  it('merges without duplicating entries or overriding this device’s preferences', async () => {
    await seed()
    const parsed = parseBackup(await (await createBackup()).text())
    if (!parsed.ok) throw new Error(parsed.error)
    await saveSetting('appearance', 'light')
    // Same food, same time, different id: still a duplicate.
    const copy = { ...parsed.data.journalEntries[0], id: 'other-id' }
    expect(await restoreBackup({ ...parsed.data, journalEntries: [...parsed.data.journalEntries, copy] }, 'merge')).toEqual({ added: 0, skipped: 3 })
    expect(await countEntries()).toBe(2)
    expect((await loadSettings()).appearance).toBe('light')
  })

  it('still reads the Assignment 1A export format', async () => {
    const entry = await addEntry(oats())
    const legacy = JSON.stringify({ app: 'prosper', schemaVersion: 1, exportedAt: 'x', journalEntries: [{ ...entry, schemaVersion: 1 }], settings: [] })
    const parsed = parseBackup(legacy)
    expect(parsed.ok && parsed.data.journalEntries.length).toBe(1)
  })

  it('rejects invalid backups and leaves existing data untouched', async () => {
    await seed()
    const good = JSON.parse(await (await createBackup()).text())
    const bad = structuredClone(good)
    bad.data.journalEntries[1].nutrients.energy = { status: 'verified', amount: -5 }
    for (const text of ['not json', '{"hello":1}', JSON.stringify({ ...good, version: 99 }), JSON.stringify(bad)]) {
      const r = parseBackup(text)
      expect(r.ok).toBe(false)
    }
    expect((parseBackup(JSON.stringify(bad)) as { error: string }).error).toMatch(/journalEntries\[1\]\.nutrients\.energy/)
    expect(await countEntries()).toBe(2)
  })

  it('writes nothing when a restore fails part-way', async () => {
    await seed()
    const parsed = parseBackup(await (await createBackup()).text())
    if (!parsed.ok) throw new Error(parsed.error)
    // Force a failure inside the transaction (duplicate primary key in the batch).
    const entries = [{ ...parsed.data.journalEntries[0], id: 'x', consumedAt: '2025-01-01T00:00:00.000Z' }]
    entries.push({ ...entries[0], consumedAt: '2025-01-02T00:00:00.000Z' })
    await expect(restoreBackup({ ...parsed.data, journalEntries: entries }, 'replace')).rejects.toThrow()
    expect(await countEntries()).toBe(2)
    expect(await getDatabase().products.count()).toBe(1)
  })
})
