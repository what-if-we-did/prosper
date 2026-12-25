import { useLiveQuery } from '../../data/useLiveQuery'
import { useState } from 'react'
import { Link } from 'react-router'
import { searchEntries } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { occasionFor } from '../../domain/entryDraft'
import type { JournalEntry } from '../../domain/journal'
import { formatVolume } from '../../domain/measurement'
import { macroShare } from '../../domain/nutritionAnalysis'
import { summarize } from '../../domain/summary'
import { formatDay, formatTime, shiftLocalDate } from '../../lib/dates'
import { themeById } from '../../styles/themes'
import { ArtBanner } from '../../ui/art'
import { BookIcon, CheckIcon, DropIcon, LeafIcon, PillIcon, UtensilsIcon } from '../../ui/icons'
import { PencilIcon } from '../../ui/icons-scan'
import { Sheet } from '../../ui/Sheet'
import { SubTabs } from '../../ui/SubTabs'
import { TotalText } from '../../ui/ValueText'
import { MacroShare } from '../nutrition/shared'
import { LogSheet } from '../today/TodayParts'
import { DayEntries } from './DayEntries'
import { NutrientCoverage } from './NutrientCoverage'

const TABS = [
  { to: '/journal', label: 'Entries', end: true },
  { to: '/journal/calendar', label: 'Calendar' },
  { to: '/journal/saved', label: 'Saved' },
]
type Group = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'other' | 'drinks' | 'supplements'
const ORDER: Group[] = ['breakfast', 'lunch', 'dinner', 'snack', 'other', 'drinks', 'supplements']
const GROUP_LABEL: Record<Group, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks', other: 'Other', drinks: 'Drinks', supplements: 'Supplements' }

/**
 * Where an entry sits in the Visual day: its meal occasion, else (a drink
 * logged on its own) Drinks, else the occasion its time suggests. Display
 * only: totals always come from `summarize`, so nothing is counted twice.
 */
const groupOf = (e: JournalEntry): Group => (e.kind === 'supplement' ? 'supplements' : e.occasion ?? (e.kind === 'drink' && !e.meal ? 'drinks' : occasionFor(e.consumedAt)))

export function JournalHeader() {
  return (
    <>
      <header>
        <h1 className="page__title">Journal</h1>
        <p className="page__subtitle">What you ate, drank and took, day by day.</p>
      </header>
      <SubTabs label="Journal sections" tabs={TABS} />
    </>
  )
}

/** New entry for the chosen day (shared entry form, favorites, saved meals, recent). */
export function NewEntry({ date, today, className = 'btn' }: { date: string; today: string; className?: string }) {
  const [open, setOpen] = useState(false)
  // A past day gets midday on that day; the time can be changed in the form.
  const consumedAt = date === today ? undefined : new Date(`${date}T12:00`).toISOString()
  return (
    <>
      <button type="button" className={`${className} journal__new`} onClick={() => setOpen(true)}>
        <PencilIcon /> New entry
      </button>
      <Sheet open={open} title={date === today ? 'New entry' : `New entry · ${formatDay(date)}`} onClose={() => setOpen(false)} confirmDiscard>
        <LogSheet consumedAt={consumedAt} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  )
}

export function DayNav({ date, today, go }: { date: string; today: string; go: (d: string) => void }) {
  return (
    <nav className="daynav journal__daynav" aria-label="Choose a day">
      <button type="button" className="btn btn--ghost" aria-label="Previous day" onClick={() => go(shiftLocalDate(date, -1))}>‹</button>
      <label className="daynav__date">
        <span className="visually-hidden">Date</span>
        <input type="date" value={date} max={today} onChange={(e) => /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && go(e.target.value)} />
      </label>
      <button type="button" className="btn btn--ghost" aria-label="Next day" disabled={date >= today} onClick={() => go(shiftLocalDate(date, 1))}>›</button>
      {date !== today && <button type="button" className="btn btn--secondary" onClick={() => go(today)}>Today</button>}
    </nav>
  )
}

