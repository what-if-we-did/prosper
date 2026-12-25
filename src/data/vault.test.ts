import 'fake-indexeddb/auto'
import { Dexie } from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildWaterEntry } from '../domain/manualEntry'
import { newMeal } from '../domain/meal'
import { savePlan, savePlanned } from './athleticRepository'
import { capturePayload, createBackup, parseBackup, previewMerge, requestPersistentStorage, restoreBackup, snapshot } from './backup'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntry } from './journalRepository'
import { loadSettings, saveSetting } from './settingsRepository'
import { backupDue, lastBackup } from './storageSafety'
import { createVault, encryptPayload, folderPicker, isVault, lockVault, openVault, sessionKey, unlocked, vaultStatus, writeExternal, type Folder } from './vault'

const time = '2026-01-01T12:00:00.000Z'
const DAY = 86_400_000
const draft = { ...newMeal('meal', time), slot: 'current', items: [{ key: 'apple', addedAt: time, draft: { name: 'Private apple', kind: 'food' as const, consumedAt: time, quantity: 1, fromLabel: false, portion: { type: 'unit' as const, unit: 'cup' as const } } }] }
const profile = { name: 'Sam Synthetic', ageYears: 30, sex: 'female', heightCm: 170, weightKg: 65, athleteMode: true, sports: ['Track'], goals: [], dietaryPreferences: ['vegetarian'], restrictions: ['peanuts'], nutrientsOfInterest: [], updatedAt: time }
const password = 'long test password'

/** Compare file contents without the moment of export. */
const contents = (payload: string) => ({ ...JSON.parse(payload), exportedAt: undefined })
const current = async () => contents((await capturePayload()).payload)

beforeEach(async () => {
  setDatabase(new ProsperDatabase(crypto.randomUUID()))
  await addEntry(buildWaterEntry(200, time))
  await saveSetting('theme', 'alpine')
  await saveSetting('profile', profile as never)
  await savePlan({ sport: 'Track', type: 'practice', date: '2026-01-05', time: '16:00', durationMin: 60 })
  await savePlanned({ label: 'Bagel', kind: 'snack', date: '2026-01-05', time: '13:00' })
  await getDatabase().mealDrafts.put(draft)
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  lockVault()
  await getDatabase().delete()
})

