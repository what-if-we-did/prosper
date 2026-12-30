import { NutritionTable } from './NutritionTable'
import { useSettings } from '../../data/useSettings'
import { HowItWorks } from '../../ui/HowItWorks'
import { amountAgainstLimit, upperLimitContext } from '../../domain/supplementUL'
import { useState } from 'react'
import { Link } from 'react-router'
import { referenceFor } from '../../domain/dri/references'
import type { JournalEntry } from '../../domain/journal'
import type { MeasurementSystem } from '../../domain/measurement'
import { coverage, MINERAL_VIEW, overallCoverage, topContributors, VITAMIN_VIEW, type PeriodNutrition, type TrackedKey } from '../../domain/nutritionAnalysis'
import { nutrientLabel } from '../../domain/nutritionReport'
import type { Profile } from '../../domain/profile'
import { chartPoints, fmt, noReferenceReason, percentText, valueFor } from './period'
import { DailyChart, Meter, ReferenceText, TallyAmount } from './shared'

/** Nutrient rows shared by the Nutrition tabs: summary line, reference, meter and expandable detail. */
export function Completeness({ period, view, today }: { period: PeriodNutrition; view: string; today: string }) {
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
      {entries > 0 && (
        <HowItWorks>
          <p>Share of logged entries that include each nutrient. It describes your records, not what you actually ate or absorbed.{view !== 'day' && ' Averages use logged days only.'}</p>
        </HowItWorks>
      )}
    </section>
  )
}

export interface SectionProps {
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

export function NutrientSection({ title, keys, ...rest }: SectionProps) {
  const { view } = useSettings()
  const id = `sec-${title.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <section className="card" aria-labelledby={id}>
      <h2 className="card__title" id={id}>
        {title}
      </h2>
      {view === 'data' ? (
        <NutritionTable keys={keys} period={rest.period} isDay={rest.view === 'day'} query={rest.query} />
      ) : <ul className="nlist">
        {keys.map((k) => (
          <NutrientRow key={k} k={k} {...rest} />
        ))}
      </ul>}
    </section>
  )
}

function NutrientRow({ k, period, entries, profile, system, view, query, today }: Omit<SectionProps, 'title' | 'keys'> & { k: TrackedKey }) {
  const [open, setOpen] = useState(false)
  const r = referenceFor(k, profile)
  const isDay = view === 'day'
  const { amount, partial, shown, stat, tally: t } = valueFor(period, k, isDay)
  const label = nutrientLabel(k)
  const cov = coverage(isDay ? t! : { ...stat, key: k, amount: stat.total, missingFoods: [] })
  const contributors = open ? topContributors(entries, k, 5) : []
  const missing = isDay ? t!.missingFoods : []
  return (
    <li className="nrow">
      <details onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary>
          <span className="nrow__name">{label}</span>
          <span className="nrow__amount">
            {!isDay && amount !== null && <span className="muted">{period.todayOnly ? 'so far ' : 'avg '}</span>}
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
                {stat.daysWithData} of {period.averagedDays} {period.todayLeftOut ? 'finished ' : ''}logged days have data
                {period.todayLeftOut ? ' · today not in the average' : ''}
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
          {(isDay ? t!.supplement : stat.supplement) > 0 && (
            <p className="note">
              {isDay ? '' : 'Period totals: '}from food and drinks {(isDay ? t!.food : stat.food) > 0 ? fmt(k, Math.round((isDay ? t!.food : stat.food) * 100) / 100, system) : 'none recorded'} · from supplements {fmt(k, Math.round((isDay ? t!.supplement : stat.supplement) * 100) / 100, system)}
              {isDay ? '' : ` (supplements on ${stat.supplementDays} of ${period.loggedDays} logged days)`}.
            </p>
          )}
          {open && isDay && k !== 'fluids' && (() => {
            // One rule for every UL note (Assignment 11E): scope, age band and the under-19 supplement-only exception.
            const c = upperLimitContext(k, entries.filter((e) => e.localDate === period.from), profile)
            if (c.status !== 'compared' || !c.above) return null
            return (
              <p className="note">
                Recorded {c.scope === 'supplement' ? 'supplement amount within the limit’s scope' : 'intake'} ({c.atLeast ? 'at least ' : ''}{amountAgainstLimit(c.amount, c.ul.value)} {c.ul.unit}) is above the Tolerable Upper Intake Level for ages {c.ul.band.replace('-', '–')} ({fmt(k, c.ul.value, system)}) on this day. ULs describe usual intake over time; a single day is not a medical finding.
              </p>
            )
          })()}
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
