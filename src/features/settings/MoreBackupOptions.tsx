import { useState, useSyncExternalStore } from 'react'
import { parseBackup } from '../../data/backup'
import { getDatabase } from '../../data/db'
import { saveSetting } from '../../data/settingsRepository'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSettings } from '../../data/useSettings'
import { folderPicker, lockVault, sessionKey, snapshotProblem, subscribeVault, unlocked, vaultStatus, writeExternal, type Folder } from '../../data/vault'
import { formatDay, toLocalDate } from '../../lib/dates'
import { downloadBackup } from '../../ui/downloadBackup'
import { useConfirm } from '../../ui/useConfirm'
import type { Review } from './BackupCard'
import { PasswordForm } from './PasswordForm'

const copyName = (slot: string) => (slot === 'before' ? 'Before a restore' : slot === 'before-damaged' ? 'Before a restore (has damaged records)' : 'Daily copy')

/** Automatic folder backups, recovery copies, reminders and the plain JSON export. */
export function MoreBackupOptions({ onReview }: { onReview: (r: Review) => void }) {
  const settings = useSettings()
  const [confirmUi, confirm] = useConfirm()
  const [folder, setFolder] = useState<Folder | null>(null)
  const [message, setMessage] = useState('')
  const status = useSyncExternalStore(subscribeVault, vaultStatus)
  const open = useSyncExternalStore(subscribeVault, unlocked)
  const problem = useSyncExternalStore(subscribeVault, snapshotProblem)
  const picker = folderPicker(window)
  const copies = useLiveQuery(() => getDatabase().recovery.orderBy('at').reverse().toArray(), [])

  async function choose() {
    setMessage('')
    try {
      setFolder(await picker!({ mode: 'readwrite' }))
    } catch {
      setMessage('No folder was chosen.')
    }
  }

  async function exportPlain() {
    if (!(await confirm({ title: 'Save without a password?', body: <p>Anyone who gets this file can read your food and health records and your profile. An encrypted backup is safer. The unfinished meal is not included.</p>, action: 'Save unencrypted file' }))) return
    try {
      await downloadBackup()
      setMessage('Unencrypted backup sent to your downloads. Check the file was saved, and keep it somewhere private.')
    } catch {
      setMessage('The backup couldn’t be created. Nothing was changed.')
    }
  }

  return (
    <section className="card form" aria-label="More backup options">
      <details className="disclose">
        <summary>Automatic backups to a folder</summary>
        {picker ? (
          <>
            <p className="note">
              Choose a folder on this computer, or one your own cloud app keeps in sync. While Prosper is open and unlocked, it saves an encrypted copy there every hour when something changed, one file for each day of the week. Use the same password each time. It locks when you close Prosper.
            </p>
            {folder && !open ? (
              <PasswordForm
                create
                action="Start backing up"
                onCancel={() => setFolder(null)}
                onSubmit={(p) => {
                  setFolder(null)
                  void sessionKey(p).then((key) => writeExternal({ folder, key }))
                }}
              />
            ) : (
              <div className="row">
                {open ? (
                  <button type="button" className="btn btn--secondary" onClick={lockVault}>
                    Lock now
                  </button>
                ) : (
                  <button type="button" className="btn btn--secondary" onClick={choose}>
                    Choose folder and unlock…
                  </button>
                )}
              </div>
            )}
            <p className="note" role="status">
              {status || 'Locked. Nothing is being saved automatically.'}
            </p>
          </>
        ) : (
          <p className="note">This browser can’t save to a folder automatically. Use “Create encrypted backup” instead.</p>
        )}
      </details>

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

      <details className="disclose">
        <summary>Unencrypted backup file</summary>
        <p className="note">A readable JSON file, for moving data to an older version of Prosper or inspecting it.</p>
        <button type="button" className="btn btn--ghost" onClick={exportPlain}>
          Save unencrypted file…
        </button>
      </details>
      {message && (
        <p className="note" role="status">
          {message}
        </p>
      )}
      {confirmUi}
    </section>
  )
}
