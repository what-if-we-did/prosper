import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useSettings } from '../../data/useSettings'
import { referenceFor } from '../../domain/dri/references'
import { analyzePeriod, compareStat, macroShare, MACRO_VIEW, MINERAL_VIEW, previousRange, rangeEnding, topContributors, VITAMIN_VIEW, type TrackedKey } from '../../domain/nutritionAnalysis'
import { nutrientLabel } from '../../domain/nutritionReport'
import { formatDay, toLocalDate } from '../../lib/dates'
import { NutritionShell } from './NutritionPage'
import { Completeness, NutrientSection } from './NutrientRows'
import { chartPoints, fmt, focusKeys, isDate, useEntries, usePeriod, usePeriodParams, valueFor } from './period'
import { DailyChart, MacroShare, PeriodNav, ReferenceContext } from './shared'

const ALL: TrackedKey[] = [...MACRO_VIEW, 'fluids', ...VITAMIN_VIEW, ...MINERAL_VIEW]
const MICROS: TrackedKey[] = [...VITAMIN_VIEW, ...MINERAL_VIEW]

function Page({ children, cls = '' }: { children: ReactNode; cls?: string }) {
  const { view } = useSettings()
  return <div className={`page nutri ${view === 'data' ? 'nutri--data' : ''} ${cls}`}>{children}</div>
}

/** Macros: totals or averages with applicable references, distribution and contributors. */
export function NutritionMacros() {
  const settings = useSettings()
  const profile = settings.profile ?? null
  const pp = usePeriodParams()
  const period = usePeriod(pp.range.from, pp.range.to)
  const entries = useEntries(pp.range.from, pp.range.to)
  const system = settings.measurement
  return (
    <Page>
      <NutritionShell pp={pp}>
        <PeriodNav p={pp} />
        {period && entries && (
          <>
            <section className="card" aria-labelledby="split">
              <h2 className="card__title" id="split">Macro distribution</h2>
              <MacroShare share={entries.length ? macroShare(entries) : null} profile={profile} />
            </section>
            <NutrientSection title={pp.view === 'day' ? 'Energy, macronutrients and fluids' : 'Daily averages (logged days with data)'} keys={[...MACRO_VIEW, 'fluids']} period={period} entries={entries} profile={profile} system={system} view={pp.view} query={pp.query} today={pp.today} />
            <section className="card" aria-labelledby="mcontrib">
              <h2 className="card__title" id="mcontrib">Top contributors</h2>
              <div className="contrib-grid">
                {(['energy', 'protein', 'carbohydrate', 'fat'] as TrackedKey[]).map((k) => {
                  const top = topContributors(entries, k, 3)
                  return (
                    <div key={k}>
                      <h3 className="nrow__h">{nutrientLabel(k)}</h3>
                      {top.length ? (
                        <ol className="contrib">{top.map((c) => <li key={c.name}><span>{c.name}{c.count > 1 ? ` ×${c.count}` : ''}</span><span>{fmt(k, c.amount, system)}</span></li>)}</ol>
                      ) : <p className="note">No recorded values.</p>}
                    </div>
                  )
                })}
              </div>
              <Link className="note" to={`/nutrition/sources${pp.query ? `?${pp.query}` : ''}`}>Ranked food sources →</Link>
            </section>
            <ReferenceContext profile={profile} />
          </>
        )}
      </NutritionShell>
    </Page>
  )
}

type Sort = 'default' | 'name' | 'percent' | 'coverage'
type Filter = 'all' | 'vitamins' | 'minerals' | 'focus'

