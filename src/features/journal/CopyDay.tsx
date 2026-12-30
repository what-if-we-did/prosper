import { useState } from 'react'
import { addEntries } from '../../data/journalRepository'
import { offerUndoLog } from '../../data/undo'
import type { JournalEntry } from '../../domain/journal'
import { copyDay } from '../../domain/usuals'
import { newId } from '../../lib/id'
import { useSaveError } from '../../ui/useSaveError'

/** Log a past day's food and drink again today, with Undo. */
export function CopyDay({ entries, onDone }: { entries: JournalEntry[]; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const { error, attempt } = useSaveError()
  const food = entries.filter((e) => e.kind !== 'supplement')
  if (!food.length) return null
  async function copy() {
    setBusy(true)
    await attempt('That couldn’t be saved. Nothing was logged; try again.', async () => {
      const rows = await addEntries(copyDay(food, new Date(), newId))
      offerUndoLog(rows, `Logged ${rows.length} again`)
      onDone()
    })
    setBusy(false)
  }
  return (
    <>
      <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void copy()}>
        Log this day again today ({food.length})
      </button>
      {error && (
        <p className="note model__error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
