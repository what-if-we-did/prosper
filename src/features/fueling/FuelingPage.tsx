import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { ActivityTabs, CompetitionsCard } from './ActivityTabs'
import { useSettings } from '../../data/useSettings'
import { dayActivity, type DayActivity } from '../../domain/athletic/activityDay'
import { athleticEnabled, athleticPopulation, dailyGuidance, evaluateGuidance, NOT_IMPLEMENTED, POPULATIONS, sessionContext, WINDOWS } from '../../domain/athletic/guidance'
import { addDays, formatDuration, INTENSITY_LABELS, isDate, isTrainingSession, localTime, SESSION_TYPE_LABELS, upcoming, type Occurrence } from '../../domain/athletic/schedule'
import { NOTHING_RECORDED, RELATION_LABELS, windowIntake, type Relation } from '../../domain/athletic/timeline'
import type { MeasurementSystem } from '../../domain/measurement'
import type { Profile } from '../../domain/profile'
import { formatDay, toLocalDate } from '../../lib/dates'
import { themeById } from '../../styles/themes'
import { ArtBanner } from '../../ui/art'
import { ActivityIcon, BookIcon, DropIcon, LeafIcon, PlusIcon } from '../../ui/icons'
import { Sheet } from '../../ui/Sheet'
import { Metric } from '../nutrition/NutritionPage'
import { usePeriod } from '../nutrition/period'
import { TallyAmount } from '../nutrition/shared'
import { amountText } from './format'
import { GuidanceList } from './GuidanceList'
import { PlannedForm } from './PlanParts'
import { QuickFuel } from './QuickFuel'
import { SessionRow } from './SessionRow'
import { SessionContextCard, TimelineCard } from './Timeline'
import { relativeText, sessionTitle, timeText, useFueling, useNow, type FuelingData } from './useFueling'

const KIND_TITLE = { competition: 'Competition day', training: 'Activity day', rest: 'Rest day', none: 'No activity scheduled' } as const

