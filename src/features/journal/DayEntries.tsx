import { useLiveQuery } from '../../data/useLiveQuery'
import { useCallback, useEffect, useRef, useState } from 'react'
import { listEntriesForDate } from '../../data/journalRepository'
import { isFavorite, templateFromEntries, toggleFavorite } from '../../data/savedRepository'
import { deleteEntryUndoable, deleteMealUndoable } from '../../data/undo'
import { useSettings } from '../../data/useSettings'
import { draftFromEntry } from '../../domain/entryDraft'
import type { JournalEntry } from '../../domain/journal'
import { defaultTemplateName, itemFromEntry, mealFromItems, relogDraft } from '../../domain/saved'
import { newId } from '../../lib/id'
import { GroupedEntryList } from '../../ui/EntryList'
import { EntryForm } from './EntryForm'
import { MealEditor } from './MealEditor'
import { RelogMeal } from './RelogMeal'
import { SupplementForm } from '../supplements/SupplementForm'
import { draftFromEntry as supplementDraft } from '../supplements/draft'

/**
 * One day's journal with everything you can do to it: edit an entry (and log
 * it again or favorite it from there), edit / delete / re-log a meal or keep
 * it as a saved meal. Deletes can be undone for a few seconds.
 */
export function DayEntries({ date, empty, filter, openMeals }: { date: string; empty: string; /** Meal groups start expanded (inside an already-collapsible Visual group). */ openMeals?: boolean; /** Show only some of the day's entries (Visual meal groups). */ filter?: (e: JournalEntry) => boolean }) {
  const settings = useSettings()
  const all = useLiveQuery(() => listEntriesForDate(date), [date])
  const entries = all && filter ? all.filter(filter) : all
  const [selected, setSelected] = useState<{ entry: JournalEntry; mode: 'edit' | 'new' } | null>(null)
  const [editingMeal, setEditingMeal] = useState<string | null>(null)
  const [relog, setRelog] = useState<JournalEntry[] | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const editor = useRef<HTMLElement>(null)
  useEffect(() => {
    if (openMeals && selected) editor.current?.scrollIntoView({ block: 'start' })
  }, [openMeals, selected])
  const closeMeal = useCallback(() => setEditingMeal(null), [])
  const favorite = useLiveQuery(() => (selected ? isFavorite(selected.entry) : Promise.resolve(false)), [selected?.entry])

  if (entries === undefined) return null
  if (!entries.length) return <p className="empty">{empty}</p>

  const saveAsMeal = async (list: JournalEntry[]) => {
    const name = window.prompt('Name this saved meal', defaultTemplateName(list))
    if (name === null) return
    await templateFromEntries(name, list)
    setNote(`Saved “${name.trim() || defaultTemplateName(list)}” to your meals.`)
  }

  return (
    <>
      {note && (
        <p className="note" role="status">
          {note}
        </p>
      )}
      {selected && (
        <section ref={editor} className="card" aria-label={selected.mode === 'edit' ? 'Edit entry' : 'Log again'}>
          {selected.mode === 'edit' && (
            <div className="row" style={{ marginBottom: 'var(--space-3)' }}>
              {selected.entry.kind === 'supplement' ? (
                <button type="button" className="btn btn--secondary" onClick={() => setSelected({ entry: selected.entry, mode: 'new' })}>
                  Log again now
                </button>
              ) : (<>
              <button type="button" className="btn btn--secondary" onClick={() => setSelected({ entry: selected.entry, mode: 'new' })}>
                Log again now
              </button>
              <button type="button" className="btn btn--ghost" aria-pressed={favorite} onClick={() => void toggleFavorite(selected.entry)}>
                {favorite ? '★ Favorite' : '☆ Add to favorites'}
              </button>
              </>)}
            </div>
          )}
          {selected.entry.kind === 'supplement' ? (
            <SupplementForm
              key={selected.entry.id + selected.mode + selected.entry.updatedAt}
              mode={selected.mode}
              prior={selected.mode === 'edit' ? selected.entry : undefined}
              initial={supplementDraft(selected.entry, selected.mode)!}
              onSaved={() => setSelected(null)}
              onCancel={() => setSelected(null)}
            />
          ) : (
          <EntryForm
            key={selected.entry.id + selected.mode + selected.entry.updatedAt}
            mode={selected.mode}
            prior={selected.entry}
            initial={selected.mode === 'edit' ? draftFromEntry(selected.entry) : relogDraft(selected.entry)}
            showActivity={settings.showActivityContext}
            onSaved={() => setSelected(null)}
            onCancel={() => setSelected(null)}
          />
          )}
        </section>
      )}
      {editingMeal && <MealEditor key={editingMeal} mealId={editingMeal} onDone={closeMeal} />}
      {relog && (
        <RelogMeal
          key={relog[0].id}
          initial={mealFromItems(relog.map(itemFromEntry), { meal: newId(), item: newId }, { occasion: relog[0].occasion })}
          onDone={() => setRelog(null)}
        />
      )}
      <GroupedEntryList
        entries={entries}
        onDelete={(id) => void deleteEntryUndoable(id)}
        onSelect={(entry) => setSelected({ entry, mode: 'edit' })}
        onEditMeal={(id) => {
          setSelected(null)
          setEditingMeal(id)
        }}
        onDeleteMeal={(id) => void deleteMealUndoable(id)}
        onRelogMeal={(list) => {
          setSelected(null)
          setRelog(list)
        }}
        onSaveMeal={(list) => void saveAsMeal(list)}
        system={settings.measurement}
        openMeals={openMeals}
      />
    </>
  )
}
