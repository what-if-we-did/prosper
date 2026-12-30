import { useSettings } from '../../data/useSettings'
import { HowItWorks } from '../../ui/HowItWorks'
import { Link } from 'react-router'
import type { MeasurementSystem } from '../../domain/measurement'
import { amdrFor, INTAKE_TYPE_LABELS, referenceProfile, type NutrientReference, type ReferenceResult } from '../../domain/dri/references'
import type { Tally, TrackedKey } from '../../domain/nutritionAnalysis'
import { nutrientLabel } from '../../domain/nutritionReport'
import type { Profile } from '../../domain/profile'
import { fmt, isDate, rangeLabel, type ChartPoint, type usePeriodParams, type View } from './period'

/** A recorded total: "—" when nothing is known, "≥ x" when some entries lack it, "~x" when estimated. */
export function TallyAmount({ t, system, average }: { t: Pick<Tally, 'amount' | 'withData' | 'relevant' | 'estimated'> & { key: TrackedKey }; system: MeasurementSystem; average?: number | null }) {
  const amount = average !== undefined ? average : t.amount
  if (amount === null) return <span className="value--unknown">—<span className="visually-hidden"> not recorded</span></span>
  const partial = t.withData < t.relevant
  const est = t.estimated > 0
  return (
    <span className={est ? 'value--estimated' : undefined} title={partial ? `${t.relevant - t.withData} entries without this value` : est ? 'Includes estimates' : undefined}>
      {partial ? '≥ ' : est ? '~' : ''}
      {fmt(t.key, amount, system)}
    </span>
  )
}

/**
 * Recorded amount against a reference: a neutral bar capped at the reference
 * with the percentage as text (never colour alone, never red/green).
 */
