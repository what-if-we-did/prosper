import { Fold } from '../../ui/Fold'
import { Link, Navigate, useParams } from 'react-router'
import type { JournalEntry } from '../../domain/journal'
import type { ReferenceResult, Verification } from '../../domain/dri/references'
import { entryValue } from '../../domain/nutritionAnalysis'
import { useSettings } from '../../data/useSettings'
import { NUTRIENT_ROLES } from '../../domain/dri/nutrientInfo'
import { DRI_DATASET, INTAKE_TYPE_LABELS, populationLabel, referenceFor, REFERENCE_KEYS, VERIFICATION_LABELS } from '../../domain/dri/references'
import { NUTRIENT_FORMS } from '../../domain/nutrients'
import { isPartial, TRACKED, topContributors, type TrackedKey } from '../../domain/nutritionAnalysis'
import { nutrientLabel } from '../../domain/nutritionReport'
import { DailyChart, Meter, PeriodNav, TallyAmount } from './shared'
import { SourceFinder } from './SourceFinder'
import { SourceSplit, UpperLimitCard } from './SupplementParts'
import { chartPoints, fmt, noReferenceReason, percentText, useEntries, usePeriod, usePeriodParams } from './period'

const UL_SCOPE = {
  total: 'Applies to total intake from food, drinks and supplements.',
  supplemental: 'Applies to supplements (and medicines or fortificants) only.',
  synthetic: 'Applies to synthetic forms from supplements and fortified foods only.',
  preformed: 'Applies to preformed vitamin A (retinol) only.',
}