/** Activity → Fueling: the selected day's schedule, timeline, plans and the published guidance that applies. */
export function FuelingPage() {
  const [params, setParams] = useSearchParams()
  const settings = useSettings()
  const profile = settings.profile ?? null
  const today = toLocalDate()
  const raw = params.get('date')
  const date = raw && isDate(raw) ? raw : today
  const data = useFueling(date, date)
  const period = usePeriod(date, date)
  const now = useNow()
  const [planning, setPlanning] = useState(false)
  // Links from Competition open the guide directly (#fueling-guide).
  const { hash } = useLocation()
  const ready = Boolean(data)
  useEffect(() => {
    if (ready && hash === '#fueling-guide') document.getElementById('fueling-guide')?.scrollIntoView()
  }, [ready, hash])
  const go = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true })
  const visual = settings.view !== 'data'
  const enabled = athleticEnabled(profile)
  const day = data ? dayActivity(data.occurrences, date) : undefined
  const dayRange = { from: localTime(date, '00:00'), to: localTime(addDays(date, 1), '00:00') }
  const training = day?.active.filter(isTrainingSession) ?? []
  const inDay = (ms: number) => ms >= dayRange.from && ms < dayRange.to
  const quiet = day?.kind === 'none' && !data?.entries.some((e) => inDay(Date.parse(e.consumedAt))) && !data?.planned.some((p) => p.date === date)
  const next = date === today && data ? upcoming(data.occurrences, now) : undefined
  const addPlan = (
    <button type="button" className="btn btn--secondary" onClick={() => setPlanning(true)}>
      <PlusIcon /> Add to plan
    </button>
  )

  return (
    <div className={visual ? 'page fuel' : 'page fuel fuel--data'}>
      <header>
        <h1 className="page__title">Fueling</h1>
        <p className="page__subtitle">Food and drink around your activity, with the published guidance that applies to you.</p>
      </header>
      <ActivityTabs />

      {!enabled && (
        <section className="card">
          <p className="note">
            Activity guidance is optional. Turn on <strong>exercise nutrition context</strong> in <Link to="/settings">your profile</Link> for guidance around sessions. Scheduling, plans and logging here work either way.
          </p>
        </section>
      )}

      <nav className="daynav fuel__daynav" aria-label="Choose a day">
        <button type="button" className="btn btn--ghost" aria-label="Previous day" onClick={() => go(addDays(date, -1))}>
          ‹
        </button>
        <label className="daynav__date">
          <span className="visually-hidden">Date</span>
          <input type="date" value={date} onChange={(e) => isDate(e.target.value) && go(e.target.value)} />
        </label>
        <button type="button" className="btn btn--ghost" aria-label="Next day" onClick={() => go(addDays(date, 1))}>
          ›
        </button>
        {date !== today && (
          <button type="button" className="btn btn--secondary" onClick={() => go(today)}>
            Today
          </button>
        )}
      </nav>

      {data && day && period && (
        <>
          {visual ? (
            <>
              {!quiet && (
              <ArtBanner
                art={themeById(settings.theme).style.art}
                title={KIND_TITLE[day.kind]}
                titleId="fuel-banner"
                action={
                  <button type="button" className="btn" onClick={() => setPlanning(true)}>
                    Customize plan
                  </button>
                }
              >
                <p className="fuel__date">{date === today ? `Today, ${formatDay(date)}` : formatDay(date)}</p>
                <p>{bannerText(day)}</p>
              </ArtBanner>
              )}
              <SessionOverview day={day} next={next} now={now} date={date} data={data} profile={profile} system={settings.measurement} />
              {quiet ? (
                <div>{addPlan}</div>
              ) : (<>
              <TimelineCard data={data} range={dayRange} title={date === today ? 'Today’s fueling timeline' : 'Fueling timeline'} action={addPlan} />
              <div className="fuel__pair">
                <section className="card fuel__hyd" aria-labelledby="fuel-hyd">
                  <h2 className="card__title card__title--icon" id="fuel-hyd">
                    <DropIcon /> Drinks recorded
                  </h2>
                  <Metric k="fluids" period={period} isDay profile={profile} system={settings.measurement} big />
                  <p className="note">Only what was logged, from drinks with a recorded volume. Not a measure of hydration.</p>
                </section>
                {day.kind !== 'none' && <DayFocus training={training} data={data} now={now} profile={profile} system={settings.measurement} />}
              </div>
              </>)}
              {training.map((o) => (
                <SessionContextCard key={o.key} o={o} data={data} />
              ))}
            </>
          ) : (
            <>
              <DataSessions day={day} date={date} />
              {quiet ? (
                <div>{addPlan}</div>
              ) : (<>
              <DataIntake data={data} date={date} training={training} system={settings.measurement} period={period} />
              <TimelineCard data={data} range={dayRange} title="Timeline" action={addPlan} />
              </>)}
              {training.map((o) => (
                <SessionContextCard key={o.key} o={o} data={data} />
              ))}
            </>
          )}

          {date === today && <QuickFuel />}

          {/* The published guidance and its sources, one tap away. */}
          <details className="card disclose" id="fueling-guide" open={hash === '#fueling-guide'}>
            <summary>Why? Guidance and sources</summary>
            <h2 className="card__title card__title--icon" id="fuel-guide">
              <BookIcon /> Fueling guide
            </h2>
            <p className="note">Everyday context from the same published sources, for any day.</p>
            <GuidanceList result={dailyGuidance(profile)} system={settings.measurement} />
            <AboutFueling profile={profile} open={false} />
            <Link className="note" to="/settings/sources">
              Science &amp; sources →
            </Link>
          </details>
        </>
      )}

      <CompetitionsCard limit={3} />

      <Sheet open={planning} title="Plan a meal, snack or drink" onClose={() => setPlanning(false)}>
        {planning && data && <PlannedForm date={date} sessions={(day?.active ?? []).filter(isTrainingSession)} onDone={() => setPlanning(false)} />}
      </Sheet>
    </div>
  )
}

function bannerText(day: DayActivity): string {
  if (day.kind === 'none') return day.cancelled.length ? 'Sessions on this day were cancelled. Plans and records still show below.' : 'Nothing is scheduled. Your timeline shows any meals, snacks and drinks you plan or record.'
  if (day.kind === 'rest') return 'A rest day is in your schedule. Ordinary meals and drinks are all that’s needed.'
  return day.active.map((o) => `${sessionTitle(o)} ${o.timeUncertain ? 'about ' : ''}${timeText(o.start)}`).join(' · ')
}

/** Today's sessions as cards: time range, sport, intensity and status; up next when relevant. */
function SessionOverview({ day, next, now, date, data, profile, system }: { day: DayActivity; next?: Occurrence; now: number; date: string; data: FuelingData; profile: Profile | null; system: MeasurementSystem }) {
  const nextToday = next && next.date === date ? next : undefined
  const tip = nextToday ? evaluateGuidance(profile, sessionContext(nextToday, data.occurrences), nextToday.start > now ? 'before' : 'during').items[0] : undefined
  return (
    <section className="card fuel__overview" aria-labelledby="fuel-sessions">
      <h2 className="card__title card__title--icon" id="fuel-sessions">
        <ActivityIcon /> {day.all.length ? 'Sessions' : 'Schedule'}
      </h2>
      {day.all.length === 0 ? (
        <p className="note">No sessions on this day.</p>
      ) : (
        <ul className="sessions">
          {day.all.map((o) => (
            <SessionRow key={o.key} o={o} />
          ))}
        </ul>
      )}
      {nextToday && (
        <p className="fuel__next">
          <strong>Up next:</strong> {sessionTitle(nextToday)} {nextToday.start <= now ? '— in progress' : `${relativeText(nextToday.start, now)}`}
          {tip && (
            <span className="muted">
              {' '}
              · {tip.rule.title}
              {tip.amount ? ` (${amountText(tip.amount, system)})` : ''}
            </span>
          )}
        </p>
      )}
      <p className="row">
        <Link className="btn btn--ghost" to={`/activity/schedule?new=1&day=${date}`}>
          Add session
        </Link>
        <Link className="btn btn--ghost" to={`/activity/schedule?week=${date}`}>
          Week schedule
        </Link>
      </p>
    </section>
  )
}

