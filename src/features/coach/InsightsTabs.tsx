import { useMemo } from 'react'
import { Link } from 'react-router'
import { useSettings } from '../../data/useSettings'
import { athleticEnabled, evaluateGuidance, sessionContext } from '../../domain/athletic/guidance'
import { addDays, SESSION_TYPE_LABELS } from '../../domain/athletic/schedule'
import { PLANNED_KIND_LABELS } from '../../domain/athletic/timeline'
import { buildPool, rankFoods } from '../../domain/coach/foods'
import { coverageOf, foodHighlights, ideasOf, loosePlanned, recordCalendar, upcomingSessions, type RecordDay } from '../../domain/coach/insights'
import { hydrationRecording, supplementObservation, timingObservation, trainingRecording, varietyObservation } from '../../domain/coach/observations'
import { nutrientLabel } from '../../domain/nutritionReport'
import { heuristic } from '../../domain/coach/rules'
import { athleticCoaching, DEFAULT_COACH_PREFS, parseCoachPrefs } from '../../domain/coach/preferences'
import type { MealOccasion } from '../../domain/journal'
import type { MeasurementSystem } from '../../domain/measurement'
import { formatDay } from '../../lib/dates'
import { themeById } from '../../styles/themes'
import { ArtBanner } from '../../ui/art'
import { ActivityIcon, BookmarkIcon, CheckIcon, ChartIcon, DropIcon, HeartIcon, LeafIcon, PillIcon, SunIcon, UtensilsIcon } from '../../ui/icons'
import { amountText } from '../fueling/format'
import { AboutGuidance } from '../fueling/GuidanceList'
import { sessionTitle, timeText, useFueling } from '../fueling/useFueling'
import { SuggestionCard } from './CoachParts'
import { AthleticToggle, GuidanceToggles, InterestChips, PinnedNutrients, SetAside } from './CoachControls'
import { FoodCard, InsightsShell, NotEnoughData } from './InsightsParts'
import { useCoach, type CoachData } from './useCoach'

const CAL_DAYS = 28
const OCCASIONS: MealOccasion[] = ['breakfast', 'lunch', 'dinner', 'snack', 'other']
const OCCASION_LABELS: Record<MealOccasion, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks', other: 'Other' }
const clock = (min: number) => new Date(2000, 0, 1, Math.floor(min / 60), min % 60).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
const plural = (n: number, w: string, many = `${w}s`) => `${n} ${n === 1 ? w : many}`

// ───────────────────────────── Patterns ─────────────────────────────

/** Insights → Patterns: what was recorded, with its coverage. Descriptive only. */
export function InsightsPatterns() {
  const settings = useSettings()
  const coach = useCoach()
  return <InsightsShell coach={coach}>{coach && <Patterns coach={coach} data={settings.view === 'data'} system={settings.measurement} />}</InsightsShell>
}

