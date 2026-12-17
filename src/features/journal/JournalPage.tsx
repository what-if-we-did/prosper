import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useState } from 'react'
import { useSettings } from '../../data/useSettings'
import { draftFromEntry } from '../../domain/entryDraft'
import { deleteEntry, listEntriesBetween } from '../../data/journalRepository'
import type { JournalEntry } from '../../domain/journal'
import { summarize } from '../../domain/summary'
import { formatDay, shiftLocalDate, toLocalDate } from '../../lib/dates'
import { GroupedEntryList } from '../../ui/EntryList'
import { deleteMeal } from '../../data/mealRepository'
import { TotalText } from '../../ui/ValueText'
import { formatVolume } from '../../domain/measurement'
import { EntryForm } from './EntryForm'
import { MealEditor } from './MealEditor'

const DAYS = 14

export function JournalPage() {
  const today = toLocalDate()
  const settings = useSettings()
  const [editing, setEditing] = useState<JournalEntry | null>(null)
  const [editingMeal, setEditingMeal] = useState<string | null>(null)
  const closeMeal = useCallback(() => setEditingMeal(null), [])
  const entries = useLiveQuery(() => listEntriesBetween(shiftLocalDate(today, -(DAYS - 1)), today), [today])

  const byDay = new Map<string, JournalEntry[]>()
  for (const e of entries ?? []) {
    const list = byDay.get(e.localDate) ?? []
    list.unshift(e) // listEntriesBetween is newest-first; show each day oldest-first
    byDay.set(e.localDate, list)
  }

  return (
    <div className="page">
      <header>
        <h1 className="page__title">Journal</h1>
        <p className="page__subtitle">The last {DAYS} days</p>
      </header>
      {entries !== undefined && entries.length === 0 && (
        <p className="empty">Your journal is empty. Log something from Today or Scan to get started.</p>
      )}
      {[...byDay.entries()].map(([day, list]) => {
        const s = summarize(list)
        return (
          <section key={day} aria-label={formatDay(day)}>
            <h2 className="day-heading">
              {formatDay(day)} · <TotalText total={s.nutrients.energy} unit="kcal" /> ·{' '}
              <TotalText total={s.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, settings.measurement)} />
            </h2>
            {editing && list.some((e) => e.id === editing.id) && (
              <section className="card" aria-label="Edit entry">
                <EntryForm
                  key={editing.id + editing.updatedAt}
                  mode="edit"
                  prior={editing}
                  initial={draftFromEntry(editing)}
                  showActivity={settings.showActivityContext}
                  onSaved={() => setEditing(null)}
                  onCancel={() => setEditing(null)}
                />
              </section>
            )}
            {editingMeal && list.some((e) => e.meal?.id === editingMeal) && <MealEditor key={editingMeal} mealId={editingMeal} onDone={closeMeal} />}
            <GroupedEntryList
              entries={list}
              onDelete={deleteEntry}
              onSelect={setEditing}
              onEditMeal={setEditingMeal}
              onDeleteMeal={(id) => void deleteMeal(id)}
              system={settings.measurement}
            />
          </section>
        )
      })}
    </div>
  )
}
