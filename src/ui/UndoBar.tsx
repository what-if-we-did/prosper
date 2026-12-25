import { useEffect, useState } from 'react'
import { dismissUndo, scaleLogged, subscribeUndo, undoDelete, type Deleted } from '../data/undo'

/** "Removed … · Undo" for a few seconds after a delete. Quiet: no animation. */
export function UndoBar() {
  const [last, setLast] = useState<Deleted | null>(null)
  useEffect(() => subscribeUndo(setLast), [])
  if (!last) return null
  return (
    <div className="undo" role="status">
      <span>{last.label}</span>
      {last.added &&
        ([0.5, 2] as const).map((f) => (
          <button key={f} type="button" className={last.scale === f ? 'btn undo__scale' : 'btn btn--ghost undo__scale'} aria-pressed={last.scale === f} aria-label={f === 2 ? 'Double the portion' : 'Halve the portion'} onClick={() => void scaleLogged(f)}>
            {f === 2 ? '2×' : '½'}
          </button>
        ))}
      <button type="button" className="btn btn--secondary" onClick={() => void undoDelete()}>
        Undo
      </button>
      <button type="button" className="btn btn--ghost" aria-label="Dismiss" onClick={dismissUndo}>
        ✕
      </button>
    </div>
  )
}