/** The first applicable guidance item for each phase of the day's sessions; otherwise everyday context. */
function DayFocus({ training, data, now, profile, system }: { training: Occurrence[]; data: FuelingData; now: number; profile: Profile | null; system: MeasurementSystem }) {
  const o = training.find((x) => x.end > now) ?? training[training.length - 1]
  const items = o
    ? (['before', 'during', 'after'] as const)
        .map((phase) => ({ phase, item: evaluateGuidance(profile, sessionContext(o, data.occurrences), phase).items[0] }))
        .filter((x) => x.item)
    : dailyGuidance(profile)
        .items.slice(0, 2)
        .map((item) => ({ phase: undefined, item }))
  return (
    <section className="card fuel__focus" aria-labelledby="fuel-focus">
      <h2 className="card__title card__title--icon" id="fuel-focus">
        <LeafIcon /> {o ? `Around ${sessionTitle(o)}` : 'Everyday focus'}
      </h2>
      {items.length ? (
        <ul className="fuel__focus-list">
          {items.map(({ phase, item }) => (
            <li key={`${phase}-${item!.rule.id}`}>
              {phase && <span className="badge badge--muted">{RELATION_LABELS[phase]}</span>} {item!.rule.title}
              {item!.amount ? <span className="muted"> · {amountText(item!.amount, system)}</span> : item!.perKgText ? <span className="muted"> · {item!.perKgText}</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="note">No specific guidance applies.</p>
      )}
      <p className="note">Published ranges for groups of people, not targets. Details and sources are in each session card and the Fueling guide.</p>
    </section>
  )
}

/** Data: compact sessions table. */
function DataSessions({ day, date }: { day: DayActivity; date: string }) {
  return (
    <section className="card" aria-labelledby="fuel-dsess">
      <h2 className="card__title" id="fuel-dsess">
        Sessions · {KIND_TITLE[day.kind]}
      </h2>
      {day.all.length === 0 ? (
        <p className="note">No sessions on this day.</p>
      ) : (
        <div className="table-wrap">
          <table className="fuel-table">
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">Session</th>
                <th scope="col">Duration</th>
                <th scope="col">Intensity</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {day.all.map((o) => (
                <tr key={o.key} className={`status-row--${o.status}`}>
                  <td>
                    {o.timeUncertain ? '~' : ''}
                    {timeText(o.start)}–{timeText(o.end)}
                    {o.timeUncertain && <span className="muted"> est.</span>}
                  </td>
                  <td>
                    <Link to={`/activity/schedule?edit=${encodeURIComponent(o.planId)}&date=${o.originalDate}`}>{o.sport}</Link> <span className="muted">{SESSION_TYPE_LABELS[o.type]}</span>
                  </td>
                  <td>{o.status === 'completed' && o.actualDurationMin !== undefined ? `${formatDuration(o.actualDurationMin)} actual` : formatDuration(o.plannedDurationMin)}</td>
                  <td>{o.intensity ? INTENSITY_LABELS[o.intensity] : '—'}{o.heat ? ' · heat' : ''}</td>
                  <td>{o.status === 'scheduled' ? 'Scheduled' : o.status === 'completed' ? 'Completed' : 'Cancelled'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="row">
        <Link className="btn btn--ghost" to={`/activity/schedule?new=1&day=${date}`}>
          Add session
        </Link>
        <Link className="btn btn--ghost" to={`/activity/schedule?week=${date}`}>
          Week schedule
        </Link>
      </p>
    </section>
  )
}

const PHASES: Relation[] = ['before', 'during', 'after']

const INTAKE_LABELS = { energy: 'Energy', carbohydrate: 'Carbohydrate', protein: 'Protein', fluids: 'Fluids' } as const
type IntakeKey = keyof typeof INTAKE_LABELS

/** Data: recorded intake for the day (carbohydrate, protein and fluids by default), and per session phase. */
export function DataIntake({ data, date, training, system, period, keys = ['carbohydrate', 'protein', 'fluids'] }: { data: FuelingData; date: string; training: Occurrence[]; system: MeasurementSystem; period: NonNullable<ReturnType<typeof usePeriod>>; keys?: readonly IntakeKey[] }) {
  const d = period.days.find((x) => x.date === date) ?? period.days[0]
  const missing = keys.map((k) => d.tallies[k]).filter((t) => t.withData < t.relevant).length
  return (
    <section className="card" aria-labelledby="fuel-intake">
      <h2 className="card__title" id="fuel-intake">
        Recorded intake · {formatDay(date)}
      </h2>
      <div className="metrics">
        {keys.map((k) => (
          <div key={k} className="metric">
            <span className="metric__label">{INTAKE_LABELS[k]}</span>
            <span className="metric__value">
              <TallyAmount t={d.tallies[k]} system={system} />
            </span>
          </div>
        ))}
      </div>
      <p className="note">
        {d.entryCount} entr{d.entryCount === 1 ? 'y' : 'ies'} recorded{missing ? '; some lack a value ("≥" = at least)' : ''}. Recorded intake is only what you logged, not everything eaten or drunk.
      </p>
      {training.length > 0 && (
        <div className="table-wrap">
          <table className="fuel-table">
            <caption className="visually-hidden">Recorded intake by session phase</caption>
            <thead>
              <tr>
                <th scope="col">Phase</th>
                <th scope="col">Carbohydrate</th>
                <th scope="col">Protein</th>
                <th scope="col">Fluids</th>
              </tr>
            </thead>
            <tbody>
              {training.flatMap((o) =>
                PHASES.map((ph) => {
                  const w = windowIntake(o, ph, data.entries, data.associations)
                  return (
                    <tr key={`${o.key}-${ph}`}>
                      <th scope="row">
                        {RELATION_LABELS[ph]} <span className="muted">{sessionTitle(o)}</span>
                      </th>
                      {w.nothingRecorded ? (
                        <td colSpan={3} className="muted">
                          Nothing recorded
                        </td>
                      ) : (
                        <>
                          <td>
                            <TallyAmount t={w.carbohydrate} system={system} />
                          </td>
                          <td>
                            <TallyAmount t={w.protein} system={system} />
                          </td>
                          <td>
                            <TallyAmount t={w.fluids} system={system} />
                          </td>
                        </>
                      )}
                    </tr>
                  )
                }),
              )}
            </tbody>
          </table>
        </div>
      )}
      {training.length > 0 && (
        <p className="note">
          Windows: {WINDOWS.beforeHours} h before, during, {WINDOWS.afterHours} h after. An entry between two sessions appears in both windows but counts once in the day total. {NOTHING_RECORDED}
        </p>
      )}
    </section>
  )
}

export function AboutFueling({ profile, open }: { profile: Profile | null; open: boolean }) {
  const population = athleticPopulation(profile)
  return (
    <section className="card" aria-labelledby="about-title">
      <h2 className="card__title" id="about-title">
        About this guidance
      </h2>
      <p className="note">
        <strong>Your age group:</strong> {POPULATIONS[population].label}. {POPULATIONS[population].basis}
      </p>
      <details className="note" open={open}>
        <summary>Limitations and sources</summary>
        <ul>
          <li>
            Guidance comes from published position statements and reviews, listed in <Link to="/settings/sources">Science &amp; Data Sources</Link>. Each item has “About this guidance” with the exact passage it comes from.
          </li>
          <li>Published ranges describe groups of people, not your personal needs, and are never targets to hit. Ordinary meals and snacks count; no special products or supplements are needed.</li>
          <li>Recorded intake is only what you logged. An empty period means nothing was recorded, not that you didn’t eat. Prosper never concludes that you under-fuelled, are dehydrated, or have any condition.</li>
          <li>Timing is flexible: the timeline groups entries up to {WINDOWS.beforeHours} hours before and {WINDOWS.afterHours} hours after a session to make them easy to see, not as deadlines.</li>
          <li>Prosper doesn’t estimate sweat loss, energy needs or calorie targets and doesn’t track workouts or recovery scores.</li>
          <li>These general-population sports guidelines are separate from the Dietary Reference Intakes in Nutrition and never change them.</li>
          <li>Not medically or clinically reviewed. For individual advice, see a registered dietitian, athletic trainer or doctor.</li>
        </ul>
      </details>
      <details className="note">
        <summary>Not included, and why</summary>
        <ul>
          {NOT_IMPLEMENTED.map((n) => (
            <li key={n.topic}>
              <strong>{n.topic}:</strong> {n.reason}
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}
