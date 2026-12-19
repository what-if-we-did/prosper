import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildWaterEntry } from '../domain/manualEntry'
import { newMeal } from '../domain/meal'
import { capturePayload, restorePayload, snapshot, validatePayload } from './backup'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntry } from './journalRepository'
import { createVault, folderPicker, lockVault, openVault, sessionKey, unlocked, vaultStatus, writeExternal } from './vault'

const time = '2026-01-01T12:00:00.000Z'
const draft = { ...newMeal('meal', time), slot: 'current', items: [
  { key: 'apple', addedAt: time, draft: { name: 'Private apple', kind: 'food' as const, consumedAt: time,
    quantity: 1, fromLabel: false, portion: { type: 'unit' as const, unit: 'cup' as const } } },
] }
beforeEach(async () => {
  const db = new ProsperDatabase(crypto.randomUUID())
  setDatabase(db)
  await addEntry(buildWaterEntry(200, time))
  await db.settings.put({ key: 'theme', value: 'alpine' })
  await db.mealDrafts.put(draft)
})
afterEach(async () => {
  vi.restoreAllMocks()
  lockVault()
  await getDatabase().delete()
})

it('round trips journal, preferences and draft, keeping a recoverable prior state', async () => {
  const db = getDatabase()
  const key = await sessionKey('long test password')
  const original = JSON.parse(await capturePayload())
  const blob = await createVault(key)
  expect(await blob.text()).not.toContain('Private apple')
  expect(await blob.slice(0,250).text()).not.toEqual(await (await createVault(key)).slice(0,250).text())
  await db.journalEntries.clear()
  await db.mealDrafts.clear()
  await db.settings.put({ key: 'theme', value: 'floral' })
  await restorePayload(await openVault(blob, key))
  expect(JSON.parse(await capturePayload()).data).toEqual(original.data)
  expect(await db.mealDrafts.get('current')).toEqual(draft)
  await restorePayload((await db.recovery.get('before'))!.payload)
  expect(await db.journalEntries.count()).toBe(0)
  expect((await db.settings.get('theme'))?.value).toBe('floral')
})

it('rejects a wrong key, tampering, unsupported formats and incomplete snapshots', async () => {
  const key = await sessionKey('long test password')
  const file = await createVault(key)
  await expect(openVault(file, await sessionKey('wrong'))).rejects.toThrow(/password/)
  const bytes = new Uint8Array(await file.arrayBuffer())
  bytes[bytes.length - 1] ^= 1
  await expect(openVault(new Blob([bytes]), key)).rejects.toThrow(/damaged/)
  await expect(openVault(new Blob(['{"version":999}\n', bytes]), key)).rejects.toThrow(/Unsupported/)
  const payload = JSON.parse(await capturePayload())
  delete payload.data.routineSkips
  expect(() => validatePayload(JSON.stringify(payload))).toThrow()
  payload.version = 4
  expect(validatePayload(JSON.stringify(payload)).data.routineSkips).toEqual([])
  expect(await getDatabase().mealDrafts.get('current')).toEqual(draft)
})

it('rolls back snapshot, records and draft on a late write failure', async () => {
  const db = getDatabase()
  const incoming = JSON.parse(await capturePayload())
  incoming.mealDrafts = []
  incoming.data.settings = []
  db.journalEntries.hook('creating', () => { throw Error('write failed') })
  await expect(restorePayload(JSON.stringify(incoming))).rejects.toThrow()
  expect(await db.mealDrafts.get('current')).toEqual(draft)
  expect(await db.journalEntries.count()).toBe(1)
  expect(await db.settings.count()).toBe(1)
  expect(await db.recovery.count()).toBe(0)
})

it('rotates three daily copies separately from the pre-restore copy', async () => {
  const clock = vi.spyOn(Date, 'now')
  await snapshot(true)
  for (let day = 1; day <= 5; day++) {
    clock.mockReturnValue(day * 86400000)
    await snapshot()
    await snapshot()
  }
  const rows = await getDatabase().recovery.toArray()
  expect(rows).toHaveLength(4)
  expect(rows.filter(r => r.slot !== 'before').map(r => r.at / 86400000).sort()).toEqual([3,4,5])
})

it('falls back without folder access and only records completed writes', async () => {
  expect(folderPicker({} as Window)).toBeUndefined()
  const key = await sessionKey('long test password')
  const close = vi.fn().mockRejectedValueOnce(Error('disk full')).mockResolvedValue(undefined)
  const stream = { write: vi.fn(), close, abort: vi.fn().mockResolvedValue(undefined) }
  const folder = { queryPermission: vi.fn().mockResolvedValue('granted'),
    getFileHandle: vi.fn().mockResolvedValue({ createWritable: async () => stream }) }
  const last = () => getDatabase().settings.get('lastExternalAt')
  await writeExternal({ folder, key })
  expect(await last()).toBeUndefined()
  expect(vaultStatus()).toMatch(/unconfirmed/)
  await writeExternal({ folder, key })
  const saved = await last()
  expect(saved).toBeDefined()
  folder.queryPermission.mockResolvedValue('denied')
  await writeExternal({ folder, key })
  expect(unlocked()).toBe(false)
  expect(await last()).toEqual(saved)
  expect(close).toHaveBeenCalledTimes(2)
})

it('keeps a good snapshot when the next capture contains a broken draft', async () => {
  await snapshot()
  const db = getDatabase()
  const saved = await db.recovery.toArray()
  await db.mealDrafts.update('current', { updatedAt: 'broken' })
  vi.spyOn(Date, 'now').mockReturnValue(saved[0].at + 86400000)
  await expect(snapshot()).rejects.toThrow()
  expect(await db.recovery.toArray()).toEqual(saved)
})
