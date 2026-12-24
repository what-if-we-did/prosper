import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildWaterEntry } from '../domain/manualEntry'
import { getDatabase } from './db'
import { addEntry } from './journalRepository'
import { saveSetting } from './settingsRepository'
import { backupDue, dismissBackupReminder } from './storageSafety'

const inDays = (n: number) => Date.now() + n * 86_400_000
const clear = () => Promise.all(getDatabase().tables.map((t) => t.clear()))

describe('backup reminder', () => {
  beforeEach(clear)
  afterEach(clear)

  it('stays quiet with nothing logged, or in the first week', async () => {
    expect(await backupDue(inDays(100))).toBeNull()
    await addEntry(buildWaterEntry(250))
    expect(await backupDue(inDays(6))).toBeNull()
    expect(await backupDue(inDays(8))).toBe('never')
  })
  it('returns a month after a backup only if something changed since', async () => {
    await addEntry(buildWaterEntry(250))
    await saveSetting('lastBackupAt', new Date(inDays(1)).toISOString())
    expect(await backupDue(inDays(40))).toBeNull()
    await saveSetting('lastBackupAt', new Date(inDays(-1)).toISOString())
    expect(await backupDue(inDays(20))).toBeNull()
    expect(await backupDue(inDays(40))).toBe('old')
  })
  it('can be put off for a month', async () => {
    await addEntry(buildWaterEntry(250))
    await dismissBackupReminder()
    expect(await backupDue(inDays(8))).toBeNull()
    expect(await backupDue(inDays(31))).toBe('never')
  })
})
