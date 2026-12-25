/**
 * Optional password-protected backup files (AUDIT F-14). One authenticated JSON
 * header line, then AES-256-GCM ciphertext and tag over a backup payload
 * (backup.ts). The key is derived with PBKDF2-SHA-256. Passwords and keys are
 * never stored.
 */
import { BACKUP_VERSION, capturePayload } from './backup'
import { withRecovery } from './dbRecovery'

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
