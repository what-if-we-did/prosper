/**
 * Automatic backups to a folder the person chose (File System Access API).
 * Standard JSON by default; password-protected if they asked for that. Every
 * write makes a new file, which is read back before any older one is removed.
 * Also runs the hourly tick for recovery copies.
 */
import { capturePayload, snapshot } from './backup'
import { getDatabase } from './db'
import { withRecovery } from './dbRecovery'
import { loadSettings, saveSetting } from './settingsRepository'
import { toLocalDate } from '../lib/dates'
import { encryptPayload, openVault } from './vault'

type Permission = { mode: 'readwrite' }
export type Folder = Pick<FileSystemDirectoryHandle, 'getFileHandle' | 'removeEntry'> & {
  keys(): AsyncIterable<string>
  queryPermission(options: Permission): Promise<PermissionState>
  requestPermission(options: Permission): Promise<PermissionState>
}

export function folderPicker(browser: Window) {
  return (browser as Window & { showDirectoryPicker?: (options: Permission) => Promise<Folder> }).showDirectoryPicker?.bind(browser)
}

/** Keep 30 days that have a backup, within a size cap that never cuts into the newest three files. */
export const RETENTION = { days: 30, bytes: 300_000_000, minimum: 3 }

/** Device-only settings rows (never exported or restored). */
export type FolderSetup = { encrypt: boolean; last?: string }
const SETUP = 'backupFolder'
const HANDLE = 'backupFolderHandle'
const settings = () => getDatabase().settings

export const folderSetup = async () => ((await settings().get(SETUP))?.value as FolderSetup | undefined) ?? null
export const storedFolder = async () => remembered ?? ((await settings().get(HANDLE))?.value as Folder | undefined) ?? null

let remembered: Folder | undefined
let key: CryptoKey | undefined
/** Changes whenever the person locks, stops or reconnects, so a save in flight gives up. */
let generation = 0

