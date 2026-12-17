import { Link } from 'react-router'
import { clearCoachHistory, restoreDismissed, saveCoachPrefs, updateCoachHistory } from '../../data/coachRepository'
import { useNow } from '../fueling/useFueling'
import { useSettings } from '../../data/useSettings'
import { athleticEnabled } from '../../domain/athletic/guidance'
import { DEFAULT_COACH_PREFS, effectiveInterests, FREQUENCY_LABELS, isPaused, parseCoachHistory, parseCoachPrefs, pause, resume, type Frequency } from '../../domain/coach/preferences'
import { TOPIC_LABELS, TOPICS, type CoachTopic } from '../../domain/coach/rules'
import { NUTRIENTS } from '../../domain/nutrients'

const endOfToday = () => {
  const d = new Date()
  d.setHours(23, 59, 59, 999)
  return d.getTime()
}

/** Settings → Nutrition Guidance. */
export function CoachSettings() {
  const settings = useSettings()
  const prefs = parseCoachPrefs(settings.coach) ?? DEFAULT_COACH_PREFS
  const history = parseCoachHistory(settings.coachHistory)
  const interests = effectiveInterests(prefs, settings.profile)
  const now = useNow()
  const paused = isPaused(history, now)
  const athletic = athleticEnabled(settings.profile)
  const dismissedCount = Object.values(history.dismissed).filter((u) => Date.parse(u) > now).length

  const toggleInterest = (t: CoachTopic) => void saveCoachPrefs({ interests: interests.includes(t) ? interests.filter((x) => x !== t) : TOPICS.filter((x) => x === t || interests.includes(x)) })

  return (
    <div className="page">
      <header>
        <p className="note">
          <Link to="/settings">‹ Settings</Link>
        </p>
        <h1 className="page__title">Nutrition Guidance</h1>
        <p className="page__subtitle">Quiet, optional ideas based on your journal, profile and schedule. Everything is worked out on this device.</p>
      </header>

      <section className="card form" aria-labelledby="g-on">
        <h2 className="card__title" id="g-on">Guidance</h2>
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
        <div className="row">
          {paused ? (
            <>
              <span className="note">Paused until {new Date(history.pausedUntil!).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.</span>
              <button type="button" className="btn btn--secondary" onClick={() => void updateCoachHistory(resume)}>
                Resume
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn--ghost" disabled={!prefs.enabled} onClick={() => void updateCoachHistory((h) => pause(h, endOfToday()))}>
                Pause for today
              </button>
              <button type="button" className="btn btn--ghost" disabled={!prefs.enabled} onClick={() => void updateCoachHistory((h) => pause(h, Date.now() + 7 * 86_400_000))}>
                Pause for a week
              </button>
            </>
          )}
        </div>
      </section>

      <section className="card form" aria-labelledby="g-int">
        <h2 className="card__title" id="g-int">Areas of interest</h2>
        <p className="note">
          {prefs.interests === null ? 'Following the wellness goals in your profile. Choose below to set your own.' : 'Your own choice.'}
        </p>
        <div className="chips" role="group" aria-label="Areas of interest">
          {TOPICS.map((t) => (
            <button key={t} type="button" aria-pressed={interests.includes(t)} className={interests.includes(t) ? 'chip chip--on' : 'chip'} disabled={!prefs.enabled} onClick={() => toggleInterest(t)}>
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
        <p className="note">
          Specific nutrients come from your profile ({settings.profile?.nutrientsOfInterest.length ? settings.profile.nutrientsOfInterest.map((k) => NUTRIENTS[k].label).join(', ') : 'none chosen'}).{' '}
          Change them in <Link to="/settings">Personal Profile</Link>. Sodium and total sugars get no food ideas.
        </p>
      </section>

      <section className="card form" aria-labelledby="g-ath">
        <h2 className="card__title" id="g-ath">Athletic guidance</h2>
        <label className="check">
          <input type="checkbox" checked={prefs.athletic && athletic} disabled={!athletic || !prefs.enabled} onChange={(e) => void saveCoachPrefs({ athletic: e.target.checked })} /> Ideas around sessions and competitions
        </label>
        {!athletic && <p className="note">Turn on exercise nutrition context in your Personal Profile to use this.</p>}
      </section>

      <section className="card form" aria-labelledby="g-hist">
        <h2 className="card__title" id="g-hist">Hidden ideas and history</h2>
        <p className="note">
          Hidden topics: {prefs.hiddenTopics.length ? prefs.hiddenTopics.map((t) => TOPIC_LABELS[t]).join(', ') : 'none'}. Ideas set aside with "Not now": {dismissedCount}.
        </p>
        <div className="row">
          <button type="button" className="btn btn--secondary" disabled={!prefs.hiddenTopics.length && !dismissedCount} onClick={() => void restoreDismissed()}>
            Restore hidden and dismissed
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => window.confirm('Clear guidance history (dismissed ideas, pauses and what was shown)? Your journal and preferences stay.') && void clearCoachHistory()}
          >
            Clear guidance history
          </button>
        </div>
        <p className="note">History stays on this device and is not included in backups. Nothing is sent anywhere, and Prosper doesn't draw conclusions about you from what you dismiss.</p>
      </section>
      <p className="note">
        How suggestions are chosen and what supports them: <Link to="/nutrition/insights">Insights</Link> · <Link to="/settings/sources">Science &amp; Data Sources</Link>
      </p>
    </div>
  )
}
