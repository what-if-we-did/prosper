import type { MeasurementSystem } from '../../domain/measurement'
import type { JournalEntry } from '../../domain/journal'
import type { Profile } from '../../domain/profile'
import type { ReferenceKey } from '../../domain/dri/references'
import { INTAKE_TYPE_LABELS, VERIFICATION_LABELS } from '../../domain/dri/references'
import type { TrackedKey } from '../../domain/nutritionAnalysis'
import { amountAgainstLimit, upperLimitContext, upperLimitDays } from '../../domain/supplementUL'
import { fmt } from './period'

/**
 * Food vs supplement parts of a recorded amount (Assignment 11D). The parts
 * come from the same entries as the total, split by kind, so nothing is
 * counted twice. Visual view adds a two-part bar; Data view shows the numbers.
 */
export function SourceSplit({ k, food, supplement, system, data, days }: { k: TrackedKey; food: number; supplement: number; system: MeasurementSystem; data: boolean; days?: { supplement: number; logged: number } }) {
  if (supplement <= 0) return null
  const total = food + supplement
  const share = total > 0 ? Math.round((supplement / total) * 100) : 0
  return (
    <div className="src-split">
      {!data && (
        <div className="src-split__bar" role="img" aria-label={`${share}% of the recorded amount from supplements`}>
          <span className="src-split__food" style={{ width: `${100 - share}%` }} />
          <span className="src-split__supp" style={{ width: `${share}%` }} />
        </div>
      )}
      <dl className="src-split__parts">
        <div>
          <dt><span className="src-split__key src-split__key--food" aria-hidden="true" />From food and drinks</dt>
          <dd>{food > 0 ? fmt(k, Math.round(food * 100) / 100, system) : 'none recorded'}</dd>
        </div>
        <div>
          <dt><span className="src-split__key src-split__key--supp" aria-hidden="true" />From supplements</dt>
          <dd>{fmt(k, Math.round(supplement * 100) / 100, system)}{data ? ` (${share}%)` : ''}</dd>
        </div>
      </dl>
      {days && <p className="note" style={{ margin: 0 }}>Supplements recorded with this nutrient on {days.supplement} of {days.logged} logged days.{days.logged > 1 ? ' Totals for the period.' : ''}</p>}
    </div>
  )
}

const SCOPE_TEXT = {
  supplemental: 'supplements',
  synthetic: 'synthetic forms from supplements and fortified foods',
  preformed: 'preformed vitamin A',
}
const SCOPE_RECORDED: Partial<Record<ReferenceKey, string>> = {
  magnesium: 'Recorded magnesium from supplements',
  niacin: 'Recorded niacin from supplements',
  folate: 'Recorded folic acid from supplements',
  vitaminA: 'Recorded preformed vitamin A from supplements',
  vitaminE: 'Recorded natural-form vitamin E (α-tocopherol) from supplements',
}

const bandText = (band: string) => `ages ${band.replace('-', '–')}`

/**
 * Upper-limit context (11D): the recorded amount within the UL's scope,
 * compared with the UL for the person's age band. Factual only: no safety,
 * medical or dosing statements.
 */
export function UpperLimitCard({ k, label, entries, profile, system, day }: { k: ReferenceKey; label: string; entries: JournalEntry[]; profile: Profile | null; system: MeasurementSystem; day: boolean }) {
  if (k === 'fluids') return null
  const ctx = day ? upperLimitContext(k, entries, profile) : null
  const days = day ? null : upperLimitDays(k, entries, profile)
  const probe = ctx ?? upperLimitContext(k, [], profile)
  if (probe.status === 'none' && !days) return null
  const ul = days?.ul ?? ('ul' in probe ? probe.ul : undefined)
  // Open when there is something to compare; otherwise one line.
  const relevant = ctx?.status === 'compared' || (days?.above ?? 0) > 0
  const body = (
    <>
      {ul && (
        <p className="note" style={{ marginTop: 0 }}>
          {INTAKE_TYPE_LABELS.UL} for {bandText(ul.band)}: <strong>{fmt(k, ul.value, system)} per day</strong>
          {ul.appliesTo === 'total' ? ', from food, drinks and supplements together.' : `, for ${SCOPE_TEXT[ul.appliesTo]} only.`} <span className={`vtag vtag--${ul.verification.status}`}>{VERIFICATION_LABELS[ul.verification.status]}</span>
        </p>
      )}
      {ctx?.status === 'compared' && (
        <>
          <p className="ul-line">
            {ctx.scope === 'total' ? 'Recorded on this day' : SCOPE_RECORDED[k] ?? 'Recorded from supplements'}: <strong>{ctx.atLeast ? 'at least ' : ''}{amountAgainstLimit(ctx.amount, ctx.ul.value)} {ctx.ul.unit}</strong>
            {ctx.converted ? ' (includes amounts converted with FDA factors)' : ''}.{' '}
            {ctx.above ? <span className="ul-line__above">This is above the UL for {bandText(ctx.ul.band)}.</span> : ctx.atLeast ? 'Some amounts could not be included, so this is a minimum.' : 'This is not above the UL.'}
          </p>
          {ctx.notes.length > 0 && (
            <ul className="note">
              {ctx.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </>
      )}
      {ctx?.status === 'no-supplement' && <p className="note">{ul && (ul.band === '9-13' || ul.band === '14-18') ? `For ages under 19, upper-limit context is shown only on days with a supplement that lists ${label.toLowerCase()}, and none was logged on this day.` : `No supplement listing ${label.toLowerCase()} was logged on this day, so there is nothing within this limit’s scope to compare.`}</p>}
      {ctx?.status === 'withheld' && <p className="note">Not compared. {ctx.reason}</p>}
      {!day &&
        (days ? (
          <p className="ul-line">
            Compared on {days.compared} logged {days.compared === 1 ? 'day' : 'days'}; the recorded amount was above the UL on <strong>{days.above}</strong>
            {days.above === 1 ? ' day' : ' days'}. Open a day for details.
          </p>
        ) : probe.status === 'withheld' ? (
          <p className="note">Not compared. {probe.reason}</p>
        ) : (
          <p className="note">No day in this period had an amount within this limit’s scope to compare.</p>
        ))}
      <p className="note">ULs describe usual intake over time, are set for healthy people, and are not a target. One day above a UL is not a medical finding, and Prosper gives no dosing advice. Supplement amounts are as printed on labels, which Prosper doesn’t verify.</p>
    </>
  )
  return relevant ? (
    <section className="card" aria-labelledby="ul-title">
      <h2 className="card__title" id="ul-title">Upper limit</h2>
      {body}
    </section>
  ) : (
    <details className="card disclose">
      <summary>Upper limit</summary>
      {body}
    </details>
  )
}
