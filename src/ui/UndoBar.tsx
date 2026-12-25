import { useEffect, useState } from 'react'
import { getEntry } from '../data/journalRepository'
import { dismissUndo, scaleLogged, subscribeUndo, undoDelete, type Deleted } from '../data/undo'
import { useSettings } from '../data/useSettings'
import { draftFromEntry } from '../domain/entryDraft'
import type { JournalEntry } from '../domain/journal'
import { EntryForm } from '../features/journal/EntryForm'
import { Sheet } from './Sheet'

/** "Removed … · Undo" for a few seconds after a delete. Quiet: no animation. */
export function UndoBar() {
  const [last, setLast] = useState<Deleted | null>(null)
  useEffect(() => subscribeUndo(setLast), [])
  const [editing, setEditing] = useState<JournalEntry | null>(null)
  const { showActivityContext } = useSettings()

  async function edit(id: string) {
    const entry = await getEntry(id)
    dismissUndo()
    if (entry) setEditing(entry)
  }

  const bar = last && (
    <div className="undo" role="status">
      <span>{last.label}</span>
      {last.added &&
        ([0.5, 2] as const).map((f) => (
          <button key={f} type="button" className={last.scale === f ? 'btn undo__scale' : 'btn btn--ghost undo__scale'} aria-pressed={last.scale === f} aria-label={f === 2 ? 'Double the portion' : 'Halve the portion'} onClick={() => void scaleLogged(f)}>
            {f === 2 ? '2×' : '½'}
          </button>
        ))}
      {last.added && last.entries.length === 1 && (
        <button type="button" className="btn btn--ghost" onClick={() => void edit(last.entries[0].id)}>
          Edit
        </button>
      )}
      <button type="button" className="btn btn--secondary" onClick={() => void undoDelete()}>
        Undo
      </button>
      <button type="button" className="btn btn--ghost" aria-label="Dismiss" onClick={dismissUndo}>
        ✕
      </button>
    </div>
  )
  return (
    <>
      {bar}
      <Sheet open={!!editing} title="Edit entry" onClose={() => setEditing(null)} confirmDiscard>
        {editing && <EntryForm key={editing.id} mode="edit" prior={editing} initial={draftFromEntry(editing)} showActivity={showActivityContext} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />}
      </Sheet>
    </>
  )
}
