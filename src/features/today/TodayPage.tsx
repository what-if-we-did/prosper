import { useState } from 'react'
import { useLiveQuery } from '../../data/useLiveQuery'
import { listEntriesForDate } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { macroShare } from '../../domain/nutritionAnalysis'
import { summarize } from '../../domain/summary'
import { formatDay, toLocalDate } from '../../lib/dates'
import { BackupReminder } from '../../ui/BackupReminder'
import { DaySummaryCard } from '../../ui/DaySummaryCard'
import { DayEntries } from '../journal/DayEntries'
import { UnfinishedMeal } from '../journal/MealEditor'
import { FuelingTodayCard } from '../fueling/FuelingTodayCard'
import { useTodayActivity } from '../fueling/useTodayActivity'
import { sessionTitle, timeText } from '../fueling/useFueling'
import { CoachTodayCard } from '../coach/CoachTodayCard'
import { MacroShare } from '../nutrition/shared'
import { TodayRoutines } from '../supplements/Routines'
import { OneTap } from './OneTap'
import { RecentEntriesProvider } from './RecentEntriesProvider'
import { ShortOn } from './ShortOn'
import { Welcome } from './Welcome'
import { WeekRecap } from './WeekRecap'
import { GlanceCard, MealsSummary, NutrientHighlights, QuickActions, SevenDayTrend } from './TodayParts'

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const EMPTY = 'Nothing logged yet today. Every entry helps you understand what fuels you.'

/**
 * Today (overhaul 02). Visual: illustrated greeting, quick actions, an
 * at-a-glance card, meals timeline, activity and ideas.
 * Data: the same records as compact totals, macro split, nutrient highlights,
 * a seven-day trend and lists. Everything shown is what was recorded or
 * scheduled; no targets, budgets or invented meals.
 */
export function TodayPage() {
  return (
    <RecentEntriesProvider>
      <Today />
    </RecentEntriesProvider>
  )
}

function Today() {
  const today = toLocalDate()
  // Not drawn until opened, then kept (an edit in progress must survive closing).
  const [editOpened, setEditOpened] = useState(false)
  const settings = useSettings()
  const entries = useLiveQuery(() => listEntriesForDate(today), [today])
  const activity = useTodayActivity()
  // Not loaded yet (or failed and recovering): never shown as an empty day or zero intake.
  const loaded = entries !== undefined
  const list = entries ?? []
  const summary = summarize(list)
  const pending = (
    <section className="card" aria-busy="true">
      <p className="note" style={{ margin: 0 }} role="status">Loading today’s entries…</p>
    </section>
  )
  const data = settings.view === 'data'
  const name = settings.profile?.name?.trim()
  const activityLine = !activity
    ? null
    : activity.next && activity.sessions.includes(activity.next)
      ? `${sessionTitle(activity.next)} · ${timeText(activity.next.start)}`
      : activity.restDay
        ? 'Rest day'
        : activity.sessions.length
          ? `${activity.sessions.length} ${activity.sessions.length === 1 ? 'session' : 'sessions'} today`
          : 'No activity scheduled'

  return (
    <div className={data ? 'page today today--data' : 'page today'}>
      <header>
        <h1 className="page__title today__greeting">
          {greeting()}
          {name && (
            <>
              ,<span className="today__name"> {name}</span>
            </>
          )}
        </h1>
        <p className="page__subtitle">{formatDay(today)}</p>
      </header>

      <UnfinishedMeal />
      <Welcome />
      <OneTap />
      <ShortOn today={today} />
      <QuickActions />
      <TodayRoutines />

      {data ? (
        <>
          {loaded ? list.length > 0 && (
            <>
              <DaySummaryCard summary={summary} system={settings.measurement} link="/nutrition" />
              <section className="card" aria-labelledby="macro-title">
                <h2 className="card__title" id="macro-title">Macronutrient split</h2>
                <MacroShare share={list.length ? macroShare(list) : null} profile={settings.profile} />
              </section>
              <NutrientHighlights entries={list} />
            </>
          ) : pending}
          <SevenDayTrend today={today} />
          {list.length > 0 && (
            <section className="card" aria-labelledby="today-entries">
              <h2 id="today-entries" className="card__title">Today's meals</h2>
              <DayEntries date={today} empty={EMPTY} />
            </section>
          )}
          <FuelingTodayCard />
          <CoachTodayCard />
        </>
      ) : (
        <>
          {loaded ? (list.length > 0 || activityLine) && <GlanceCard summary={summary} activity={activityLine} /> : pending}
          <CoachTodayCard />
          <div className="today__pair">
            {list.length > 0 && (
            <section className="card" aria-labelledby="today-meals">
              <h2 id="today-meals" className="card__title">Today's meals</h2>
              {loaded ? <MealsSummary entries={list} /> : <p className="note" role="status">Loading…</p>}
              {list.length > 0 && (
                <details className="disclose" onToggle={(e) => e.currentTarget.open && setEditOpened(true)}>
                  <summary>Edit entries</summary>
                  {editOpened && <DayEntries date={today} empty={EMPTY} />}
                </details>
              )}
            </section>
            )}
            <FuelingTodayCard />
          </div>
        </>
      )}
      <WeekRecap today={today} />
      <BackupReminder />
    </div>
  )
}