/** Micros: searchable, filterable, sortable rows; each expands to coverage, contributors and the reference. */
export function NutritionMicros() {
  const settings = useSettings()
  const profile = settings.profile ?? null
  const pp = usePeriodParams()
  const period = usePeriod(pp.range.from, pp.range.to)
  const entries = useEntries(pp.range.from, pp.range.to)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('default')
  const [refOnly, setRefOnly] = useState(false)
  const [dataOnly, setDataOnly] = useState(false)
  const [showEmpty, setShowEmpty] = useState(false)
  const isDay = pp.view === 'day'
  const focus = focusKeys(profile)

  const keys = useMemo(() => {
    if (!period) return []
    const base = filter === 'vitamins' ? VITAMIN_VIEW : filter === 'minerals' ? MINERAL_VIEW : filter === 'focus' ? focus.filter((k) => MICROS.includes(k)) : MICROS
    const pct = (k: TrackedKey) => {
      const r = referenceFor(k, profile)
      const a = valueFor(period, k, isDay).amount
      return r.status === 'available' && a !== null ? a / r.reference.value : -1
    }
    const cov = (k: TrackedKey) => {
      const s = valueFor(period, k, isDay).shown
      return s.relevant ? s.withData / s.relevant : -1
    }
    const list = base.filter((k) => nutrientLabel(k).toLowerCase().includes(q.trim().toLowerCase()) && (!refOnly || referenceFor(k, profile).status === 'available') && (!dataOnly || valueFor(period, k, isDay).amount !== null))
    if (sort === 'name') return [...list].sort((a, b) => nutrientLabel(a).localeCompare(nutrientLabel(b)))
    if (sort === 'percent') return [...list].sort((a, b) => pct(b) - pct(a))
    if (sort === 'coverage') return [...list].sort((a, b) => cov(b) - cov(a))
    return list
  }, [period, filter, focus, q, refOnly, dataOnly, sort, profile, isDay])

  return (
    <Page>
      <NutritionShell pp={pp}>
        <PeriodNav p={pp} />
        <details className="card disclose micro-tools">
          <summary>Search, filter and sort</summary>
          <label className="field">
            <span className="visually-hidden">Search nutrients</span>
            <input type="search" placeholder="Search vitamins and minerals" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="chips" role="radiogroup" aria-label="Show">
            {(['all', 'vitamins', 'minerals', 'focus'] as Filter[]).map((f) => (
              <button key={f} type="button" role="radio" aria-checked={filter === f} className={filter === f ? 'chip chip--on' : 'chip'} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All' : f === 'focus' ? 'Your focus' : f[0].toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
          <div className="micro-tools__row">
            <label className="check"><input type="checkbox" checked={refOnly} onChange={(e) => setRefOnly(e.target.checked)} /> With a reference</label>
            <label className="check"><input type="checkbox" checked={dataOnly} onChange={(e) => setDataOnly(e.target.checked)} /> With recorded data</label>
            <label className="field micro-tools__sort">
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="default">Group order</option>
                <option value="name">Name</option>
                <option value="percent">% of reference</option>
                <option value="coverage">Coverage</option>
              </select>
            </label>
          </div>
        </details>
        {period && entries && (() => {
          // Nutrients with nothing recorded wait behind a button, unless someone is looking for one.
          const recorded = keys.filter((k) => valueFor(period, k, isDay).amount !== null)
          const shown = showEmpty || q.trim() || filter === 'focus' ? keys : recorded
          return (
          <>
            <Completeness period={period} view={pp.view} today={pp.today} />
            {shown.length ? (
              <NutrientSection title={`${shown.length} ${shown.length === 1 ? 'nutrient' : 'nutrients'}${isDay ? '' : ' · daily averages'}`} keys={shown} period={period} entries={entries} profile={profile} system={settings.measurement} view={pp.view} query={pp.query} today={pp.today} />
            ) : (
              !keys.length && <p className="empty">No nutrients match.</p>
            )}
            {keys.length > shown.length && (
              <button type="button" className="btn btn--secondary" onClick={() => setShowEmpty(true)}>
                Show {keys.length - shown.length} with nothing recorded
              </button>
            )}
            <p className="note">Percentages compare recorded amounts with population reference values for your profile; they are not a personal requirement or an assessment of adequacy. “≥” means some entries lack the value.</p>
          </>
          )
        })()}
      </NutritionShell>
    </Page>
  )
}

const PRESETS = [7, 30, 90] as const
const TREND_CHIPS: TrackedKey[] = ['energy', 'protein', 'carbohydrate', 'fat', 'fiber', 'fluids']

/** Trends: 7 / 30 / 90 days or a custom range, one nutrient, compared with the previous equal period. */
export function NutritionTrends() {
  const settings = useSettings()
  const profile = settings.profile ?? null
  const system = settings.measurement
  const navigate = useNavigate()
  const today = toLocalDate()
  const [params, setParams] = useSearchParams()
  const kParam = params.get('k') as TrackedKey | null
  const k: TrackedKey = kParam && ALL.includes(kParam) ? kParam : 'energy'
  const end = isDate(params.get('date')) && params.get('date')! <= today ? params.get('date')! : today
  const cf = params.get('from')
  const ct = params.get('to')
  const custom = isDate(cf) && isDate(ct) && cf <= ct && ct <= today
  const days = Number(params.get('days')) || 7
  const range = custom ? { from: cf!, to: ct! } : rangeEnding(end, PRESETS.includes(days as 7) ? days : 7)
  const prev = previousRange(range.from, range.to)
  const entries = useEntries(prev.from, range.to)
  const set = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params)
    for (const [key, v] of Object.entries(next)) {
      if (v === null) p.delete(key)
      else p.set(key, v)
    }
    setParams(p, { replace: true })
  }
  const cur = entries ? analyzePeriod(range.from, range.to, entries) : undefined
  const before = entries ? analyzePeriod(prev.from, prev.to, entries) : undefined
  const r = referenceFor(k, profile)
  const len = cur?.days.length ?? 0

  return (
    <Page>
      <NutritionShell pp={{ query: '' }}>
        <section className="card trend-tools" aria-label="Trend period">
          <div className="chips" role="radiogroup" aria-label="Period">
            {PRESETS.map((d) => (
              <button key={d} type="button" role="radio" aria-checked={!custom && days === d} className={!custom && days === d ? 'chip chip--on' : 'chip'} onClick={() => set({ days: String(d), from: null, to: null })}>
                {d} days
              </button>
            ))}
            <button type="button" role="radio" aria-checked={custom} className={custom ? 'chip chip--on' : 'chip'} onClick={() => set({ from: range.from, to: range.to })}>Custom</button>
          </div>
          {custom ? (
            <div className="form__grid">
              <label className="field">From<input type="date" value={cf!} max={ct!} onChange={(e) => isDate(e.target.value) && e.target.value <= ct! && set({ from: e.target.value })} /></label>
              <label className="field">To<input type="date" value={ct!} min={cf!} max={today} onChange={(e) => isDate(e.target.value) && e.target.value >= cf! && e.target.value <= today && set({ to: e.target.value })} /></label>
            </div>
          ) : (
            <label className="field">Ending<input type="date" value={end} max={today} onChange={(e) => isDate(e.target.value) && set({ date: e.target.value === today ? null : e.target.value })} /></label>
          )}
          <div className="chips" role="radiogroup" aria-label="Nutrient">
            {TREND_CHIPS.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={k === t} className={k === t ? 'chip chip--on' : 'chip'} onClick={() => set({ k: t === 'energy' ? null : t })}>{nutrientLabel(t)}</button>
            ))}
            <label className="field trend-tools__more">
              <span className="visually-hidden">Other nutrient</span>
              <select value={TREND_CHIPS.includes(k) ? '' : k} onChange={(e) => e.target.value && set({ k: e.target.value })}>
                <option value="">Other nutrient…</option>
                {[...VITAMIN_VIEW, ...MINERAL_VIEW, 'sugars', 'addedSugars', 'saturatedFat'].map((o) => <option key={o} value={o}>{nutrientLabel(o as TrackedKey)}</option>)}
              </select>
            </label>
          </div>
        </section>
        {cur && before && (
          <>
            <section className="card" aria-labelledby="trend-h">
              <h2 className="card__title" id="trend-h">{nutrientLabel(k)} · {formatDay(range.from)} – {formatDay(range.to)}</h2>
              <DailyChart k={k} points={chartPoints(cur, k, today)} reference={r.status === 'available' ? r.reference : undefined} system={system} onPick={(d) => navigate(`/journal?date=${d}`)} />
              <TrendSummary k={k} cur={cur.stats[k]} prev={before.stats[k]} logged={cur.loggedDays} prevLogged={before.loggedDays} len={len} system={system} />
            </section>
            <section className="card" aria-label="Days">
              <details className="disclose">
                <summary>Day by day ({cur.days.filter((d) => d.date <= today).length})</summary>
                <table className="mr__table">
                  <thead><tr><th scope="col">Day</th><th scope="col">{nutrientLabel(k)}</th><th scope="col">Entries</th></tr></thead>
                  <tbody>
                    {cur.days.filter((d) => d.date <= today).reverse().map((d) => {
                      const t = d.tallies[k]
                      return (
                        <tr key={d.date}>
                          <th scope="row">{d.entryCount ? <Link to={`/journal?date=${d.date}`}>{formatDay(d.date)}</Link> : formatDay(d.date)}</th>
                          <td>{!d.entryCount ? 'not logged' : t.amount === null ? 'not recorded' : `${t.withData < t.relevant ? '≥ ' : ''}${fmt(k, t.amount, system)}`}</td>
                          <td>{d.entryCount || '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </details>
              <p className="note">Tap a bar or a day to open it in the Journal.</p>
            </section>
          </>
        )}
      </NutritionShell>
    </Page>
  )
}

function TrendSummary({ k, cur, prev, logged, prevLogged, len, system }: { k: TrackedKey; cur: ReturnType<typeof analyzePeriod>['stats'][TrackedKey]; prev: ReturnType<typeof analyzePeriod>['stats'][TrackedKey]; logged: number; prevLogged: number; len: number; system: ReturnType<typeof useSettings>['measurement'] }) {
  const c = compareStat(cur, prev)
  return (
    <div className="trend-sum">
      <div className="stats">
        <div className="stat"><div className="stat__label">Average · days with data</div><div className="stat__value">{c.current === null ? '—' : `${cur.partialDays ? '≥ ' : ''}${fmt(k, c.current, system)}`}</div></div>
        <div className="stat"><div className="stat__label">Range</div><div className="stat__value">{cur.min === null || cur.max === null ? '—' : `${fmt(k, cur.min, system)} – ${fmt(k, cur.max, system)}`}</div></div>
        <div className="stat"><div className="stat__label">Previous {len} days</div><div className="stat__value">{c.previous === null ? '—' : `${prev.partialDays ? '≥ ' : ''}${fmt(k, c.previous, system)}`}</div></div>
        <div className="stat"><div className="stat__label">Change</div><div className="stat__value">{c.change === null ? '—' : `${c.change > 0 ? '▲ +' : c.change < 0 ? '▼ ' : ''}${Math.round(c.change * 100)}%`}</div>{c.change !== null && (cur.partialDays || prev.partialDays) ? <div className="stat__label">Partial data · approximate</div> : null}</div>
      </div>
      <p className="note">
        Logged on {logged} of {len} days; {nutrientLabel(k).toLowerCase()} recorded on {cur.daysWithData}{cur.partialDays ? `, partly on ${cur.partialDays}` : ''}. Previous period: logged on {prevLogged} days, data on {prev.daysWithData}{prev.partialDays ? `, partly on ${prev.partialDays}` : ''}.
        {' '}Averages leave out days without data; a change can reflect what was logged rather than what was eaten.
      </p>
    </div>
  )
}

/** Food sources: ranked contributors to one nutrient, with frequency and links to the journal. */
export function NutritionSources() {
  const settings = useSettings()
  const system = settings.measurement
  const pp = usePeriodParams()
  const period = usePeriod(pp.range.from, pp.range.to)
  const entries = useEntries(pp.range.from, pp.range.to)
  const [k, setK] = useState<TrackedKey>('energy')
  const top = entries ? topContributors(entries, k, 25) : []
  const total = period?.stats[k].total ?? null
  const daysOf = (name: string) => {
    const id = name.trim().toLowerCase()
    return [...new Set((entries ?? []).filter((e) => e.food.name.trim().toLowerCase() === id).map((e) => e.localDate))].sort().reverse()
  }
  return (
    <Page>
      <NutritionShell pp={pp}>
        <PeriodNav p={pp} />
        <section className="card" aria-labelledby="src-h">
          <div className="card__head">
            <h2 className="card__title" id="src-h">Food sources</h2>
            <label className="field">
              <span className="visually-hidden">Nutrient</span>
              <select value={k} onChange={(e) => setK(e.target.value as TrackedKey)}>
                {ALL.map((o) => <option key={o} value={o}>{nutrientLabel(o)}</option>)}
              </select>
            </label>
          </div>
          {top.length ? (
            <ol className="sources">
              {top.map((c, i) => {
                const share = total ? c.amount / total : null
                const ds = daysOf(c.name)
                return (
                  <li key={c.name} className="sources__row">
                    <span className="sources__rank">{i + 1}</span>
                    <span className="sources__main">
                      <span className="entry__name">{c.name}</span>
                      <span className="entry__meta">{c.count} {c.count === 1 ? 'entry' : 'entries'} · {ds.length} {ds.length === 1 ? 'day' : 'days'} · <Link to={`/journal?date=${ds[0]}`}>{ds.length > 1 ? 'latest day' : 'open day'}</Link></span>
                      {share !== null && <span className="sources__bar" aria-hidden="true"><span style={{ width: `${Math.max(2, share * 100)}%` }} /></span>}
                    </span>
                    <span className="sources__amount">{fmt(k, c.amount, system)}{share !== null && <span className="muted"> · {Math.round(share * 100)}%</span>}</span>
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="note">No recorded {nutrientLabel(k).toLowerCase()} values in this period.</p>
          )}
          {period && top.length > 0 && (
            <p className="note">
              Shares are of the recorded {nutrientLabel(k).toLowerCase()} total ({total === null ? '—' : fmt(k, total, system)}).
              {period.stats[k].missing + period.stats[k].otherForm > 0 && ` ${period.stats[k].missing + period.stats[k].otherForm} entries without a value aren’t included.`}
            </p>
          )}
          <Link className="note" to={`/nutrition/n/${k}${pp.query ? `?${pp.query}` : ''}`}>{nutrientLabel(k)} details, references and sources →</Link>
        </section>
      </NutritionShell>
    </Page>
  )
}
