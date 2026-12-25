import { useLiveQuery } from '../../data/useLiveQuery'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { deleteAthleticData } from '../../data/athleticRepository'
import { deleteAllData, isStoragePersisted, parseBackup, requestPersistentStorage, restoreBackup, type BackupData, type Salvage } from '../../data/backup'
import { clearDiagnostics, readDiagnostics } from '../../data/dbRecovery'
import { countEntries } from '../../data/journalRepository'
import { clearCorrections } from '../../data/savedRepository'
import { saveSetting } from '../../data/settingsRepository'
import { useSettings } from '../../data/useSettings'
import { formatDay, toLocalDate } from '../../lib/dates'
import { downloadBackup } from '../../ui/downloadBackup'
import { useConfirm } from '../../ui/useConfirm'
import { SettingsSubpage } from './SettingsPage'

const SHOWN = 20
const recordCount = (n: number) => `${n} ${n === 1 ? 'record' : 'records'}`
const SECTION_NAMES: Record<keyof BackupData, string> = {
  journalEntries: 'Journal entry',
  settings: 'Preference',
  products: 'Saved product',
  favorites: 'Favorite',
  mealTemplates: 'Saved meal',
  portionMemory: 'Remembered portion',
  corrections: 'Recognition correction',
  activityPlans: 'Session',
  activityOverrides: 'Session change',
  competitions: 'Competition',
  plannedFueling: 'Planned item',
  entryLinks: 'Session link',
  supplementRoutines: 'Supplement routine',
  routineSkips: 'Skipped routine',
}

