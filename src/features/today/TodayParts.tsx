import { analyzePeriod, macroShare } from '../../domain/nutritionAnalysis'
import { FoodBreakdown, NutritionTable } from '../nutrition/NutritionTable'
import { MacroShare } from '../nutrition/shared'
import { newMeal, type MealDraft } from '../../domain/meal'
import { newId } from '../../lib/id'
import { RelogMeal } from '../journal/RelogMeal'
import { useState } from 'react'
import { Link } from 'react-router'
import { addEntry } from '../../data/journalRepository'
import { useSettings } from '../../data/useSettings'
import { referenceFor } from '../../domain/dri/references'
import { draftFromReference, occasionFor } from '../../domain/entryDraft'
import type { JournalEntry, MealOccasion } from '../../domain/journal'
import { buildWaterEntry } from '../../domain/manualEntry'
import { fluidUnitLabel, formatVolume, hydrationShortcuts, mlToFluidInput, parseShortcut } from '../../domain/measurement'
import { nutrientLabel } from '../../domain/nutritionReport'
import { analyzeDay, type TrackedKey } from '../../domain/nutritionAnalysis'
import { relogDraft } from '../../domain/saved'
import type { DaySummary } from '../../domain/summary'
import { formatDay, formatTime, shiftLocalDate, toLocalDate } from '../../lib/dates'
import { CameraIcon, CheckIcon, DropIcon, PillIcon, PlusIcon, UtensilsIcon } from '../../ui/icons'
import { Sheet } from '../../ui/Sheet'
import { useSaveError } from '../../ui/useSaveError'
import { TotalText } from '../../ui/ValueText'
import { EntryForm } from '../journal/EntryForm'
import { DailyChart, Meter, TallyAmount } from '../nutrition/shared'
import { basics, chartPoints, focusKeys, percentText, usePeriod } from '../nutrition/period'
import { QuickLog } from './QuickLog'
import { SupplementLog } from '../supplements/SupplementLog'

/** Historical entries start at local noon. Camera captures always use the current time. */
export function QuickActions({ pastDate }: { pastDate?: string }) {
  const consumedAt = pastDate ? new Date(`${pastDate}T12:00`).toISOString() : undefined
  const [meal, setMeal] = useState<MealDraft | null>(null)
  const [sheet, setSheet] = useState<'water' | 'food' | 'supplement' | null>(null)
  const close = () => setSheet(null)
  if (meal) return <RelogMeal initial={meal} onDone={() => setMeal(null)} />
  return (
    <>
      <nav className="quick-actions" aria-label="Quick actions">
        {pastDate ? (
          <button type="button" className="qa qa--scan" onClick={() => setSheet('food')} aria-haspopup="dialog">
            <UtensilsIcon />
            <span>Log food</span>
          </button>
        ) : <Link className="qa qa--scan" to="/scan?from=/today">
          <CameraIcon />
          <span>Scan</span>
        </Link>}
        <button type="button" className="qa qa--water" onClick={() => setSheet('water')} aria-haspopup="dialog">
          <DropIcon />
          <span>Water</span>
        </button>
        <button type="button" className="qa" onClick={() => {
          const now = consumedAt ?? new Date().toISOString()
          setMeal(newMeal(newId(), now, occasionFor(now)))
        }}>
          <PlusIcon />
          <span>Bulk add</span>
        </button>
        <Link className="qa" to={pastDate ? `/nutrition?date=${pastDate}` : "/nutrition"}>
          <UtensilsIcon />
          <span>Nutrients</span>
        </Link>
        <button type="button" className="btn btn--secondary quick-supplement" onClick={() => setSheet('supplement')} aria-haspopup="dialog">
          <PillIcon /> Add supplement
        </button>
      </nav>
      <Sheet open={sheet === 'supplement'} title={pastDate ? `Add supplement · ${formatDay(pastDate)}` : 'Add supplement'} onClose={close} confirmDiscard>
        <SupplementLog onDone={close} consumedAt={consumedAt} scanLink={!pastDate} />
      </Sheet>
      {pastDate && <Sheet open={sheet === 'food'} title={`Log food · ${formatDay(pastDate)}`} onClose={close} confirmDiscard>
        <LogSheet consumedAt={consumedAt} onDone={close} />
      </Sheet>}
      <Sheet open={sheet === 'water'} title="Add water" onClose={close}>
        <WaterSheet consumedAt={consumedAt} onDone={close} />
      </Sheet>
    </>
  )
}

