import { Fold } from '../../ui/Fold'
import { FoodBreakdown, NutritionTable } from './NutritionTable'
import { WeekRecap } from '../today/WeekRecap'
import { ShortOn } from '../today/ShortOn'
import { FuelingTodayCard } from '../fueling/FuelingTodayCard'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useSettings } from '../../data/useSettings'
import { referenceFor } from '../../domain/dri/references'
import type { JournalEntry } from '../../domain/journal'
import type { MeasurementSystem } from '../../domain/measurement'
import { macroShare, topContributors, type PeriodNutrition, type TrackedKey } from '../../domain/nutritionAnalysis'
import { FINDABLE } from '../../domain/shortfalls'
import { nutrientLabel } from '../../domain/nutritionReport'
import { KG_PER_LB, lifeStage, type Profile } from '../../domain/profile'
import { themeById } from '../../styles/themes'
import { ArtBanner } from '../../ui/art'
import { DropIcon, LeafIcon, UtensilsIcon } from '../../ui/icons'
import { SubTabs } from '../../ui/SubTabs'
import { CoachTodayCard } from '../coach/CoachTodayCard'
import { SevenDayTrend } from '../today/TodayParts'
import { Completeness, NutrientSection } from './NutrientRows'
import { basics, fmt, focusKeys, percentText, useEntries, usePeriod, usePeriodParams, valueFor } from './period'
import { MacroShare, Meter, PeriodNav, ReferenceContext, TallyAmount } from './shared'

type PP = ReturnType<typeof usePeriodParams>

/** Header and sub-tabs shared by every Nutrition tab; the period travels with the tabs. */
export function NutritionShell({ pp, children }: { pp: Pick<PP, 'query'>; children: ReactNode }) {
  const q = pp.query ? `?${pp.query}` : ''
  return (
    <>
      <header>
        <h1 className="page__title">Progress</h1>
        <p className="page__subtitle">What you’ve recorded, next to applicable reference values.</p>
      </header>
      <SubTabs
        label="Progress sections"
        tabs={[
          { to: `/nutrition${q}`, label: 'Overview', end: true },
          { to: `/nutrition/micros${q}`, label: 'Nutrients' },
          { to: `/nutrition/trends${q}`, label: 'Trends' },
          { to: '/nutrition/insights', label: 'Ideas' },
        ]}
      />
      {children}
    </>
  )
}

/** Links to the deeper material from every overview. */
function MoreLinks({ pp }: { pp: PP }) {
  const to = pp.range.to <= pp.today ? pp.range.to : pp.today
  return (
    <p className="row nutri__links">
      <Link className="btn btn--secondary" to={`/nutrition/micros?show=all${pp.query ? `&${pp.query}` : ''}`}>All nutrients</Link>
      <Link className="btn btn--secondary" to={`/nutrition/sources${pp.query ? `?${pp.query}` : ''}`}>Food sources</Link>
      <Link className="btn btn--secondary" to={`/nutrition/report?from=${pp.range.from}&to=${to}`}>Report and export</Link>
      <Link className="btn btn--ghost" to="/settings/sources">Science &amp; sources</Link>
      <Link className="btn btn--ghost" to="/settings">Nutrients of interest</Link>
    </p>
  )
}

export function NutritionPage() {
  const settings = useSettings()
  const profile = settings.profile ?? null
  const pp = usePeriodParams()
  const period = usePeriod(pp.range.from, pp.range.to)
  const entries = useEntries(pp.range.from, pp.range.to)
  const data = settings.view === 'data'
  return (
    <div className={data ? 'page nutri nutri--data' : 'page nutri'}>
      <NutritionShell pp={pp}>
        {profile && lifeStage(profile) === 'adult' && <WeightChange profile={profile} us={settings.measurement === 'us'} />}
        <PeriodNav p={pp} />
        {period && entries && (data ? <DataOverview pp={pp} period={period} entries={entries} profile={profile} system={settings.measurement} /> : <VisualOverview pp={pp} period={period} entries={entries} profile={profile} system={settings.measurement} art={themeById(settings.theme).style.art} />)}
        {pp.date === pp.today && pp.view === 'day' && <>
          <ShortOn today={pp.today} />
          <FuelingTodayCard />
          <WeekRecap today={pp.today} />
        </>}
      </NutritionShell>
    </div>
  )
}

