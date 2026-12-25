import { useRef, useState, type ChangeEvent } from 'react'
import { markBackedUp, parseBackup, type ParsedBackup } from '../../data/backup'
import { createVault, isVault, openVault, sessionKey, VaultError } from '../../data/vault'
import { saveFile } from '../../ui/downloadBackup'
import { PasswordForm } from './PasswordForm'
import { RestoreReview } from './RestoreReview'

const MAX_BYTES = 50e6

export type Review = { parsed: ParsedBackup; source: string }

const why = (e: unknown, fallback: string) => (e instanceof VaultError ? e.message : fallback)

/** Make a password-protected backup, or restore from any Prosper backup file or recovery copy. */
export function BackupCard({ review, onReview }: { review: Review | null; onReview: (r: Review | null) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [creating, setCreating] = useState(false)
  const [locked, setLocked] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)

  function reset() {
    setCreating(false)
    setLocked(null)
    setMessage(null)
    onReview(null)
  }

  async function create(password: string) {
    setBusy(true)
    setMessage(null)
    try {
      const { blob, damaged } = await createVault(await sessionKey(password))
      saveFile(blob, 'prosper')
      await markBackedUp()
      setCreating(false)
      setMessage({
        text: `Encrypted backup sent to your downloads. Check the file was saved, and keep a copy off this device.${damaged ? ` ${damaged} damaged records on this device are in it but would need recovery to restore.` : ''}`,
      })
    } catch (e) {
      setMessage({ text: why(e, 'The backup couldn’t be created. Nothing was changed.'), error: true })
    }
    setBusy(false)
  }

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    reset()
    try {
      if (file.size > MAX_BYTES) return setMessage({ text: 'That file is too large to be a Prosper backup.', error: true })
      if (await isVault(file)) return setLocked(file)
      onReview({ parsed: parseBackup(await file.text()), source: 'Backup' })
    } catch {
      setMessage({ text: 'That file couldn’t be read. Nothing was changed.', error: true })
    }
  }

  async function unlock(password: string) {
    if (!locked) return
    setBusy(true)
    setMessage(null)
    try {
      const parsed = parseBackup(await openVault(locked, await sessionKey(password)))
      setLocked(null)
      onReview({ parsed, source: 'Encrypted backup' })
    } catch (e) {
      setMessage({ text: why(e, 'That file couldn’t be opened. Nothing was changed.'), error: true })
    }
    setBusy(false)
  }

  return (
    <section className="card form" aria-labelledby="dp-backup">
      <h2 className="card__title" id="dp-backup">
        Backup and restore
      </h2>
      <p className="note" style={{ marginTop: 0 }}>
        A backup holds your journal, saved items, routines, schedule, preferences, profile and unfinished meal. An encrypted backup can only be opened with your password.
      </p>
      {creating ? (
        <PasswordForm create action="Save encrypted backup" busy={busy} onSubmit={(p) => void create(p)} onCancel={reset} />
      ) : locked ? (
        <>
          <p className="note">“{locked.name}” is encrypted.</p>
          <PasswordForm action="Open backup" busy={busy} onSubmit={(p) => void unlock(p)} onCancel={reset} />
        </>
      ) : (
        <div className="row">
          <button
            type="button"
            className="btn"
            onClick={() => {
              reset()
              setCreating(true)
            }}
          >
            Create encrypted backup
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => input.current?.click()}>
            Restore backup
          </button>
        </div>
      )}
      <input ref={input} type="file" accept=".prosper,.json,application/json" hidden onChange={pick} aria-label="Backup file" />
      {message && (
        <p className={message.error ? 'note model__error' : 'note'} role={message.error ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}
      {review && (
        <RestoreReview
          key={review.parsed.exportedAt ?? review.source}
          parsed={review.parsed}
          source={review.source}
          onClose={reset}
          onDone={(text) => {
            reset()
            setMessage({ text })
          }}
        />
      )}
    </section>
  )
}
