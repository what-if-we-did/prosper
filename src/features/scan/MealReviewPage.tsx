import { Link, useNavigate, useSearchParams } from 'react-router'
import { safeReturn, withReturn } from '../../lib/returnTo'
import { mealPhotoFor } from './mealPhoto'
import { MealReview } from './MealReview'
import { useMealDraft } from './useMealDraft'

/**
 * Meal review on its own route: the scanner (and its camera) is unmounted
 * while the meal is reviewed, and the Visual/Data switch is available here.
 * The meal is the persisted unfinished draft, so leaving and returning, or a
 * restart, keeps it.
 */
export function MealReviewPage() {
  const draft = useMealDraft()
  const navigate = useNavigate()
  const meal = draft.meal
  // Back to where logging started (e.g. a competition day), otherwise Today.
  const from = safeReturn(useSearchParams()[0].get('from'))
  const done = from ?? '/'
  const scan = withReturn('/scan', from)

  return (
    <div className="page meal-review">
      <header>
        <h1 className="page__title">Meal review</h1>
        <p className="page__subtitle">Confirm details, adjust portions and log to your day.</p>
      </header>
      {meal === undefined ? null : !meal || !meal.items.length ? (
        <section className="card">
          <h2 className="card__title">No meal in progress</h2>
          <p className="note">Scan or add foods in Meal mode and they collect here for review.</p>
          <div className="row">
            <Link className="btn" to={scan}>Scan</Link>
            <Link className="btn btn--ghost" to={done}>{from ? 'Back' : 'Today'}</Link>
          </div>
        </section>
      ) : (
        <MealReview
          meal={meal}
          onChange={draft.set}
          photo={mealPhotoFor(meal.id)}
          reusable={!meal.editing}
          onSave={async () => {
            if (await draft.save()) navigate(done)
          }}
          onDiscard={() => {
            void draft.discard()
            navigate(scan)
          }}
          onKeep={() => navigate(done)}
          onScanMore={() => navigate(scan)}
        />
      )}
    </div>
  )
}
