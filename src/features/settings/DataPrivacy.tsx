import { useEffect, useState } from 'react'
import { deleteAthleticData } from '../../data/athleticRepository'
import { deleteAllData, isStoragePersisted, requestPersistentStorage } from '../../data/backup'
import { clearDiagnostics, readDiagnostics } from '../../data/dbRecovery'
import { countEntries } from '../../data/journalRepository'
import { clearCorrections } from '../../data/savedRepository'
import { saveSetting } from '../../data/settingsRepository'
import { lastBackup } from '../../data/storageSafety'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSettings } from '../../data/useSettings'
import { disconnectFolder } from '../../data/folderBackup'
import { formatDay, toLocalDate } from '../../lib/dates'
import { useConfirm } from '../../ui/useConfirm'
import { BackupCard, type Review } from './BackupCard'
import { MoreBackupOptions } from './MoreBackupOptions'
import { SettingsSubpage } from './SettingsPage'

/** Settings → Data & Privacy: local storage, backup and restore, lookups and deletion (overhaul 09). */
export function DataPrivacyPage() {
  const settings = useSettings()
  const count = useLiveQuery(countEntries, [])
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [confirmUi, confirm] = useConfirm()
  const [review, setReview] = useState<Review | null>(null)
  useEffect(() => {
    isStoragePersisted().then(setPersisted, () => {})
  }, [])
  const backup = lastBackup(settings)

  return (
    <SettingsSubpage title="Data & Privacy" subtitle="Everything you log stays on this device. No account, no server.">
      <section className="card form" aria-labelledby="dp-storage">
        <h2 className="card__title" id="dp-storage">
          On this device
        </h2>
        <ul className="capabilities">
          <li>
            <span>Journal entries</span>
            <strong>{count ?? '…'}</strong>
          </li>
          <li>
            <span>Protected from automatic cleanup</span>
            <strong>{persisted === null ? 'Unknown' : persisted ? 'Yes' : 'No'}</strong>
          </li>
          <li>
            <span>Last backup outside this browser</span>
            <strong>{backup ? `${formatDay(toLocalDate(backup.at))}${backup.checked ? ' · checked' : ''}` : 'Never'}</strong>
          </li>
        </ul>
        <p className="note">
          Data lives in this browser’s storage. Protection stops the browser removing it to free space; it does not protect against clearing site data, uninstalling or losing the device. Only a backup file kept elsewhere does. Camera images are never uploaded or kept.
        </p>
        {backup && !backup.checked && <p className="note">Your last backup was handed to your browser to download. Prosper can’t confirm it was saved.</p>}
        {persisted === false && (
          <p className="row">
            <button type="button" className="btn btn--secondary" onClick={() => requestPersistentStorage().then(setPersisted, () => {})}>
              Keep my data
            </button>
          </p>
        )}
        <StorageDiagnostics />
      </section>

      <BackupCard review={review} onReview={setReview} />
      <MoreBackupOptions
        onReview={(r) => {
          setReview(r)
          document.getElementById('dp-backup')?.scrollIntoView?.()
        }}
      />

      <section className="card form" aria-labelledby="dp-lookup">
        <h2 className="card__title" id="dp-lookup">
          Barcode lookups
        </h2>
        <label className="field">
          Product lookups (Open Food Facts; NIH label database for supplements)
          <select value={settings.productLookup} onChange={(e) => saveSetting('productLookup', e.target.value as typeof settings.productLookup)}>
            <option value="ask">Ask each time</option>
            <option value="allowed">Always look up</option>
            <option value="off">Never</option>
          </select>
        </label>
        <p className="note" style={{ marginTop: 0 }}>
          Only the barcode number is sent, and only when allowed. Food results are saved on this device. Supplement lookups save nothing until you confirm the label; a supplement name search sends only the words you type. Set to Never to keep every lookup off.
        </p>
      </section>

      <section className="card form" aria-labelledby="dp-delete">
        <h2 className="card__title" id="dp-delete">
          Reset and delete
        </h2>
        <div className="settings-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={async () => {
              if (await confirm({ title: 'Forget recognition corrections?', body: <p>Suggestions go back to the models’ own order. Your journal is not affected.</p>, action: 'Forget corrections' })) await clearCorrections()
            }}
          >
            Forget recognition corrections
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={async () => {
              if (
                await confirm({
                  title: 'Delete activity schedule?',
                  body: <p>Sessions, competitions, planned meals and session links are deleted. Your food journal is not affected.</p>,
                  action: 'Delete schedule',
                  danger: true,
                })
              )
                await deleteAthleticData()
            }}
          >
            Delete activity schedule
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={async () => {
              if (
                await confirm({
                  title: 'Delete all data?',
                  body: (
                    <>
                      <p>Every journal entry, saved product, favorite, saved meal, activity session, your profile and all settings, the unfinished meal and recovery copies on this device are deleted. Backup files you saved elsewhere are not. This cannot be undone.</p>
                      <p className="note">Back up first if you might want them later.</p>
                    </>
                  ),
                  action: 'Delete everything',
                  danger: true,
                })
              )
              {
                await disconnectFolder()
                await deleteAllData()
              }
            }}
          >
            Delete all data
          </button>
        </div>
      </section>
      {confirmUi}
    </SettingsSubpage>
  )
}

/** Local storage-connection events (names, error types and timings only; no records). For troubleshooting. */
function StorageDiagnostics() {
  const [events, setEvents] = useState(readDiagnostics)
  return (
    <details className="disclose">
      <summary>Storage diagnostics ({events.length})</summary>
      <p className="note">Connection events on this device, to help troubleshoot. No food, supplement or profile details are recorded.</p>
      {events.length ? (
        <ol className="note mono" style={{ fontSize: '0.75rem', paddingLeft: '1.2em' }}>
          {events.slice().reverse().map((e, i) => (
            <li key={i}>{e.at.replace('T', ' ').slice(0, 19)} · {e.event}{e.error ? ` · ${e.error}` : ''}{e.ms !== undefined ? ` · ${e.ms} ms` : ''}{e.hidden ? ' · hidden' : ''}</li>
          ))}
        </ol>
      ) : (
        <p className="note">No events recorded.</p>
      )}
      {events.length > 0 && <button type="button" className="btn btn--ghost" onClick={() => { clearDiagnostics(); setEvents([]) }}>Clear</button>}
    </details>
  )
}
