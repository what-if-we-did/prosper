import { useState } from 'react'
import { previewMerge, restoreBackup, type BackupData, type DraftRow, type ParsedBackup, type Salvage, type Section } from '../../data/backup'
import { useLiveQuery } from '../../data/useLiveQuery'
import { lockVault } from '../../data/vault'
import { formatDay, toLocalDate } from '../../lib/dates'
import { useConfirm } from '../../ui/useConfirm'

const SHOWN = 20
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const SECTION_NAMES: Record<Section, string> = {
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
  mealDrafts: 'Unfinished meal',
}

/** A backup's contents, what would happen, and the restore itself. Nothing is written until confirmed. */
export function RestoreReview({ parsed, source, onClose, onDone }: { parsed: ParsedBackup; source: string; onClose: () => void; onDone: (message: string) => void }) {
  const [recovering, setRecovering] = useState(false)
  const [error, setError] = useState('')
  const salvage = parsed.ok ? undefined : parsed.salvage

  if (!parsed.ok && !salvage) {
    return (
      <div>
        <p className="note model__error" role="alert">
          {parsed.error} Nothing was changed.
        </p>
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          Close
        </button>
      </div>
    )
  }
  if (salvage && !recovering) {
    return (
      <div role="group" aria-label="Damaged backup">
        <p className="note model__error" role="alert">
          This backup has damaged records, so it can’t be restored as it is. Nothing was changed.
        </p>
        <div className="row">
          <button type="button" className="btn btn--secondary" onClick={() => setRecovering(true)}>
            Recover what can be read…
          </button>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    )
  }
  const data = parsed.ok ? parsed.data : salvage!.data
  const drafts = parsed.ok ? parsed.drafts : salvage!.drafts
  return (
    <>
      <Preview data={data} drafts={drafts} salvage={salvage} exportedAt={parsed.exportedAt} source={source} onClose={onClose} onDone={onDone} onError={setError} />
      {error && (
        <p className="note model__error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}

function Preview({ data, drafts, salvage, exportedAt, source, onClose, onDone, onError }: { data: BackupData; drafts: DraftRow[]; salvage?: Salvage; exportedAt?: string; source: string; onClose: () => void; onDone: (m: string) => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [confirmUi, confirm] = useConfirm()
  const options = { drafts, partial: !!salvage, keep: salvage?.keep }
  const merge = useLiveQuery(() => previewMerge(data, { drafts, partial: !!salvage }), [data])
  const skipped = salvage?.skipped ?? []
  // Replacing with no readable entries would only empty the journal.
  const canReplace = !skipped.some((r) => r.section === 'journalEntries') || data.journalEntries.length > 0

  async function apply(mode: 'merge' | 'replace') {
    if (
      mode === 'replace' &&
      !(await confirm({
        title: 'Replace data on this device?',
        body: (
          <>
            <p>Your journal, saved products, favorites, saved meals, schedule and preferences on this device are replaced by the backup. An unfinished meal here is kept.</p>
            {salvage && <p>{count(skipped.length, 'record')} in this file can’t be recovered and won’t be on this device afterwards.</p>}
            <p className="note">A copy of what is here now is kept under Recovery copies.</p>
          </>
        ),
        action: 'Replace with backup',
        danger: true,
      }))
    )
      return
    setBusy(true)
    onError('')
    try {
      lockVault()
      const r = await restoreBackup(data, mode, options)
      onDone(`Restored ${count(r.added, 'entry', 'entries')}${r.skipped ? `, skipped ${r.skipped} already here` : ''}. What was here before is under Recovery copies.`)
    } catch {
      setBusy(false)
      onError('The restore failed, so nothing was changed. Check free storage space and try again.')
    }
  }

  return (
    <div className="card restore-preview" role="group" aria-label="Backup contents">
      <p style={{ marginTop: 0 }}>
        <strong>
          {source}
          {exportedAt ? ` from ${formatDay(toLocalDate(exportedAt))}` : ''}
        </strong>
      </p>
      {salvage && (
        <>
          <p className="note model__error">
            {count(skipped.length, 'record')} can’t be recovered. The rest, shown below, can. Keep the file — it isn’t changed.
          </p>
          <details className="disclose" open>
            <summary>What will be left out</summary>
            <ul className="note">
              {skipped.slice(0, SHOWN).map((r, i) => (
                <li key={i}>
                  {SECTION_NAMES[r.section]}: {r.label} <span className="mono">({r.reason})</span>
                </li>
              ))}
              {skipped.length > SHOWN && <li>…and {skipped.length - SHOWN} more.</li>}
            </ul>
          </details>
          {salvage.notes.length > 0 && (
            <ul className="note">
              {salvage.notes.slice(0, SHOWN).map((n, i) => (
                <li key={i}>{n}</li>
              ))}
              {salvage.notes.length > SHOWN && <li>…and {salvage.notes.length - SHOWN} more.</li>}
            </ul>
          )}
        </>
      )}
      <ul className="capabilities">
        <li>
          <span>Journal entries</span>
          <strong>{data.journalEntries.length}</strong>
        </li>
        <li>
          <span>Saved products</span>
          <strong>{data.products.length}</strong>
        </li>
        <li>
          <span>Favorites and saved meals</span>
          <strong>
            {data.favorites.length} · {data.mealTemplates.length}
          </strong>
        </li>
        <li>
          <span>Sessions and competitions</span>
          <strong>
            {data.activityPlans.length} · {data.competitions.length}
          </strong>
        </li>
        <li>
          <span>Planned items</span>
          <strong>{data.plannedFueling.length}</strong>
        </li>
        <li>
          <span>Supplements taken · saved · routines</span>
          <strong>
            {data.journalEntries.filter((e) => e.kind === 'supplement').length} · {data.products.filter((p) => p.kind === 'supplement').length} · {data.supplementRoutines.length}
          </strong>
        </li>
        <li>
          <span>Profile</span>
          <strong>{data.settings.some((s) => s.key === 'profile' && s.value) ? 'Included' : 'Not included'}</strong>
        </li>
      </ul>
      {merge && (
        <p className="note">
          <strong>Merge</strong> adds {count(merge.newEntries, 'new entry', 'new entries')} and anything else missing here, and leaves {merge.alreadyHere} already here unchanged. Your preferences stay.
          {merge.updatedProducts > 0 && ` ${count(merge.updatedProducts, 'saved product')} will take the newer version from the file.`}
          {merge.keepsDraft && ' Your unfinished meal stays; the one in the file is not added.'}
        </p>
      )}
      <p className="note">Replace swaps this device’s data for the backup. If a restore fails, nothing is changed.</p>
      <div className="row">
        <button type="button" className="btn" disabled={busy} onClick={() => apply('merge')}>
          Merge
        </button>
        {canReplace && (
          <button type="button" className="btn btn--danger" disabled={busy} onClick={() => apply('replace')}>
            Replace…
          </button>
        )}
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
      {confirmUi}
    </div>
  )
}
