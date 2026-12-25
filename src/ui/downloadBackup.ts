import { capturePayload, markBackedUp } from '../data/backup'
import { toLocalDate } from '../lib/dates'

/** Hand a file to the browser's downloads. Whether it was kept can't be known. */
export function saveFile(blob: Blob, kind: 'prosper' | 'json'): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = kind === 'prosper' ? `prosper-backup-${toLocalDate()}.prosper` : `prosper-backup-${toLocalDate()}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Download the standard (JSON) backup. Returns how many records a restore would have to leave out. */
export async function downloadBackup(): Promise<number> {
  const { payload, damaged } = await capturePayload()
  saveFile(new Blob([payload], { type: 'application/json' }), 'json')
  await markBackedUp()
  return damaged
}
