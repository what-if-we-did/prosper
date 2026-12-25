import { useState, useSyncExternalStore } from 'react'
import { connectFolder, disconnectFolder, folderPicker, folderSetup, folderState, lockVault, resumeFolder, storedFolder, subscribeFolder, unlocked, type Folder } from '../../data/folderBackup'
import { useLiveQuery } from '../../data/useLiveQuery'
import { sessionKey } from '../../data/vault'
import { PasswordForm } from './PasswordForm'

/** Automatic backups to a chosen folder: standard by default, password-protected on request. */
export function FolderBackups() {
  const picker = folderPicker(window)
  const setup = useLiveQuery(folderSetup, [])
  const folder = useLiveQuery(storedFolder, [setup])
  const { message, attention } = useSyncExternalStore(subscribeFolder, folderState)
  const open = useSyncExternalStore(subscribeFolder, unlocked)
  const [protect, setProtect] = useState(false)
  const [asking, setAsking] = useState<Folder | null>(null)
  const [error, setError] = useState('')

  async function choose() {
    setError('')
    try {
      const chosen = await picker!({ mode: 'readwrite' })
      if (protect) setAsking(chosen)
      else await connectFolder(chosen)
    } catch {
      setError('No folder was chosen.')
    }
  }

  function submit(password: string) {
    const chosen = asking!
    setAsking(null)
    const secret = Promise.resolve().then(() => sessionKey(password))
    const task = setup ? resumeFolder(chosen, secret) : secret.then((k) => connectFolder(chosen, k))
    task.catch(() => setError('This browser couldn’t use that password.'))
  }

  const locked = !!setup?.encrypt && !open
  const label = !setup ? 'Off' : attention !== 'none' || locked ? 'Needs attention' : 'On'
  return (
    <details className="disclose">
      <summary>Automatic backups to a folder · {setup === undefined ? '…' : label}</summary>
      {!picker ? (
        <p className="note">This browser can’t save to a folder automatically. Use “Download backup” instead.</p>
      ) : (
        <>
          <p className="note">
            Choose a folder on this computer, or one your own cloud app keeps in sync. While Prosper is open it saves a copy there every hour when something changed, and keeps the last 30 days.{' '}
            {setup?.encrypt ? 'These files need your password.' : 'Standard files contain your personal data in readable form; choose a private folder.'}
          </p>
          {asking ? (
            <PasswordForm create action="Start backing up" onSubmit={submit} onCancel={() => setAsking(null)} />
          ) : !setup ? (
            <>
              <label className="check">
                <input type="checkbox" checked={protect} onChange={(e) => setProtect(e.target.checked)} /> Protect these files with a password (advanced)
              </label>
              <div className="row">
                <button type="button" className="btn btn--secondary" onClick={() => void choose()}>
                  Choose folder…
                </button>
              </div>
            </>
          ) : (
            <div className="row">
              {locked && folder ? (
                <button type="button" className="btn btn--secondary" onClick={() => setAsking(folder)}>
                  Enter password…
                </button>
              ) : (
                folder && (
                  <button type="button" className="btn btn--secondary" onClick={() => void resumeFolder(folder)}>
                    Back up now
                  </button>
                )
              )}
              {setup.encrypt && open && (
                <button type="button" className="btn btn--ghost" onClick={lockVault}>
                  Lock
                </button>
              )}
              <button type="button" className="btn btn--ghost" onClick={() => void disconnectFolder()}>
                Stop folder backups
              </button>
            </div>
          )}
          <p className="note" role="status">
            {error || message || (locked ? 'Locked. Enter your password to continue backing up.' : '')}
          </p>
        </>
      )}
    </details>
  )
}
