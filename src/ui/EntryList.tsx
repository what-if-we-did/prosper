import { ACTIVITY_TIMING_LABELS, type JournalEntry } from '../domain/journal'
import { nutrientOf } from '../domain/nutrients'
import { formatTime } from '../lib/dates'
import { ValueText } from './ValueText'


export function EntryList({ entries, onDelete }: { entries: JournalEntry[]; onDelete?: (id: string) => void }) {
  return (
    <ul className="entries">
      {entries.map((e) => (
        <li key={e.id} className="entry">
          <div className="entry__main">
            <div className="entry__name">{e.food.name}</div>
            <div className="entry__meta">
              {formatTime(e.consumedAt)} · {e.serving.quantity} {e.serving.unit}
              {e.activity && <span className="badge badge--context">{ACTIVITY_TIMING_LABELS[e.activity.timing]}</span>}
            </div>
          </div>
          <div className="entry__meta" style={{ textAlign: 'right' }}>
            {e.kind === 'drink' && e.hydration ? (
              <ValueText value={e.hydration.fluidMl} unit="ml" />
            ) : (
              <ValueText value={nutrientOf(e.nutrients, 'energy')} unit="kcal" />
            )}
          </div>
          {onDelete && (
            <button type="button" className="btn btn--ghost" onClick={() => onDelete(e.id)} aria-label={`Remove ${e.food.name}`}>
              ✕
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
