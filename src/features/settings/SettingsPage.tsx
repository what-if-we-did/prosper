import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { applyUpdate, checkForUpdate, subscribeUpdates, type UpdateState } from '../../app/appUpdate'
import { saveSetting } from '../../data/settingsRepository'
import { useLoadedSettings } from '../../data/useSettings'
import { isPaused } from '../../domain/coach/preferences'
import { ACTIVITY_LABELS } from '../../domain/profile'
import { formatDay, toLocalDate } from '../../lib/dates'
import { themeById } from '../../styles/themes'
import { ArtBanner } from '../../ui/art'
import { ActivityIcon, BookIcon, CameraIcon, ChevronIcon, LeafIcon, PillIcon, ProfileIcon, UtensilsIcon } from '../../ui/icons'
import { AppearanceSettings, HydrationSettings } from './AppearanceSettings'

/**
 * Settings landing (overhaul 09): profile header, appearance, logging,
 * guidance and activity status, then rows to the detail pages. No app
 * version, build or creator callouts (personal/home use).
 */
export function SettingsPage() {
  const settings = useLoadedSettings()
  const [now] = useState(() => Date.now())
  if (!settings) return null
  const visual = settings.view !== 'data'
  const p = settings.profile
  const coachOn = settings.coach?.enabled !== false
  const paused = coachOn && settings.coachHistory && isPaused(settings.coachHistory, now)
  const exercise = Boolean(p && (p.exerciseContext || p.athleteMode))

  const profileSummary = p ? [p.name, p.ageYears !== undefined ? `${p.ageYears} years` : null, p.activity ? ACTIVITY_LABELS[p.activity] : null].filter(Boolean).join(' · ') || 'Saved' : 'Nothing entered yet'
  const editProfile = (
    <Link className="btn" to="/settings/profile">
      {p ? 'Edit profile' : 'Set up profile'}
    </Link>
  )

  return (
    <div className={visual ? 'page settings' : 'page settings settings--data'}>
      <header>
        <h1 className="page__title">Settings</h1>
      </header>

      {visual ? (
        <ArtBanner art={themeById(settings.theme).style.art} title="Personal profile" titleId="set-profile" action={editProfile}>
          <p>{profileSummary}</p>
          <p className="note">Optional, and only on this device. Prosper doesn’t set calorie or weight targets.</p>
        </ArtBanner>
      ) : (
        <section className="card" aria-labelledby="set-profile">
          <div className="card__head">
            <h2 className="card__title card__title--icon" id="set-profile">
              <ProfileIcon /> Personal profile
            </h2>
            {editProfile}
          </div>
          <ul className="capabilities">
            <li>
              <span>Profile</span>
              <strong>{profileSummary}</strong>
            </li>
            <li>
              <span>Exercise nutrition context</span>
              <strong>{exercise ? 'On' : 'Off'}</strong>
            </li>
            <li>
              <span>Competitive athlete mode</span>
              <strong>{p?.athleteMode ? 'On' : 'Off'}</strong>
            </li>
          </ul>
        </section>
      )}

      <AppearanceSettings />

      <details className="card disclose">
        <summary>Food logging</summary>
        <div className="form">
        <Choice
          label="Default entry method"
          value={settings.loggingMode}
          options={[
            ['single', 'Single item'],
            ['multiple', 'Multiple items'],
          ]}
          onPick={(v) => saveSetting('loggingMode', v)}
        />
        <p className="note" style={{ marginTop: 0 }}>
          {settings.loggingMode === 'single' ? 'Each scanned food or drink is saved on its own.' : 'Scan several foods and drinks, or a whole plate, then review and save them together as one meal.'} You can also switch on the Scan page.
        </p>
        <Choice
          label="Measurements"
          value={settings.measurement}
          options={[
            ['us', 'US (lb, oz, fl oz)'],
            ['metric', 'Metric (g, mL)'],
          ]}
          onPick={(v) => saveSetting('measurement', v)}
        />
        <p className="note" style={{ marginTop: 0 }}>
          Display and entry only. Nutrients stay in kcal, g, mg and µg, and changing this never changes what you’ve logged.
        </p>
        <HydrationSettings />
        <label className="check">
          <input type="checkbox" checked={settings.showActivityContext} onChange={(e) => saveSetting('showActivityContext', e.target.checked)} />
          Show optional training context when logging
        </label>
        <p className="note" style={{ marginTop: 0 }}>
          Your own choice. Turning competitive athlete mode on or off in your profile sets it once; other profile edits never change it.
        </p>
        </div>
      </details>

      <section className="card" aria-labelledby="guide-title">
        <h2 className="card__title card__title--icon" id="guide-title">
          <LeafIcon /> Guidance and activity
        </h2>
        <ul className="setlist">
          <SetRow to="/settings/guidance" icon={<LeafIcon />} title="Nutrition guidance" detail={!coachOn ? 'Off' : paused ? 'Paused' : 'On · quiet, optional ideas from your own records'} />
          <SetRow
            to="/settings/profile#athletic"
            icon={<ActivityIcon />}
            title="Exercise and athletic fueling"
            detail={!p ? 'Set up in your profile' : `${exercise ? 'Exercise context on' : 'Exercise context off'} · athlete mode ${p.athleteMode ? 'on' : 'off'}`}
          />
          <SetRow to="/activity" icon={<ActivityIcon />} title="Activity" detail="Sessions, plans and fueling" />
          <SetRow to="/activity/competition" icon={<ActivityIcon />} title="Competitions" detail="Events, estimated times and plans" />
        </ul>
      </section>

      <section className="card" aria-labelledby="more-title">
        <h2 className="card__title visually-hidden" id="more-title">
          More settings
        </h2>
        <ul className="setlist">
          <SetRow to="/settings/recognition" icon={<CameraIcon />} title="Recognition models" detail="Food recognition on this device: download, repair or remove" />
          <SetRow to="/settings/supplements" icon={<PillIcon />} title="Supplements" detail="Saved supplements for quick logging" />
          <SetRow to="/settings/data" icon={<UtensilsIcon />} title="Data & Privacy" detail={`Backup and restore · last backup ${settings.lastBackupAt ? formatDay(toLocalDate(settings.lastBackupAt)) : 'never'}`} />
          <SetRow to="/settings/sources" icon={<BookIcon />} title="Science & Data Sources" detail="Where nutrition values and guidance come from" />
        </ul>
      </section>

      <AppUpdates />
    </div>
  )
}

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="setchoice">
      <span className="setchoice__label" id={`choice-${label.replace(/\W+/g, '-')}`}>
        {label}
      </span>
      <div className="segmented" role="radiogroup" aria-labelledby={`choice-${label.replace(/\W+/g, '-')}`}>
        {options.map(([v, text]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className="segmented__opt" onClick={() => onPick(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

function SetRow({ to, icon, title, detail }: { to: string; icon: ReactNode; title: string; detail: string }) {
  return (
    <li>
      <Link className="setrow" to={to}>
        <span className="setrow__icon" aria-hidden="true">
          {icon}
        </span>
        <span className="setrow__text">
          <strong>{title}</strong>
          <span className="muted">{detail}</span>
        </span>
        <span className="setrow__chev" aria-hidden="true">
          <ChevronIcon />
        </span>
      </Link>
    </li>
  )
}

/** A settings detail page: back link, title and the shared page frame. */
export function SettingsSubpage({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="page settings">
      <header>
        <p className="note">
          <Link to="/settings">‹ Settings</Link>
        </p>
        <h1 className="page__title">{title}</h1>
        {subtitle && <p className="page__subtitle">{subtitle}</p>}
      </header>
      {children}
    </div>
  )
}

const UPDATE_TEXT: Record<UpdateState, string> = {
  unsupported: 'Updates are managed by the browser.',
  idle: 'Prosper checks for updates on its own. Your journal, settings and models are kept through updates.',
  checking: 'Checking for updates…',
  current: 'You have the latest version.',
  available: 'An update is ready. Updating restarts Prosper; your journal, settings and models are kept.',
  error: 'Couldn’t check for updates. Try again when online.',
}

/** Manual update check (the app also checks on its own). No version or build is shown. */
function AppUpdates() {
  const [state, setState] = useState<UpdateState>('idle')
  useEffect(() => subscribeUpdates(setState), [])
  return (
    <section className="card" aria-labelledby="upd-title">
      <h2 className="card__title" id="upd-title">
        App updates
      </h2>
      <p className="note" role="status">
        {UPDATE_TEXT[state]}
      </p>
      {state !== 'unsupported' && (
        <div className="row">
          {state === 'available' ? (
            <button type="button" className="btn btn--secondary" onClick={() => void applyUpdate()}>
              Update now
            </button>
          ) : (
            <button type="button" className="btn btn--ghost" disabled={state === 'checking'} onClick={() => void checkForUpdate()}>
              Check for updates
            </button>
          )}
        </div>
      )}
    </section>
  )
}
