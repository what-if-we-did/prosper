import { Link } from 'react-router'
import { useConfirm } from '../../ui/useConfirm'
import { clearCoachHistory } from '../../data/coachRepository'
import { useSettings } from '../../data/useSettings'
import { NUTRIENTS } from '../../domain/nutrients'
import { AthleticToggle, GuidanceToggles, InterestChips, SetAside } from './CoachControls'

/** Settings → Nutrition Guidance. */
export function CoachSettings() {
  const settings = useSettings()
  const [confirmUi, confirm] = useConfirm()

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
        <GuidanceToggles />
      </section>

      <section className="card form" aria-labelledby="g-int">
        <h2 className="card__title" id="g-int">Areas of interest</h2>
        <InterestChips />
        <p className="note">
          Specific nutrients come from your profile ({settings.profile?.nutrientsOfInterest.length ? settings.profile.nutrientsOfInterest.map((k) => NUTRIENTS[k].label).join(', ') : 'none chosen'}).{' '}
          Change them in <Link to="/settings">Personal Profile</Link> or <Link to="/nutrition/insights/goals">Insights → Goals</Link>. Sodium and total sugars get no food ideas.
        </p>
      </section>

      <section className="card form" aria-labelledby="g-ath">
        <h2 className="card__title" id="g-ath">Athletic guidance</h2>
        <AthleticToggle />
      </section>

      <section className="card form" aria-labelledby="g-hist">
        <h2 className="card__title" id="g-hist">Hidden ideas and history</h2>
        <SetAside />
        <div className="row">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={async () => {
              if (await confirm({ title: 'Clear guidance history?', body: <p>Dismissed ideas, pauses and what was shown are forgotten. Your journal and preferences stay.</p>, action: 'Clear history' })) await clearCoachHistory()
            }}
          >
            Clear guidance history
          </button>
        </div>
        <p className="note">History stays on this device and is not included in backups. Nothing is sent anywhere, and Prosper doesn't draw conclusions about you from what you dismiss.</p>
      </section>
      <p className="note">
        How suggestions are chosen and what supports them: <Link to="/nutrition/insights">Insights</Link> · <Link to="/settings/sources">Science &amp; Data Sources</Link>
      </p>
      {confirmUi}
    </div>
  )
}
