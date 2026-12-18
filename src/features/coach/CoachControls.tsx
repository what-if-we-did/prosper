import { Link } from 'react-router'
import { restoreDismissed, saveCoachPrefs, unhideTopic, updateCoachHistory } from '../../data/coachRepository'
import { toggleNutrientOfInterest } from '../../data/savedRepository'
import { useSettings } from '../../data/useSettings'
import type { CoachResult } from '../../domain/coach/coach'
import { DEFAULT_COACH_PREFS, effectiveInterests, FREQUENCY_LABELS, isPaused, parseCoachHistory, parseCoachPrefs, pause, resume, type Frequency } from '../../domain/coach/preferences'
import { TOPIC_LABELS, TOPICS, type CoachTopic } from '../../domain/coach/rules'
import { NUTRIENTS } from '../../domain/nutrients'
import { athleticEnabled } from '../../domain/athletic/guidance'
import { INTEREST_NUTRIENTS } from '../../domain/profile'
import { useNow } from '../fueling/useFueling'

/** Guidance on/off, Today count and pause/resume (shared by Settings → Guidance and Insights → Goals). */

const endOfToday = () => {
  const d = new Date()
  d.setHours(23, 59, 59, 999)
  return d.getTime()
}

function useCoachPrefs() {
  const settings = useSettings()
  const prefs = parseCoachPrefs(settings.coach) ?? DEFAULT_COACH_PREFS
  const history = parseCoachHistory(settings.coachHistory)
  return { settings, prefs, history, interests: effectiveInterests(prefs, settings.profile) }
}

export function PauseControls() {
  const { prefs, history } = useCoachPrefs()
  const now = useNow()
  return isPaused(history, now) ? (
    <div className="row">
      <span className="note">Paused until {new Date(history.pausedUntil!).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.</span>
      <button type="button" className="btn btn--secondary" onClick={() => void updateCoachHistory(resume)}>
        Resume
      </button>
    </div>
  ) : (
    <div className="row">
      <button type="button" className="btn btn--ghost" disabled={!prefs.enabled} onClick={() => void updateCoachHistory((h) => pause(h, endOfToday()))}>
        Pause for today
      </button>
      <button type="button" className="btn btn--ghost" disabled={!prefs.enabled} onClick={() => void updateCoachHistory((h) => pause(h, Date.now() + 7 * 86_400_000))}>
        Pause for a week
      </button>
    </div>
  )
}

export function GuidanceToggles() {
  const { prefs } = useCoachPrefs()
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={prefs.enabled} onChange={(e) => void saveCoachPrefs({ enabled: e.target.checked })} /> Show nutrition guidance
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.showOnToday} disabled={!prefs.enabled} onChange={(e) => void saveCoachPrefs({ showOnToday: e.target.checked })} /> Show a few ideas on Today
      </label>
      <fieldset disabled={!prefs.enabled}>
        <legend>How many on Today</legend>
        <div className="chips" role="radiogroup" aria-label="How many on Today">
          {(Object.keys(FREQUENCY_LABELS) as Frequency[]).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={prefs.frequency === f} className={prefs.frequency === f ? 'chip chip--on' : 'chip'} onClick={() => void saveCoachPrefs({ frequency: f })}>
              {FREQUENCY_LABELS[f]}
            </button>
          ))}
        </div>
      </fieldset>
      <PauseControls />
    </>
  )
}

/** Areas of interest; following profile goals until the user chooses. */
export function InterestChips() {
  const { prefs, interests } = useCoachPrefs()
  const toggle = (t: CoachTopic) => void saveCoachPrefs({ interests: interests.includes(t) ? interests.filter((x) => x !== t) : TOPICS.filter((x) => x === t || interests.includes(x)) })
  return (
    <>
      <p className="note">{prefs.interests === null ? 'Following the wellness goals in your profile. Choose below to set your own.' : 'Your own choice.'}</p>
      <div className="chips" role="group" aria-label="Areas of interest">
        {TOPICS.map((t) => (
          <button key={t} type="button" aria-pressed={interests.includes(t)} className={interests.includes(t) ? 'chip chip--on' : 'chip'} disabled={!prefs.enabled} onClick={() => toggle(t)}>
            {TOPIC_LABELS[t]}
            {prefs.hiddenTopics.includes(t) ? ' (hidden)' : ''}
          </button>
        ))}
      </div>
      {prefs.interests !== null && (
        <button type="button" className="btn btn--ghost" onClick={() => void saveCoachPrefs({ interests: null })}>
          Follow my profile goals
        </button>
      )}
    </>
  )
}

/** Pin nutrients of interest (the profile's list); needs a profile first. */
export function PinnedNutrients() {
  const { settings } = useCoachPrefs()
  const pinned = settings.profile?.nutrientsOfInterest ?? []
  if (!settings.profile) {
    return (
      <p className="note">
        Pinning nutrients uses your profile. <Link to="/settings">Set up your profile</Link> first.
      </p>
    )
  }
  return (
    <>
      <div className="chips" role="group" aria-label="Pinned nutrients">
        {INTEREST_NUTRIENTS.map((k) => (
          <button key={k} type="button" aria-pressed={pinned.includes(k)} className={pinned.includes(k) ? 'chip chip--on' : 'chip'} onClick={() => void toggleNutrientOfInterest(k)}>
            {NUTRIENTS[k].label}
          </button>
        ))}
      </div>
      <p className="note">Pinned nutrients appear in Nutrition and get food ideas here. Sodium and total sugars are shown but get no food ideas.</p>
    </>
  )
}

/** Hidden topics (restore one at a time) and ideas set aside with "Not now". */
export function SetAside({ result }: { result?: CoachResult }) {
  const { prefs, history } = useCoachPrefs()
  const now = useNow()
  const dismissed = result ? result.hidden.filter((h) => h.reason === 'dismissed') : []
  const dismissedCount = result ? dismissed.length : Object.values(history.dismissed).filter((u) => Date.parse(u) > now).length
  if (!prefs.hiddenTopics.length && !dismissedCount) return <p className="note">Nothing hidden or set aside.</p>
  return (
    <>
      {prefs.hiddenTopics.length > 0 && (
        <div className="chips" role="group" aria-label="Hidden topics">
          {prefs.hiddenTopics.map((t) => (
            <button key={t} type="button" className="chip" onClick={() => void unhideTopic(t)} aria-label={`Show ${TOPIC_LABELS[t]} again`}>
              {TOPIC_LABELS[t]} · show again
            </button>
          ))}
        </div>
      )}
      {dismissed.length > 0 && (
        <ul className="note">
          {dismissed.map((h) => (
            <li key={h.suggestion.id}>{h.suggestion.title} — not now</li>
          ))}
        </ul>
      )}
      {!result && dismissedCount > 0 && <p className="note">Ideas set aside with "Not now": {dismissedCount}.</p>}
      <button type="button" className="btn btn--secondary" onClick={() => void restoreDismissed()}>
        Restore hidden and dismissed
      </button>
    </>
  )
}

/** Ideas around sessions and competitions (needs exercise context in the profile). */
export function AthleticToggle() {
  const { settings, prefs } = useCoachPrefs()
  const athletic = athleticEnabled(settings.profile)
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={prefs.athletic && athletic} disabled={!athletic || !prefs.enabled} onChange={(e) => void saveCoachPrefs({ athletic: e.target.checked })} /> Ideas around sessions and competitions
      </label>
      {!athletic && <p className="note">Turn on exercise nutrition context in your Personal Profile to use this.</p>}
    </>
  )
}
