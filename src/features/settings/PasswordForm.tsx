import { useState, type FormEvent } from 'react'
import { MIN_PASSWORD } from '../../data/vault'

/**
 * Password entry for protected backups. `create` asks twice and enforces the
 * minimum length. The values are read once and cleared; nothing keeps them.
 */
export function PasswordForm({ create, action, busy, onSubmit, onCancel }: { create?: boolean; action: string; busy?: boolean; onSubmit: (password: string) => void; onCancel: () => void }) {
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = e.currentTarget.elements
    const password = (fields.namedItem('password') as HTMLInputElement).value
    const repeat = (fields.namedItem('repeat') as HTMLInputElement | null)?.value
    if (!password) return setError('Enter the password.')
    if (create && password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`)
    if (create && password !== repeat) return setError('The passwords don’t match.')
    setError('')
    e.currentTarget.reset()
    onSubmit(password)
  }

  const type = show ? 'text' : 'password'
  const autoComplete = create ? 'new-password' : 'current-password'
  return (
    <form className="form" onSubmit={submit} noValidate>
      {create && (
        <p className="note">
          <strong>If you forget this password, the backup can’t be opened.</strong> Nobody can reset it. Write it down somewhere safe.
        </p>
      )}
      <label className="field">
        {create ? `New password (${MIN_PASSWORD} or more characters)` : 'Backup password'}
        <input name="password" type={type} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} />
      </label>
      {create && (
        <label className="field">
          Type it again
          <input name="repeat" type={type} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} />
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password
      </label>
      {error && (
        <p className="note model__error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Working…' : action}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