/** Search or type a food (search, manual), or pick a favorite, saved meal or recent food. Nothing logs without confirmation. */
/**
 * New entry: the shared entry form plus favorites, saved meals and recent
 * foods. `consumedAt` sets the time for a past day (Journal); nothing is
 * logged until the form is confirmed.
 */
export function LogSheet({ onDone, consumedAt }: { onDone: () => void; consumedAt?: string }) {
  const settings = useSettings()
  const [form, setForm] = useState<{ key: number; entry?: JournalEntry }>({ key: 0 })
  const [type, setType] = useState<'food' | 'supplement'>('food')
  const [named, setNamed] = useState(false)
  const [mealOpen, setMealOpen] = useState(false)
  const at = consumedAt ? { consumedAt } : {}
  const switcher = (
    <div className="chips" role="radiogroup" aria-label="What to log">
      {(['food', 'supplement'] as const).map((t) => (
        <button key={t} type="button" role="radio" aria-checked={type === t} className={type === t ? 'chip chip--on' : 'chip'} onClick={() => setType(t)}>
          {t === 'food' ? 'Food or drink' : 'Supplement'}
        </button>
      ))}
    </div>
  )
  if (type === 'supplement') {
    return (
      <div className="sheet__stack">
        {switcher}
        <SupplementLog onDone={onDone} consumedAt={consumedAt} scanLink={!consumedAt} />
      </div>
    )
  }
  return (
    <div className="sheet__stack">
      {switcher}
      {/* Shortcuts first; out of the way once a food is being typed or was picked. */}
      {!named && !form.entry && <QuickLog consumedAt={consumedAt} onMealOpen={setMealOpen} onPick={(entry) => setForm({ key: Date.now(), entry })} />}
      {/* One thing to submit at a time: the form steps aside during a saved-meal review. */}
      <div hidden={mealOpen}>
        <EntryForm
          key={form.key}
          mode="new"
          prior={form.entry}
          initial={form.entry ? { ...relogDraft(form.entry), ...at } : draftFromReference('', undefined, { system: settings.measurement, ...at })}
          showActivity={settings.showActivityContext}
          onSaved={onDone}
          onCancel={onDone}
          focusName={!form.entry}
          onNameChange={(name) => setNamed(name.trim() !== '')}
        />
      </div>
    </div>
  )
}

/** Shared hydration shortcuts plus a custom amount, in the user's units, stored in mL. */
function WaterSheet({ onDone, consumedAt }: { onDone: () => void; consumedAt?: string }) {
  const settings = useSettings()
  const system = settings.measurement
  const [text, setText] = useState('')
  const [error, setError] = useState(false)
  const { error: saveError, attempt } = useSaveError()
  const add = (ml: number) =>
    attempt('The water couldn’t be saved. Try again.', async () => {
      await addEntry(buildWaterEntry(ml, consumedAt))
      onDone()
    })
  return (
    <div className="sheet__stack">
      <div className="row" role="group" aria-label="Water shortcuts">
        {hydrationShortcuts(settings).map((ml) => (
          <button key={ml} type="button" className="btn btn--gold" onClick={() => void add(ml)}>
            + {formatVolume(ml, system).text}
          </button>
        ))}
      </div>
      <form
        className="row"
        style={{ flexWrap: 'nowrap' }}
        onSubmit={(e) => {
          e.preventDefault()
          const ml = parseShortcut(text, system)
          setError(ml === null)
          if (ml !== null) void add(ml)
        }}
      >
        <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder={system === 'us' ? 'e.g. 12' : 'e.g. 330'} aria-label={`Other amount in ${fluidUnitLabel(system)}`} />
        <span className="note" style={{ margin: 0, alignSelf: 'center' }}>{fluidUnitLabel(system)}</span>
        <button type="submit" className="btn btn--secondary">Add</button>
      </form>
      {error && <p className="note model__error" role="alert">Enter an amount between {mlToFluidInput(10, system)} and {mlToFluidInput(3000, system)} {fluidUnitLabel(system)}.</p>}
      {saveError && <p className="note model__error" role="alert">{saveError}</p>}
      <p className="note">Shortcuts are shared with Settings → Logging.</p>
    </div>
  )
}