export type Attention = 'none' | 'permission' | 'password' | 'folder' | 'failed'
export type FolderState = { message: string; attention: Attention }
let state: FolderState = { message: '', attention: 'none' }
const listeners = new Set<() => void>()
export function subscribeFolder(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export const folderState = () => state
export const unlocked = () => !!key
const notify = () => listeners.forEach((fn) => fn())
function report(message: string, attention: Attention = 'none') {
  state = { message, attention }
  notify()
}

/** Start backing up to `folder`. With a key, the files are password-protected. */
export async function connectFolder(folder: Folder, secret?: CryptoKey) {
  generation++
  remembered = folder
  key = secret
  await saveRow(SETUP, { encrypt: !!secret } satisfies FolderSetup)
  // Remembering the folder lets standard backups resume on their own. If the browser can't, they last until Prosper closes.
  await saveRow(HANDLE, folder).catch(() => {})
  await runFolderBackup()
}
const saveRow = (row: string, value: unknown) => settings().put({ key: row, value })

/** Ask for folder access again (must be called straight from a tap), then back up. */
export async function resumeFolder(folder: Folder, secret?: Promise<CryptoKey>) {
  const asked = folder.requestPermission({ mode: 'readwrite' })
  if (secret) key = await secret
  await asked.catch(() => {})
  await runFolderBackup()
}

export async function disconnectFolder() {
  generation++
  remembered = key = undefined
  await settings().bulkDelete([SETUP, HANDLE])
  report('')
}

/** Forget the password. Standard backups are unaffected. */
export function lockVault() {
  if (!key) return
  generation++
  key = undefined
  report('Locked. Enter your password to continue backing up.', 'password')
}

let queue: Promise<unknown> = Promise.resolve()
/** One save at a time, across tabs where the browser allows it. */
export function runFolderBackup(now = new Date()): Promise<void> {
  const run = async () => {
    const task = () => backUp(now)
    if (navigator.locks) await navigator.locks.request('prosper-folder-backup', task)
    else await task()
  }
  const next = queue.then(run, run)
  queue = next
  return next
}

const read = async (folder: Folder, name: string) => (await folder.getFileHandle(name)).getFile()
const contents = async (file: Blob, secret?: CryptoKey) => (secret ? openVault(file, secret) : file.text())
const comparable = (payload: string) => payload.replace(/"exportedAt":"[^"]*",/, '')

async function deviceId() {
  let id = (await loadSettings()).backupDeviceId
  if (!id) await saveSetting('backupDeviceId', (id = crypto.randomUUID().slice(0, 8)))
  return id
}

function stamp(now: Date) {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${toLocalDate(now.toISOString())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}${String(now.getMilliseconds()).padStart(3, '0')}`
}

async function backUp(now: Date) {
  const started = generation
  try {
    const setup = await folderSetup()
    if (!setup) return
    const folder = await storedFolder()
    if (!folder) return report('Choose the folder again to continue backing up.', 'folder')
    if ((await folder.queryPermission({ mode: 'readwrite' })) !== 'granted') return report('Paused: Prosper needs your permission to use the folder again.', 'permission')
    const secret = setup.encrypt ? key : undefined
    if (setup.encrypt && !secret) return report('Locked. Enter your password to continue backing up.', 'password')
    const { payload, empty, damaged } = await withRecovery('captureFolder', capturePayload)
    if (empty) return report('Nothing to back up yet, so earlier files were left alone.')
    if (damaged) return report('Paused: some records on this device can’t be read, so earlier files were left alone.', 'failed')

    const done = async () => {
      await saveSetting('lastExternalAt', now.toISOString())
      report('Your folder backup is up to date.')
    }
    if (setup.last) {
      // Unchanged since the last file, and that file is still there and readable: nothing to write.
      const same = await read(folder, setup.last)
        .then((f) => contents(f, secret))
        .then((text) => comparable(text) === comparable(payload), () => false)
      if (same) return await done()
    }

    report('Saving…')
    const blob = secret ? await encryptPayload(payload, secret) : new Blob([payload], { type: 'application/json' })
    if (generation !== started) return
    const id = await deviceId()
    const name = `prosper-auto-${id}-${stamp(now)}.${secret ? 'prosper' : 'json'}`
    const file = await folder.getFileHandle(name, { create: true })
    try {
      const stream = await file.createWritable()
      try {
        await stream.write(blob)
        if (generation !== started) throw new Error('stopped')
        await stream.close()
      } catch (e) {
        await stream.abort().catch(() => {})
        throw e
      }
      if ((await contents(await file.getFile(), secret)) !== payload) throw new Error('read back differs')
    } catch (e) {
      // Only the file just made is removed; every earlier backup stays.
      await folder.removeEntry(name).catch(() => {})
      throw e
    }
    if (generation !== started) return
    await saveRow(SETUP, { encrypt: setup.encrypt, last: name } satisfies FolderSetup)
    // Tidying failing doesn't make the new backup any less good.
    await prune(folder, id, name).catch(() => {})
    await done()
  } catch {
    if (generation === started) report('The last folder backup didn’t finish. Earlier files are kept; check the folder is available.', 'failed')
  }
}

/**
 * Runs only after `current` was verified. Removes this device's older files from
 * the same day, empty leftovers, days beyond the limit and anything over the size cap.
 */
export async function prune(folder: Folder, id: string, current: string, limits = RETENTION) {
  const ours = new RegExp(`^prosper-auto-${id}-(\\d{4}-\\d{2}-\\d{2})-\\d{9}\\.(json|prosper)$`)
  const day = (name: string) => ours.exec(name)![1]
  const names: string[] = []
  for await (const name of folder.keys()) if (ours.test(name)) names.push(name)
  const kept: { name: string; size: number }[] = []
  for (const name of names.sort().reverse()) {
    const { size } = await read(folder, name)
    if (name < current && (!size || day(name) === day(current))) await folder.removeEntry(name)
    else kept.push({ name, size })
  }
  const days = [...new Set(kept.map((f) => day(f.name)))].slice(0, limits.days)
  let total = 0
  let count = 0
  for (const f of kept) {
    total += f.size
    count++
    if (f.name !== current && (!days.includes(day(f.name)) || (total > limits.bytes && count > limits.minimum))) await folder.removeEntry(f.name)
  }
}

// ---------- recovery copies and the hourly tick ----------

let copyProblem = ''
export const snapshotProblem = () => copyProblem

async function protect() {
  try {
    const result = await withRecovery('localSnapshot', () => snapshot())
    copyProblem =
      result === 'damaged' ? 'New recovery copies are paused: some records can’t be read. Earlier copies are kept.' : result === 'too-large' ? 'Your records are now too large for recovery copies. Use backup files.' : ''
  } catch {
    copyProblem = 'A recovery copy couldn’t be saved. Check free storage space.'
  }
  notify()
  await runFolderBackup()
}

export function startProtection() {
  // After the first screen has settled, then hourly while open.
  window.setTimeout(() => void protect(), 5000)
  window.setInterval(() => void protect(), 3_600_000)
  window.addEventListener('pagehide', lockVault)
}
