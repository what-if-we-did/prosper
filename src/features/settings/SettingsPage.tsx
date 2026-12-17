import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  createBackup,
  deleteAllData,
  isStoragePersisted,
  markBackedUp,
  parseBackup,
  requestPersistentStorage,
  restoreBackup,
  type BackupData,
} from '../../data/backup'
import { countEntries } from '../../data/journalRepository'
import { saveSetting } from '../../data/settingsRepository'
import { useSettings } from '../../data/useSettings'
import { formatDay, toLocalDate } from '../../lib/dates'
import { RecognitionSettings } from './RecognitionSettings'
import { AppearanceSettings, HydrationSettings } from './AppearanceSettings'
import { ProfileSettings } from './ProfileSettings'
import { deleteAthleticData } from '../../data/athleticRepository'
import { clearCorrections } from '../../data/savedRepository'
import { applyUpdate, checkForUpdate, subscribeUpdates, type UpdateState } from '../../app/appUpdate'

const REPO_URL = 'https://github.com/what-if-we-did/prosper'

export function SettingsPage() {
  const settings = useSettings()
  const count = useLiveQuery(countEntries, [], 0)
  const [persisted, setPersisted] = useState<boolean | null>(null)

  useEffect(() => {
    isStoragePersisted().then(setPersisted)
  }, [])

  const fileInput = useRef<HTMLInputElement>(null)
  const [restore, setRestore] = useState<
    | { kind: 'ready'; data: BackupData; exportedAt?: string }
    | { kind: 'error' | 'done'; message: string }
    | null
  >(null)

  async function backUp() {
    const blob = await createBackup()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `prosper-backup-${toLocalDate()}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    await markBackedUp()
  }

  async function pickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 50e6) return setRestore({ kind: 'error', message: 'That file is too large to be a Prosper backup.' })
    const parsed = parseBackup(await file.text())
    setRestore(parsed.ok ? { kind: 'ready', data: parsed.data, exportedAt: parsed.exportedAt } : { kind: 'error', message: parsed.error })
  }

  async function apply(mode: 'merge' | 'replace') {
    if (restore?.kind !== 'ready') return
    if (mode === 'replace' && !window.confirm('Replace all journal entries, saved products and preferences on this device with this backup?')) return
    try {
      const r = await restoreBackup(restore.data, mode)
      setRestore({ kind: 'done', message: `Restored ${r.added} entries${r.skipped ? `, skipped ${r.skipped} already here` : ''}.` })
    } catch {
      setRestore({ kind: 'error', message: 'Restore failed. Nothing was changed.' })
    }
  }

  async function wipe() {
    if (window.confirm('Delete every journal entry, saved product, favorite, saved meal, activity session, your profile and all settings stored on this device? This cannot be undone.')) {
      await deleteAllData()
    }
  }

  return (
    <div className="page">
      <header>
        <h1 className="page__title">Settings</h1>
      </header>

      <AppearanceSettings />

      <ProfileSettings />

      <section className="card form" aria-labelledby="units-title">
        <h2 className="card__title" id="units-title">Measurements</h2>
        <div className="row" role="radiogroup" aria-label="Measurements">
          {(['us', 'metric'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={settings.measurement === m}
              className={settings.measurement === m ? 'btn' : 'btn btn--secondary'}
              onClick={() => saveSetting('measurement', m)}
            >
              {m === 'us' ? 'US customary' : 'Metric'}
            </button>
          ))}
        </div>
        <p className="note" style={{ marginTop: 0 }}>
          {settings.measurement === 'us' ? 'fl oz for drinks; oz and lb for food; cups and spoons for volume.' : 'mL and L for drinks; g and kg for food.'} Nutrients
          stay in kcal, g, mg and µg. Changing this never changes what you’ve logged.
        </p>
      </section>

      <section className="card form" aria-labelledby="logging-title">
        <h2 className="card__title" id="logging-title">Food Logging</h2>
        <div className="row" role="radiogroup" aria-label="Food logging">
          {(['single', 'multiple'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={settings.loggingMode === m}
              className={settings.loggingMode === m ? 'btn' : 'btn btn--secondary'}
              onClick={() => saveSetting('loggingMode', m)}
            >
              {m === 'single' ? 'Single item' : 'Multiple items'}
            </button>
          ))}
        </div>
        <p className="note" style={{ marginTop: 0 }}>
          {settings.loggingMode === 'single'
            ? 'Each scanned food or drink is saved on its own.'
            : 'Scan several foods and drinks — or a whole plate — then review and save them together as one meal.'}{' '}
          You can also switch on the Scan page.
        </p>
      </section>

      <section className="card form" aria-labelledby="prefs-title">
        <h2 className="card__title" id="prefs-title">Logging</h2>
        <HydrationSettings />
        {!settings.profile && (
          <label className="check">
            <input
              type="checkbox"
              checked={settings.showActivityContext}
              onChange={(e) => saveSetting('showActivityContext', e.target.checked)}
            />
            Show optional training context when logging
          </label>
        )}
      </section>

      <section className="card" aria-labelledby="guidance-title">
        <h2 className="card__title" id="guidance-title">Nutrition Guidance</h2>
        <p className="note">
          {settings.coach?.enabled === false ? 'Off.' : 'Quiet, optional ideas from your own records.'} <Link to="/settings/guidance">Guidance settings</Link>
        </p>
      </section>

      <RecognitionSettings />

      <section className="card form" aria-labelledby="data-title">
        <h2 className="card__title" id="data-title">Data &amp; Privacy</h2>
        <p className="note" style={{ marginTop: 0 }}>
          Everything you log stays on this device. No account, no server. Camera images are never uploaded or kept.
        </p>
        <ul className="capabilities">
          <li><span>Journal entries</span><strong>{count}</strong></li>
          <li><span>Last backup</span><strong>{settings.lastBackupAt ? formatDay(toLocalDate(settings.lastBackupAt)) : 'Never'}</strong></li>
          <li>
            <span>Protected from automatic cleanup</span>
            <strong>{persisted === null ? 'Unknown' : persisted ? 'Yes' : 'No'}</strong>
          </li>
        </ul>
        <p className="note">
          Backups contain your private food and health records, favorites and saved meals — and your personal profile if you
          entered one. Backup files are not encrypted: keep them somewhere safe.
        </p>
        <div className="row">
          <button type="button" className="btn" onClick={backUp}>Back Up Data</button>
          <button type="button" className="btn btn--secondary" onClick={() => fileInput.current?.click()}>Restore Data</button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={pickFile} aria-label="Backup file" />
        </div>
        {restore?.kind === 'error' && <p className="note model__error" role="alert">{restore.message}</p>}
        {restore?.kind === 'done' && <p className="note" role="status">{restore.message}</p>}
        {restore?.kind === 'ready' && (
          <div className="card" role="dialog" aria-label="Restore backup">
            <p style={{ marginTop: 0 }}>
              {restore.data.journalEntries.length} entries, {restore.data.products.length} saved products
              {restore.data.activityPlans.length ? `, ${restore.data.activityPlans.length} activity sessions` : ''}
              {restore.exportedAt ? ` · backed up ${formatDay(toLocalDate(restore.exportedAt))}` : ''}
            </p>
            <p className="note">Merge adds what’s new and skips duplicates. Replace erases this device’s journal first.</p>
            <div className="row">
              <button type="button" className="btn" onClick={() => apply('merge')}>Merge</button>
              <button type="button" className="btn btn--danger" onClick={() => apply('replace')}>Replace</button>
              <button type="button" className="btn btn--ghost" onClick={() => setRestore(null)}>Cancel</button>
            </div>
          </div>
        )}
        <label className="field">
          Product lookups (Open Food Facts)
          <select value={settings.productLookup} onChange={(e) => saveSetting('productLookup', e.target.value as typeof settings.productLookup)}>
            <option value="ask">Ask each time</option>
            <option value="allowed">Always look up</option>
            <option value="off">Never</option>
          </select>
        </label>
        <p className="note" style={{ marginTop: 0 }}>Only the barcode number is sent. Results are saved on this device.</p>
        <div className="row">
          {persisted === false && (
            <button type="button" className="btn btn--secondary" onClick={() => requestPersistentStorage().then(setPersisted)}>
              Keep my data
            </button>
          )}
          <button type="button" className="btn btn--ghost" onClick={() => window.confirm('Forget the recognition corrections you made? Suggestions go back to the models’ own order.') && void clearCorrections()}>
            Forget recognition corrections
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => window.confirm('Delete your activity schedule, competitions, planned meals and session links? Your food journal is not affected.') && void deleteAthleticData()}
          >
            Delete activity schedule
          </button>
          <button type="button" className="btn btn--danger" onClick={wipe}>Delete all data</button>
        </div>
      </section>

      <section className="card" aria-labelledby="about-title">
        <h2 className="card__title" id="about-title">About</h2>
        <p style={{ margin: 0 }}>
          <strong>Prosper</strong> {__APP_VERSION__} — Nourish your potential.
        </p>
        <AppVersion />
        <p className="note">
          <Link to="/settings/sources">Science &amp; Data Sources</Link> · By What If We Did. <a href={`${REPO_URL}/blob/main/THIRD_PARTY_LICENSES.md`}>Open-source licences</a>
        </p>
      </section>
    </div>
  )
}

const UPDATE_TEXT: Record<UpdateState, string> = {
  unsupported: 'Updates are managed by the browser.',
  idle: '',
  checking: 'Checking for updates…',
  current: 'You have the latest version.',
  available: 'A new version is ready. Updating restarts Prosper; your journal, settings and models are kept.',
  error: 'Couldn’t check for updates. Try again when online.',
}

/** Build id and a manual update check (the app also checks on its own). */
function AppVersion() {
  const [state, setState] = useState<UpdateState>('idle')
  useEffect(() => subscribeUpdates(setState), [])
  return (
    <>
      <p className="note">
        Build {__APP_BUILD__}
        {UPDATE_TEXT[state] && <> · <span role="status">{UPDATE_TEXT[state]}</span></>}
      </p>
      {state !== 'unsupported' && (
        <div className="row">
          {state === 'available' ? (
            <button type="button" className="btn btn--secondary" onClick={() => void applyUpdate()}>
              Update now
            </button>
          ) : (
            <button type="button" className="btn btn--ghost" disabled={state === 'checking'} onClick={() => void checkForUpdate()}>
              Check for updates
            </button>
          )}
        </div>
      )}
    </>
  )
}
