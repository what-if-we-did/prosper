import { Link } from 'react-router'
import { restoreDismissed, updateCoachHistory } from '../../data/coachRepository'
import { useSettings } from '../../data/useSettings'
import { POPULATIONS } from '../../domain/athletic/guidance'
import { resume } from '../../domain/coach/preferences'
import { COACH_SUPPRESSED, COACH_VERSION, HEURISTICS, TOPIC_LABELS } from '../../domain/coach/rules'
import { SuggestionCard } from './CoachParts'
import { useCoach } from './useCoach'

/** Nutrition → Insights: every current suggestion, journal patterns, and how it all works. */
export function InsightsPage() {
  const { measurement } = useSettings()
  const coach = useCoach()
  const r = coach?.result
  const ideas = r?.suggestions.filter((s) => !s.insightsOnly && s.kind !== 'pattern') ?? []
  const patterns = r?.suggestions.filter((s) => s.kind === 'pattern') ?? []

  return (
    <div className="page">
      <header>
        <p className="note">
          <Link to="/nutrition">‹ Nutrition</Link>
        </p>
        <h1 className="page__title">Insights</h1>
        <p className="page__subtitle">Ideas and patterns from your own records. Descriptive, optional, and worked out on this device.</p>
      </header>

      {!r ? (
        <p className="note">Loading…</p>
      ) : r.state === 'disabled' ? (
        <section className="card">
          <p>Nutrition guidance is turned off.</p>
          <Link className="btn btn--secondary" to="/settings/guidance">
            Guidance settings
          </Link>
        </section>
      ) : (
        <>
          {r.state === 'paused' && (
            <section className="card">
              <p className="note">Guidance is paused on Today. Everything is still listed here.</p>
              <button type="button" className="btn btn--ghost" onClick={() => void updateCoachHistory(resume)}>
                Resume
              </button>
            </section>
          )}
          <section className="card" aria-labelledby="ins-ideas">
            <h2 className="card__title" id="ins-ideas">
              Ideas
            </h2>
            {ideas.length ? (
              <ul className="coach-list">
                {ideas.map((s) => (
                  <SuggestionCard key={s.id} s={s} system={measurement} />
                ))}
              </ul>
            ) : (
              <p className="note">Nothing to suggest right now. As you record meals, or add nutrients of interest and sessions, ideas will appear.</p>
            )}
            {coach.loadingCatalogue && <p className="note">Loading the food library for more ideas…</p>}
          </section>

          <section className="card" aria-labelledby="ins-patterns">
            <h2 className="card__title" id="ins-patterns">
              Patterns in your journal
            </h2>
            <p className="note">These describe what was recorded, which isn't always everything that was eaten.</p>
            {patterns.length > 0 && (
              <ul className="coach-list">
                {patterns.map((s) => (
                  <SuggestionCard key={s.id} s={s} system={measurement} />
                ))}
              </ul>
            )}
            {r.insufficient.length > 0 && (
              <>
                <h3 className="nrow__h">Not enough data yet</h3>
                <ul className="note">
                  {r.insufficient.map((i) => (
                    <li key={`${i.ruleId}-${i.title}`}>
                      {i.title}: {i.reason}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {r.hidden.some((h) => h.reason !== 'not-selected') && (
            <section className="card" aria-labelledby="ins-hidden">
              <h2 className="card__title" id="ins-hidden">
                Set aside
              </h2>
              <ul className="note">
                {r.hidden
                  .filter((h) => h.reason !== 'not-selected')
                  .map((h) => (
                    <li key={h.suggestion.id}>
                      {h.suggestion.title} — {h.reason === 'dismissed' ? 'not now' : `${TOPIC_LABELS[h.suggestion.topic]} hidden`}
                    </li>
                  ))}
              </ul>
              <button type="button" className="btn btn--ghost" onClick={() => void restoreDismissed()}>
                Restore all
              </button>
            </section>
          )}

          <section className="card" aria-labelledby="ins-how">
            <h2 className="card__title" id="ins-how">
              How this works
            </h2>
            <p className="note">
              For: {POPULATIONS[r.audience.population].label}
              {r.audience.unsupported.length ? ` (not designed for ${r.audience.unsupported.join(', ')})` : ''}. Areas: {r.interests.map((t) => TOPIC_LABELS[t]).join(', ')}.{' '}
              <Link to="/settings/guidance">Change</Link>
            </p>
            <details className="note">
              <summary>Method and sources</summary>
              <p>
                Suggestions combine verified sources Prosper already uses — the NASEM Dietary Reference Intakes (1F.1) and the 28 athletic guidance rules (1G) — with USDA food composition. No new nutritional values are added, and
                nothing is generated by AI. Ordering is a product choice: upcoming activity, then the current meal, chosen nutrients, longer-term patterns and general information. It is not a medical risk ranking.
              </p>
              <p>
                Numerical comparisons with reference values appear only for adults 19 and older, only over days where every entry had a value, and only when a pattern holds on most of those days. Younger people get food ideas
                instead. Without an age, Prosper doesn't assume you're an adult.
              </p>
              <p>Food ideas are ordered by a Prosper heuristic (composition per typical portion and familiarity); they aren't scores or good/bad labels.</p>
              <p>Prosper has not been reviewed by a qualified professional.</p>
            </details>
            <details className="note">
              <summary>Heuristics and their values</summary>
              <dl className="facts">
                {Object.entries(HEURISTICS).map(([id, h]) => (
                  <div key={id}>
                    <dt>{h.label}</dt>
                    <dd>
                      {typeof h.value === 'object' ? Object.entries(h.value as Record<string, number>).map(([k, v]) => `${k} ${v}`).join(', ') : String(h.value)} {h.unit}. {h.basis}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
            <details className="note">
              <summary>Not included, and why</summary>
              <ul>
                {COACH_SUPPRESSED.map((x) => (
                  <li key={x.topic}>
                    <strong>{x.topic}.</strong> {x.reason}
                  </li>
                ))}
              </ul>
            </details>
            <p className="note">
              Coaching rules {COACH_VERSION}. <Link to="/settings/sources">Science &amp; Data Sources</Link>
            </p>
          </section>
        </>
      )}
    </div>
  )
}
