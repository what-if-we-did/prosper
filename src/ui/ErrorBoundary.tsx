import { Component, useState, type ReactNode } from 'react'
import { downloadBackup } from './downloadBackup'

/**
 * Keeps a rendering error from blanking the app. Offers reload and backup only:
 * nothing here changes or deletes records. `resetKey` (the path) clears the
 * error on navigation.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: boolean; key?: string }> {
  state: { failed: boolean; key?: string } = { failed: false, key: this.props.resetKey }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  static getDerivedStateFromProps(props: { resetKey?: string }, state: { key?: string }) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey }
  }

  render() {
    return this.state.failed ? <Fallback /> : this.props.children
  }
}

function Fallback() {
  const [notice, setNotice] = useState<string | null>(null)
  return (
    <section className="card" role="alert">
      <h1 className="card__title">Something went wrong on this screen</h1>
      <p>Your records are still saved on this device. Reload to try again, and save a backup if this keeps happening.</p>
      <div className="row">
        <button type="button" className="btn" onClick={() => window.location.reload()}>Reload</button>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => void downloadBackup().then(() => setNotice('Backup file created.'), () => setNotice('The backup couldn’t be created. Nothing was changed.'))}
        >
          Save a backup (not encrypted)
        </button>
      </div>
      {notice && <p className="note" role="status">{notice}</p>}
    </section>
  )
}
