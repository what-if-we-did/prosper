import { createBackup, markBackedUp } from '../data/backup'
import { toLocalDate } from '../lib/dates'

/** Save a backup file of everything on this device. Throws if it couldn't be made. */
export async function downloadBackup(): Promise<void> {
  const url = URL.createObjectURL(await createBackup())
  const a = document.createElement('a')
  a.href = url
  a.download = `prosper-backup-${toLocalDate()}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  await markBackedUp()
}
