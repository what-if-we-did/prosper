import { BACKUP_VERSION, capturePayload, requestPersistentStorage, snapshot, validatePayload } from './backup'
import { withRecovery } from './dbRecovery'
import { getDatabase } from './db'

const encoder = new TextEncoder()
const policy = { format: 'prosper', version: 1, cipher: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256', iterations: 600000 }
export class VaultError extends Error {}

export function sessionKey(password: string) {
  if (!password || !globalThis.crypto?.subtle) throw new VaultError('Enter a password in a secure browser.')
  return crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
}

function derive(key: CryptoKey, salt: Uint8Array<ArrayBuffer>) {
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: policy.iterations, salt },
    key, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

// One authenticated JSON header line followed by ciphertext and the GCM tag.
export async function createVault(key: CryptoKey) {
  const payload = await withRecovery('captureVault', capturePayload)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const additionalData = encoder.encode(JSON.stringify({ ...policy, schema: BACKUP_VERSION, salt: [...salt], iv: [...iv] }) + '\n')
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, await derive(key, salt), encoder.encode(payload))
  return new Blob([additionalData, bytes], { type: 'application/octet-stream' })
}

export async function openVault(file: Blob, key: CryptoKey) {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const length = bytes.indexOf(10) + 1
    if (!length || length > 1024 || bytes.length <= length + 16) throw Error()
    const additionalData = bytes.subarray(0, length)
    const header = JSON.parse(new TextDecoder().decode(additionalData))
    if (Object.entries(policy).some(([k,v]) => header[k] !== v) ||
      !Number.isInteger(header.schema) || header.schema < 1 || header.schema > BACKUP_VERSION)
      throw new VaultError('Unsupported vault format or version.')
    function field(value: unknown, size: number) {
      if (!Array.isArray(value) || value.length !== size || value.some(n => !Number.isInteger(n) || n < 0 || n > 255)) throw Error()
      return new Uint8Array(value)
    }
    const iv = field(header.iv, 12)
    const secret = await derive(key, field(header.salt, 16))
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, secret, bytes.subarray(length))
    const payload = new TextDecoder('utf-8', { fatal: true }).decode(plain)
    if (validatePayload(payload).version !== header.schema) throw Error()
    return payload
  } catch (error) {
    if (error instanceof VaultError) throw error
    throw new VaultError('Incorrect password or damaged vault. Nothing was changed.')
  }
}

type Folder = Pick<FileSystemDirectoryHandle, 'getFileHandle'> & {
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
}
type Session = { folder: Folder; key: CryptoKey }
export function folderPicker(browser: Window) {
  return (browser as Window & { showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<Folder> }).showDirectoryPicker?.bind(browser)
}

let active: Session | undefined
let writing = false
let status = 'Locked'
const listeners = new Set<() => void>()
export function subscribeVault(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
export const vaultStatus = () => status
export const unlocked = () => !!active
function report(message: string) {
  status = message
  listeners.forEach(fn => fn())
}
export function lockVault() {
  active = undefined
  report('Locked')
}

export async function writeExternal(session: Session) {
  if (writing) throw new VaultError('A backup is still finishing.')
  writing = true
  active = session
  report('Saving…')
  try {
    const { folder, key } = session
    if (await folder.queryPermission({ mode: 'readwrite' }) !== 'granted') throw Error()
    const blob = await createVault(key)
    if (active !== session) return
    const file = await folder.getFileHandle('prosper-' + crypto.randomUUID() + '.prosper', { create: true })
    const stream = await file.createWritable()
    try {
      await stream.write(blob)
      if (active !== session) return await stream.abort()
      await stream.close()
    } catch (e) {
      await stream.abort().catch(() => {})
      throw e
    }
    await getDatabase().settings.put({ key: 'lastExternalAt', value: new Date().toISOString() })
    if (active === session) report('Unlocked · hourly while open')
  } catch {
    if (active === session) {
      active = undefined
      report('Locked · backup unconfirmed. Check folder access or download manually.')
    }
  } finally {
    writing = false
  }
}

export function startProtection() {
  void requestPersistentStorage().catch(() => {})
  function protect() {
    void withRecovery('localSnapshot', () => snapshot()).catch(() => {
      if (!active) report('Locked · local snapshot unavailable. Check storage space.')
    })
    if (active && !writing) void writeExternal(active)
  }
  protect()
  window.setInterval(protect, 3600000)
  window.addEventListener('pagehide', lockVault)
}