function WeightChange({ profile, us }: { profile: Profile; us: boolean }) {
  const { startingWeightKg, weightKg } = profile
  if (!startingWeightKg || !weightKg) return <Link to="/settings/profile">Track weight change in your profile</Link>
  const format = (kg: number) => (us ? kg / KG_PER_LB : kg).toFixed(1) + (us ? ' lb' : ' kg')
  const change = weightKg - startingWeightKg
  return (
    <section className="card">
      <h2 className="card__title">Weight change</h2>
      <strong>{change === 0 ? 'No change' : format(Math.abs(change)) + (change < 0 ? ' down' : ' up')} since starting</strong>
      <p className="note">{format(startingWeightKg)} to {format(weightKg)} · <Link to="/settings/profile">Update weight</Link></p>
    </section>
  )
}

interface OverviewProps {
  pp: PP
  period: PeriodNutrition
  entries: JournalEntry[]
  profile: Profile | null
  system: MeasurementSystem
}

/** One recorded value with its applicable reference (meter only when a verified reference applies). */
export function Metric({ k, period, isDay, profile, system, big = false }: { k: TrackedKey; period: PeriodNutrition; isDay: boolean; profile: Profile | null; system: MeasurementSystem; big?: boolean }) {
  const r = referenceFor(k, profile)
  const { amount, partial, shown } = valueFor(period, k, isDay)
  const label = nutrientLabel(k)
  return (
    <div className={big ? 'metric metric--big' : 'metric'}>
      <span className="metric__label">{label}{!isDay && amount !== null && <span className="muted"> · avg</span>}</span>
      <span className="metric__value"><TallyAmount t={shown} system={system} average={amount} /></span>
      {r.status === 'available' ? (
        <>
          <Meter amount={amount} partial={partial} reference={r.reference} label={label} />
          {amount !== null && <span className="metric__ref">{percentText(amount, partial, r.reference)} · {fmt(k, r.reference.value, system)}</span>}
        </>
      ) : (
        <span className="metric__ref">No applicable reference</span>
      )}
    </div>
  )
}

const SPOT_EXCLUDE: TrackedKey[] = ['energy', 'protein', 'carbohydrate', 'fat', 'fiber', 'fluids']

