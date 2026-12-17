import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useState } from 'react'
import { addEntry, deleteEntry, listEntriesForDate } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { buildWaterEntry } from '../../domain/manualEntry'
import { defaultWaterMl, formatVolume } from '../../domain/measurement'
import { summarize } from '../../domain/summary'
import { formatDay, toLocalDate } from '../../lib/dates'
import { DaySummaryCard } from '../../ui/DaySummaryCard'
import { GroupedEntryList } from '../../ui/EntryList'
import { deleteMeal } from '../../data/mealRepository'
import { draftFromEntry, draftFromReference, occasionFor } from '../../domain/entryDraft'
import type { JournalEntry } from '../../domain/journal'
import { EntryForm } from '../journal/EntryForm'
import { RecentFoods } from '../journal/RecentFoods'
import { MealEditor, UnfinishedMeal } from '../journal/MealEditor'

function greeting(): string {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 18) return 'Good afternoon'
  return 'Good evening'
}

/** Re-log a previous entry now, with the same food, portion and reference. */
function relogDraft(e: JournalEntry) {
  const now = new Date().toISOString()
  return { ...draftFromEntry(e), consumedAt: now, occasion: occasionFor(now) }
}

export function TodayPage() {
  const today = toLocalDate()
  const settings = useSettings()
  const entries = useLiveQuery(() => listEntriesForDate(today), [today])
  // One form at a time: a new entry, a re-log of a recent food, or an edit.
  const [form, setForm] = useState<{ key: number; mode: 'new' | 'edit'; entry?: JournalEntry } | null>(null)
  const open = (mode: 'new' | 'edit', entry?: JournalEntry) => setForm({ key: Date.now(), mode, entry })
  const close = () => setForm(null)
  const [editingMeal, setEditingMeal] = useState<string | null>(null)
  const closeMeal = useCallback(() => setEditingMeal(null), [])
  const waterMl = settings.quickWaterMl ?? defaultWaterMl(settings.measurement)

  return (
    <div className="page">
      <header>
        <h1 className="page__title">{greeting()}</h1>
        <p className="page__subtitle">{formatDay(today)}</p>
      </header>

      <UnfinishedMeal />

      <DaySummaryCard summary={summarize(entries ?? [])} system={settings.measurement} />

      <div className="row">
        <button type="button" className="btn" onClick={() => (form ? close() : open('new'))} aria-expanded={Boolean(form)}>
          {form ? 'Close' : 'Log food or drink'}
        </button>
        <button
          type="button"
          className="btn btn--gold"
          onClick={() => addEntry(buildWaterEntry(waterMl))}
        >
          + {formatVolume(waterMl, settings.measurement).text} water
        </button>
      </div>

      {!form && <RecentFoods onPick={(e) => open('new', e)} />}

      {form && (
        <section className="card" aria-label={form.mode === 'edit' ? 'Edit entry' : 'New entry'}>
          <EntryForm
            key={form.key}
            mode={form.mode}
            prior={form.entry}
            initial={
              form.entry
                ? form.mode === 'edit'
                  ? draftFromEntry(form.entry)
                  : relogDraft(form.entry)
                : draftFromReference('', undefined, { system: settings.measurement })
            }
            showActivity={settings.showActivityContext}
            onSaved={close}
            onCancel={close}
          />
        </section>
      )}

      <section aria-labelledby="today-entries">
        <h2 id="today-entries" className="card__title">Today's journal</h2>
        {entries === undefined ? null : entries.length === 0 ? (
          <p className="empty">Nothing logged yet today. Every entry helps you understand what fuels you.</p>
        ) : (
          <>
            {editingMeal && <MealEditor key={editingMeal} mealId={editingMeal} onDone={closeMeal} />}
            <GroupedEntryList
              entries={entries}
              onDelete={deleteEntry}
              onSelect={(e) => open('edit', e)}
              onEditMeal={(id) => {
                close()
                setEditingMeal(id)
              }}
              onDeleteMeal={(id) => void deleteMeal(id)}
              system={settings.measurement}
            />
          </>
        )}
      </section>
    </div>
  )
}