describe('encrypted backups', () => {
  it('round trips every record, the profile and the unfinished meal onto an empty device', async () => {
    const original = await current()
    const key = await sessionKey(password)
    const { blob, damaged } = await createVault(key)
    expect(damaged).toBe(0)
    expect(await isVault(blob)).toBe(true)
    const raw = await blob.text()
    for (const secret of ['Sam Synthetic', 'Private apple', 'Bagel', password]) expect(raw).not.toContain(secret)

    await Promise.all(getDatabase().tables.map((t) => t.clear()))
    const parsed = parseBackup(await openVault(blob, await sessionKey(password)))
    if (!parsed.ok) throw new Error(parsed.error)
    await restoreBackup(parsed.data, 'replace', { drafts: parsed.drafts })
    expect(await current()).toEqual(original)
    expect((await loadSettings()).profile).toEqual(profile)
    expect(await getDatabase().mealDrafts.get('current')).toEqual(draft)
  })

  it('uses a fresh salt and IV each time', async () => {
    const key = await sessionKey(password)
    const header = async () => JSON.parse((await (await encryptPayload('x', key)).text()).split('\n')[0])
    const [a, b] = [await header(), await header()]
    expect(a).toMatchObject({ format: 'prosper', version: 1, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256', iterations: 600000 })
    expect(a.salt).not.toEqual(b.salt)
    expect(a.iv).not.toEqual(b.iv)
  })

  it('refuses a wrong password, any altered byte, a cut-off file and other versions', async () => {
    const key = await sessionKey(password)
    const { blob } = await createVault(key)
    await expect(openVault(blob, await sessionKey('some other password'))).rejects.toThrow(/Wrong password/)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const end = bytes.slice()
    end[end.length - 1] ^= 1
    await expect(openVault(new Blob([end]), key)).rejects.toThrow(/damaged/)
    await expect(openVault(blob.slice(0, blob.size - 20), key)).rejects.toThrow(/damaged/)
    await expect(openVault(new Blob(['not a backup']), key)).rejects.toThrow(/damaged/)
    const text = new TextDecoder('latin1').decode(bytes.subarray(0, bytes.indexOf(10) + 1))
    const reheader = (from: string, to: string) => new Blob([text.replace(from, to), bytes.subarray(bytes.indexOf(10) + 1)])
    await expect(openVault(reheader('"version":1', '"version":2'), key)).rejects.toThrow(/different version/)
    await expect(openVault(reheader('"iterations":600000', '"iterations":1'), key)).rejects.toThrow(/different version/)
    await expect(openVault(reheader('"schema":5', '"schema":6'), key)).rejects.toThrow(/different version/)
    await expect(openVault(reheader('"schema":5', '"schema":4'), key)).rejects.toThrow(/damaged/)
  })

  it('keeps the plain JSON export readable, without the unfinished meal', async () => {
    const text = await (await createBackup()).text()
    expect(await isVault(new Blob([text]))).toBe(false)
    expect(text).not.toContain('Private apple')
    const parsed = parseBackup(text)
    expect(parsed).toMatchObject({ ok: true, drafts: [] })
    await restoreBackup((parsed as Extract<typeof parsed, { ok: true }>).data, 'replace')
    expect(await getDatabase().mealDrafts.get('current')).toEqual(draft)
  })
})

describe('partial recovery', () => {
  async function damagedFile(edit: (file: Record<string, any>) => void) {
    const file = JSON.parse((await capturePayload()).payload)
    edit(file)
    const parsed = parseBackup(JSON.stringify(file))
    if (parsed.ok || !parsed.salvage) throw new Error('expected a salvageable file')
    return parsed.salvage
  }

  it('leaves out records that depended on a lost one and notes the rest', async () => {
    const salvage = await damagedFile((f) => {
      const d = f.data
      d.activityPlans.push({ ...d.activityPlans[0], id: 'broken', date: 'never' })
      d.activityOverrides = [{ key: 'broken|2026-01-05', planId: 'broken', date: '2026-01-05', skipped: true }]
      d.entryLinks = [{ entryId: 'broken-entry', occurrenceKey: 'broken|2026-01-05' }]
      d.plannedFueling[0].logged = { entryId: 'broken-entry', at: time }
      const meal = { ...d.journalEntries[0], meal: { id: 'lunch' } }
      d.journalEntries = [{ ...meal, id: 'kept' }, { ...meal, id: 'broken-entry', consumedAt: 'bad' }]
    })
    expect(salvage.skipped.map((s) => s.section).sort()).toEqual(['activityOverrides', 'activityPlans', 'entryLinks', 'journalEntries'])
    expect(salvage.data.entryLinks).toEqual([])
    expect(salvage.data.plannedFueling).toHaveLength(1)
    expect(salvage.notes.join(' ')).toMatch(/logged journal entry/)
    expect(salvage.notes.join(' ')).toMatch(/Part of a meal/)
  })

  it('drops only the unfinished meal when that is what is damaged', async () => {
    const salvage = await damagedFile((f) => (f.mealDrafts[0].updatedAt = 'bad'))
    expect(salvage.skipped.map((s) => s.section)).toEqual(['mealDrafts'])
    expect(salvage.drafts).toEqual([])
    expect(salvage.data.journalEntries).toHaveLength(1)
  })

  it('previews without writing, and a recovery merge overwrites nothing', async () => {
    await getDatabase().products.put({ gtin: '96385074', name: 'Mine', origin: 'user', savedAt: '2025-01-01T00:00:00.000Z', reference: { basis: 'per-100g', specificity: 'specific', nutrients: {}, servings: [], provenance: {} } } as never)
    const file = JSON.parse((await capturePayload()).payload)
    file.data.products[0] = { ...file.data.products[0], name: 'Theirs', savedAt: '2026-01-01T00:00:00.000Z' }
    const parsed = parseBackup(JSON.stringify(file))
    if (!parsed.ok) throw new Error(parsed.error)
    const before = await current()
    expect(await previewMerge(parsed.data, { drafts: parsed.drafts, partial: true })).toEqual({ newEntries: 0, alreadyHere: 1, updatedProducts: 0, keepsDraft: true })
    expect((await previewMerge(parsed.data)).updatedProducts).toBe(1)
    expect(await current()).toEqual(before)
    await restoreBackup(parsed.data, 'merge', { drafts: parsed.drafts, partial: true })
    expect(await current()).toEqual(before)
  })
})

describe('restore safety', () => {
  it('keeps a copy of what was there and never discards an unfinished meal', async () => {
    const before = await current()
    const parsed = parseBackup(await (await createBackup()).text())
    if (!parsed.ok) throw new Error(parsed.error)
    await restoreBackup({ ...parsed.data, journalEntries: [] }, 'replace', { drafts: [{ ...draft, id: 'other', items: [] }] })
    expect(await getDatabase().journalEntries.count()).toBe(0)
    expect(await getDatabase().mealDrafts.get('current')).toEqual(draft)
    expect(contents((await getDatabase().recovery.get('before'))!.payload)).toEqual(before)
  })

  it('rolls everything back, the recovery copy included, when a write fails', async () => {
    const before = await current()
    const parsed = parseBackup((await capturePayload()).payload)
    if (!parsed.ok) throw new Error(parsed.error)
    getDatabase().journalEntries.hook('creating', () => {
      throw new Error('disk full')
    })
    await expect(restoreBackup(parsed.data, 'replace')).rejects.toThrow()
    expect(await current()).toEqual(before)
    expect(await getDatabase().recovery.count()).toBe(0)
  })
})

describe('recovery copies', () => {
  const rows = () => getDatabase().recovery.orderBy('at').toArray()

  it('keeps three daily copies', async () => {
    for (let day = 1; day <= 5; day++) {
      expect(await snapshot(day * DAY)).toBe('saved')
      expect(await snapshot(day * DAY + 1000)).toBe('current')
    }
    expect((await rows()).map((r) => r.at / DAY)).toEqual([3, 4, 5])
  })

  it('stays within size limits and never drops the copy it just made', async () => {
    const size = (await capturePayload()).payload.length
    expect(await snapshot(DAY, { each: size - 1, total: size * 10 })).toBe('too-large')
    for (let day = 1; day <= 3; day++) await snapshot(day * DAY, { each: size * 2, total: size * 1.5 })
    expect((await rows()).map((r) => r.at / DAY)).toEqual([3])
  })

  it('keeps good copies when the current data is damaged or empty', async () => {
    await snapshot(DAY)
    const saved = await rows()
    await getDatabase().mealDrafts.update('current', { updatedAt: 'broken' })
    expect(await snapshot(3 * DAY)).toBe('damaged')
    expect(await rows()).toEqual(saved)
    await Promise.all(getDatabase().tables.filter((t) => t.name !== 'recovery').map((t) => t.clear()))
    expect(await snapshot(5 * DAY)).toBe('empty')
    expect(await rows()).toEqual(saved)
  })
})

describe('folder backups', () => {
  /** An in-memory folder whose writes replace a file only on close, like the browser's. */
  function fakeFolder() {
    const files = new Map<string, Blob>()
    const state = { permission: 'granted' as PermissionState, failClose: false, corrupt: false }
    const folder = {
      queryPermission: async () => state.permission,
      getFileHandle: async (name: string, options?: { create?: boolean }) => {
        if (!files.has(name) && !options?.create) throw new DOMException('missing', 'NotFoundError')
        let pending: Blob
        return {
          getFile: async () => (state.corrupt ? new Blob(['x']) : files.get(name)!),
          createWritable: async () => ({
            write: async (b: Blob) => void (pending = b),
            close: async () => {
              if (state.failClose) throw new Error('disk full')
              files.set(name, pending)
            },
            abort: async () => {},
          }),
        }
      },
    } as unknown as Folder
    return { folder, files, state }
  }
  const last = async () => (await loadSettings()).lastExternalAt

  it('writes one verified file per weekday and skips unchanged data', async () => {
    const { folder, files } = fakeFolder()
    const session = { folder, key: await sessionKey(password) }
    await writeExternal(session, new Date(2026, 0, 5, 9))
    expect(await last()).not.toBeNull()
    expect([...files.keys()]).toEqual([expect.stringMatching(/^prosper-auto-\w{8}-mon\.prosper$/)])
    await writeExternal(session, new Date(2026, 0, 6, 9))
    expect(files.size).toBe(1)
    expect(vaultStatus()).toMatch(/up to date/)
    await addEntry(buildWaterEntry(100, time))
    await writeExternal(session, new Date(2026, 0, 6, 10))
    expect(files.size).toBe(2)
    expect(JSON.parse(await openVault([...files.values()][1], session.key)).data.journalEntries).toHaveLength(2)
  })

  it('keeps the previous file and status when a write fails or access is revoked', async () => {
    const { folder, files, state } = fakeFolder()
    const key = await sessionKey(password)
    await writeExternal({ folder, key }, new Date(2026, 0, 5, 9))
    const [name, good] = [...files][0]
    const saved = await last()
    await addEntry(buildWaterEntry(100, time))

    state.failClose = true
    await writeExternal({ folder, key }, new Date(2026, 0, 5, 10))
    expect(files.get(name)).toBe(good)
    expect(unlocked()).toBe(false)
    expect(vaultStatus()).toMatch(/could not be completed/)

    state.failClose = false
    state.permission = 'denied'
    await writeExternal({ folder, key }, new Date(2026, 0, 5, 11))
    expect(files.get(name)).toBe(good)
    expect(vaultStatus()).toMatch(/no longer has access/)
    expect(await last()).toBe(saved)

    state.permission = 'granted'
    state.corrupt = true
    await writeExternal({ folder, key }, new Date(2026, 0, 6, 9))
    expect(await last()).toBe(saved)
    expect(unlocked()).toBe(false)
  })

  it('does not replace files with an empty or unreadable journal', async () => {
    const { folder, files } = fakeFolder()
    const key = await sessionKey(password)
    await getDatabase().mealDrafts.update('current', { updatedAt: 'broken' })
    await writeExternal({ folder, key })
    expect(vaultStatus()).toMatch(/can’t be read/)
    await Promise.all(getDatabase().tables.map((t) => t.clear()))
    await writeExternal({ folder, key })
    expect(files.size).toBe(0)
    expect(await last()).toBeNull()
  })
})

describe('status and unsupported browsers', () => {
  it('reports the newest outside backup and whether it was read back', () => {
    expect(lastBackup({ lastBackupAt: null, lastExternalAt: null })).toBeNull()
    expect(lastBackup({ lastBackupAt: '2026-02-01', lastExternalAt: '2026-01-01' })).toEqual({ at: '2026-02-01', checked: false })
    expect(lastBackup({ lastBackupAt: '2026-01-01', lastExternalAt: '2026-02-01' })).toEqual({ at: '2026-02-01', checked: true })
  })

  it('counts a folder backup towards the reminder, which can be turned off', async () => {
    const later = new Date(Date.now() + 40 * DAY)
    expect(await backupDue(later.getTime())).toBe('never')
    await saveSetting('lastExternalAt', later.toISOString())
    expect(await backupDue(later.getTime())).toBeNull()
    await saveSetting('lastExternalAt', null)
    await saveSetting('backupReminders', false)
    expect(await backupDue(later.getTime())).toBeNull()
  })

  it('copes without folder access or persistent storage', async () => {
    expect(folderPicker({} as Window)).toBeUndefined()
    vi.stubGlobal('navigator', {})
    expect(await requestPersistentStorage()).toBeNull()
  })
})

describe('database upgrade', () => {
  it('adds recovery copies to a version 6 database without touching its records', async () => {
    const name = crypto.randomUUID()
    const old = new Dexie(name)
    old.version(6).stores({ journalEntries: 'id, localDate, consumedAt, [localDate+consumedAt], kind, food.gtin, meal.id', settings: 'key', mealDrafts: 'slot' })
    await old.table('journalEntries').add({ ...buildWaterEntry(200, time), id: 'old' })
    await old.table('mealDrafts').add(draft)
    old.close()
    const upgraded = new ProsperDatabase(name)
    expect(await upgraded.journalEntries.get('old')).toBeDefined()
    expect(await upgraded.mealDrafts.get('current')).toEqual(draft)
    expect(await upgraded.recovery.count()).toBe(0)
    await upgraded.delete()
  })
})