/** At a glance: actual fluids and protein (no targets), plus factual context lines. */
export function GlanceCard({ summary, activity }: { summary: DaySummary; activity: string | null }) {
  const settings = useSettings()
  const focus = focusKeys(settings.profile).slice(0, 3)
  return (
    <section className="card glance" aria-labelledby="glance-title">
      <div className="glance__rings">
        <Ring kind="fluids" label="Fluids">
          <TotalText total={summary.fluidMl} unit="mL" convert={(ml) => formatVolume(ml, settings.measurement)} />
        </Ring>
        <Ring kind="protein" label="Protein">
          <TotalText total={summary.nutrients.protein} unit="g" />
        </Ring>
      </div>
      <div className="glance__context">
        <h2 className="card__title" id="glance-title">
          Today at a glance
        </h2>
        <ul className="glance__list">
          <li>{summary.entryCount ? `${summary.entryCount} ${summary.entryCount === 1 ? 'entry' : 'entries'} logged` : 'Nothing logged yet'}</li>
          {activity && <li>{activity}</li>}
        </ul>
        {focus.length > 0 && <p className="glance__focus">Your focus: {focus.map(nutrientLabel).join(' · ')}</p>}
        <Link className="note" to="/nutrition">
          All nutrients →
        </Link>
      </div>
    </section>
  )
}

/** A decorative ring framing a recorded amount: it never shows progress toward a target. */
function Ring({ kind, label, children }: { kind: string; label: string; children: React.ReactNode }) {
  return (
    <div className={`ring ring--${kind}`}>
      <span className="ring__icon" aria-hidden="true">{kind === 'fluids' ? <DropIcon /> : <UtensilsIcon />}</span>
      <span className="ring__value">{children}</span>
      <span className="ring__label">{label}</span>
    </div>
  )
}

const OCCASIONS: MealOccasion[] = ['breakfast', 'lunch', 'dinner', 'snack', 'other']
const OCCASION_LABEL: Record<MealOccasion, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks', other: 'Other' }

/** Today's logged meals grouped by occasion (only what was recorded; no empty or invented meals). */
export function MealsSummary({ entries, onAdd }: { entries: JournalEntry[]; onAdd?: () => void }) {
  const { measurement } = useSettings()
  // Supplements aren't meals or eating occasions: listed on their own row.
  const foods = entries.filter((e) => e.kind !== 'supplement')
  const supps = entries.filter((e) => e.kind === 'supplement')
  const groups = OCCASIONS.map((o) => ({ o, list: foods.filter((e) => (e.occasion ?? occasionFor(e.consumedAt)) === o) })).filter((g) => g.list.length)
  if (!groups.length && !supps.length) return <p className="empty">Nothing logged yet today. Every entry helps you understand what fuels you.</p>
  return (
    <ul className="meals">
      {groups.map(({ o, list }) => {
        const names = list.map((e) => e.food.name)
        const energy = analyzeDay(list[0].localDate, list).tallies.energy
        return (
          <li key={o} className="meals__row">
            <span className="meals__check" aria-hidden="true"><CheckIcon /></span>
            <span className="meals__text">
              <strong>{OCCASION_LABEL[o]}</strong>
              <span className="muted">{names.slice(0, 3).join(', ')}{names.length > 3 ? ` +${names.length - 3}` : ''}</span>
            </span>
            <span className="meals__meta muted">
              {formatTime(list[0].consumedAt)}
              {energy.amount !== null && <> · <TallyAmount t={{ ...energy, key: 'energy' }} system={measurement} /></>}
            </span>
          </li>
        )
      })}
      {supps.length > 0 && (
        <li className="meals__row">
          <span className="meals__check" aria-hidden="true"><PillIcon /></span>
          <span className="meals__text">
            <strong>Supplements</strong>
            <span className="muted">{supps.map((e) => e.food.name).slice(0, 3).join(', ')}{supps.length > 3 ? ` +${supps.length - 3}` : ''}</span>
          </span>
          <span className="meals__meta muted">{supps.length} taken</span>
        </li>
      )}
      {onAdd && (
        <li>
          <button type="button" className="btn btn--ghost meals__add" onClick={onAdd}>
            <PlusIcon /> Log something else
          </button>
        </li>
      )}
    </ul>
  )
}

