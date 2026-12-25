import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildWaterEntry } from '../domain/manualEntry'
import { createBackup, parseBackup, restoreBackup } from './backup'
import { getDatabase } from './db'
import { addEntry } from './journalRepository'
import { loadSettings, saveSetting } from './settingsRepository'

const clear = () => Promise.all(getDatabase().tables.map((t) => t.clear()))

/** A real backup with one entry damaged. */
async function damaged(edit: (data: Record<string, unknown[]>) => void) {
  await addEntry(buildWaterEntry(250))
  await addEntry(buildWaterEntry(500))
  const file = JSON.parse(await (await createBackup()).text())
  edit(file.data)
  await clear()
  const parsed = parseBackup(JSON.stringify(file))
  if (parsed.ok || !parsed.salvage) throw new Error('expected a salvageable file')
  return { parsed, salvage: parsed.salvage }
}

describe('restoring a damaged backup', () => {
  beforeEach(clear)

  it('still rejects by default, names the bad record and restores the rest on request', async () => {
    const { parsed, salvage } = await damaged((d) => ((d.journalEntries[0] as { food: unknown }).food = null))
    expect(parsed.error).toMatch(/food: missing name/)
    expect(salvage.skipped).toHaveLength(1)
    expect(salvage.skipped[0].section).toBe('journalEntries')
    await restoreBackup(salvage.data, 'replace', { keep: salvage.keep, partial: true })
    expect(await getDatabase().journalEntries.count()).toBe(1)
  })
  it('keeps this device’s value for a preference or section it cannot read', async () => {
    const { salvage } = await damaged((d) => {
      d.settings = [{ key: 'measurement', value: 7 }]
      ;(d as Record<string, unknown>).favorites = 'oops'
    })
    await saveSetting('measurement', 'metric')
    await getDatabase().favorites.put({ id: 'f', key: 'k' } as never)
    await restoreBackup(salvage.data, 'replace', { keep: salvage.keep, partial: true })
    expect((await loadSettings()).measurement).toBe('metric')
    expect(await getDatabase().favorites.count()).toBe(1)
    expect(await getDatabase().journalEntries.count()).toBe(2)
  })
  it('merges even when the device itself holds a damaged record', async () => {
    const { salvage } = await damaged((d) => ((d.journalEntries[0] as { food: unknown }).food = null))
    await getDatabase().journalEntries.put({ id: 'bad', food: null } as never)
    await expect(restoreBackup(salvage.data, 'merge')).resolves.toMatchObject({ added: 1 })
  })
  it('offers nothing for a file that is not a readable backup', () => {
    expect(parseBackup('{"format":"other"}')).not.toHaveProperty('salvage')
  })
})
