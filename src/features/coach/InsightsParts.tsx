import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { saveCoachPrefs, updateCoachHistory } from '../../data/coachRepository'
import { useSettings } from '../../data/useSettings'
import { POPULATIONS } from '../../domain/athletic/guidance'
import type { CoachResult, Suggestion } from '../../domain/coach/coach'
import { BASIS_LABELS, ORIGIN_LABELS, type RankedFood } from '../../domain/coach/foods'
import { resume } from '../../domain/coach/preferences'
import { COACH_SUPPRESSED, COACH_VERSION, HEURISTICS, TOPIC_LABELS } from '../../domain/coach/rules'
import { ActivityIcon, AppleIcon, ChartIcon, DropIcon, EggIcon, FlameIcon, GrainIcon, HeartIcon, LeafIcon, OliveIcon, SunIcon, UtensilsIcon } from '../../ui/icons'
import { SubTabs } from '../../ui/SubTabs'
import type { CoachData } from './useCoach'

const TABS = [
  { to: '/nutrition/insights', label: 'Today', end: true },
  { to: '/nutrition/insights/patterns', label: 'Patterns' },
  { to: '/nutrition/insights/plan', label: 'Plan' },
]

/** Header and sub-tabs shared by the four Insights tabs, with the guidance states. */
export function InsightsShell({ coach, children, always = false }: { coach: CoachData | undefined; children: ReactNode; /** Render even when guidance is off (Goals). */ always?: boolean }) {
  const { view } = useSettings()
  const r = coach?.result
  const date = coach ? new Date(`${coach.today}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : ''
  return (
    <div className={view === 'data' ? 'page ins ins--data' : 'page ins'}>
      <header>
        <h1 className="page__title">Ideas</h1>
        <Link to="/nutrition">← Progress</Link>
        <p className="page__subtitle">{date ? `Today, ${date} · ` : ''}Ideas and patterns from your own records, worked out on this device.</p>
      </header>
      <SubTabs label="Insights sections" tabs={TABS} />
      {!r ? (
        <p className="note">Loading…</p>
      ) : r.state === 'disabled' && !always ? (
        <section className="card" aria-labelledby="ins-off">
          <h2 className="card__title" id="ins-off">Nutrition guidance is turned off</h2>
          <p className="note">Nothing is suggested while guidance is off. Your journal and Nutrition pages are unaffected.</p>
          <div className="row">
            <button type="button" className="btn btn--secondary" onClick={() => void saveCoachPrefs({ enabled: true })}>
              Turn guidance on
            </button>
            <Link className="btn btn--ghost" to="/nutrition/insights/goals">
              Goals and preferences
            </Link>
          </div>
        </section>
      ) : (
        <>
          {r.state === 'paused' && <PausedNote />}
          {children}
          {!always && (
            <p className="row">
              <Link className="btn btn--ghost" to="/nutrition/insights/goals">
                Goals and preferences
              </Link>
            </p>
          )}
        </>
      )}
    </div>
  )
}

function PausedNote() {
  return (
    <section className="card ins-paused" aria-label="Guidance paused">
      <p className="note">Guidance is paused on Today. Everything is still listed in Insights.</p>
      <button type="button" className="btn btn--ghost" onClick={() => void updateCoachHistory(resume)}>
        Resume
      </button>
    </section>
  )
}

const TOPIC_ICONS = { balanced: UtensilsIcon, variety: LeafIcon, hydration: DropIcon, energy: FlameIcon, timing: SunIcon, recovery: HeartIcon, athletic: ActivityIcon, nutrients: ChartIcon }

const NUTRIENT_ICONS: Partial<Record<NonNullable<Suggestion['nutrient']>, typeof AppleIcon>> = { protein: EggIcon, carbohydrate: GrainIcon, fiber: LeafIcon, calcium: DropIcon, potassium: AppleIcon, vitaminC: AppleIcon, iron: OliveIcon, magnesium: OliveIcon, zinc: OliveIcon }

export function SuggestionIcon({ s }: { s: Pick<Suggestion, 'topic' | 'kind' | 'nutrient'> }) {
  const Icon = s.kind === 'activity' ? ActivityIcon : (s.nutrient && NUTRIENT_ICONS[s.nutrient]) || TOPIC_ICONS[s.topic]
  return <Icon />
}

const CATEGORY_ICONS: [RegExp, typeof AppleIcon][] = [
  [/fruit/i, AppleIcon],
  [/vegetable|legume/i, LeafIcon],
  [/grain|baked|cereal|pasta|bread/i, GrainIcon],
  [/egg|meat|poultry|fish|seafood/i, EggIcon],
  [/nut|seed|fat|oil/i, OliveIcon],
  [/dairy|drink|beverage/i, DropIcon],
]

/** A contextual illustration for a food: its catalogue category, else a plate. */
export function FoodIcon({ category }: { category?: string }) {
  const Icon = (category && CATEGORY_ICONS.find(([re]) => re.test(category))?.[1]) || UtensilsIcon
  return <Icon />
}

/** A food idea as a card: name, portion, where it comes from. Opens the suggestion it belongs to. */
export function FoodCard({ f, why, onOpen }: { f: RankedFood; why?: string; onOpen?: () => void }) {
  const body = (
    <>
      <span className="ins-food__art" aria-hidden="true">
        <FoodIcon category={f.food.category} />
      </span>
      <span className="ins-food__name">{f.food.name}</span>
      <span className="ins-food__meta">{f.food.portionLabel}</span>
      <span className="ins-food__meta">
        {ORIGIN_LABELS[f.food.origin]} · {BASIS_LABELS[f.food.basis]}
      </span>
      {why && <span className="ins-food__why">For: {why}</span>}
    </>
  )
  return onOpen ? (
    <button type="button" className="ins-food" onClick={onOpen}>
      {body}
    </button>
  ) : (
    <div className="ins-food">{body}</div>
  )
}

/** Method, heuristics, exclusions and sources: the scientific basis of every suggestion. */
export function HowItWorks({ r, open = false }: { r: CoachResult; open?: boolean }) {
  return (
    <section className="card" aria-labelledby="ins-how">
      <h2 className="card__title" id="ins-how">
        Science &amp; sources
      </h2>
      <p className="note">
        For: {POPULATIONS[r.audience.population].label}
        {r.audience.unsupported.length ? ` (not designed for ${r.audience.unsupported.join(', ')})` : ''}. Areas: {r.interests.map((t) => TOPIC_LABELS[t]).join(', ') || 'none chosen'}.{' '}
        <Link to="/nutrition/insights/goals">Change</Link>
      </p>
      <details className="note" open={open}>
        <summary>Method and sources</summary>
        <p>
          Suggestions combine verified sources Prosper already uses — the NASEM Dietary Reference Intakes (1F.1) and the 28 athletic guidance rules (1G) — with USDA food composition. No new nutritional values are added, and nothing
          is generated by AI. Ordering is a product choice: upcoming activity, then the current meal, chosen nutrients, longer-term patterns and general information. It is not a medical risk ranking.
        </p>
        <p>
          Numerical comparisons with reference values appear only for adults 19 and older, only over days where every entry had a value, and only when a pattern holds on most of those days. Younger people get food ideas instead.
          Without an age, Prosper doesn't assume you're an adult.
        </p>
        <p>Food ideas are ordered by a Prosper heuristic (composition per typical portion and familiarity); they aren't scores or good/bad labels.</p>
        <p>Prosper has not been reviewed by a qualified professional.</p>
      </details>
      <details className="note">
        <summary>Rules of thumb used</summary>
        <dl className="facts">
          {Object.entries(HEURISTICS).map(([id, h]) => (
            <div key={id}>
              <dt>{h.label}</dt>
              <dd>
                {typeof h.value === 'object'
                  ? Object.entries(h.value as Record<string, number>)
                      .map(([k, v]) => `${k} ${v}`)
                      .join(', ')
                  : String(h.value)}{' '}
                {h.unit}. {h.basis}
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
  )
}

/** Observations held back because the data isn't enough yet, with the reason. */
export function NotEnoughData({ r }: { r: CoachResult }) {
  if (!r.insufficient.length) return null
  return (
    <details className="note ins-insufficient">
      <summary>Not enough data yet ({r.insufficient.length})</summary>
      <ul>
        {r.insufficient.map((i) => (
          <li key={`${i.ruleId}-${i.title}`}>
            {i.title}: {i.reason}
          </li>
        ))}
      </ul>
    </details>
  )
}