export function NutrientDetail() {
  const { key } = useParams()
  const settings = useSettings()
  const pp = usePeriodParams()
  const period = usePeriod(pp.range.from, pp.range.to)
  const entries = useEntries(pp.range.from, pp.range.to)
  if (!key || !(TRACKED as string[]).includes(key)) return <Navigate to="/nutrition" replace />
  const k = key as TrackedKey
  const profile = settings.profile ?? null
  const system = settings.measurement
  const r = referenceFor(k, profile)
  const label = nutrientLabel(k)
  const form = r.status === 'available' && r.reference.form ? r.reference.form : NUTRIENT_FORMS[k]
  const isDay = pp.view === 'day'

  return (
    <div className="page">
      <header>
        <p className="note">
          <Link to={`/nutrition${pp.query ? `?${pp.query}` : ''}`}>‹ Nutrition</Link>
        </p>
        <h1 className="page__title">{label}</h1>
        <p className="page__subtitle">{NUTRIENT_ROLES[k]}</p>
      </header>
      <PeriodNav p={pp} />
      {period && entries && (
        <>
          <section className="card" aria-labelledby="recorded">
            <h2 className="card__title" id="recorded">
              {isDay ? 'Recorded' : 'Average per logged day'}
            </h2>
            {(() => {
              const t = period.days[0].tallies[k]
              const s = period.stats[k]
              const amount = isDay ? t.amount : s.average
              const partial = isDay ? isPartial(t) : s.partialDays > 0
              const shown = isDay ? t : { key: k, amount: s.average, withData: s.withData, relevant: s.relevant, estimated: s.estimated }
              const known = (isDay ? t.reported + t.estimated : s.reported + s.estimated) || 0
              const reported = isDay ? t.reported : s.reported
              return (
                <>
                  <p className="big">
                    <TallyAmount t={shown} system={system} average={amount} />
                    {r.status === 'available' && amount !== null && <span className="muted"> · {percentText(amount, partial, r.reference)}</span>}
                  </p>
                  {r.status === 'available' && <Meter amount={amount} partial={partial} reference={r.reference} label={label} />}
                  <p className="note">
                    {shown.relevant === 0
                      ? 'No logged entries are expected to contain this.'
                      : `Data for ${shown.withData} of ${shown.relevant} entries.`}
                    {known > 0 && ` ${Math.round((reported / known) * 100)}% as reported on labels or by product data, ${Math.round(((known - reported) / known) * 100)}% estimated from typical foods or converted between units.`}
                    {!isDay && (period.todayOnly ? ' Today so far: the only logged day in this period.' : ` ${s.daysWithData} of ${period.averagedDays} ${period.todayLeftOut ? 'finished ' : ''}logged days have data; unlogged days are not counted.${period.todayLeftOut ? ' Today is not in the average.' : ''}`)}
                    {(isDay ? t.otherForm : s.otherForm) > 0 && ' Some values were left out because their source may use another chemical form.'}
                  </p>
                  {isDay && t.missingFoods.length > 0 && <p className="note">Logged without this value: {t.missingFoods.join(', ')}.</p>}
                  <SourceSplit k={k} food={isDay ? t.food : s.food} supplement={isDay ? t.supplement : s.supplement} system={system} data={settings.view === 'data'} days={isDay ? undefined : { supplement: s.supplementDays, logged: period.loggedDays }} />
                </>
              )
            })()}
            {!isDay && <DailyChart k={k} points={chartPoints(period, k, pp.today)} reference={r.status === 'available' ? r.reference : undefined} system={system} />}
          </section>

          {(REFERENCE_KEYS as string[]).includes(k) && (
            <UpperLimitCard k={k} label={label} entries={entries.filter((e) => e.localDate >= pp.range.from && e.localDate <= pp.range.to)} profile={profile} system={system} day={isDay} />
          )}

          {topContributors(entries, k, 1).length > 0 && (
          <section className="card" aria-labelledby="contrib">
            <h2 className="card__title" id="contrib">Top contributors</h2>
            {(() => {
              const c = topContributors(entries, k, 8)
              return c.length === 0 ? (
                <p className="note">No logged food, drink or supplement has a recorded amount in this period.</p>
              ) : (
                <Fold label={`Show foods (${c.length})`}>
                <ol className="contrib">
                  {c.map((x) => (
                    <li key={x.name}>
                      <span>
                        {x.name}
                        {x.count > 1 ? ` ×${x.count}` : ''}
                      </span>
                      <span>{fmt(k, x.amount, system)}</span>
                    </li>
                  ))}
                </ol>
                </Fold>
              )
            })()}
          </section>
          )}
        </>
      )}

      {k !== 'fluids' && <SourceFinder k={k} label={label} {...(r.status === 'available' ? { reference: r.reference.value } : {})} />}

      <details className="card disclose">
        <summary>
          Reference value{r.status === 'available' ? `: ${fmt(k, r.reference.value, system)} a day` : ''} and sources
        </summary>
      <section className="card" aria-labelledby="ref">
        <h2 className="card__title" id="ref">Reference value</h2>
        {r.status === 'available' ? (
          <dl className="facts">
            <dt>{r.reference.approximate ? 'Approximate beverage reference (from the total water AI)' : `${INTAKE_TYPE_LABELS[r.reference.type]} (${r.reference.type})`}</dt>
            <dd>
              {fmt(k, r.reference.value, system)} per day <VerifiedTag v={r.reference.verification} />
            </dd>
            <dt>Population</dt>
            <dd>{populationLabel(profile)}</dd>
            {r.reference.equation && (
              <>
                <dt>Calculation</dt>
                <dd>{r.reference.equation}</dd>
              </>
            )}
            {form && (
              <>
                <dt>Form</dt>
                <dd>{form}</dd>
              </>
            )}
            {r.reference.ul && (
              <>
                <dt>{INTAKE_TYPE_LABELS.UL} (UL)</dt>
                <dd>
                  {fmt(k, r.reference.ul.value, system)} per day. {UL_SCOPE[r.reference.ul.appliesTo]}
                  {r.reference.ul.note ? ` ${r.reference.ul.note}` : ''} <VerifiedTag v={r.reference.ul.verification} />
                </dd>
              </>
            )}
            {r.reference.cdrr && (
              <>
                <dt>{INTAKE_TYPE_LABELS.CDRR}</dt>
                <dd>
                  {fmt(k, r.reference.cdrr.value, system)} per day. {r.reference.cdrr.note} <VerifiedTag v={r.reference.cdrr.verification} />
                </dd>
              </>
            )}
          </dl>
        ) : (
          <p>{noReferenceReason(k, r)}</p>
        )}
        {r.status === 'available' && r.reference.type === 'AI' && (
          <p className="note">An Adequate Intake is set when there isn't enough evidence for an RDA; it is the amount assumed to be adequate for most people, so being below it says even less about your own needs.</p>
        )}
        {r.status === 'available' && r.reference.limitations.length > 0 && (
          <ul className="note">
            {r.reference.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
        {period && entries && <AboutReference k={k} r={r} profileLabel={populationLabel(profile)} entries={entries.filter((e) => e.localDate >= pp.range.from && e.localDate <= pp.range.to)} weight={profile?.weightKg} view={pp.view} />}
        <p className="note">
          A population planning reference for healthy people, not a personal requirement or a diagnosis. It does not apply during pregnancy or breastfeeding or with conditions that change nutritional needs.
        </p>
      </section>

      {(REFERENCE_KEYS as string[]).includes(k) && r.status === 'available' && (
        <section className="card" aria-labelledby="src">
          <h2 className="card__title" id="src">Sources</h2>
          <ul className="sources">
            {r.reference.sources.map((s) => (
              <li key={s.id}>
                {s.organization}, <a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a> ({s.version})
              </li>
            ))}
            {r.reference.factSheet && (
              <li>
                NIH Office of Dietary Supplements, <a href={r.reference.factSheet} target="_blank" rel="noreferrer noopener">health professional fact sheet</a>
              </li>
            )}
          </ul>
          <p className="note">
            Prosper reference dataset {DRI_DATASET.version}. Source verification: {VERIFICATION_LABELS[r.reference.verification.status].toLowerCase()} on {r.reference.verification.date} — {r.reference.verification.evidence}
          </p>
          <p className="note">
            Source verification means the value was compared with a published source; it is separate from Prosper's software tests (which check the calculations are applied consistently) and from professional review, which has not taken
            place. Prosper is not clinically validated or professionally reviewed.
          </p>
        </section>
      )}
      </details>
    </div>
  )
}

/**
 * "About this reference": where the value came from, why it applies, how the
 * recorded amount was calculated and how certain the food values are — with
 * reference values, food composition and AI-assisted identification kept apart.
 */
function AboutReference({ k, r, profileLabel, entries, weight, view }: { k: TrackedKey; r: ReferenceResult; profileLabel: string; entries: JournalEntry[]; weight?: number; view: string }) {
  let reported = 0
  let estimated = 0
  let missing = 0
  let otherForm = 0
  let recognised = 0
  const bySource = new Set<string>()
  for (const e of entries) {
    const v = entryValue(e, k)
    if (v.status === 'not-applicable') continue
    if (v.status === 'known') {
      if (v.certainty === 'reported') reported++
      else estimated++
      if (e.food.identification.method === 'recognition') recognised++
      for (const p of [...e.provenance, ...(e.reference ? [e.reference.provenance] : [])])
        bySource.add(p.source === 'usda-fdc' ? 'USDA FoodData Central (generic foods)' : p.source === 'open-food-facts' ? 'Open Food Facts (products)' : p.method === 'label-ocr' ? (e.kind === 'supplement' ? 'Supplement Facts you scanned and confirmed' : 'scanned labels') : p.source === 'user' ? (e.kind === 'supplement' ? 'supplement labels you entered' : 'values you entered') : String(p.source))
    } else if (v.status === 'other-form') otherForm++
    else missing++
  }
  const ref = r.status === 'available' ? r.reference : null
  return (
    <details className="about">
      <summary>About this reference</summary>
      <h3 className="nrow__h">Where the reference value comes from</h3>
      <p className="note">
        {ref
          ? `${ref.type === 'RDA' ? 'Recommended Dietary Allowance' : 'Adequate Intake'} from the US Dietary Reference Intakes (${ref.sources[0].organization}, ${ref.sources[0].title}, ${ref.sources[0].version}). An authoritative population reference, not a measurement of you.`
          : r.status === 'none'
            ? 'No Dietary Reference Intake applies, so Prosper shows recorded intake only.'
            : r.status === 'suppressed' ? r.message : ''}
      </p>
      {ref && (
        <>
          <h3 className="nrow__h">Why it applies to you</h3>
          <p className="note">
            Chosen from your profile: {profileLabel}.
            {ref.basis === 'per-kg' && weight !== undefined ? ` Calculated from your weight: ${ref.equation}.` : ''}
            {!ref.sexSpecific && ref.basis === 'tabulated' ? ' This value is the same for females and males at your age.' : ''} Height and activity level don't change it.
          </p>
        </>
      )}
      <h3 className="nrow__h">How the recorded amount is calculated</h3>
      <p className="note">
        The sum of this nutrient in each entry logged {view === 'day' ? 'on this day' : `in this ${view}, averaged over logged days that have data`}, using each entry's own portion. Entries without a value are not counted as zero
        {missing > 0 ? ` (${missing} ${missing === 1 ? 'entry' : 'entries'} without a value, so the total is a minimum)` : ''}.{otherForm > 0 ? ` ${otherForm} left out because the source may report another chemical form.` : ''}
      </p>
      <h3 className="nrow__h">How certain the food values are</h3>
      <p className="note">
        {reported + estimated === 0
          ? 'No logged entry has a value for this nutrient.'
          : `${reported} as reported on labels or by product data (not independently verified), ${estimated} estimated from typical foods or converted between units with FDA factors. Sources: ${[...bySource].join(', ')}.`}
        {recognised > 0 && ` ${recognised} of these foods were identified with AI-assisted photo recognition and confirmed by you; recognition only names the food — its nutrition comes from the food database.`}
      </p>
      {ref && (
        <>
          <h3 className="nrow__h">How it was verified</h3>
          <p className="note">
            {VERIFICATION_LABELS[ref.verification.status]} ({ref.verification.date}). {ref.verification.evidence} Methods and remaining gaps are listed in Prosper's SCIENTIFIC_VALIDATION document.
          </p>
        </>
      )}
      <p className="note">
        <Link to="/settings/sources">All science &amp; data sources →</Link>
      </p>
    </details>
  )
}

/** Compact source-verification label shown next to a reference value. */
function VerifiedTag({ v }: { v: Verification }) {
  return <span className={`vtag vtag--${v.status}`}>{VERIFICATION_LABELS[v.status]}</span>
}
