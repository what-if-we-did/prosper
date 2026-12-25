import { useState } from 'react'
import { Link } from 'react-router'
import { useSettings } from '../../data/useSettings'
import type { CoachResult, Suggestion } from '../../domain/coach/coach'
import { ShortOn } from '../today/ShortOn'
import { useHasShortfalls } from '../today/useShortfalls'
import { foodHighlights, ideasOf, todayFocus } from '../../domain/coach/insights'
import { recordingObservation } from '../../domain/coach/observations'
import type { MeasurementSystem } from '../../domain/measurement'
import { themeById } from '../../styles/themes'
import { ArtBanner } from '../../ui/art'
import { ActivityIcon, BookIcon, UtensilsIcon } from '../../ui/icons'
import { amountText } from '../fueling/format'
import { relativeText, sessionTitle, timeText } from '../fueling/useFueling'
import { useTodayActivity } from '../fueling/useTodayActivity'
import { SuggestionCard } from './CoachParts'
import { SetAside } from './CoachControls'
import { FoodCard, HowItWorks, InsightsShell, NotEnoughData, SuggestionIcon } from './InsightsParts'
import { useCoach, type CoachData } from './useCoach'

/** Insights → Today: daily focus, up to three ideas, food ideas and activity context. */
export function InsightsPage() {
  const settings = useSettings()
  const coach = useCoach()
  return (
    <InsightsShell coach={coach}>
      {coach && <ShortOn today={coach.today} />}
      {coach && (settings.view === 'data' ? <DataToday coach={coach} system={settings.measurement} /> : <VisualToday coach={coach} system={settings.measurement} art={themeById(settings.theme).style.art} />)}
    </InsightsShell>
  )
}

interface TodayProps {
  coach: CoachData
  system: MeasurementSystem
}

function VisualToday({ coach, system, art }: TodayProps & { art: ReturnType<typeof themeById>['style']['art'] }) {
  const r = coach.result
  const { focus, tiles } = todayFocus(r)
  const [sel, setSel] = useState<string | null>(null)
  const chosen = tiles.find((s) => s.id === sel) ?? null
  const foods = foodHighlights(tiles)
  const short = useHasShortfalls(coach.today)
  return (
    <>
      {(focus || !short) && <ArtBanner art={art} title="Today’s focus" titleId="ins-focus">
        {focus ? (
          <>
            <p className="ins-focus__title">{focus.title}</p>
            <p className="ins-focus__text">{focus.observation}</p>
          </>
        ) : (
          <p className="ins-focus__text">No particular focus today. Ideas appear as you record meals, choose nutrients of interest or add sessions.</p>
        )}
      </ArtBanner>}

      {tiles.length > 0 && (
        <div className="ins-tiles" role="group" aria-label="Today’s insights" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
          {tiles.map((s) => (
            <button key={s.id} type="button" className="ins-tile" aria-pressed={chosen?.id === s.id} onClick={() => setSel(chosen?.id === s.id ? null : s.id)}>
              <span className="ins-tile__icon" aria-hidden="true">
                <SuggestionIcon s={s} />
              </span>
              <span className="ins-tile__title">{s.title}</span>
            </button>
          ))}
        </div>
      )}
      {chosen && (
        <section className="card" aria-label={chosen.title}>
          <ul className="coach-list">
            <SuggestionCard key={chosen.id} s={chosen} system={system} open />
          </ul>
        </section>
      )}

      <section className="card" aria-labelledby="ins-foods">
        <h2 className="card__title card__title--icon" id="ins-foods">
          <UtensilsIcon /> Food ideas for today
        </h2>
        {foods.length ? (
          <div className="ins-foods">
            {foods.map(({ suggestion, food }) => (
              <FoodCard key={food.food.key} f={food} why={suggestion.title} onOpen={() => setSel(suggestion.id)} />
            ))}
          </div>
        ) : (
          <p className="note">{coach.loadingCatalogue ? 'Loading the food library…' : 'No food ideas right now. They come from your favorites, saved meals, recent foods and the USDA library, screened for your restrictions.'}</p>
        )}
        {foods.length > 0 && <p className="note">Ideas, not a meal plan. Tap one to see why it’s suggested, its portion and sources; nothing is logged until you add it.</p>}
      </section>

      <div className="ins-pair">
        <ActivityCard system={system} />
        <section className="card ins-link" aria-labelledby="ins-insp">
          <h2 className="card__title card__title--icon" id="ins-insp">
            <BookIcon /> Meal inspiration
          </h2>
          <p className="note">Familiar foods, saved meals and ideas for upcoming sessions.</p>
          <Link className="btn btn--secondary" to="/nutrition/insights/plan">
            Open Plan
          </Link>
        </section>
      </div>

      <MoreIdeas r={r} skip={tiles} system={system} />
      <HiddenCard r={r} />
      <HowItWorks r={r} />
    </>
  )
}

