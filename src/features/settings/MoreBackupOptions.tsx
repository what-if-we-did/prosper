import { useState, useSyncExternalStore } from 'react'
import { markBackedUp, parseBackup } from '../../data/backup'
import { getDatabase } from '../../data/db'
import { snapshotProblem, subscribeFolder } from '../../data/folderBackup'
import { saveSetting } from '../../data/settingsRepository'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSettings } from '../../data/useSettings'
import { createVault, sessionKey, VaultError } from '../../data/vault'
import { formatDay, toLocalDate } from '../../lib/dates'
import { saveFile } from '../../ui/downloadBackup'
import { useConfirm } from '../../ui/useConfirm'
import type { Review } from './BackupCard'
import { FolderBackups } from './FolderBackups'
import { PasswordForm } from './PasswordForm'

const copyName = (slot: string) => (slot === 'before' ? 'Before a restore' : slot === 'before-damaged' ? 'Before a restore (has damaged records)' : 'Daily copy')

/** Folder backups, recovery copies, reminders and the optional password-protected file. */
export function MoreBackupOptions({ onReview }: { onReview: (r: Review) => void }) {
  const settings = useSettings()
  const [confirmUi, confirm] = useConfirm()
  const problem = useSyncExternalStore(subscribeFolder, snapshotProblem)
  const copies = useLiveQuery(() => getDatabase().recovery.orderBy('at').reverse().toArray(), [])

  return (
    <section className="card form" aria-label="More backup options">
      <FolderBackups />

      <details className="disclose">
        <summary>Recovery copies ({copies?.length ?? '…'})</summary>
        <p className="note">
          Prosper keeps up to three daily copies on this device, and one from before your last restore. They help after a mistake. They are not encrypted, and they are lost with the device or if browser data is cleared — they are not a backup. Deleted entries can remain in them.
        </p>
        {problem && (
          <p className="note model__error" role="alert">
            {problem}
          </p>
        )}
        <div className="settings-actions">
          {copies?.map((c) => (
            <button key={c.slot} type="button" className="btn btn--ghost" onClick={() => onReview({ parsed: parseBackup(c.payload), source: copyName(c.slot) })}>
              {copyName(c.slot)} · {formatDay(toLocalDate(new Date(c.at).toISOString()))}
            </button>
          ))}
        </div>
        {!!copies?.length && (
          <button
            type="button"
            className="btn btn--ghost"
            onClick={async () => {
              if (await confirm({ title: 'Delete recovery copies?', body: <p>Your journal and saved files stay. New daily copies are made automatically.</p>, action: 'Delete copies', danger: true })) await getDatabase().recovery.clear()
            }}
          >
            Delete recovery copies
          </button>
        )}
      </details>

      <label className="check">
        <input type="checkbox" checked={settings.backupReminders} onChange={(e) => void saveSetting('backupReminders', e.target.checked)} /> Remind me to back up
      </label>

      <ProtectedBackup />
      {confirmUi}
    </section>
  )
}

/** Advanced privacy: a one-off backup that only opens with a password. */
function ProtectedBackup() {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)

  async function create(password: string) {
    setBusy(true)
    setMessage(null)
    try {
      const { blob, damaged } = await createVault(await sessionKey(password))
      saveFile(blob, 'prosper')
      await markBackedUp()
      setAsking(false)
      setMessage({ text: `Password-protected backup sent to your downloads. Check the file was saved.${damaged ? ` ${damaged} damaged records on this device would need recovery to restore.` : ''}` })
    } catch (e) {
      setMessage({ text: e instanceof VaultError ? e.message : 'The backup couldn’t be created. Nothing was changed.', error: true })
    }
    setBusy(false)
  }

  return (
    <details className="disclose">
      <summary>Advanced privacy</summary>
      <p className="note">A password-protected backup (.prosper) can only be opened with its password. Restore it with “Restore backup”.</p>
      {asking ? (
        <PasswordForm create action="Save protected backup" busy={busy} onSubmit={(p) => void create(p)} onCancel={() => setAsking(false)} />
      ) : (
        <button type="button" className="btn btn--ghost" onClick={() => setAsking(true)}>
          Create password-protected backup…
        </button>
      )}
      {message && (
        <p className={message.error ? 'note model__error' : 'note'} role={message.error ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
    </details>
  )
}
