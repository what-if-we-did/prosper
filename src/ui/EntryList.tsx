import type React from 'react'
import { ACTIVITY_TIMING_LABELS, type JournalEntry } from '../domain/journal'
import { formatServing, formatVolume, type MeasurementSystem } from '../domain/measurement'
import { groupEntries } from '../domain/meal'
import { nutrientOf } from '../domain/nutrients'
import { summarize } from '../domain/summary'
import { formatTime } from '../lib/dates'
import { formatSupplementAmount, isSupplementUnit } from '../domain/supplement'
import { TotalText, ValueText } from './ValueText'

const OCCASION_LABEL: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack', other: 'Meal' }

/**
 * Entries with meals grouped: a meal shows its items' combined energy
 * (computed from the items, never stored) and expands to the items, each
 * still editable on its own.
 */
export function GroupedEntryList({
  entries,
  system,
  onDelete,
  onSelect,
  onEditMeal,
  onDeleteMeal,
  onRelogMeal,
  onSaveMeal,
  openMeals,
}: {
  entries: JournalEntry[]
  system: MeasurementSystem
  onDelete?: (id: string) => void
  onSelect?: (e: JournalEntry) => void
  onEditMeal?: (mealId: string) => void
  onDeleteMeal?: (mealId: string) => void
  /** Log the whole meal again now (opens a review). */
  onRelogMeal?: (entries: JournalEntry[]) => void
  /** Keep the meal as a reusable saved meal. */
  onSaveMeal?: (entries: JournalEntry[]) => void
  /** Meal groups start expanded. */
  openMeals?: boolean
}) {
  const groups = groupEntries(entries)
  return (
    <ul className="entries">
      {groups.map((g) =>
        g.type === 'entry' ? (
          <EntryRows key={g.entry.id} entries={[g.entry]} system={system} onDelete={onDelete} onSelect={onSelect} />
        ) : (
          <li key={g.id} className="entry entry--meal">
            <details className="meal-group" open={openMeals}>
              <summary>
                <span className="entry__main">
                  <span className="entry__name">{OCCASION_LABEL[g.entries[0].occasion ?? 'other']}</span>
                  <span className="entry__meta"> {formatTime(g.entries[0].consumedAt)} · {g.entries.length} items · {g.entries.map((e) => e.food.name).slice(0, 3).join(', ')}{g.entries.length > 3 ? '…' : ''}</span>
                </span>
                <span className="entry__meta"><TotalText total={summarize(g.entries).nutrients.energy} unit="kcal" /></span>
              </summary>
              <ul className="entries meal-group__items">
                <EntryRows entries={g.entries} system={system} onDelete={onDelete} onSelect={onSelect} />
              </ul>
              {(onEditMeal || onDeleteMeal || onRelogMeal || onSaveMeal) && (
                <div className="row">
                  {onRelogMeal && <button type="button" className="btn btn--ghost" onClick={() => onRelogMeal(g.entries)}>Log again</button>}
                  {onSaveMeal && <button type="button" className="btn btn--ghost" onClick={() => onSaveMeal(g.entries)}>Save as meal</button>}
                  {onEditMeal && <button type="button" className="btn btn--ghost" onClick={() => onEditMeal(g.id)}>Edit meal</button>}
                  {onDeleteMeal && (
                    <button type="button" className="btn btn--ghost" onClick={() => onDeleteMeal(g.id)}>
                      Delete meal
                    </button>
                  )}
                </div>
              )}
            </details>
          </li>
        ),
      )}
    </ul>
  )
}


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
      <EntryRows entries={entries} system={system} onDelete={onDelete} onSelect={onSelect} />
    </ul>
  )
}

function EntryRows({
  entries,
  onDelete,
  onSelect,
  system,
}: {
  entries: JournalEntry[]
  system: MeasurementSystem
  onDelete?: (id: string) => void
  onSelect?: (e: JournalEntry) => void
}) {
  return (
    <>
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
              {formatTime(e.consumedAt)} · {e.kind === 'supplement' && isSupplementUnit(e.serving.unit) ? formatSupplementAmount(e.serving.quantity, e.serving.unit) : formatServing(e.serving, system)}
              {e.kind === 'supplement' && <span className="badge badge--supplement">Supplement</span>}
              {e.activity && <span className="badge badge--context">{ACTIVITY_TIMING_LABELS[e.activity.timing]}</span>}
            </div>
          </div>
          <div className="entry__meta" style={{ textAlign: 'right' }}>
            {e.kind === 'supplement' ? (
              <span>{Object.keys(e.nutrients).length ? `${Object.keys(e.nutrients).length} nutrients` : 'Not totalled'}</span>
            ) : e.kind === 'drink' && e.hydration ? (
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
    </>
  )
}
