import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { deleteAllData, exportAll, isStoragePersisted, requestPersistentStorage } from '../../data/backup'
import { countEntries } from '../../data/journalRepository'
import { saveSetting } from '../../data/settingsRepository'
import { useSettings } from '../../data/useSettings'
import { toLocalDate } from '../../lib/dates'

const REPO_URL = 'https://github.com/what-if-we-did/prosper'

export function SettingsPage() {
  const settings = useSettings()
  const count = useLiveQuery(countEntries, [], 0)
  const [persisted, setPersisted] = useState<boolean | null>(null)

  useEffect(() => {
    isStoragePersisted().then(setPersisted)
  }, [])

  async function download() {
    const blob = await exportAll()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `prosper-${toLocalDate()}.prosper-export.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function wipe() {
    if (window.confirm('Delete every journal entry and setting stored on this device? This cannot be undone.')) {
      await deleteAllData()
    }
  }

  return (
    <div className="page">
      <header>
        <h1 className="page__title">Settings</h1>
      </header>

      <section className="card form" aria-labelledby="look-title">
        <h2 className="card__title" id="look-title">Appearance</h2>
        <div className="row" role="radiogroup" aria-label="Appearance">
          {(['system', 'light', 'dark'] as const).map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={settings.appearance === a}
              className={settings.appearance === a ? 'btn' : 'btn btn--secondary'}
              onClick={() => saveSetting('appearance', a)}
            >
              {a === 'system' ? 'System' : a === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
      </section>

      <section className="card form" aria-labelledby="prefs-title">
        <h2 className="card__title" id="prefs-title">Logging</h2>
        <label className="field">
          Quick water amount (ml)
          <select
            value={settings.quickWaterMl}
            onChange={(e) => saveSetting('quickWaterMl', Number(e.target.value))}
          >
            {[150, 200, 250, 330, 500, 750].map((ml) => (
              <option key={ml} value={ml}>{ml} ml</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.showActivityContext}
            onChange={(e) => saveSetting('showActivityContext', e.target.checked)}
          />
          Show optional training context when logging
        </label>
      </section>

      <section className="card form" aria-labelledby="data-title">
        <h2 className="card__title" id="data-title">Your data</h2>
        <p className="note" style={{ marginTop: 0 }}>
          Everything you log is stored only on this device. Prosper has no account and no server.
        </p>
        <ul className="capabilities">
          <li><span>Journal entries</span><strong>{count}</strong></li>
          <li>
            <span>Protected from automatic cleanup</span>
            <strong>{persisted === null ? 'Unknown' : persisted ? 'Yes' : 'No'}</strong>
          </li>
        </ul>
        <div className="row">
          {persisted === false && (
            <button type="button" className="btn btn--secondary" onClick={() => requestPersistentStorage().then(setPersisted)}>
              Keep my data
            </button>
          )}
          <button type="button" className="btn btn--secondary" onClick={download}>Export</button>
          <button type="button" className="btn btn--danger" onClick={wipe}>Delete all data</button>
        </div>
      </section>

      <section className="card" aria-labelledby="about-title">
        <h2 className="card__title" id="about-title">About</h2>
        <p style={{ margin: 0 }}>
          <strong>Prosper</strong> {__APP_VERSION__} — Nourish your potential.
        </p>
        <p className="note">
          By What If We Did. <a href={`${REPO_URL}/blob/main/THIRD_PARTY_LICENSES.md`}>Open-source licences</a>
        </p>
      </section>
    </div>
  )
}
