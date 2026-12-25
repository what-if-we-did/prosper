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
import { connectFolder, disconnectFolder, folderPicker, folderSetup, folderState, lockVault, prune, resumeFolder, runFolderBackup, unlocked, type Folder } from './folderBackup'
import { createVault, encryptPayload, isVault, openVault, sessionKey } from './vault'

const time = '2026-01-01T12:00:00.000Z'
const DAY = 86_400_000
const draft = { ...newMeal('meal', time), slot: 'current', items: [{ key: 'apple', addedAt: time, draft: { name: 'Private apple', kind: 'food' as const, consumedAt: time, quantity: 1, fromLabel: false, portion: { type: 'unit' as const, unit: 'cup' as const } } }] }
const profile = { name: 'Sam Synthetic', ageYears: 30, sex: 'female', heightCm: 170, weightKg: 65, athleteMode: true, sports: ['Track'], goals: [], dietaryPreferences: ['vegetarian'], restrictions: ['peanuts'], nutrientsOfInterest: [], updatedAt: time }
const password = 'long test password'
const OLD_VAULT =
  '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'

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
  await disconnectFolder()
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

  it('makes a readable standard backup of everything, restorable without a password', async () => {
    const original = await current()
    const text = await (await createBackup()).text()
    expect(await isVault(new Blob([text]))).toBe(false)
    expect(contents(text)).toEqual(original)
    await Promise.all(getDatabase().tables.map((t) => t.clear()))
    const parsed = parseBackup(text)
    if (!parsed.ok) throw new Error(parsed.error)
    await restoreBackup(parsed.data, 'replace', { drafts: parsed.drafts })
    expect(await current()).toEqual(original)
  })

  it('still restores a JSON file saved before drafts were included', async () => {
    const file = JSON.parse(await (await createBackup()).text())
    delete file.mealDrafts
    const parsed = parseBackup(JSON.stringify(file))
    if (!parsed.ok) throw new Error(parsed.error)
    await restoreBackup(parsed.data, 'replace', { drafts: parsed.drafts })
    expect(await getDatabase().mealDrafts.get('current')).toEqual(draft)
  })

  it('opens a .prosper file written by the first vault code (commit 362c120)', async () => {
    const file = new Blob([Uint8Array.from(atob(OLD_VAULT), (c) => c.charCodeAt(0))])
    expect(await isVault(file)).toBe(true)
    const parsed = parseBackup(await openVault(file, await sessionKey('synthetic fixture password')))
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.data.journalEntries).toHaveLength(1)
    expect(parsed.data.settings).toEqual([{ key: 'theme', value: 'alpine' }])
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
  /** An in-memory folder whose writes land only on close, like the browser's. */
  function fakeFolder() {
    const files = new Map<string, Blob>()
    const state = { permission: 'granted' as PermissionState, fail: '' as '' | 'write' | 'close' | 'corrupt' | 'remove' }
    const folder: Folder = {
      queryPermission: async () => state.permission,
      requestPermission: async () => state.permission,
      keys: async function* () {
        yield* [...files.keys()]
      },
      removeEntry: async (name: string) => {
        if (state.fail === 'remove') throw new Error('busy')
        files.delete(name)
      },
      getFileHandle: async (name: string, options?: { create?: boolean }) => {
        if (!files.has(name)) {
          if (!options?.create) throw new DOMException('missing', 'NotFoundError')
          files.set(name, new Blob([]))
        }
        let pending: Blob
        return {
          getFile: async () => files.get(name)!,
          createWritable: async () => ({
            write: async (b: Blob) => {
              if (state.fail === 'write') throw new Error('disk full')
              pending = b
            },
            close: async () => {
              if (state.fail === 'close') throw new Error('disk full')
              files.set(name, state.fail === 'corrupt' ? new Blob(['half']) : pending)
            },
            abort: async () => {},
          }),
        } as unknown as FileSystemFileHandle
      },
    }
    return { folder, files, state }
  }
  const last = async () => (await loadSettings()).lastExternalAt
  const at = (day: number, hour = 9) => new Date(2026, 0, day, hour)
  const more = () => addEntry(buildWaterEntry(100, time))
  const names = (files: Map<string, Blob>) => [...files.keys()].sort()

  it('writes readable JSON with no password, and only when something changed', async () => {
    const { folder, files } = fakeFolder()
    await connectFolder(folder)
    expect(folderState().attention).toBe('none')
    expect(names(files)).toEqual([expect.stringMatching(/^prosper-auto-\w{8}-\d{4}-\d{2}-\d{2}-\d{9}\.json$/)])
    expect(await [...files.values()][0].text()).toContain('Sam Synthetic')
    await runFolderBackup(new Date(Date.now() + 1000))
    expect(files.size).toBe(1)
    expect(folderState().message).toMatch(/up to date/)
    expect(await last()).not.toBeNull()
  })

  it('keeps one verified file per day for 30 days and leaves other files alone', async () => {
    const { folder, files } = fakeFolder()
    for (const name of ['notes.txt', 'prosper-auto-other000-2020-01-01-090000000.json', 'prosper-backup-2020-01-01.json']) files.set(name, new Blob(['x']))
    await connectFolder(folder)
    files.forEach((_, name) => /auto-(?!other)/.test(name) && files.delete(name))
    for (let day = 1; day <= 33; day++) {
      await more()
      await runFolderBackup(at(day))
      await more()
      await runFolderBackup(at(day, 10))
    }
    const mine = names(files).filter((n) => !n.includes('other') && n.startsWith('prosper-auto-'))
    expect(mine).toHaveLength(30)
    expect(mine[0]).toContain('2026-01-04-10')
    expect(files.size).toBe(33)
  })

  it('stays within the size cap but keeps the newest three', async () => {
    const { folder, files } = fakeFolder()
    const file = (d: number) => `prosper-auto-abc-2026-01-0${d}-090000000.json`
    for (let d = 1; d <= 6; d++) files.set(file(d), new Blob(['x'.repeat(10)]))
    await prune(folder, 'abc', file(6), { days: 30, bytes: 45, minimum: 3 })
    expect(names(files)).toEqual([3, 4, 5, 6].map(file))
    await prune(folder, 'abc', file(6), { days: 30, bytes: 1, minimum: 3 })
    expect(names(files)).toEqual([4, 5, 6].map(file))
  })

  it.each(['write', 'close', 'corrupt'] as const)('keeps every earlier backup when the new one fails at %s, then recovers', async (fail) => {
    const { folder, files, state } = fakeFolder()
    await connectFolder(folder)
    const before = new Map(files)
    const saved = await last()
    await more()
    state.fail = fail
    await runFolderBackup(new Date(Date.now() + 1000))
    expect(files).toEqual(before)
    expect(await last()).toBe(saved)
    expect(folderState().attention).toBe('failed')

    state.fail = ''
    await runFolderBackup(new Date(Date.now() + 2000))
    expect(folderState().attention).toBe('none')
    expect(JSON.parse(await [...files.values()].at(-1)!.text()).data.journalEntries).toHaveLength(2)
  })

  it('still reports success if old files can’t be removed', async () => {
    const { folder, files, state } = fakeFolder()
    await connectFolder(folder)
    await more()
    state.fail = 'remove'
    await runFolderBackup(new Date(Date.now() + 1000))
    expect(files.size).toBe(2)
    expect(folderState().attention).toBe('none')
  })

  it('pauses when access is revoked and resumes when it is given back', async () => {
    const { folder, files, state } = fakeFolder()
    await connectFolder(folder)
    await more()
    state.permission = 'prompt'
    await runFolderBackup()
    expect(folderState().attention).toBe('permission')
    expect(files.size).toBe(1)
    state.permission = 'granted'
    await resumeFolder(folder)
    expect(folderState().attention).toBe('none')
  })

  it('never writes a readable file once password protection was chosen', async () => {
    const { folder, files } = fakeFolder()
    const key = await sessionKey(password)
    await connectFolder(folder, key)
    const [name] = names(files)
    expect(name).toMatch(/\.prosper$/)
    expect(JSON.parse(await openVault(files.get(name)!, key)).data.journalEntries).toHaveLength(1)
    lockVault()
    expect(unlocked()).toBe(false)
    await more()
    await runFolderBackup()
    expect(names(files)).toEqual([name])
    expect(folderState().attention).toBe('password')
    expect(await folderSetup()).toMatchObject({ encrypt: true })
  })

  it('keeps the setup out of backups and through a replace restore, and forgets it on stop', async () => {
    const { folder } = fakeFolder()
    await connectFolder(folder)
    const text = await (await createBackup()).text()
    expect(text).not.toContain('backupFolder')
    const parsed = parseBackup(text)
    if (!parsed.ok) throw new Error(parsed.error)
    await restoreBackup(parsed.data, 'replace')
    expect(await folderSetup()).toMatchObject({ encrypt: false })
    await disconnectFolder()
    expect(await folderSetup()).toBeNull()
  })

  it('does not replace files with an empty or unreadable journal', async () => {
    const { folder, files } = fakeFolder()
    await getDatabase().mealDrafts.update('current', { updatedAt: 'broken' })
    await connectFolder(folder)
    expect(folderState().message).toMatch(/can’t be read/)
    await Promise.all(getDatabase().tables.filter((t) => t.name !== 'settings').map((t) => t.clear()))
    await getDatabase().settings.where('key').anyOf(['theme', 'profile']).delete()
    await runFolderBackup()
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
  const v6 = {
    journalEntries: 'id, localDate, consumedAt, [localDate+consumedAt], kind, food.gtin, meal.id',
    settings: 'key',
    products: 'gtin, savedAt, name, kind',
    mealDrafts: 'slot',
    favorites: 'id, &key, updatedAt',
    mealTemplates: 'id, name, updatedAt',
    portionMemory: 'key',
    corrections: 'key, from',
    activityPlans: 'id, competitionId, date, updatedAt',
    activityOverrides: 'key, planId',
    competitions: 'id, startDate',
    plannedFueling: 'id, date, competitionId',
    entryLinks: 'entryId, occurrenceKey',
    supplementRoutines: 'id, productKey, updatedAt',
    routineSkips: 'key, routineId, date',
  }

  it('adds recovery copies to a version 6 database without touching any table', async () => {
    const name = crypto.randomUUID()
    const old = new Dexie(name)
    old.version(6).stores(v6)
    const row = (spec: string) => ({ [spec.split(',')[0]]: 'one', note: 'synthetic' })
    for (const [table, spec] of Object.entries(v6)) await old.table(table).add(row(spec))
    old.close()
    const upgraded = new ProsperDatabase(name)
    for (const [table, spec] of Object.entries(v6)) expect(await upgraded.table(table).toArray()).toEqual([row(spec)])
    expect(upgraded.verno).toBe(7)
    expect(await upgraded.recovery.count()).toBe(0)
    await upgraded.delete()
  })
})