export function Meter({ amount, partial, reference, label }: { amount: number | null; partial: boolean; reference: NutrientReference; label: string }) {
  const ratio = amount === null ? 0 : amount / reference.value
  const pct = Math.round(ratio * 100)
  const text = amount === null ? 'not recorded' : `${partial ? 'at least ' : ''}${pct}% of the ${reference.approximate ?? reference.type}`
  return (
    <div className="meter" role="img" aria-label={`${label}: ${text}`}>
      <div className={`meter__fill${partial ? ' meter__fill--partial' : ''}${ratio >= 1 ? ' meter__fill--reached' : ''}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
    </div>
  )
}

/** The reference line under a nutrient: value + type, or why none is shown. */
export function ReferenceText({ r, system, k }: { r: ReferenceResult; system: MeasurementSystem; k: TrackedKey }) {
  if (r.status === 'available')
    return (
      <span>
        <abbr title={r.reference.approximate ? `Approximate: beverage portion of the ${INTAKE_TYPE_LABELS.AI} for total water` : INTAKE_TYPE_LABELS[r.reference.type]}>{r.reference.approximate ? 'About' : r.reference.type === 'RDA' || r.reference.type === 'AI' ? 'Daily' : r.reference.type}</abbr> {fmt(k, r.reference.value, system)}
      </span>
    )
  if (r.status === 'none') return <span>No reference value</span>
  return <span>Reference not shown</span>
}

/** Who the references are for, and the notes that apply to this profile. */
export function ReferenceContext({ profile }: { profile: Profile | null | undefined }) {
  const prof = referenceProfile(profile)
  const athlete = profile?.athleteMode || profile?.exerciseContext || profile?.activity === 'athlete' || profile?.activity === 'very'
  return (
    <section className="card refctx" aria-label="About the reference values">
      {prof.status === 'no-age' && (
        <p>
          Everything you log is shown below. To compare it with reference values, add your age (and sex for reference values) in{' '}
          <Link to="/settings">Settings → Personal Profile</Link>.
        </p>
      )}
      {prof.status === 'unsupported-age' && <p>Prosper's reference values cover ages 9 and older, so none are shown. Everything you log is still listed.</p>}
      {prof.status === 'ok' && (
        <>
          <p>
            Reference values: US Dietary Reference Intakes for ages {prof.band.replace('+', ' and older')}
            {prof.sex === 'unspecified' ? ' (sex not specified — references that differ by sex are not shown)' : `, ${prof.sex}s`}.
          </p>
          {prof.lifeStage === 'adolescent' && <p className="note">During the teenage years the body builds bone and muscle quickly; these references are set for growing bodies.</p>}
          {athlete && (
            <p className="note">
              Training can raise needs for energy, carbohydrate, protein, fluids and some minerals above these general-population references. Published sports guidance around your sessions is in{' '}
              <Link to="/activity">Fueling</Link>; it never changes the reference values here.
            </p>
          )}
        </>
      )}
      <details className="note">
        <summary>How to read these numbers</summary>
        <ul>
          <li>Amounts are what you recorded. "—" means not recorded; "≥" means some entries lack the value, so the real total is higher; "~" marks estimates from typical foods.</li>
          <li>Recorded intake is what you logged, not a confirmed measure of everything you ate or drank.</li>
          <li>RDA and AI are planning references for healthy populations, not personal requirements. Being below one on a day — or even on average — doesn't mean a deficiency, and being above an RDA doesn't mean too much.</li>
          <li>A Tolerable Upper Intake Level is the highest usual intake unlikely to cause harm for most people; being under it doesn't guarantee safety for an individual, and day-to-day ups and downs are normal, not medical findings.</li>
          <li>Entry coverage shows how many logged items have data for a nutrient. It does not measure what you actually ate or absorbed.</li>
          <li>These references don't apply during pregnancy or breastfeeding, or with medical conditions that change nutritional needs. A doctor or registered dietitian can advise on individual needs.</li>
        </ul>
      </details>
    </section>
  )
}

/** Energy share of protein, carbohydrate and fat with the AMDR ranges as text. */
export function MacroShare({ share, profile }: { share: { protein: number; carbohydrate: number; fat: number; entries: number; of: number } | null; profile: Profile | null | undefined }) {
  const { view } = useSettings()
  if (!share) return <p className="note">Not shown: an energy split is only meaningful when every entry has protein, carbohydrate and fat recorded.</p>
  const amdr = amdrFor(profile)
  const parts = [
    ['protein', 'Protein', share.protein],
    ['carbohydrate', 'Carbohydrate', share.carbohydrate],
    ['fat', 'Fat', share.fat],
  ] as const
  if (view === 'data') return (
    <table className="nutrition-table">
      <thead><tr><th scope="col">Macro</th><th scope="col">Energy share</th>{amdr && <th scope="col">AMDR</th>}</tr></thead>
      <tbody>{parts.map(([k, label, v]) => (
        <tr key={k}><th scope="row">{k === 'carbohydrate' ? 'Carbs' : label}</th><td>{v.toFixed(1)}%</td>{amdr && <td>{amdr[k][0]}–{amdr[k][1]}%</td>}</tr>
      ))}</tbody>
    </table>
  )
  return (
    <div className="macro">
      <div className="macro-plot">
        <svg viewBox="0 0 120 120" role="img" aria-label={parts.map(([, l, v]) => `${l} ${Math.round(v)}%`).join(', ')}>
          {parts.map(([k, , v], i) => (
            <circle key={k} cx="60" cy="60" r="48" fill="none" stroke={`var(--color-chart-${i + 1})`} strokeWidth="19"
              pathLength="100" strokeDasharray={`${v} 100`} strokeDashoffset={-parts.slice(0, i).reduce((sum, part) => sum + part[2], 0)}
              transform="rotate(-90 60 60)" />
          ))}
          <text x="60" y="57" textAnchor="middle" fill="currentColor" fontSize="14" fontWeight="600">Energy</text>
          <text x="60" y="73" textAnchor="middle" fill="currentColor" fontSize="13">split</text>
        </svg>
      <ul className="macro__legend">
        {parts.map(([k, l, v]) => (
          <li key={k}>
            <span className={`swatch swatch--${k}`} aria-hidden /> {l} {Math.round(v)}%
            {amdr && (
              <span className="muted">
                {' '}
                · <abbr title={INTAKE_TYPE_LABELS.AMDR}>AMDR</abbr> {amdr[k][0]}–{amdr[k][1]}%
              </span>
            )}
          </li>
        ))}
      </ul>
      </div>
      <p className="note">
        Based on {share.entries} {share.entries === 1 ? 'item' : 'items'}. Excludes alcohol.
      </p>
    </div>
  )
}

/** Lightweight SVG bar chart of daily recorded totals with an optional reference line and a data table for screen readers. */
export function DailyChart({ k, points, reference, system, onPick }: { k: TrackedKey; points: ChartPoint[]; reference?: NutrientReference; system: MeasurementSystem; /** Date drill-through: tapping a logged day. */ onPick?: (date: string) => void }) {
  const { view } = useSettings()
  const W = 320
  const H = 120
  const top = 8
  const max = Math.max(1, ...points.map((p) => p.amount ?? 0), reference ? reference.value : 0) * 1.08
  const bw = W / points.length
  const y = (v: number) => H - (v / max) * (H - top)
  const day = (d: string) => Number(d.slice(8))
  const label = nutrientLabel(k)
  return (
    <figure className="chart">
      {view === 'visual' && <>
      <svg viewBox={`0 0 ${W} ${H + 16}`} role="img" aria-label={`${label}, recorded daily totals${reference ? `, ${reference.type} ${fmt(k, reference.value, system)}` : ''}`}>
        <defs>
          <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" fill="var(--color-chart-1)" opacity="0.35" />
            <line x1="0" y1="0" x2="0" y2="4" stroke="var(--color-chart-1)" strokeWidth="2" />
          </pattern>
        </defs>
        <line x1="0" x2={W} y1={H} y2={H} stroke="var(--color-border)" />
        {points.map((p, i) => {
          const x = i * bw + bw * 0.15
          const w = bw * 0.7
          if (!p.logged) return <circle key={p.date} cx={x + w / 2} cy={H - 3} r={1.6} fill="var(--color-text-faint)" />
          if (p.amount === null) return <rect key={p.date} x={x} y={H - 2} width={w} height={2} fill="var(--color-text-faint)" />
          return <rect key={p.date} x={x} y={y(p.amount)} width={w} height={H - y(p.amount)} rx={1.5} fill={p.partial ? 'url(#hatch)' : 'var(--color-chart-1)'} opacity={p.today ? 0.5 : undefined} />
        })}
        {onPick &&
          points.map((p, i) =>
            p.logged ? (
              <rect key={`hit-${p.date}`} className="chart__hit" x={i * bw} y={0} width={bw} height={H} fill="transparent" onClick={() => onPick(p.date)}>
                <title>{p.date}</title>
              </rect>
            ) : null,
          )}
        {reference && (
          <>
            <line x1="0" x2={W} y1={y(reference.value)} y2={y(reference.value)} stroke="var(--color-chart-3)" strokeDasharray="4 3" />
            <text x={W - 2} y={y(reference.value) - 3} textAnchor="end" className="chart__ref">
              {reference.type}
            </text>
          </>
        )}
        {points.map((p, i) =>
          points.length <= 7 || i % 5 === 0 || i === points.length - 1 ? (
            <text key={p.date} x={i * bw + bw / 2} y={H + 12} textAnchor="middle" className="chart__axis">
              {day(p.date)}
            </text>
          ) : null,
        )}
      </svg>
      <figcaption>
        {points.some((p) => p.today && p.logged) && <p className="note">Faded bar: today, so far.</p>}
        <HowItWorks>
          <p>
            Daily recorded totals. Hatched: some entries lack this value. Dot: not logged. Flat line: logged, value unknown.
            {reference ? ` Dashed line: ${reference.type}.` : ''}
          </p>
        </HowItWorks>
      </figcaption>
      </>}
      <table className={view === 'data' ? 'nutrition-table' : 'visually-hidden'}>
        <caption>{label} by day</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{p.date}</th>
              <td>{!p.logged ? 'not logged' : p.amount === null ? 'not recorded' : `${p.partial ? 'at least ' : ''}${fmt(k, p.amount, system)}`}{p.today && p.logged ? ' (today, so far)' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

export function PeriodNav({ p }: { p: ReturnType<typeof usePeriodParams> }) {
  const { view, date, range, today, set, step, canNext } = p
  return (
    <>
      <div className="chips" role="group" aria-label="Period">
        {(['day', 'week', 'month'] as View[]).map((v) => (
          <button key={v} type="button" className={view === v ? 'chip chip--on' : 'chip'} aria-pressed={view === v} onClick={() => set({ view: v })}>
            {v === 'day' ? 'Day' : v === 'week' ? 'Week' : 'Month'}
          </button>
        ))}
      </div>
      <nav className="daynav" aria-label={`Choose a ${view}`}>
        <button type="button" className="btn btn--ghost" aria-label={`Previous ${view}`} onClick={() => step(-1)}>
          ‹
        </button>
        <label className="daynav__date">
          <span className="visually-hidden">Date</span>
          <input type="date" value={date} max={today} onChange={(e) => isDate(e.target.value) && set({ date: e.target.value })} />
        </label>
        <button type="button" className="btn btn--ghost" aria-label={`Next ${view}`} disabled={!canNext} onClick={() => step(1)}>
          ›
        </button>
        {(range.from > today || range.to < today) && (
          <button type="button" className="btn btn--secondary" onClick={() => set({ date: today })}>
            Today
          </button>
        )}
      </nav>
      <h2 className="day-heading">{rangeLabel(view, range.from, range.to)}</h2>
    </>
  )
}