/** Settings → Data & Privacy: local storage, backup and restore, lookups and deletion (overhaul 09). */
export function DataPrivacyPage() {
  const settings = useSettings()
  const count = useLiveQuery(countEntries, [])
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [confirmUi, confirm] = useConfirm()
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => {
    isStoragePersisted().then(setPersisted)
  }, [])

  const fileInput = useRef<HTMLInputElement>(null)
  const [restore, setRestore] = useState<{ kind: 'ready'; data: BackupData; salvage?: Salvage; exportedAt?: string } | { kind: 'error' | 'done'; message: string } | null>(null)

  async function backUp() {
    try {
      await downloadBackup()
      setNotice('Backup file created. Keep it somewhere safe: it isn’t encrypted.')
    } catch {
      setNotice('The backup couldn’t be created. Nothing was changed; try again.')
    }
  }

  async function pickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 50e6) return setRestore({ kind: 'error', message: 'That file is too large to be a Prosper backup.' })
    const parsed = parseBackup(await file.text())
    setRestore(
      parsed.ok
        ? { kind: 'ready', data: parsed.data, exportedAt: parsed.exportedAt }
        : parsed.salvage
          ? { kind: 'ready', data: parsed.salvage.data, salvage: parsed.salvage, exportedAt: parsed.exportedAt }
          : { kind: 'error', message: parsed.error },
    )
  }

  async function apply(mode: 'merge' | 'replace') {
    if (restore?.kind !== 'ready') return
    if (
      mode === 'replace' &&
      !(await confirm({
        title: 'Replace data on this device?',
        body: (
          <>
            <p>Your journal, saved products, favorites, saved meals, schedule and preferences on this device are replaced by the backup. Consider backing up first.</p>
            {restore.salvage && <p>{recordCount(restore.salvage.skipped.length)} in this file can’t be read and won’t be on this device afterwards.</p>}
          </>
        ),
        action: 'Replace with backup',
        danger: true,
      }))
    )
      return
    try {
      const r = await restoreBackup(restore.data, mode, restore.salvage?.keep)
      setRestore({ kind: 'done', message: `Restored ${r.added} entries${r.skipped ? `, skipped ${r.skipped} already here` : ''}.` })
    } catch {
      setRestore({ kind: 'error', message: 'Restore failed. Nothing was changed.' })
    }
  }

  const d = restore?.kind === 'ready' ? restore.data : null
  const damaged = restore?.kind === 'ready' ? restore.salvage?.skipped : undefined
  // Replacing with no readable entries would only empty the journal.
  const canReplace = !damaged?.some((r) => r.section === 'journalEntries') || (d?.journalEntries.length ?? 0) > 0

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
            <span>Last backup</span>
            <strong>{settings.lastBackupAt ? formatDay(toLocalDate(settings.lastBackupAt)) : 'Never'}</strong>
          </li>
          <li>
            <span>Protected from automatic cleanup</span>
            <strong>{persisted === null ? 'Unknown' : persisted ? 'Yes' : 'No'}</strong>
          </li>
        </ul>
        <p className="note">
          Data lives in this browser’s storage. Clearing site data, uninstalling, or the browser freeing space can remove it, and it isn’t shared between browsers or devices. A recent backup is the only copy
          Prosper can’t lose. Camera images are never uploaded or kept.
        </p>
        {persisted === false && (
          <p className="row">
            <button type="button" className="btn btn--secondary" onClick={() => requestPersistentStorage().then(setPersisted)}>
              Keep my data
            </button>
          </p>
        )}
        <StorageDiagnostics />
      </section>

      <section className="card form" aria-labelledby="dp-backup">
        <h2 className="card__title" id="dp-backup">
          Backup and restore
        </h2>
        <p className="note" style={{ marginTop: 0 }}>
          Backups contain your private food and health records, favorites, saved meals, schedule, competitions, preferences and your profile if you entered one. Backup files are not encrypted.
        </p>
        <div className="row">
          <button type="button" className="btn" onClick={backUp}>
            Back up data
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => fileInput.current?.click()}>
            Restore from file
          </button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={pickFile} aria-label="Backup file" />
        </div>
        {notice && (
          <p className="note" role="status">
            {notice}
          </p>
        )}
        {restore?.kind === 'error' && (
          <p className="note model__error" role="alert">
            {restore.message}
          </p>
        )}
        {restore?.kind === 'done' && (
          <p className="note" role="status">
            {restore.message}
          </p>
        )}
        {d && restore?.kind === 'ready' && (
          <div className="card restore-preview" role="group" aria-label="Backup contents">
            <p style={{ marginTop: 0 }}>
              <strong>Backup{restore.exportedAt ? ` from ${formatDay(toLocalDate(restore.exportedAt))}` : ''}</strong>
            </p>
            {damaged && (
              <div role="alert">
                <p className="note model__error">
                  Part of this file is damaged: {recordCount(damaged.length)} can’t be read. You can restore the rest, shown below. Keep the file — it isn’t changed.
                </p>
                <details className="disclose">
                  <summary>What will be left out</summary>
                  <ul className="note">
                    {damaged.slice(0, SHOWN).map((r, i) => (
                      <li key={i}>
                        {SECTION_NAMES[r.section]}: {r.label} <span className="mono">({r.reason})</span>
                      </li>
                    ))}
                    {damaged.length > SHOWN && <li>…and {damaged.length - SHOWN} more.</li>}
                  </ul>
                </details>
              </div>
            )}
            <ul className="capabilities">
              <li>
                <span>Journal entries</span>
                <strong>{d.journalEntries.length}</strong>
              </li>
              <li>
                <span>Saved products</span>
                <strong>{d.products.length}</strong>
              </li>
              <li>
                <span>Favorites and saved meals</span>
                <strong>
                  {d.favorites.length} · {d.mealTemplates.length}
                </strong>
              </li>
              <li>
                <span>Sessions and competitions</span>
                <strong>
                  {d.activityPlans.length} · {d.competitions.length}
                </strong>
              </li>
              <li>
                <span>Planned items</span>
                <strong>{d.plannedFueling.length}</strong>
              </li>
              <li>
                <span>Supplements taken · saved · routines</span>
                <strong>
                  {d.journalEntries.filter((e) => e.kind === 'supplement').length} · {d.products.filter((p) => p.kind === 'supplement').length} · {d.supplementRoutines.length}
                </strong>
              </li>
            </ul>
            <p className="note">Merge adds what’s new and skips what’s already here. Replace swaps this device’s data for the backup. If a restore fails, nothing is changed.</p>
            <div className="row">
              <button type="button" className="btn" onClick={() => apply('merge')}>
                Merge
              </button>
              {canReplace && (
                <button type="button" className="btn btn--danger" onClick={() => apply('replace')}>
                  Replace…
                </button>
              )}
              <button type="button" className="btn btn--ghost" onClick={() => setRestore(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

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
                      <p>Every journal entry, saved product, favorite, saved meal, activity session, your profile and all settings on this device are deleted. This cannot be undone.</p>
                      <p className="note">Back up first if you might want them later.</p>
                    </>
                  ),
                  action: 'Delete everything',
                  danger: true,
                })
              )
                await deleteAllData()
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
