import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router'
import { addEntry, listEntriesForDate } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { draftFromReference } from '../../domain/entryDraft'
import type { JournalEntry } from '../../domain/journal'
import { buildWaterEntry } from '../../domain/manualEntry'
import { formatVolume, hydrationShortcuts } from '../../domain/measurement'
import { summarize } from '../../domain/summary'
import { formatDay, toLocalDate } from '../../lib/dates'
import { DaySummaryCard } from '../../ui/DaySummaryCard'
import { DayEntries } from '../journal/DayEntries'
import { relogDraft } from '../../domain/saved'
import { EntryForm } from '../journal/EntryForm'
import { UnfinishedMeal } from '../journal/MealEditor'
import { QuickLog } from './QuickLog'
import { FuelingTodayCard } from '../fueling/FuelingTodayCard'
import { CoachTodayCard } from '../coach/CoachTodayCard'

function greeting(name?: string): string {
  const h = new Date().getHours()
  const g = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  return name ? `${g}, ${name}` : g
}

export function TodayPage() {
  const today = toLocalDate()
  const settings = useSettings()
  const entries = useLiveQuery(() => listEntriesForDate(today), [today])
  // One form at a time: a new entry, or a re-log of a favorite or recent food.
  const [form, setForm] = useState<{ key: number; entry?: JournalEntry } | null>(null)
  const open = (entry?: JournalEntry) => setForm({ key: Date.now(), entry })
  const close = () => setForm(null)

  return (
    <div className="page">
      <header>
        <h1 className="page__title">{greeting(settings.profile?.name)}</h1>
        <p className="page__subtitle">{formatDay(today)}</p>
      </header>

      <UnfinishedMeal />

      {/* 1I-A: logging actions first, so logging and scanning stay one tap away in every theme and view. */}
      <div className="today-actions">
        <div className="row">
          <button type="button" className="btn" onClick={() => (form ? close() : open())} aria-expanded={Boolean(form)}>
            {form ? 'Close' : 'Log food or drink'}
          </button>
          <Link className="btn btn--secondary" to="/scan">
            Scan
          </Link>
        </div>
        <div className="row" role="group" aria-label="Add water">
          {hydrationShortcuts(settings).map((ml) => (
            <button key={ml} type="button" className="btn btn--gold" onClick={() => void addEntry(buildWaterEntry(ml))}>
              + {formatVolume(ml, settings.measurement).text} water
            </button>
          ))}
        </div>
      </div>

      {form && (
        <section className="card" aria-label="New entry">
          <EntryForm
            key={form.key}
            mode="new"
            prior={form.entry}
            initial={form.entry ? relogDraft(form.entry) : draftFromReference('', undefined, { system: settings.measurement })}
            showActivity={settings.showActivityContext}
            onSaved={close}
            onCancel={close}
          />
        </section>
      )}

      <DaySummaryCard summary={summarize(entries ?? [])} system={settings.measurement} link="/nutrition" />

      <FuelingTodayCard />

      {!form && <QuickLog onPick={open} />}

      <CoachTodayCard />

      <section aria-labelledby="today-entries">
        <h2 id="today-entries" className="card__title">Today's journal</h2>
        <DayEntries date={today} empty="Nothing logged yet today. Every entry helps you understand what fuels you." />
      </section>
    </div>
  )
}
