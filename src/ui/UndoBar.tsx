import { useEffect, useState } from 'react'
import { dismissUndo, subscribeUndo, undoDelete, type Deleted } from '../data/undo'

/** "Removed … · Undo" for a few seconds after a delete. Quiet: no animation. */
export function UndoBar() {
  const [last, setLast] = useState<Deleted | null>(null)
  useEffect(() => subscribeUndo(setLast), [])
  if (!last) return null
  return (
    <div className="undo" role="status">
      <span>{last.label}</span>
      <button type="button" className="btn btn--secondary" onClick={() => void undoDelete()}>
        Undo
      </button>
      <button type="button" className="btn btn--ghost" aria-label="Dismiss" onClick={dismissUndo}>
        ✕
      </button>
    </div>
  )
}
