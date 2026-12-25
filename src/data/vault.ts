/**
 * Password-protected backup files (AUDIT F-14) and automatic folder backups.
 * One authenticated JSON header line, then AES-256-GCM ciphertext and tag over a
 * backup payload (backup.ts). The key is derived with PBKDF2-SHA-256. Passwords
 * and keys are never stored; a key lives in memory only while unlocked.
 */
import { BACKUP_VERSION, capturePayload, snapshot } from './backup'
import { withRecovery } from './dbRecovery'
import { loadSettings, saveSetting } from './settingsRepository'

const encoder = new TextEncoder()
/** Versioned: a change to any of these needs a new `version`. */
const POLICY = { format: 'prosper', version: 1, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256', iterations: 600000 }
export const MIN_PASSWORD = 12
export class VaultError extends Error {}

/** A non-extractable handle on the password, from which each file's key is derived. */
export function sessionKey(password: string) {
  if (!password) throw new VaultError('Enter a password.')
  if (!globalThis.crypto?.subtle) throw new VaultError('This browser can’t protect files here. Open Prosper over a secure (https) address.')
  return crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
}

function derive(key: CryptoKey, salt: Uint8Array<ArrayBuffer>) {
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: POLICY.iterations, salt }, key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function encryptPayload(payload: string, key: CryptoKey): Promise<Blob> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const header = encoder.encode(JSON.stringify({ ...POLICY, schema: BACKUP_VERSION, salt: [...salt], iv: [...iv] }) + '\n')
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: header }, await derive(key, salt), encoder.encode(payload))
  return new Blob([header, bytes], { type: 'application/octet-stream' })
}

/** Everything on this device, encrypted. `damaged` counts records a restore would have to leave out. */
export async function createVault(key: CryptoKey) {
  const { payload, damaged } = await withRecovery('captureVault', capturePayload)
  return { blob: await encryptPayload(payload, key), damaged }
}

export async function isVault(file: Blob): Promise<boolean> {
  return (await file.slice(0, 40).text()).startsWith('{"format":"prosper",')
}

/** The backup payload inside a file. Nothing is returned unless the whole file authenticates. */
export async function openVault(file: Blob, key: CryptoKey): Promise<string> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const length = bytes.indexOf(10) + 1
    if (!length || length > 1024 || bytes.length <= length + 16) throw Error()
    const additionalData = bytes.subarray(0, length)
    const header = JSON.parse(new TextDecoder().decode(additionalData))
    if (Object.entries(POLICY).some(([k, v]) => header[k] !== v) || !Number.isInteger(header.schema) || header.schema < 1 || header.schema > BACKUP_VERSION)
      throw new VaultError('This file was made by a different version of Prosper and can’t be opened here.')
    const field = (value: unknown, size: number) => {
      if (!Array.isArray(value) || value.length !== size || value.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) throw Error()
      return new Uint8Array(value)
    }
    const iv = field(header.iv, 12)
    const secret = await derive(key, field(header.salt, 16))
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, secret, bytes.subarray(length))
    return new TextDecoder('utf-8', { fatal: true }).decode(plain)
  } catch (error) {
    if (error instanceof VaultError) throw error
    throw new VaultError('Wrong password, or the file is damaged. Nothing was changed.')
  }
}

// ---------- automatic folder backups ----------

export type Folder = Pick<FileSystemDirectoryHandle, 'getFileHandle'> & {
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
}
type Session = { folder: Folder; key: CryptoKey; written?: { content: string; name: string } }

export function folderPicker(browser: Window) {
  return (browser as Window & { showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<Folder> }).showDirectoryPicker?.bind(browser)
}

let active: Session | undefined
let writing = false
let status = ''
const listeners = new Set<() => void>()
export function subscribeVault(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export const vaultStatus = () => status
export const unlocked = () => !!active
function report(message: string) {
  status = message
  listeners.forEach((fn) => fn())
}
export function lockVault() {
  active = undefined
  report('')
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/** One file per weekday and device, so a folder holds at most seven and yesterday's is never touched today. */
async function fileName(now: Date) {
  let id = (await loadSettings()).backupDeviceId
  if (!id) await saveSetting('backupDeviceId', (id = crypto.randomUUID().slice(0, 8)))
  return `prosper-auto-${id}-${DAYS[now.getDay()]}.prosper`
}

/**
 * Write today's file if anything changed. The browser replaces the old file only
 * when the new one is complete; it is then read back and decrypted before the
 * backup is reported as done.
 */
export async function writeExternal(session: Session, now = new Date()): Promise<void> {
  if (writing) {
    if (active !== session) report('A backup is still finishing. Choose the folder again in a moment.')
    return
  }
  writing = true
  active = session
  report('Saving…')
  const stop = (message: string) => {
    if (active !== session) return
    active = undefined
    report(message)
  }
  try {
    const { folder, key } = session
    if ((await folder.queryPermission({ mode: 'readwrite' })) !== 'granted') return stop('Locked: Prosper no longer has access to the folder. Choose it again.')
    const { payload, empty, damaged } = await withRecovery('captureVault', capturePayload)
    if (empty) return report('Unlocked. Nothing to back up yet, so earlier files were left alone.')
    if (damaged) return report('Paused: some records on this device can’t be read, so earlier files were left alone.')
    const content = payload.replace(/"exportedAt":"[^"]*",/, '')
    // Skip only if nothing changed and the last file written is still there.
    if (content === session.written?.content && (await folder.getFileHandle(session.written.name).then(() => true, () => false))) return report('Unlocked. Your folder backup is up to date.')
    const name = await fileName(now)
    const file = await folder.getFileHandle(name, { create: true })
    const blob = await encryptPayload(payload, key)
    if (active !== session) return
    const stream = await file.createWritable()
    try {
      await stream.write(blob)
      if (active !== session) return await stream.abort()
      await stream.close()
    } catch (e) {
      await stream.abort().catch(() => {})
      throw e
    }
    if ((await openVault(await file.getFile(), key)) !== payload) throw Error('read back differs')
    session.written = { content, name }
    await saveSetting('lastExternalAt', now.toISOString())
    if (active === session) report('Unlocked. Backing up hourly while Prosper is open.')
  } catch {
    stop('Locked: the backup could not be completed. Check the folder is available, or save a backup file yourself.')
  } finally {
    writing = false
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
  listeners.forEach((fn) => fn())
  if (active) await writeExternal(active)
}

export function startProtection() {
  // After the first screen has settled, then hourly while open.
  window.setTimeout(() => void protect(), 5000)
  window.setInterval(() => void protect(), 3_600_000)
  window.addEventListener('pagehide', lockVault)
}
