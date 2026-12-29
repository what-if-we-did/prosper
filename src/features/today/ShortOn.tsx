import { useMemo } from 'react'
import { Link } from 'react-router'
import { listTemplates } from '../../data/savedRepository'
import { useLiveQuery } from '../../data/useLiveQuery'
import { useSettings } from '../../data/useSettings'
import { DEFAULT_COACH_PREFS, parseCoachPrefs } from '../../domain/coach/preferences'
import { nutrientPattern } from '../../domain/coach/observations'
import { nutrientLabel } from '../../domain/nutritionReport'
import { heuristic } from '../../domain/coach/rules'
import { shortfalls } from '../../domain/shortfalls'
import type { QuantifiedValue } from '../../domain/values'
import { shiftLocalDate } from '../../lib/dates'
import { useRecent } from './recentEntries'

const amountOf = (v: QuantifiedValue | undefined) => (v && v.status !== 'unknown' ? v.amount : 0)

/** Points to the other-sources finder when recent days are often low in something. */
export function ShortOn({ today }: { today: string }) {
  const { profile, coach, habits } = useSettings()
  const entries = useRecent(today)
  const templates = useLiveQuery(listTemplates, [])
  const found = useMemo(() => (entries ? shortfalls(entries, today, profile) : null), [entries, today, profile])
  if (!entries || !found || !(parseCoachPrefs(coach) ?? DEFAULT_COACH_PREFS).enabled) return null
  // Without an age there is no reference to compare with; say so once there is something to compare.
  if (profile?.ageYears === undefined) {
    if (new Set(entries.map((e) => e.localDate)).size < 3) return null
    return (
      <section className="card" aria-label="What you’re short on">
        <p className="note">
          <Link to="/settings/profile">Add your age</Link> to see what you’re often short on.
        </p>
      </section>
    )
  }
  const { low, unjudged, fewMeals } = found
  if (!low.length && !unjudged.length && !fewMeals) return null
  const mine = (templates ?? []).filter((t) => habits.includes(t.id))
  return (
    <section className="card" aria-labelledby="short-title">
      <h2 className="card__title" id="short-title">
        {low.length ? 'Often below the reference' : 'Not enough to tell yet'}
      </h2>
      {low.length > 0 && (
        <ul className="short">
          {low.slice(0, 3).map((p) => {
            const pct = (x: typeof p) => Math.round((x.averageComplete / x.reference.value) * 100)
            const before = nutrientPattern(p.key, entries, shiftLocalDate(today, -7), profile)
            const was = before.status === 'pattern' ? pct(before.pattern) : null
            const habit = mine
              .map((t) => ({ name: t.name, adds: Math.round((t.items.reduce((sum, i) => sum + amountOf(i.nutrients[p.key]), 0) / p.reference.value) * 100) }))
              .find((h) => h.adds > 0)
            return (
              <li key={p.key}>
                <Link className="short__row" to={`/nutrition/n/${p.key}?view=week`} state={{ find: true }}>
                  <span className="short__text">
                    <strong>{nutrientLabel(p.key)}</strong>
                    <span className="note">
                      About {pct(p)}% of the daily amount
                      {was !== null && pct(p) > was ? `, up from ${was}% the week before` : ''} · below on {p.belowDays} of {p.completeDays} days with 2+ meals logged
                    </span>
                    {habit && (
                      <span className="note">
                        Your habit {habit.name} adds {habit.adds}%
                      </span>
                    )}
                  </span>
                  <span aria-hidden="true">›</span>
                  <span className="visually-hidden">Find sources</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {fewMeals && <p className="note">Needs {heuristic('nutrient-min-logged-days')} days with {heuristic('nutrient-min-meals')} or more meals logged in the last {heuristic('nutrient-window')}. Lighter days aren’t compared.</p>}
      {unjudged.length > 0 && (
        <p className="note">
          Can’t tell for {unjudged.map(nutrientLabel).join(', ')}: too many entries have no value for {unjudged.length === 1 ? 'it' : 'them'}. Packaged foods often leave these out.
        </p>
      )}
      {low.length > 0 && <p className="note">From what you logged, not a sign of deficiency. Tap one to find sources.</p>}
    </section>
  )
}