/** Data view: recorded amounts for the profile's nutrients of interest, with reference meters where one applies. */
export function NutrientHighlights({ entries }: { entries: JournalEntry[] }) {
  const { profile, measurement, view } = useSettings()
  const keys: TrackedKey[] = ['protein', ...focusKeys(profile).filter(k => k !== 'protein').slice(0, 3)]
  const date = entries[0].localDate
  const day = analyzeDay(date, entries)
  const split = macroShare(entries)
  const query = `?date=${date}`
  return (
    <section className="card" aria-labelledby="hl-title">
      <h2 className="card__title" id="hl-title">Nutrient highlights</h2>
      {view === 'data' ? <>
        <NutritionTable keys={[...new Set([...basics, ...keys])]} period={analyzePeriod(date, date, entries)} isDay query={query.slice(1)} />
        <FoodBreakdown entries={entries} />
        <p className="note">~ estimated · ≥ partial · — unavailable</p>
      </> : <>
      {split ? <MacroShare share={split} profile={profile} /> : <p className="note">An energy split needs complete protein, carb and fat amounts and some recorded energy.</p>}
      <ul className="hl">
        {keys.map((k) => {
          const t = day.tallies[k]
          const partial = t.amount !== null && t.withData < t.relevant
          const r = referenceFor(k, profile)
          const label = nutrientLabel(k)
          return (
            <li key={k} className="hl__row">
              <Link to={`/nutrition/n/${k}${query}`} className="hl__name">{label}</Link>
              <span className="hl__amount"><TallyAmount t={{ ...t, key: k }} system={measurement} /></span>
              {r.status === 'available' && (
                <>
                  <Meter amount={t.amount} partial={partial} reference={r.reference} label={label} />
                  <span className="hl__pct muted">{percentText(t.amount, partial, r.reference)}</span>
                </>
              )}
            </li>
          )
        })}
      </ul>
      </>}
      <p className="note"><Link to={`/nutrition${query}`}>All nutrients →</Link>
        {referenceFor('protein', profile).status !== 'available' && <> · <Link to="/settings/profile">Set up personal references</Link></>}
      </p>
    </section>
  )
}

const TREND_KEYS: TrackedKey[] = ['energy', 'protein', 'fluids', 'fiber']

/** Data view: the last seven days of recorded totals (gaps stay gaps), selectable nutrient, with coverage. */
export function SevenDayTrend({ today }: { today: string }) {
  const { measurement } = useSettings()
  const [k, setK] = useState<TrackedKey>('energy')
  const period = usePeriod(shiftLocalDate(today, -6), today)
  if (!period) return null
  const st = period.stats[k]
  return (
    <section className="card" aria-labelledby="trend-title">
      <div className="card__head">
        <h2 className="card__title" id="trend-title">Last 7 days</h2>
        <div className="chips" role="radiogroup" aria-label="Nutrient">
          {TREND_KEYS.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={k === t} className={k === t ? 'chip chip--on' : 'chip'} onClick={() => setK(t)}>
              {nutrientLabel(t)}
            </button>
          ))}
        </div>
      </div>
      <DailyChart k={k} points={chartPoints(period, k, toLocalDate())} system={measurement} />
      <p className="note">
        Logged on {period.loggedDays} of 7 days; {nutrientLabel(k).toLowerCase()} recorded on {period.days.filter((d) => d.tallies[k].amount !== null).length}
        {st.partialDays ? `, partly on ${st.partialDays}` : ''}. <Link to="/nutrition/trends">Trends in Progress →</Link>
      </p>
    </section>
  )
}
