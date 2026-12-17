import { useState } from 'react'
import { Link } from 'react-router'
import { hideTopic, updateCoachHistory } from '../../data/coachRepository'
import { addFavoriteFromDraft } from '../../data/savedRepository'
import { useSettings } from '../../data/useSettings'
import type { Suggestion } from '../../domain/coach/coach'
import { BASIS_LABELS, ORIGIN_LABELS, type RankedFood } from '../../domain/coach/foods'
import { dismiss } from '../../domain/coach/preferences'
import { heuristic, TOPIC_LABELS } from '../../domain/coach/rules'
import type { EntryDraft } from '../../domain/entryDraft'
import type { MealDraft } from '../../domain/meal'
import type { MeasurementSystem } from '../../domain/measurement'
import { NUTRIENTS } from '../../domain/nutrients'
import { amountText } from '../fueling/format'
import { AboutGuidance } from '../fueling/GuidanceList'
import { EntryForm } from '../journal/EntryForm'
import { RelogMeal } from '../journal/RelogMeal'
import { draftForFood, mealForTemplate } from './foodDraft'

const fmt = (n: number) => (n >= 100 ? Math.round(n).toLocaleString('en-US') : n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10))

function amountLabel(f: RankedFood): string {
  return f.highlights
    .map((k) => {
      const v = f.food.nutrients[k]
      if (v === undefined) return null
      const approx = f.food.basis === 'label' ? '' : '≈ '
      const partial = f.food.partial.includes(k) ? '≥ ' : approx
      return `${partial}${fmt(v)} ${NUTRIENTS[k].unit} ${NUTRIENTS[k].label.toLowerCase()}`
    })
    .filter(Boolean)
    .join(' · ')
}

type Review = { kind: 'entry'; draft: EntryDraft; key: number } | { kind: 'meal'; meal: MealDraft; key: number } | null

/** One food idea: name, portion, the relevant amounts with their basis, and Review / Save. */
function FoodIdea({ f, onReview, sharedNote }: { f: RankedFood; onReview: (f: RankedFood) => void; sharedNote?: string }) {
  const { measurement } = useSettings()
  const [saved, setSaved] = useState<'idle' | 'saved' | 'exists'>('idle')
  const canSave = f.food.origin !== 'favorite' && f.food.origin !== 'saved-meal'
  const amounts = amountLabel(f)
  return (
    <li className="coach-food">
      <div className="coach-food__main">
        <span className="coach-food__name">{f.food.name}</span>
        <span className="entry__meta">
          {f.food.origin === 'saved-meal' ? f.food.portionLabel : `${f.food.portionLabel}${amounts ? ` · ${amounts}` : ''}`}
        </span>
        <span className="entry__meta">
          {ORIGIN_LABELS[f.food.origin]} · {BASIS_LABELS[f.food.basis]}
        </span>
        {f.screen.note && f.screen.note !== sharedNote && <span className="entry__meta coach-food__screen">{f.screen.note}</span>}
      </div>
      <div className="coach-food__actions">
        <button type="button" className="btn btn--ghost" onClick={() => onReview(f)} aria-label={`Review ${f.food.name}`}>
          {f.food.origin === 'saved-meal' ? 'Use meal' : 'Review'}
        </button>
        {canSave && (
          <button
            type="button"
            className="btn btn--ghost"
            disabled={saved !== 'idle'}
            aria-label={`Save ${f.food.name} as a favorite`}
            onClick={async () => {
              const d = await draftForFood(f.food, measurement)
              if (d) setSaved((await addFavoriteFromDraft(d)) ? 'saved' : 'exists')
            }}
          >
            {saved === 'idle' ? '☆ Save' : saved === 'saved' ? '★ Saved' : '★ Already saved'}
          </button>
        )}
      </div>
    </li>
  )
}

/** "About this suggestion": why, who, data used, evidence, value types, limits and review status. */
export function AboutSuggestion({ s }: { s: Suggestion }) {
  const foodBases = [...new Set(s.foods.map((f) => f.food.basis))]
  return (
    <details className="note">
      <summary>About this suggestion</summary>
      <dl className="facts">
        <dt>Why it's shown</dt>
        <dd>{s.why}</dd>
        <dt>Who it's for</dt>
        <dd>{s.population}.</dd>
        {s.calculations.length > 0 && (
          <>
            <dt>How it was worked out</dt>
            <dd>{s.calculations.join(' ')}</dd>
          </>
        )}
        <dt>Supported by</dt>
        <dd>
          {s.evidence.map((e, i) => (
            <span key={i} className="guide__src">
              {e.label}. {e.detail}{' '}
              {e.url && (
                <a href={e.url} target="_blank" rel="noreferrer noopener">
                  Source
                </a>
              )}{' '}
              <span className={`vtag ${e.kind === 'heuristic' ? 'vtag--edu' : ''}`}>{e.status}</span>
            </span>
          ))}
          {s.nutrient && (
            <span className="guide__src">
              <Link to={`/nutrition/n/${s.nutrient}`}>About this reference</Link> (reference value, population and verification).
            </span>
          )}
        </dd>
        {foodBases.length > 0 && (
          <>
            <dt>Food values</dt>
            <dd>
              {foodBases.map((b) => BASIS_LABELS[b]).join('; ')}. Food values describe foods, not your needs; reference values are separate. Generic USDA values are estimates for a typical food of that kind.
            </dd>
          </>
        )}
        <dt>Limitations</dt>
        <dd>{s.limitations.join(' ')}</dd>
        <dt>Review status</dt>
        <dd>Sources are verified as shown above. Professional clinical review of Prosper has not taken place.</dd>
      </dl>
    </details>
  )
}

