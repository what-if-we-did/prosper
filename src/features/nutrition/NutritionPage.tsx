import { Link } from 'react-router'
import { useSettings } from '../../data/useSettings'
import { referenceFor } from '../../domain/dri/references'
import type { MeasurementSystem } from '../../domain/measurement'
import { coverage, isPartial, macroShare, MACRO_VIEW, MINERAL_VIEW, overallCoverage, topContributors, VITAMIN_VIEW, type PeriodNutrition, type TrackedKey } from '../../domain/nutritionAnalysis'
import { nutrientLabel } from '../../domain/nutritionReport'
import type { Profile } from '../../domain/profile'
import { DailyChart, MacroShare, Meter, PeriodNav, ReferenceContext, ReferenceText, TallyAmount } from './shared'
import { chartPoints, fmt, focusKeys, noReferenceReason, percentText, useEntries, usePeriod, usePeriodParams } from './period'
import type { JournalEntry } from '../../domain/journal'
import { useState } from 'react'
import { athleticEnabled } from '../../domain/athletic/guidance'

export function NutritionPage() {
  const settings = useSettings()
  const profile = settings.profile ?? null
  const pp = usePeriodParams()
  const period = usePeriod(pp.range.from, pp.range.to)
  const entries = useEntries(pp.range.from, pp.range.to)
  const system = settings.measurement
  const focus = focusKeys(profile)
  const sections: [string, TrackedKey[]][] = [
    ['Energy and macronutrients', MACRO_VIEW.filter((k) => !focus.includes(k))],
    ['Hydration', focus.includes('fluids') ? [] : ['fluids']],
    ['Vitamins', VITAMIN_VIEW.filter((k) => !focus.includes(k))],
    ['Minerals and choline', MINERAL_VIEW.filter((k) => !focus.includes(k))],
  ]

  return (
    <div className="page">
      <header>
        <h1 className="page__title">Nutrition</h1>
        <p className="page__subtitle">What you've recorded, next to reference values.</p>
      </header>
      <p className="row">
        <Link className="btn btn--secondary" to="/nutrition/insights">
          Insights and ideas
        </Link>
        {athleticEnabled(profile) && (
          <Link className="btn btn--secondary" to="/nutrition/fueling">
            Fueling: activity, timeline and competition mode
          </Link>
        )}
      </p>
      <PeriodNav p={pp} />
      {!period || !entries ? null : (
        <>
          <Completeness period={period} view={pp.view} today={pp.today} />
          <ReferenceContext profile={profile} />
          {pp.view === 'day' && period.loggedDays > 0 && (
            <section className="card" aria-labelledby="split">
              <h2 className="card__title" id="split">Energy split</h2>
              <MacroShare share={macroShare(entries)} profile={profile} />
            </section>
          )}
          {focus.length > 0 && <NutrientSection title="Your focus" keys={focus} period={period} entries={entries} profile={profile} system={system} view={pp.view} query={pp.query} today={pp.today} />}
          {sections.map(([title, keys]) => (keys.length ? <NutrientSection key={title} title={title} keys={keys} period={period} entries={entries} profile={profile} system={system} view={pp.view} query={pp.query} today={pp.today} /> : null))}
          <p className="row">
            <Link className="btn btn--secondary" to={`/nutrition/report?from=${pp.range.from}&to=${pp.range.to <= pp.today ? pp.range.to : pp.today}`}>
              Report and export
            </Link>
            <Link className="btn btn--ghost" to="/settings">
              Nutrients of interest
            </Link>
          </p>
        </>
      )}
    </div>
  )
}

function Completeness({ period, view, today }: { period: PeriodNutrition; view: string; today: string }) {
  const past = period.days.filter((d) => d.date <= today).length
  const micro = overallCoverage([...VITAMIN_VIEW, ...MINERAL_VIEW].map((k) => period.stats[k]))
  const core = overallCoverage((['energy', 'protein', 'carbohydrate', 'fat'] as TrackedKey[]).map((k) => period.stats[k]))
  const entries = period.days.reduce((a, d) => a + d.entryCount, 0)
  return (
    <section className="card" aria-labelledby="completeness">
      <h2 className="card__title" id="completeness">Your record</h2>
      {entries === 0 ? (
        <p>Nothing logged {view === 'day' ? 'on this day' : `in this ${view}`}. Nothing is counted as zero.</p>
      ) : (
        <div className="stats">
          {view !== 'day' && (
            <div className="stat">
              <div className="stat__label">Days logged</div>
              <div className="stat__value">
                {period.loggedDays} of {past}
              </div>
            </div>
          )}
          <div className="stat">
            <div className="stat__label">Entries</div>
            <div className="stat__value">{entries}</div>
          </div>
          <div className="stat">
            <div className="stat__label">Energy &amp; macro data</div>
            <div className="stat__value">{core === null ? '—' : `${Math.round(core * 100)}%`}</div>
          </div>
          <div className="stat">
            <div className="stat__label">Vitamin &amp; mineral data</div>
            <div className="stat__value">{micro === null ? '—' : `${Math.round(micro * 100)}%`}</div>
          </div>
        </div>
      )}
      {entries > 0 && <p className="note">Share of logged entries that include each nutrient. It describes your records, not what you actually ate or absorbed.{view !== 'day' && ' Averages use logged days only.'}</p>}
    </section>
  )
}

