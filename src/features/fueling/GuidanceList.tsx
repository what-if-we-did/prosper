import { Link } from 'react-router'
import type { MeasurementSystem } from '../../domain/measurement'
import { amountText } from './format'
import { POPULATIONS, type GuidanceItem, type GuidanceResult } from '../../domain/athletic/guidance'
import { getSource, SOURCE_STATUS_LABELS } from '../../domain/sources/registry'
import fixtures from '../../domain/athletic/source-fixtures.json'

const FX = fixtures.fixtures as Record<string, { location: string; excerpt: string }>

export function GuidanceCard({ item, system }: { item: GuidanceItem; system: MeasurementSystem }) {
  const r = item.rule
  return (
    <li className="guide">
      <p className="guide__title">
        {r.title}
        <span className={`vtag ${item.kind === 'population' ? '' : 'vtag--edu'}`}>{item.kind === 'population' ? 'Published range for your age group' : 'General education'}</span>
      </p>
      {(item.amount || item.perKgText) && (
        <p className="guide__amount">
          {item.amount ? amountText(item.amount, system) : item.perKgText}
          {r.timing && <span className="muted"> · {r.timing}</span>}
        </p>
      )}
      <p className="note">{r.text}</p>
      <AboutGuidance item={item} />
    </li>
  )
}

/** "About this guidance": why it applies, inputs used, calculation, source, limitations. */
export function AboutGuidance({ item }: { item: GuidanceItem }) {
  const r = item.rule
  return (
    <details className="note">
      <summary>About this guidance</summary>
      <dl className="facts">
        <dt>Why it's shown</dt>
        <dd>{item.why.join('; ')}.</dd>
        <dt>Who it's for</dt>
        <dd>{r.populations.map((p) => POPULATIONS[p].label).join(', ')}.</dd>
        {item.amount && (
          <>
            <dt>Calculation</dt>
            <dd>{item.amount.calculation}</dd>
          </>
        )}
        {r.amount?.alternative && (
          <>
            <dt>Also stated as</dt>
            <dd>{r.amount.alternative}</dd>
          </>
        )}
        <dt>Source</dt>
        <dd>
          {r.evidence.map((e) => {
            const s = getSource(e.source)
            return (
              <span key={e.fixture} className="guide__src">
                {s.organization}, <em>{s.title}</em> — {FX[e.fixture]?.location}.{' '}
                {s.url && (
                  <a href={s.url} target="_blank" rel="noreferrer noopener">
                    Publication
                  </a>
                )}{' '}
                <span className={`vtag vtag--${s.status}`}>{s.status ? SOURCE_STATUS_LABELS[s.status] : ''}</span>
                <q className="guide__quote">{FX[e.fixture]?.excerpt}</q>
              </span>
            )
          })}
        </dd>
        <dt>Limitations</dt>
        <dd>
          {[...r.limitations, 'Not a personal prescription or a medical recommendation. Prosper has not been reviewed by a qualified professional.'].join(' ')}
        </dd>
      </dl>
    </details>
  )
}

export function GuidanceList({ result, system, empty }: { result: GuidanceResult; system: MeasurementSystem; empty?: string }) {
  const ageMissing = result.suppressed.some((s) => s.reason === 'age-missing')
  return (
    <>
      {result.items.length === 0 ? empty ? <p className="note">{empty}</p> : null : (
        <ul className="guides">
          {result.items.map((i) => (
            <GuidanceCard key={i.rule.id} item={i} system={system} />
          ))}
        </ul>
      )}
      {ageMissing && (
        <p className="note">
          Some guidance depends on age group. Add your age in <Link to="/settings">Settings → Personal Profile</Link> to see it; Prosper doesn't assume you're an adult.
        </p>
      )}
    </>
  )
}