/** A suggestion: concise title and observation; tap to see why, foods, sources and choices. */
export function SuggestionCard({ s, system, open = false }: { s: Suggestion; system: MeasurementSystem; open?: boolean }) {
  const n = heuristic('food-ideas')
  const [shown, setShown] = useState(n)
  const [review, setReview] = useState<Review>(null)
  const { measurement } = useSettings()

  async function startReview(f: RankedFood) {
    if (f.food.ref.kind === 'template') {
      const meal = await mealForTemplate(f.food.ref.id)
      if (meal) setReview({ kind: 'meal', meal, key: Date.now() })
      return
    }
    const draft = await draftForFood(f.food, measurement)
    if (draft) setReview({ kind: 'entry', draft, key: Date.now() })
  }

  // When every idea shown carries the same screening note, say it once.
  const notes = new Set(s.foods.slice(0, shown).map((f) => f.screen.note))
  const sharedNote = notes.size === 1 ? [...notes][0] || undefined : undefined

  return (
    <li className="coach">
      <details open={open}>
        <summary>
          <span className="coach__title">{s.title}</span>
          <span className="coach__obs">{s.observation}</span>
        </summary>
        <div className="coach__body">
          <p className="note">{s.why}</p>
          {s.action && <p className="coach__action">{s.action}</p>}
          {s.details.map((d, i) => (
            <p key={i} className="note">
              {d}
            </p>
          ))}
          {s.guidance.length > 0 && (
            <ul className="guides">
              {s.guidance.map((g) => (
                <li key={g.rule.id} className="guide">
                  <p className="guide__title">
                    {g.rule.title}
                    <span className={`vtag ${g.kind === 'population' ? '' : 'vtag--edu'}`}>{g.kind === 'population' ? 'Published range for your age group' : 'General education'}</span>
                  </p>
                  {(g.amount || g.perKgText) && (
                    <p className="guide__amount">
                      {g.amount ? amountText(g.amount, system) : g.perKgText}
                      {g.rule.timing && <span className="muted"> · {g.rule.timing}</span>}
                    </p>
                  )}
                  <p className="note">{g.rule.text}</p>
                  <AboutGuidance item={g} />
                </li>
              ))}
            </ul>
          )}
          {review ? (
            <div className="coach__review">
              {review.kind === 'entry' ? (
                <EntryForm key={review.key} mode="new" initial={review.draft} showActivity={false} onSaved={() => setReview(null)} onCancel={() => setReview(null)} />
              ) : (
                <RelogMeal key={review.key} initial={review.meal} onDone={() => setReview(null)} />
              )}
            </div>
          ) : (
            s.foods.length > 0 && (
              <>
                <ul className="coach-foods" aria-label="Food ideas">
                  {s.foods.slice(0, shown).map((f) => (
                    <FoodIdea key={f.food.key} f={f} sharedNote={sharedNote} onReview={(x) => void startReview(x)} />
                  ))}
                </ul>
                {sharedNote && <p className="note coach-food__screen">{sharedNote}</p>}
                <p className="note">Ideas, not a meal plan: Prosper doesn't know what you have at hand. Portions are editable, and nothing is logged until you add it.</p>
                {s.foods.length > shown && (
                  <button type="button" className="btn btn--ghost" onClick={() => setShown(shown + n)}>
                    Show similar ideas
                  </button>
                )}
              </>
            )
          )}
          {s.excluded && (
            <p className="note">
              {s.excluded.conflicts > 0 && `${s.excluded.conflicts} food${s.excluded.conflicts === 1 ? '' : 's'} left out because the name or ingredients match your restrictions. `}
              {s.excluded.unknownIngredients > 0 && `${s.excluded.unknownIngredients} mixed food${s.excluded.unknownIngredients === 1 ? '' : 's'} left out because their ingredients aren't known. `}
              Nothing here is labelled allergy-safe.
            </p>
          )}
          <AboutSuggestion s={s} />
          <div className="row coach__choices">
            <button type="button" className="btn btn--ghost" onClick={() => void updateCoachHistory((h) => dismiss(h, s.id, s.dismissDays, Date.now()))}>
              Not now
            </button>
            {s.kind !== 'education' && (
              <button type="button" className="btn btn--ghost" onClick={() => void hideTopic(s.topic)}>
                Hide {TOPIC_LABELS[s.topic].toLowerCase()}
              </button>
            )}
          </div>
        </div>
      </details>
    </li>
  )
}