function DataToday({ coach, system }: TodayProps) {
  const r = coach.result
  const { focus, tiles } = todayFocus(r)
  const rec = recordingObservation(coach.entries, coach.today)
  const short = useHasShortfalls(coach.today)
  return (
    <>
      {(focus || !short) && <section className="card ins-row" aria-labelledby="ins-focus">
        <h2 className="card__title" id="ins-focus">
          Today’s focus
        </h2>
        {focus ? (
          <p>
            <strong>{focus.title}.</strong> <span className="muted">{focus.observation}</span>
          </p>
        ) : (
          <p className="note">No applicable suggestion right now.</p>
        )}
        <p className="note">
          Based on {rec.thisWeek} recorded day{rec.thisWeek === 1 ? '' : 's'} in the last 7 ({rec.lastWeek} the week before). Recorded isn’t always everything eaten.
        </p>
      </section>}

      <section className="card" aria-labelledby="ins-top">
        <h2 className="card__title" id="ins-top">
          Insights ({tiles.length} of {ideasOf(r).length})
        </h2>
        {tiles.length ? (
          <ul className="coach-list">
            {tiles.map((s) => (
              <SuggestionCard key={s.id} s={s} system={system} />
            ))}
          </ul>
        ) : (
          <p className="note">Nothing to suggest right now. As you record meals, or add nutrients of interest and sessions, ideas will appear.</p>
        )}
        {coach.loadingCatalogue && <p className="note">Loading the food library for more ideas…</p>}
      </section>

      <ActivityCard system={system} compact />
      <MoreIdeas r={r} skip={tiles} system={system} />
      <section className="card" aria-label="Data coverage">
        <NotEnoughData r={r} />
        {!r.insufficient.length && <p className="note">Every observation had enough recorded data.</p>}
      </section>
      <HiddenCard r={r} />
      <HowItWorks r={r} open />
    </>
  )
}

/** Suggestions beyond the first three, collapsed (no forced suggestions). */
function MoreIdeas({ r, skip, system }: { r: CoachResult; skip: Suggestion[]; system: MeasurementSystem }) {
  const rest = ideasOf(r).filter((s) => !skip.includes(s))
  if (!rest.length) return null
  return (
    <section className="card" aria-labelledby="ins-more">
      <details>
        <summary className="card__title" id="ins-more">
          More ideas ({rest.length})
        </summary>
        <ul className="coach-list">
          {rest.map((s) => (
            <SuggestionCard key={s.id} s={s} system={system} />
          ))}
        </ul>
      </details>
    </section>
  )
}

function HiddenCard({ r }: { r: CoachResult }) {
  if (!r.hidden.some((h) => h.reason !== 'not-selected')) return null
  return (
    <section className="card" aria-labelledby="ins-hidden">
      <h2 className="card__title" id="ins-hidden">
        Set aside
      </h2>
      <SetAside result={r} />
    </section>
  )
}

/** Today's actual scheduled sessions (only with exercise context on). Never invented. */
function ActivityCard({ system, compact = false }: { system: MeasurementSystem; compact?: boolean }) {
  const a = useTodayActivity()
  if (!a) return null
  const focus = a.recent ?? a.next
  return (
    <section className={compact ? 'card ins-row' : 'card'} aria-labelledby="ins-act">
      <h2 className="card__title card__title--icon" id="ins-act">
        <ActivityIcon /> Upcoming activity
      </h2>
      {focus ? (
        <>
          <p>
            <strong>{sessionTitle(focus)}</strong>{' '}
            <span className="muted">
              {a.recent ? `ended at ${timeText(focus.end)}` : `${timeText(focus.start)} · ${relativeText(focus.start, a.now)}`}
            </span>
          </p>
          {a.tip && (
            <p className="note">
              {a.tip.rule.title}
              {a.tip.amount ? ` · ${amountText(a.tip.amount, system)}` : a.tip.perKgText ? ` · ${a.tip.perKgText}` : ''}
            </p>
          )}
        </>
      ) : (
        <p className="note">{a.restDay ? 'Rest day in your schedule.' : 'Nothing scheduled today.'}</p>
      )}
      <Link className="note" to="/activity">
        Activity →
      </Link>
    </section>
  )
}
