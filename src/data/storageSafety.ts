/**
 * Keeping the only copy of the data safe (AUDIT F-06): ask the browser not to
 * evict it, and say when a backup is due. Nothing leaves the device.
 */
import { requestPersistentStorage } from './backup'
import { getDatabase } from './db'
import { loadSettings, saveSetting, type AppSettings } from './settingsRepository'

const DAY = 86_400_000
/** Product choices, not published thresholds. */
export const FIRST_BACKUP_AFTER_DAYS = 7
export const BACKUP_EVERY_DAYS = 30

export type BackupDue = 'never' | 'old' | null

/** The most recent copy outside this browser, and whether it was read back. */
export function lastBackup(s: Pick<AppSettings, 'lastBackupAt' | 'lastExternalAt'>): { at: string; checked: boolean } | null {
  if (s.lastExternalAt && (!s.lastBackupAt || s.lastExternalAt >= s.lastBackupAt)) return { at: s.lastExternalAt, checked: true }
  return s.lastBackupAt ? { at: s.lastBackupAt, checked: false } : null
}

export async function backupDue(now = Date.now()): Promise<BackupDue> {
  const settings = await loadSettings()
  const { backupReminderDismissedAt, backupReminders } = settings
  if (!backupReminders) return null
  const lastBackupAt = lastBackup(settings)?.at ?? null
  const older = (iso: string, days: number) => now - Date.parse(iso) >= days * DAY
  if (backupReminderDismissedAt && !older(backupReminderDismissedAt, BACKUP_EVERY_DAYS)) return null
  const entries = getDatabase().journalEntries
  if (!lastBackupAt) {
    const first = await entries.orderBy('consumedAt').first()
    return first && older(first.consumedAt, FIRST_BACKUP_AFTER_DAYS) ? 'never' : null
  }
  if (!older(lastBackupAt, BACKUP_EVERY_DAYS)) return null
  // Nothing new since the last file: it still holds everything logged.
  return (await entries.filter((e) => e.updatedAt > lastBackupAt).first()) ? 'old' : null
}

export const dismissBackupReminder = () => saveSetting('backupReminderDismissedAt', new Date().toISOString())

const ASKED = 'prosper.persistAsked'

/** Once per device, after something has been logged (some browsers prompt the person). */
export async function protectStorageOnce(): Promise<void> {
  try {
    if (localStorage.getItem(ASKED)) return
    localStorage.setItem(ASKED, '1')
    await requestPersistentStorage()
  } catch {
    // Unavailable or refused: Data & Privacy still shows the state and offers the button.
  }
}