/** Search every entry ever logged; a result opens its day. */
export function EntrySearch({ go }: { go: (d: string) => void }) {
  const [q, setQ] = useState('')
  const results = useLiveQuery(() => searchEntries(q), [q])
  return (
    <div className="journal__search">
      <label className="field">
        <span className="visually-hidden">Search your journal</span>
        <input type="search" placeholder="Search past entries, e.g. oatmeal" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {q.trim().length >= 2 && results && (
        <section className="card" aria-label="Search results">
          {results.length ? (
            <ul className="search-results">
              {results.map((e) => (
                <li key={e.id}>
                  <button type="button" className="search-results__row" onClick={() => { setQ(''); go(e.localDate) }}>
                    <span className="entry__name">{e.food.name}</span>
                    <span className="entry__meta">{formatDay(e.localDate)} · {formatTime(e.consumedAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note" style={{ margin: 0 }}>No entries match “{q.trim()}”.</p>
          )}
          {results.length === 50 && <p className="note">Showing the 50 most recent matches.</p>}
        </section>
      )}
    </div>
  )
}

/** Visual: an illustrated day with expandable meal groups, drinks, notes and a factual takeaway. */
export function VisualDay({ date, today, entries }: { date: string; today: string; entries: JournalEntry[] }) {
  const settings = useSettings()
  const system = settings.measurement
  const s = summarize(entries)
  const groups = ORDER.map((g) => ({ g, list: entries.filter((e) => groupOf(e) === g) })).filter((x) => x.list.length)
  const notes = entries.filter((e) => e.notes?.trim())
  const drinks = entries.filter((e) => e.hydration?.fluidMl?.status && e.hydration.fluidMl.status !== 'unknown')

  return (
    <>
      <ArtBanner art={themeById(settings.theme).style.art} title="Your journal" titleId="journal-banner" action={<NewEntry date={date} today={today} />}>
        <p className="note" style={{ margin: 0 }}>{formatDay(date)} · a record of what you ate and drank.</p>
      </ArtBanner>

      {!entries.length ? (
        <p className="empty">{date === today ? 'Nothing logged yet today.' : 'Nothing logged on this day.'}</p>
      ) : (
        <ol className="timeline" aria-label="Day">
          {groups.map(({ g, list }) => (
            <li key={g} className="timeline__item">
              <details className="timeline__card">
                <summary>
                  <span className="timeline__icon" aria-hidden="true">{g === 'drinks' ? <DropIcon /> : g === 'supplements' ? <PillIcon /> : <UtensilsIcon />}</span>
                  <span className="timeline__text">
                    <span className="timeline__title">{GROUP_LABEL[g]}</span>
                    <span className="entry__meta">{formatTime(list[0].consumedAt)} · {list.length} {list.length === 1 ? 'entry' : 'entries'}</span>
                    <span className="timeline__names">{list.map((e) => e.food.name).slice(0, 3).join(', ')}{list.length > 3 ? ` +${list.length - 3}` : ''}</span>
                  </span>
                  <span className="timeline__value">{g === 'supplements' ? <span className="entry__meta">{list.length === 1 ? '1 taken' : `${list.length} taken`}</span> : <TotalText total={summarize(list).nutrients.energy} unit="kcal" />}</span>
                </summary>
                <DayEntries date={date} empty="" openMeals filter={(e) => groupOf(e) === g} />
              </details>
            </li>
          ))}
          <li className="timeline__item">
            <div className="timeline__card timeline__card--static">
              <span className="timeline__icon timeline__icon--fluids" aria-hidden="true"><DropIcon /></span>
              <span className="timeline__text">
                <span className="timeline__title">Hydration</span>
                <span className="entry__meta">{drinks.length} {drinks.length === 1 ? 'entry' : 'entries'} with fluids · each counted once</span>
              </span>
              <span className="timeline__value"><TotalText total={s.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, system)} /></span>
            </div>
          </li>
          {notes.length > 0 && (
            <li className="timeline__item">
              <div className="timeline__card timeline__card--static timeline__card--notes">
                <span className="timeline__icon" aria-hidden="true"><BookIcon /></span>
                <span className="timeline__text">
                  <span className="timeline__title">Notes</span>
                  {notes.map((e) => (
                    <span key={e.id} className="timeline__note"><strong>{e.food.name}:</strong> “{e.notes!.trim()}”</span>
                  ))}
                </span>
              </div>
            </li>
          )}
        </ol>
      )}

      {entries.length > 0 && (
        <section className="card takeaway" aria-labelledby="takeaway-title">
          <h2 className="card__title card__title--icon" id="takeaway-title"><LeafIcon /> Day takeaway</h2>
          <ul className="takeaway__list">
            <li><CheckIcon /> <span>{entries.length} {entries.length === 1 ? 'entry' : 'entries'} logged{groups.length ? ` across ${groups.length} ${groups.length === 1 ? 'group' : 'groups'}` : ''}, {formatTime(entries[0].consumedAt)} to {formatTime(entries[entries.length - 1].consumedAt)}.</span></li>
            <li><CheckIcon /> <span>Recorded: <TotalText total={s.nutrients.energy} unit="kcal" />, <TotalText total={s.nutrients.protein} unit="g" /> protein, <TotalText total={s.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, system)} /> fluids.</span></li>
            {s.nutrients.energy.unknownCount > 0 && <li><CheckIcon /> <span>{s.nutrients.energy.unknownCount} {s.nutrients.energy.unknownCount === 1 ? 'entry has' : 'entries have'} no energy value, so “≥” totals are lower bounds.</span></li>}
          </ul>
          <Link className="note" to="/nutrition">All nutrients →</Link>
        </section>
      )}
    </>
  )
}

/** Data: compact recorded totals, chronological entries and nutrient coverage. */
export function DataDay({ date, today, entries }: { date: string; today: string; entries: JournalEntry[] }) {
  const settings = useSettings()
  const system = settings.measurement
  const s = summarize(entries)
  const n = s.nutrients
  return (
    <>
      <section className="card" aria-label="Recorded totals">
        <div className="card__head">
          <h2 className="card__title">{formatDay(date)}</h2>
          <NewEntry date={date} today={today} />
        </div>
        <div className="stats">
          {([['energy', 'kcal', 'Energy'], ['protein', 'g', 'Protein'], ['carbohydrate', 'g', 'Carbohydrate'], ['fat', 'g', 'Fat'], ['fiber', 'g', 'Fiber']] as const).map(([k, unit, name]) => (
            <div key={k} className="stat"><div className="stat__label">{name}</div><div className="stat__value"><TotalText total={n[k]} unit={unit} /></div></div>
          ))}
          <div className="stat stat--hydration"><div className="stat__label">Fluids</div><div className="stat__value"><TotalText total={s.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, system)} /></div></div>
        </div>
        {entries.length > 0 && <MacroShare share={macroShare(entries)} profile={settings.profile} />}
      </section>
      <section className="card" aria-label="Entries">
        <h2 className="card__title">Entries ({entries.length})</h2>
        <DayEntries date={date} empty={date === today ? 'Nothing logged yet today.' : 'Nothing logged on this day.'} />
      </section>
      {entries.length > 0 && (
        <section className="card" aria-label="Nutrient coverage">
          <h2 className="card__title">Nutrient coverage</h2>
          <p className="note" style={{ marginTop: 0 }}>Totals add up recorded values; an entry without a value is not counted as zero.</p>
          <NutrientCoverage summary={s} count={entries.length} label="Recorded nutrients" totalLabel="Day total" />
          <Link className="note" to="/nutrition">Reference values and trends in Nutrition →</Link>
        </section>
      )}
    </>
  )
}