function VisualOverview({ pp, period, entries, profile, system, art }: OverviewProps & { art: Parameters<typeof ArtBanner>[0]['art'] }) {
  const isDay = pp.view === 'day'
  const logged = entries.length > 0
  const spot = focusKeys(profile).filter((k) => !SPOT_EXCLUDE.includes(k)).slice(0, 3)
  const foods = topContributors(entries, 'energy', 4)
  const energyTotal = period.stats.energy.total
  const m = { period, isDay, profile, system }
  return (
    <>
      {!logged && <p className="empty">Nothing logged {isDay ? 'on this day' : `in this ${pp.view}`}. Nothing is counted as zero.</p>}
      {logged && (<>
      <section className="card fuel" aria-labelledby="fuel-title">
        <h2 className="card__title card__title--icon" id="fuel-title"><LeafIcon /> {isDay ? 'Recorded fuel' : 'Daily average'}</h2>
        <div className="fuel__grid">
          <div className="fuel__energy">
            <span className="fuel__energy-label">Energy</span>
            <span className="fuel__energy-value"><TallyAmount t={valueFor(period, 'energy', isDay).shown} system={system} average={valueFor(period, 'energy', isDay).amount} /></span>
            <span className="muted">{isDay ? 'recorded' : period.todayOnly ? 'today, so far' : `per logged day · ${period.stats.energy.daysWithData} of ${period.averagedDays} days with data${period.todayLeftOut ? ', today not included' : ''}`}</span>
          </div>
          <div className="fuel__macros">
            {(['protein', 'carbohydrate', 'fat'] as TrackedKey[]).map((k) => <Metric key={k} k={k} {...m} />)}
          </div>
        </div>
      </section>
      <section className="card" aria-label="Macro distribution">
        <MacroShare share={macroShare(entries)} profile={profile} />
      </section>
      <SevenDayTrend today={pp.range.to <= pp.today ? pp.range.to : pp.today} />
      <div className="nutri__pair">
        <section className="card nutri__tile nutri__tile--fluids" aria-label="Hydration">
          <h2 className="card__title card__title--icon"><DropIcon /> Hydration</h2>
          <Metric k="fluids" {...m} big />
        </section>
        <section className="card nutri__tile nutri__tile--fiber" aria-label="Fiber">
          <h2 className="card__title card__title--icon"><LeafIcon /> Fiber</h2>
          <Metric k="fiber" {...m} big />
        </section>
      </div>
      </>)}
      <section className="card" aria-labelledby="find-title">
        <h2 className="card__title" id="find-title">Find other sources</h2>
        <p className="note">Not keen on the usual foods for something? See what else has it.</p>
        <div className="chips">
          {FINDABLE.map((k) => (
            <Link key={k} className="chip" to={`/nutrition/n/${k}?view=week`} state={{ find: true }}>
              {nutrientLabel(k)}
            </Link>
          ))}
        </div>
      </section>

      {logged && (<>
      <div className="nutri__pair">
        <section className="card" aria-labelledby="spot-title">
          <h2 className="card__title" id="spot-title">Your nutrient spotlight</h2>
          {spot.length ? (
            <div className="spot">{spot.map((k) => <Link key={k} className="spot__tile" to={`/nutrition/n/${k}${pp.query ? `?${pp.query}` : ''}`}><Metric k={k} {...m} /></Link>)}</div>
          ) : (
            <p className="note">Choose nutrients of interest in <Link to="/settings">Settings</Link> to see them here.</p>
          )}
        </section>
        <section className="card" aria-labelledby="foods-title">
          <h2 className="card__title card__title--icon" id="foods-title"><UtensilsIcon /> Top foods by energy</h2>
          {foods.length ? (
            <Fold label={`Show foods (${foods.length})`}>
            <ol className="contrib">
              {foods.map((c) => (
                <li key={c.name}>
                  <span>{c.name}{c.count > 1 ? ` ×${c.count}` : ''}</span>
                  <span>{fmt('energy', c.amount, system)}{energyTotal ? <span className="muted"> · {Math.round((c.amount / energyTotal) * 100)}%</span> : null}</span>
                </li>
              ))}
            </ol>
            </Fold>
          ) : (
            <p className="note">No recorded energy values yet.</p>
          )}
          <Link className="note" to={`/nutrition/sources${pp.query ? `?${pp.query}` : ''}`}>All food sources →</Link>
        </section>
      </div>
      </>)}
      {isDay && pp.date === pp.today ? <CoachTodayCard /> : (
        <section className="card"><h2 className="card__title">Ideas and observations</h2><p className="note">Food ideas and patterns from what you’ve recorded, with their sources.</p><Link className="btn btn--secondary" to="/nutrition/insights">Open Insights</Link></section>
      )}
      <ArtBanner art={art} title="References and sources" titleId="nutri-refs">
        <ReferenceContext profile={profile} />
        <MoreLinks pp={pp} />
      </ArtBanner>
    </>
  )
}

function DataOverview({ pp, period, entries, profile, system }: OverviewProps) {
  const isDay = pp.view === 'day'
  const focus = focusKeys(profile).filter(k => !basics.includes(k))
  return (
    <>
      <Completeness period={period} view={pp.view} today={pp.today} />
      {entries.length > 0 && (<>
      <section className="card" aria-label="Recorded totals">
        <h2 className="card__title">{isDay ? 'Recorded totals' : 'Daily averages (logged days with data)'}</h2>
        <NutritionTable keys={basics} period={period} isDay={isDay} query={pp.query} />
        {isDay && <FoodBreakdown entries={entries} />}
      </section>
      <section className="card" aria-labelledby="split">
        <h2 className="card__title" id="split">Macro distribution</h2>
        <MacroShare share={entries.length ? macroShare(entries) : null} profile={profile} />
      </section>
      </>)}
      {focus.length > 0 && <NutrientSection title="Your focus" keys={focus} period={period} entries={entries} profile={profile} system={system} view={pp.view} query={pp.query} today={pp.today} />}
      <SevenDayTrend today={pp.range.to <= pp.today ? pp.range.to : pp.today} />
      <section className="card">
        <ReferenceContext profile={profile} />
        <MoreLinks pp={pp} />
      </section>
    </>
  )
}
