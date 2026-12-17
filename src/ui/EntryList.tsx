import type React from 'react'
import { ACTIVITY_TIMING_LABELS, type JournalEntry } from '../domain/journal'
import { formatServing, formatVolume, type MeasurementSystem } from '../domain/measurement'
import { nutrientOf } from '../domain/nutrients'
import { formatTime } from '../lib/dates'
import { ValueText } from './ValueText'


export function EntryList({
  entries,
  onDelete,
  onSelect,
  system,
}: {
  entries: JournalEntry[]
  system: MeasurementSystem
  onDelete?: (id: string) => void
  /** Tap an entry to edit it. */
  onSelect?: (e: JournalEntry) => void
}) {
  return (
    <ul className="entries">
      {entries.map((e) => (
        <li key={e.id} className="entry">
          <div
            className={onSelect ? 'entry__main entry--button' : 'entry__main'}
            {...(onSelect && {
              role: 'button',
              tabIndex: 0,
              'aria-label': `Edit ${e.food.name}`,
              onClick: () => onSelect(e),
              onKeyDown: (k: React.KeyboardEvent) => (k.key === 'Enter' || k.key === ' ') && onSelect(e),
            })}
          >
            <div className="entry__name">{e.food.name}</div>
            <div className="entry__meta">
              {formatTime(e.consumedAt)} · {formatServing(e.serving, system)}
              {e.activity && <span className="badge badge--context">{ACTIVITY_TIMING_LABELS[e.activity.timing]}</span>}
            </div>
          </div>
          <div className="entry__meta" style={{ textAlign: 'right' }}>
            {e.kind === 'drink' && e.hydration ? (
              <ValueText value={e.hydration.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, system)} />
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
