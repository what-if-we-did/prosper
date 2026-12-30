import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useSettings } from '../../data/useSettings'
import { DRI_DATASET, INTAKE_TYPE_LABELS, populationLabel, referenceFor } from '../../domain/dri/references'
import { formatServing } from '../../domain/measurement'
import { analyzePeriod, coverage, overallCoverage, MINERAL_VIEW, TRACKED, VITAMIN_VIEW, type TrackedKey } from '../../domain/nutritionAnalysis'
import { nutrientLabel, reportCsv } from '../../domain/nutritionReport'
import { ACTIVITY_LABELS } from '../../domain/profile'
import { formatDay, formatTime, shiftLocalDate, toLocalDate } from '../../lib/dates'
import { TallyAmount } from './shared'
import { fmt, useEntries } from './period'

const isDate = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
const DAILY: TrackedKey[] = ['energy', 'protein', 'carbohydrate', 'fat', 'fiber', 'fluids']

/** Printable summary for a chosen range; CSV download. Both are made on the device. */
export function NutritionReport() {
  const today = toLocalDate()
  const settings = useSettings()
  const profile = settings.profile ?? null
  const system = settings.measurement
  const [params, setParams] = useSearchParams()
  const to = isDate(params.get('to')) && params.get('to')! <= today ? params.get('to')! : today
  const fromRaw = isDate(params.get('from')) ? params.get('from')! : shiftLocalDate(to, -6)
  const from = fromRaw <= to ? (fromRaw < shiftLocalDate(to, -365) ? shiftLocalDate(to, -365) : fromRaw) : to
  const [includeProfile, setIncludeProfile] = useState(false)
  const entries = useEntries(from, to)
  const period = entries ? analyzePeriod(from, to, entries, today) : null
  // A printed or saved report always holds the food list, folded on screen or not.
  useEffect(() => {
    let closed: HTMLDetailsElement[] = []
    const openAll = () => {
      closed = [...document.querySelectorAll<HTMLDetailsElement>('details.report-foods:not([open])')]
      for (const d of closed) d.open = true
    }
    const restore = () => closed.forEach((d) => (d.open = false))
    window.addEventListener('beforeprint', openAll)
    window.addEventListener('afterprint', restore)
    return () => {
      window.removeEventListener('beforeprint', openAll)
      window.removeEventListener('afterprint', restore)
    }
  }, [])
  const set = (f: string, t: string) => setParams({ from: f, to: t }, { replace: true })

  const download = () => {
    if (!period || !entries) return
    const blob = new Blob([reportCsv(period, entries, profile, { system, includeProfile })], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `prosper-nutrition-${from}-to-${to}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="page report">
      <header>
        <p className="note no-print">
          <Link to="/nutrition">‹ Nutrition</Link>
        </p>
        <h1 className="page__title">Nutrition report</h1>
      </header>
      <section className="card no-print" aria-label="Report options">
        <div className="form__grid">
          <label className="field">
            <span>From</span>
            <input type="date" value={from} max={to} onChange={(e) => isDate(e.target.value) && set(e.target.value, to)} />
          </label>
          <label className="field">
            <span>To</span>
            <input type="date" value={to} max={today} onChange={(e) => isDate(e.target.value) && set(from, e.target.value)} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={includeProfile} onChange={(e) => setIncludeProfile(e.target.checked)} /> Include profile details (age, sex, height, weight, activity)
        </label>
        <div className="row">
          <button type="button" className="btn" onClick={() => window.print()} disabled={!period}>
            Print or save as PDF
          </button>
          <button type="button" className="btn btn--secondary" onClick={download} disabled={!period}>
            Download CSV
          </button>
        </div>
        <p className="note">Made on this device; nothing is uploaded. Files you save or share may contain health information.</p>
      </section>

      {period && entries && (
        <>
          <section className="card" aria-labelledby="r-period">
            <h2 className="card__title" id="r-period">
              {formatDay(from)} – {formatDay(to)}
            </h2>
            <dl className="facts">
              <dt>Days logged</dt>
              <dd>
                {period.loggedDays} of {period.days.length}
              </dd>
              {(period.todayLeftOut || period.todayOnly) && (
                <>
                  <dt>Today</dt>
                  <dd>{period.todayOnly ? 'The only logged day: figures are so far, not averages' : 'Still in progress: not in averages'}</dd>
                </>
              )}
              <dt>Entries</dt>
              <dd>{entries.length}</dd>
              <dt>Data coverage</dt>
              <dd>
                Energy &amp; macros {pctOf(overallCoverage((['energy', 'protein', 'carbohydrate', 'fat'] as TrackedKey[]).map((k) => period.stats[k])))} · vitamins &amp; minerals{' '}
                {pctOf(overallCoverage([...VITAMIN_VIEW, ...MINERAL_VIEW].map((k) => period.stats[k])))} of entry values
              </dd>
              <dt>Reference population</dt>
              <dd>{populationLabel(profile)}</dd>
              {includeProfile && profile && (
                <>
                  <dt>Profile</dt>
                  <dd>
                    {[
                      profile.ageYears !== undefined && `${profile.ageYears} years`,
                      profile.sex !== 'unspecified' && profile.sex,
                      profile.heightCm !== undefined && `${Math.round(profile.heightCm)} cm`,
                      profile.weightKg !== undefined && `${Math.round(profile.weightKg * 10) / 10} kg`,
                      profile.activity && ACTIVITY_LABELS[profile.activity],
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Not provided'}
                  </dd>
                </>
              )}
            </dl>
          </section>

          <section className="card" aria-labelledby="r-sum">
            <h2 className="card__title" id="r-sum">Summary</h2>
            <div className="table-wrap" role="region" aria-label="Summary table" data-stack="" tabIndex={0}>
              <table className="rtable">
                <thead>
                  <tr>
                    <th scope="col">Nutrient</th>
                    <th scope="col">{period.todayOnly ? 'Today so far' : 'Average per logged day'}</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Days with data</th>
                    <th scope="col">Entry coverage</th>
                    <th scope="col">Label / estimated</th>
                  </tr>
                </thead>
                <tbody>
                  {TRACKED.map((k) => {
                    const s = period.stats[k]
                    const r = referenceFor(k, profile)
                    const known = s.reported + s.estimated
                    const cov = coverage({ ...s, key: k, amount: s.total, missingFoods: [] })
                    return (
                      <tr key={k}>
                        <th scope="row">{nutrientLabel(k)}</th>
                        <td data-label={period.todayOnly ? 'Today so far' : 'Average per logged day'}>
                          <TallyAmount t={{ key: k, amount: s.average, withData: s.withData, relevant: s.relevant, estimated: s.estimated }} system={system} average={s.average} />
                        </td>
                        <td data-label="Reference">{r.status === 'available' ? <abbr title={INTAKE_TYPE_LABELS[r.reference.type]}>{`${r.reference.approximate ? '≈ AI' : r.reference.type} ${fmt(k, r.reference.value, system)}`}</abbr> : '—'}</td>
                        <td data-label="Days with data">
                          {s.daysWithData}
                          {s.partialDays ? ` (${s.partialDays} incomplete)` : ''}
                        </td>
                        <td data-label="Entry coverage">{pctOf(cov)}</td>
                        <td data-label="Label / estimated">{known > 0 ? `${Math.round((s.reported / known) * 100)}% / ${Math.round((s.estimated / known) * 100)}%` : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card" aria-labelledby="r-daily">
            <h2 className="card__title" id="r-daily">Daily totals</h2>
            <div className="table-wrap" role="region" aria-label="Daily totals table" data-stack="" tabIndex={0}>
              <table className="rtable">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    {DAILY.map((k) => (
                      <th key={k} scope="col">
                        {nutrientLabel(k)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {period.days.map((d) => (
                    <tr key={d.date}>
                      <th scope="row">{d.date.slice(5)}{d.date === today && d.entryCount ? ' (so far)' : ''}</th>
                      {d.entryCount === 0 ? (
                        <td colSpan={DAILY.length} className="muted" data-label="">
                          Not logged
                        </td>
                      ) : (
                        DAILY.map((k) => (
                          <td key={k} data-label={nutrientLabel(k)}>
                            <TallyAmount t={d.tallies[k]} system={system} />
                          </td>
                        ))
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card" aria-labelledby="r-entries">
            <h2 className="card__title" id="r-entries">Food and beverage entries</h2>
            <details className="disclose report-foods">
              <summary>Show foods ({entries.length})</summary>
            {period.days
              .filter((d) => d.entryCount > 0)
              .map((d) => (
                <div key={d.date} className="rday">
                  <h3 className="nrow__h">{formatDay(d.date)}</h3>
                  <ul className="rentries">
                    {entries
                      .filter((e) => e.localDate === d.date)
                      .sort((a, b) => a.consumedAt.localeCompare(b.consumedAt))
                      .map((e) => {
                        const est = Object.values(e.nutrients).some((v) => v?.status === 'estimated')
                        return (
                          <li key={e.id}>
                            {formatTime(e.consumedAt)} · {e.food.name} · {formatServing(e.serving, system)} ·{' '}
                            {e.nutrients.energy && e.nutrients.energy.status !== 'unknown' ? `${Math.round(e.nutrients.energy.amount)} kcal` : 'energy unknown'}
                            {est ? ' (estimated)' : ''}
                          </li>
                        )
                      })}
                  </ul>
                </div>
              ))}
            </details>
          </section>

          <section className="card" aria-labelledby="r-notes">
            <h2 className="card__title" id="r-notes">Interpretation notes</h2>
            <ul className="note">
              <li>Recorded intake only: "—" = not recorded, "≥" = some entries lack the value, "~" = includes estimates from typical (generic USDA) foods. Unknown values are never counted as zero.</li>
              <li>Averages are over logged days that have data; days without entries are excluded. Today, still in progress, is left out of a multi-day average unless it is the only logged day.</li>
              <li>
                References are US Dietary Reference Intakes (National Academies; Prosper dataset {DRI_DATASET.version}): population planning values for healthy people, not individual requirements. Intake below an RDA or AI does not show a deficiency, and short-term
                patterns are not medical findings. Not applicable during pregnancy or breastfeeding or with conditions that change nutritional needs.
              </li>
              <li>Food composition: USDA FoodData Central (SR Legacy, FNDDS), Open Food Facts (ODbL) and nutrition labels. Prosper is not clinically validated or professionally reviewed.</li>
            </ul>
          </section>
        </>
      )}
    </div>
  )
}

const pctOf = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`)