function Patterns({ coach, data, system }: { coach: CoachData; data: boolean; system: MeasurementSystem }) {
  const settings = useSettings()
  const { today, entries, result: r } = coach
  const from = addDays(today, -(CAL_DAYS - 1))
  const fuel = useFueling(from, today)
  const days = recordCalendar(entries, fuel?.occurrences ?? [], from, today)
  const cov = coverageOf(days)
  const variety = varietyObservation(entries, today, coach.categoryOf)
  const timing = timingObservation(entries, today)
  const hyd = hydrationRecording(entries, today)
  const supp = supplementObservation(entries, today)
  const prefs = parseCoachPrefs(settings.coach) ?? DEFAULT_COACH_PREFS
  const training = athleticCoaching(prefs, settings.profile) ? trainingRecording(coach.occurrences, entries, coach.associations, today, coach.now) : null
  const patterns = r.suggestions.filter((s) => s.kind === 'pattern')
  const showSessions = athleticEnabled(settings.profile)

  const coverage = (
    <p className="note">
      {cov.recorded} of {cov.total} days have food recorded ({formatDay(from)} – {formatDay(today)}). Patterns describe what was recorded, which isn’t always everything eaten or drunk.
    </p>
  )

  const cards = (
    <>
      <section className="card ins-obs" aria-labelledby="pat-variety">
        <h2 className="card__title card__title--icon" id="pat-variety">
          <LeafIcon /> Variety recorded
        </h2>
        {variety.status === 'ok' ? (
          <>
            <p className="ins-big">
              {variety.value.distinctFoods} <span className="muted">different foods · {variety.value.loggedDays} recorded days in the last {heuristic('variety-window')} days</span>
            </p>
            {variety.value.categories.length > 0 && (
              <ul className="ins-tags" aria-label="Food groups recorded">
                {variety.value.categories.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="note">{variety.reason}</p>
        )}
      </section>

      <section className="card ins-obs" aria-labelledby="pat-freq">
        <h2 className="card__title card__title--icon" id="pat-freq">
          <BookmarkIcon /> Frequently recorded
        </h2>
        {variety.status === 'ok' && variety.value.frequent.length ? (
          <ol className="contrib">
            {variety.value.frequent.map((f) => (
              <li key={f.name}>
                <span>{f.name}</span>
                <span>×{f.count}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="note">{variety.status === 'ok' ? 'No food recorded more than once yet.' : variety.reason}</p>
        )}
      </section>

      <section className="card ins-obs" aria-labelledby="pat-timing">
        <h2 className="card__title card__title--icon" id="pat-timing">
          <SunIcon /> Meal timing
        </h2>
        {timing.status === 'ok' ? (
          <>
            <p>
              Typical first entry <strong>{clock(timing.value.firstMedian)}</strong>, last <strong>{clock(timing.value.lastMedian)}</strong> <span className="muted">(median of {plural(timing.value.loggedDays, 'day')} before today)</span>
            </p>
            <OccasionBars counts={timing.value.occasions} />
          </>
        ) : (
          <p className="note">{timing.reason}</p>
        )}
      </section>

      <section className="card ins-obs" aria-labelledby="pat-hyd">
        <h2 className="card__title card__title--icon" id="pat-hyd">
          <DropIcon /> Drinks recorded
        </h2>
        {hyd.status === 'ok' ? (
          <p>
            A drink with a known amount was recorded on <strong>{hyd.value.daysWithDrinks}</strong> of {plural(hyd.value.loggedDays, 'recorded day')}. <span className="muted">This describes recording, not how much you drank.</span>
          </p>
        ) : (
          <p className="note">{hyd.reason}</p>
        )}
      </section>

      {supp.status === 'ok' && (
        <section className="card ins-obs" aria-labelledby="pat-supp">
          <h2 className="card__title card__title--icon" id="pat-supp">
            <PillIcon /> Supplements recorded
          </h2>
          <p>
            Recorded on <strong>{supp.value.supplementDays}</strong> of {plural(supp.value.loggedDays, 'recorded day')} in the last 7 days <span className="muted">({plural(supp.value.distinct, 'different supplement')}, {plural(supp.value.entries, 'entry', 'entries')})</span>
          </p>
          {supp.value.nutrients.length > 0 && (
            <ul className="note ins-supp">
              {supp.value.nutrients.map((n) => (
                <li key={n.key}>
                  <strong>{nutrientLabel(n.key)}</strong>: from a supplement on {plural(n.supplementDays, 'day')}, from food on {plural(n.foodDays, 'day')}{n.bothDays ? `, both on ${plural(n.bothDays, 'day')}` : ''}.
                </li>
              ))}
            </ul>
          )}
          <p className="note">Describes what was recorded. Amounts are as printed on labels; see each nutrient for totals by source and upper-limit context.</p>
        </section>
      )}

      {training && (
        <section className="card ins-obs" aria-labelledby="pat-train">
          <h2 className="card__title card__title--icon" id="pat-train">
            <ActivityIcon /> Around sessions
          </h2>
          {training.status === 'ok' ? (
            <p>
              Food or drink was recorded after <strong>{training.value.withFoodAfter}</strong> of {plural(training.value.sessions, 'past session')}. <span className="muted">Not a measure of fueling or recovery.</span>
            </p>
          ) : (
            <p className="note">{training.reason}</p>
          )}
        </section>
      )}
    </>
  )

  const nutrient = (
    <section className="card" aria-labelledby="pat-nutr">
      <h2 className="card__title card__title--icon" id="pat-nutr">
        <ChartIcon /> Nutrient observations
      </h2>
      {r.audience.numeric ? (
        <p className="note">Compared with your age group’s reference values only over days where every entry had a value.</p>
      ) : (
        <p className="note">Numerical comparisons with reference values are shown only for adults 19 and older in a supported situation{settings.profile?.ageYears === undefined ? ', and your profile has no age' : ''}. Food ideas are offered instead.</p>
      )}
      {patterns.length ? (
        <ul className="coach-list">
          {patterns.map((s) => (
            <SuggestionCard key={s.id} s={s} system={system} />
          ))}
        </ul>
      ) : (
        <p className="note">No recorded patterns to describe yet.</p>
      )}
      <NotEnoughData r={r} />
      <Link className="note" to="/nutrition/trends?days=30">
        Daily nutrient charts in Nutrition → Trends →
      </Link>
    </section>
  )

  return data ? (
    <>
      <section className="card" aria-labelledby="pat-cov">
        <h2 className="card__title" id="pat-cov">
          Data coverage
        </h2>
        {coverage}
        <RecordStrip days={days} sessions={showSessions} compact />
      </section>
      <section className="card" aria-labelledby="pat-obs">
        <h2 className="card__title" id="pat-obs">
          Recorded patterns
        </h2>
        <table className="ins-table">
          <tbody>
            <ObsRow label={`Different foods (${heuristic('variety-window')} days)`} r={variety} value={(v) => `${v.distinctFoods} · ${plural(v.loggedDays, 'recorded day')}`} />
            <ObsRow label="Food groups recorded" r={variety} value={(v) => v.categories.join(', ') || 'Not known for these foods'} />
            <ObsRow label="Most recorded" r={variety} value={(v) => v.frequent.map((f) => `${f.name} ×${f.count}`).join(', ') || 'None recorded twice'} />
            <ObsRow label="Typical first / last entry" r={timing} value={(v) => `${clock(v.firstMedian)} / ${clock(v.lastMedian)} (median, ${plural(v.loggedDays, 'day')})`} />
            <ObsRow label="Entries by meal" r={timing} value={(v) => OCCASIONS.filter((o) => v.occasions[o]).map((o) => `${OCCASION_LABELS[o]} ${v.occasions[o]}`).join(' · ') || 'No meal labels'} />
            <ObsRow label={`Days with a drink recorded (${heuristic('hydration-window')} days)`} r={hyd} value={(v) => `${v.daysWithDrinks} of ${v.loggedDays}`} />
            {training && <ObsRow label="Sessions with food recorded after" r={training} value={(v) => `${v.withFoodAfter} of ${v.sessions}`} />}
            {supp.status === 'ok' && (
              <>
                <ObsRow label="Days with a supplement recorded (7 days)" r={supp} value={(v) => `${v.supplementDays} of ${v.loggedDays} · ${plural(v.distinct, 'different supplement')}`} />
                {supp.value.nutrients.map((n) => (
                  <tr key={n.key}>
                    <th scope="row">{nutrientLabel(n.key)}: supplement / food / both</th>
                    <td>{n.supplementDays} / {n.foodDays} / {n.bothDays} days</td>
                  </tr>
                ))}
              </>
            )}
          </tbody>
        </table>
        <p className="note">Recording, not intake: none of these describe how much was eaten or drunk, fueling or recovery.</p>
      </section>
      {nutrient}
    </>
  ) : (
    <>
      <section className="card" aria-labelledby="pat-cal">
        <h2 className="card__title card__title--icon" id="pat-cal">
          <HeartIcon /> Your last four weeks
        </h2>
        <RecordStrip days={days} sessions={showSessions} />
        {coverage}
      </section>
      <div className="ins-grid">{cards}</div>
      {nutrient}
    </>
  )
}

function ObsRow<T>({ label, r, value }: { label: string; r: { status: 'ok'; value: T } | { status: 'insufficient'; reason: string }; value: (v: T) => string }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{r.status === 'ok' ? value(r.value) : <span className="muted">Not enough data. {r.reason}</span>}</td>
    </tr>
  )
}

function OccasionBars({ counts }: { counts: Partial<Record<MealOccasion, number>> }) {
  const max = Math.max(0, ...OCCASIONS.map((o) => counts[o] ?? 0))
  if (!max) return <p className="note">No meal labels recorded.</p>
  return (
    <ul className="ins-bars" aria-label="Entries by meal">
      {OCCASIONS.filter((o) => counts[o]).map((o) => (
        <li key={o}>
          <span>{OCCASION_LABELS[o]}</span>
          <span className="ins-bars__track" aria-hidden="true">
            <span className="ins-bars__fill" style={{ width: `${((counts[o] ?? 0) / max) * 100}%` }} />
          </span>
          <span className="muted">{counts[o]}</span>
        </li>
      ))}
    </ul>
  )
}

/** Four-week calendar of what was recorded (food, drinks) and scheduled sessions. Taps open the Journal day. */
function RecordStrip({ days, sessions, compact = false }: { days: RecordDay[]; sessions: boolean; compact?: boolean }) {
  return (
    <>
      <ol className={compact ? 'ins-cal ins-cal--compact' : 'ins-cal'} aria-label="Recorded days">
        {days.map((d) => {
          const label = `${formatDay(d.date)}: ${d.entries ? plural(d.entries, 'food entry').replace('entrys', 'entries') : 'no food recorded'}${d.drink ? ', drink recorded' : ''}${sessions && d.sessions ? `, ${plural(d.sessions, 'session')}` : ''}`
          return (
            <li key={d.date}>
              <Link to={`/journal?date=${d.date}`} className={d.entries ? 'ins-cal__day ins-cal__day--on' : 'ins-cal__day'} aria-label={label} title={label}>
                <span className="ins-cal__n">{Number(d.date.slice(8))}</span>
                <span className="ins-cal__marks" aria-hidden="true">
                  {d.drink && <span className="ins-cal__mark ins-cal__mark--drink" />}
                  {sessions && d.sessions > 0 && <span className="ins-cal__mark ins-cal__mark--session" />}
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
      <p className="ins-legend note">
        <span>
          <span className="ins-cal__key ins-cal__key--food" /> Food recorded
        </span>
        <span>
          <span className="ins-cal__mark ins-cal__mark--drink" /> Drink recorded
        </span>
        {sessions && (
          <span>
            <span className="ins-cal__mark ins-cal__mark--session" /> Session
          </span>
        )}
      </p>
    </>
  )
}

// ───────────────────────────── Goals ─────────────────────────────

/** Insights → Goals: interests, pinned nutrients and guidance preferences. No targets or scores. */
export function InsightsGoals() {
  const settings = useSettings()
  const coach = useCoach()
  const data = settings.view === 'data'
  const intro = <p className="note">Choose what guidance focuses on. There are no targets, scores or streaks here, and nothing changes what you record.</p>
  return (
    <InsightsShell coach={coach} always>
      {data ? (
        <section className="card" aria-label="Goals">
          {intro}
        </section>
      ) : (
        <ArtBanner art={themeById(settings.theme).style.art} title="What matters to you" titleId="goals-banner">
          {intro}
        </ArtBanner>
      )}
      <div className={data ? 'ins-stack' : 'ins-grid'}>
        <section className="card form" aria-labelledby="goals-int">
          <h2 className="card__title card__title--icon" id="goals-int">
            <HeartIcon /> Interests and priorities
          </h2>
          <InterestChips />
        </section>
        <section className="card form" aria-labelledby="goals-pin">
          <h2 className="card__title card__title--icon" id="goals-pin">
            <ChartIcon /> Pinned nutrients
          </h2>
          <PinnedNutrients />
        </section>
        <section className="card form" aria-labelledby="goals-prefs">
          <h2 className="card__title card__title--icon" id="goals-prefs">
            <CheckIcon /> Guidance preferences
          </h2>
          <GuidanceToggles />
          <AthleticToggle />
        </section>
        <section className="card form" aria-labelledby="goals-hidden">
          <h2 className="card__title card__title--icon" id="goals-hidden">
            <BookmarkIcon /> Hidden and set aside
          </h2>
          <SetAside result={coach?.result.state === 'disabled' ? undefined : coach?.result} />
        </section>
      </div>
      <p className="note">
        Dietary restrictions and age come from your <Link to="/settings">profile</Link> and are always respected. More in <Link to="/settings/guidance">Guidance settings</Link>.
      </p>
    </InsightsShell>
  )
}

// ───────────────────────────── Plan ─────────────────────────────

const PLAN_DAYS = 7

/** Insights → Plan: actual upcoming sessions, planned fueling, familiar foods and ideas. Never consumption. */
export function InsightsPlan() {
  const settings = useSettings()
  const coach = useCoach()
  return <InsightsShell coach={coach}>{coach && <Plan coach={coach} data={settings.view === 'data'} system={settings.measurement} />}</InsightsShell>
}

function Plan({ coach, data, system }: { coach: CoachData; data: boolean; system: MeasurementSystem }) {
  const settings = useSettings()
  const { today, now, result: r } = coach
  const fuel = useFueling(today, addDays(today, PLAN_DAYS - 1))
  const athletic = athleticEnabled(settings.profile)
  const prefs = parseCoachPrefs(settings.coach) ?? DEFAULT_COACH_PREFS
  const until = new Date(`${addDays(today, PLAN_DAYS)}T00:00`).getTime()
  const sessions = athletic && fuel ? upcomingSessions(fuel.occurrences, fuel.planned, now, until) : []
  const loose = fuel ? loosePlanned(fuel.planned, fuel.occurrences, today) : []
  const activityIdeas = r.suggestions.filter((s) => s.kind === 'activity')
  const portable = useMemo(
    () => (athleticCoaching(prefs, settings.profile) && sessions.length ? rankFoods(buildPool(coach.candidates), { kind: 'portable' }, r.restrictions).foods.slice(0, 4) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coach.candidates, r.restrictions, sessions.length, prefs.athletic, settings.profile],
  )
  const inspiration = foodHighlights(ideasOf(r).filter((s) => s.kind !== 'activity'), data ? 6 : 3)
  const variety = varietyObservation(coach.entries, today, coach.categoryOf)

  return (
    <>
      <p className="note ins-plan-note">Plans and ideas aren’t entries: nothing here counts as eaten until you log it.</p>

      {athletic ? (
        <section className="card" aria-labelledby="plan-sessions">
          <h2 className="card__title card__title--icon" id="plan-sessions">
            <ActivityIcon /> Next {PLAN_DAYS} days
          </h2>
          {sessions.length ? (
            <ul className="ins-sessions">
              {sessions.map(({ occurrence: o, planned }) => {
                const tip = evaluateGuidance(settings.profile, sessionContext(o, fuel!.occurrences), 'before').items[0]
                return (
                  <li key={o.key} className="ins-session">
                    <p className="ins-session__head">
                      <strong>{sessionTitle(o)}</strong>
                      <span className="muted">
                        {o.date === today ? 'Today' : formatDay(o.date)} · {o.timeUncertain ? 'time not set' : timeText(o.start)} · {SESSION_TYPE_LABELS[o.type]}
                      </span>
                    </p>
                    {planned.length > 0 ? (
                      <ul className="ins-planned" aria-label="Planned for this session">
                        {planned.map(({ item, at }) => (
                          <li key={item.id}>
                            <span className="vtag vtag--edu">Planned</span> {PLANNED_KIND_LABELS[item.kind]}: {item.label}
                            {at !== undefined && <span className="muted"> · {timeText(at)}</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="note">No fueling planned for this session.</p>
                    )}
                    {tip &&
                      (data ? (
                        <details className="note">
                          <summary>
                            Before: {tip.rule.title}
                            {tip.amount ? ` · ${amountText(tip.amount, system)}` : tip.perKgText ? ` · ${tip.perKgText}` : ''}
                          </summary>
                          <p>{tip.rule.text}</p>
                          <AboutGuidance item={tip} />
                        </details>
                      ) : (
                        <p className="note">
                          Before: {tip.rule.title}
                          {tip.amount ? ` · ${amountText(tip.amount, system)}` : tip.perKgText ? ` · ${tip.perKgText}` : ''}
                        </p>
                      ))}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="note">No sessions scheduled in the next {PLAN_DAYS} days.</p>
          )}
          <Link className="btn btn--secondary" to="/activity">
            Plan fueling in Activity
          </Link>
        </section>
      ) : (
        <section className="card" aria-labelledby="plan-sessions">
          <h2 className="card__title card__title--icon" id="plan-sessions">
            <ActivityIcon /> Upcoming activity
          </h2>
          <p className="note">
            Activity context is off. Turn on exercise nutrition context in your <Link to="/settings">profile</Link> to see ideas for your scheduled sessions.
          </p>
        </section>
      )}

      {activityIdeas.length > 0 && (
        <section className="card" aria-labelledby="plan-act">
          <h2 className="card__title" id="plan-act">
            Ideas around your sessions
          </h2>
          <ul className="coach-list">
            {activityIdeas.map((s) => (
              <SuggestionCard key={s.id} s={s} system={system} />
            ))}
          </ul>
        </section>
      )}

      {portable.length > 0 && (
        <section className="card" aria-labelledby="plan-port">
          <h2 className="card__title" id="plan-port">
            Portable ideas
          </h2>
          <div className="ins-foods">
            {portable.map((f) => (
              <FoodCard key={f.food.key} f={f} />
            ))}
          </div>
          <p className="note">Portable means a favorite, a saved snack, or a catalogue food with a hand-held portion, ordered by carbohydrate per portion for before activity. Screened for your restrictions; nothing is labelled allergy-safe.</p>
        </section>
      )}

      {loose.length > 0 && (
        <section className="card" aria-labelledby="plan-loose">
          <h2 className="card__title" id="plan-loose">
            Other planned meals
          </h2>
          <ul className="ins-planned">
            {loose.map(({ item, at }) => (
              <li key={item.id}>
                <span className="vtag vtag--edu">Planned</span> {formatDay(item.date)} · {PLANNED_KIND_LABELS[item.kind]}: {item.label}
                {at !== undefined && <span className="muted"> · {timeText(at)}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={data ? 'ins-stack' : 'ins-grid'}>
        <section className="card" aria-labelledby="plan-saved">
          <h2 className="card__title card__title--icon" id="plan-saved">
            <BookmarkIcon /> Saved meals and favorites
          </h2>
          {coach.templates.length || coach.favorites.length ? (
            <ul className="contrib">
              {coach.templates.slice(0, 5).map((t) => (
                <li key={t.id}>
                  <span>{t.name}</span>
                  <span className="muted">{plural(t.items.length, 'item')}</span>
                </li>
              ))}
              {coach.favorites.slice(0, 5).map((f) => (
                <li key={f.id}>
                  <span>{f.item.food.name}</span>
                  <span className="muted">Favorite</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">No saved meals or favorites yet. Save one from a meal review or the Journal.</p>
          )}
          <Link className="note" to="/journal/saved">
            Log or edit in Journal → Saved →
          </Link>
        </section>
        <section className="card" aria-labelledby="plan-fam">
          <h2 className="card__title card__title--icon" id="plan-fam">
            <UtensilsIcon /> Familiar foods
          </h2>
          {variety.status === 'ok' && variety.value.frequent.length ? (
            <ol className="contrib">
              {variety.value.frequent.map((f) => (
                <li key={f.name}>
                  <span>{f.name}</span>
                  <span className="muted">recorded ×{f.count}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="note">{variety.status === 'ok' ? `No food recorded more than once in the last ${heuristic('variety-window')} days.` : variety.reason}</p>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="plan-insp">
        <h2 className="card__title card__title--icon" id="plan-insp">
          <LeafIcon /> Food inspiration
        </h2>
        {inspiration.length ? (
          <div className="ins-foods">
            {inspiration.map(({ suggestion, food }) => (
              <FoodCard key={food.food.key} f={food} why={suggestion.title} />
            ))}
          </div>
        ) : (
          <p className="note">{coach.loadingCatalogue ? 'Loading the food library…' : 'No food ideas right now.'}</p>
        )}
        <p className="note">
          Details, portions and sources for each idea are on <Link to="/nutrition/insights">Insights → Today</Link>.
        </p>
      </section>
    </>
  )
}
