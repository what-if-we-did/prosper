import { backupDue, BACKUP_EVERY_DAYS, dismissBackupReminder } from '../data/storageSafety'
import { useLiveQuery } from '../data/useLiveQuery'
import { downloadBackup } from './downloadBackup'
import { useSaveError } from './useSaveError'

/** Shown on Today when a backup is due. "Not now" hides it for a month. */
export function BackupReminder() {
  const due = useLiveQuery(() => backupDue(), [])
  const { error, attempt } = useSaveError()
  if (!due) return null
  return (
    <section className="card" aria-label="Backup reminder">
      <p style={{ marginTop: 0 }}>
        {due === 'never' ? 'Your journal hasn’t been backed up yet.' : `Your last backup is over ${BACKUP_EVERY_DAYS} days old.`} This device holds the only copy.
      </p>
      <p className="note">The file contains your personal data in readable form. Store it somewhere private.</p>
      <div className="row">
        <button type="button" className="btn" onClick={() => void attempt('The backup couldn’t be created. Nothing was changed; try again.', downloadBackup)}>
          Back up now
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => void attempt('That couldn’t be saved. Try again.', dismissBackupReminder)}>
          Not now
        </button>
      </div>
      {error && <p className="note model__error" role="alert">{error}</p>}
    </section>
  )
}