interface SectionProps {
  title: string
  keys: TrackedKey[]
  period: PeriodNutrition
  entries: JournalEntry[]
  profile: Profile | null
  system: MeasurementSystem
  view: string
  query: string
  today: string
}

function NutrientSection({ title, keys, ...rest }: SectionProps) {
  const id = `sec-${title.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <section className="card" aria-labelledby={id}>
      <h2 className="card__title" id={id}>
        {title}
      </h2>
      <ul className="nlist">
        {keys.map((k) => (
          <NutrientRow key={k} k={k} {...rest} />
        ))}
      </ul>
    </section>
  )
}

function NutrientRow({ k, period, entries, profile, system, view, query, today }: Omit<SectionProps, 'title' | 'keys'> & { k: TrackedKey }) {
  const [open, setOpen] = useState(false)
  const r = referenceFor(k, profile)
  const stat = period.stats[k]
  const isDay = view === 'day'
  const t = isDay ? period.days[0].tallies[k] : null
  const amount = isDay ? t!.amount : stat.average
  const partial = isDay ? isPartial(t!) : stat.partialDays > 0
  const shown = { key: k, amount, withData: isDay ? t!.withData : stat.withData, relevant: isDay ? t!.relevant : stat.relevant, estimated: isDay ? t!.estimated : stat.estimated }
  const label = nutrientLabel(k)
  const cov = coverage(isDay ? t! : { ...stat, key: k, amount: stat.total, missingFoods: [] })
  const ul = r.status === 'available' && r.reference.ul?.comparable ? r.reference.ul : null
  const aboveUl = isDay && ul && amount !== null && amount > ul.value
  const contributors = open ? topContributors(entries, k, 5) : []
  const missing = isDay ? t!.missingFoods : []
  return (
    <li className="nrow">
      <details onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary>
          <span className="nrow__name">{label}</span>
          <span className="nrow__amount">
            {!isDay && amount !== null && <span className="muted">avg </span>}
            <TallyAmount t={shown} system={system} average={amount} />
          </span>
          <span className="nrow__ref">
            <ReferenceText r={r} system={system} k={k} />
            {r.status === 'available' && amount !== null && <span className="muted"> · {percentText(amount, partial, r.reference)}</span>}
          </span>
          {r.status === 'available' && <Meter amount={amount} partial={partial} reference={r.reference} label={label} />}
        </summary>
        <div className="nrow__detail">
          {r.status !== 'available' && <p className="note">{noReferenceReason(k, r)}</p>}
          {!isDay && (
            <>
              <p className="note">
                {stat.daysWithData} of {period.loggedDays} logged days have data
                {stat.min !== null && stat.max !== null && stat.daysWithData > 1 ? ` · range ${fmt(k, stat.min, system)} – ${fmt(k, stat.max, system)}` : ''}
                {stat.partialDays > 0 ? ` · ${stat.partialDays} with incomplete data` : ''}.
              </p>
              {open && <DailyChart k={k} points={chartPoints(period, k, today)} reference={r.status === 'available' ? r.reference : undefined} system={system} />}
            </>
          )}
          <p className="note">
            {cov === null ? 'No logged entries are expected to contain this.' : `Data for ${shown.withData} of ${shown.relevant} entries (${Math.round(cov * 100)}%).`}
            {(isDay ? t!.otherForm : stat.otherForm) > 0 && ` ${isDay ? t!.otherForm : stat.otherForm} not counted: the source may use another chemical form.`}
          </p>
          {aboveUl && (
            <p className="note">
              Recorded intake is above the Tolerable Upper Intake Level ({fmt(k, ul!.value, system)}) on this day. ULs describe usual intake over time; a single day is not a medical finding.
            </p>
          )}
          {contributors.length > 0 && (
            <>
              <h3 className="nrow__h">Top contributors</h3>
              <ol className="contrib">
                {contributors.map((c) => (
                  <li key={c.name}>
                    <span>
                      {c.name}
                      {c.count > 1 ? ` ×${c.count}` : ''}
                    </span>
                    <span>{fmt(k, c.amount, system)}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          {missing.length > 0 && <p className="note">Without this value: {missing.slice(0, 6).join(', ')}{missing.length > 6 ? '…' : ''}</p>}
          <Link to={`/nutrition/n/${k}${query ? `?${query}` : ''}`}>About this reference · {label} details →</Link>
        </div>
      </details>
    </li>
  )
}
