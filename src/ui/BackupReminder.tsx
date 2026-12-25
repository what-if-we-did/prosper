import { Link } from 'react-router'
import { backupDue, BACKUP_EVERY_DAYS, dismissBackupReminder } from '../data/storageSafety'
import { useLiveQuery } from '../data/useLiveQuery'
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
      <div className="row">
        <Link className="btn" to="/settings/data">
          Back up…
        </Link>
        <button type="button" className="btn btn--ghost" onClick={() => void attempt('That couldn’t be saved. Try again.', dismissBackupReminder)}>
          Not now
        </button>
      </div>
      {error && <p className="note model__error" role="alert">{error}</p>}
    </section>
  )
}
