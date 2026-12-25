import { createBackup, markBackedUp } from '../data/backup'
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

/** Download the unencrypted JSON backup and remember when. */
export async function downloadBackup(): Promise<void> {
  saveFile(await createBackup(), 'json')
  await markBackedUp()
}
