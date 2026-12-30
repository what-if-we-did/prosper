import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { clearProfile, saveProfile } from '../../data/savedRepository'
import { useLoadedSettings } from '../../data/useSettings'
import { loadSettings } from '../../data/settingsRepository'
import { useConfirm } from '../../ui/useConfirm'
import { SettingsSubpage } from './SettingsPage'
import { NUTRIENTS } from '../../domain/nutrients'
import {
  ACTIVITY_KIND_LABELS,
  ACTIVITY_LABELS,
  ATHLETIC_LEVEL_LABELS,
  CM_PER_IN,
  DIETARY_PREFERENCES,
  EMPTY_PROFILE,
  GOAL_LABELS,
  INTEREST_NUTRIENTS,
  KG_PER_LB,
  splitList,
  validateProfile,
  type ActivityKind,
  type ActivityLevel,
  type AthleticLevel,
  type Profile,
  type ProfileErrors,
  type Sex,
  type WellnessGoal,
} from '../../domain/profile'

const num = (t: string) => {
  const n = Number(t.replace(',', '.'))
  return t.trim() && Number.isFinite(n) ? n : undefined
}
const round1 = (n: number) => Math.round(n * 10) / 10
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

/**
 * Settings → Personal profile (own page, overhaul 09). Everything is optional
 * and stays on this device. Prosper doesn't calculate targets from it.
 *
 * BUG-07: the form starts only once stored settings have loaded (never from
 * the empty defaults while loading), keeps its own snapshot so a changed
 * stored timestamp never discards unsaved edits, and saves only the fields
 * the user changed over the latest stored profile.
 */
export function ProfilePage() {
  const settings = useLoadedSettings()
  return (
    <SettingsSubpage title="Personal profile" subtitle="Optional, and only on this device. This profile applies only to the current journal. Switch journals on Today. Prosper does not set calorie or weight targets.">
      {settings ? <ProfileEditor stored={settings.profile} us={settings.measurement === 'us'} /> : <p className="note">Loading your profile…</p>}
    </SettingsSubpage>
  )
}

function ProfileEditor({ stored, us }: { stored: Profile | null; us: boolean }) {
  const navigate = useNavigate()
  const { hash } = useLocation()
  // Snapshot taken once, after loading; replaced only after this form saves or clears.
  const [session, setSession] = useState(() => ({ key: 0, base: stored, us }))
  const [status, setStatus] = useState<string | null>(null)
  const [confirmUi, confirm] = useConfirm()
  useEffect(() => {
    if (hash === '#athletic') document.getElementById('athletic')?.scrollIntoView()
  }, [hash])
  const restart = async (message: string) => {
    const latest = (await loadSettings()).profile
    setSession((x) => ({ key: x.key + 1, base: latest, us: x.us }))
    setStatus(message)
  }
  return (
    <section className="card form" aria-labelledby="profile-title">
      <h2 className="card__title" id="profile-title">
        {session.base ? (session.base.name ? `Profile for ${session.base.name}` : 'Your profile') : 'Set up your profile'}
      </h2>
      {status && (
        <p className="note" role="status">
          {status}
        </p>
      )}
      <ProfileForm key={session.key} initial={session.base ?? EMPTY_PROFILE} base={session.base} us={session.us} onSaved={() => void restart('Profile saved.')} onCancel={() => navigate('/settings')} onEdit={() => setStatus(null)} />
      {session.base && (
        <p className="row">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={async () => {
              if (!(await confirm({ title: 'Clear your profile?', body: <p>Your profile details are removed. Your journal, favorites, saved meals, schedule and other preferences are kept.</p>, action: 'Clear profile', danger: true }))) return
              await clearProfile()
              await restart('Profile cleared.')
            }}
          >
            Clear profile
          </button>
        </p>
      )}
      {confirmUi}
    </section>
  )
}

function ProfileForm({ initial, base, us, onSaved, onCancel, onEdit }: { initial: Profile; base: Profile | null; us: boolean; onSaved: () => void; onCancel: () => void; onEdit: () => void }) {
  const [p, setP] = useState<Profile>(initial)
  const set = (patch: Partial<Profile>) => {
    onEdit()
    setP((x) => ({ ...x, ...patch }))
  }
  const [age, setAge] = useState(initial.ageYears?.toString() ?? '')
  const [feet, setFeet] = useState(initial.heightCm && us ? String(Math.floor(initial.heightCm / CM_PER_IN / 12)) : '')
  const [inches, setInches] = useState(initial.heightCm && us ? String(round1((initial.heightCm / CM_PER_IN) % 12)) : '')
  const [cm, setCm] = useState(initial.heightCm && !us ? String(round1(initial.heightCm)) : '')
  const [start, setStart] = useState(initial.startingWeightKg ? String(round1(us ? initial.startingWeightKg / KG_PER_LB : initial.startingWeightKg)) : '')
  const adult = Number.isInteger(num(age)) && Number(age) >= 18
  const [weight, setWeight] = useState(initial.weightKg ? String(round1(us ? initial.weightKg / KG_PER_LB : initial.weightKg)) : '')
  const [restrictions, setRestrictions] = useState(initial.restrictions.join(', '))
  const [otherPrefs, setOtherPrefs] = useState(initial.dietaryPreferences.filter((d) => !(DIETARY_PREFERENCES as readonly string[]).includes(d)).join(', '))
  const [errors, setErrors] = useState<ProfileErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [sports, setSports] = useState((initial.sports ?? []).join(', '))

  function submit(e: FormEvent) {
    e.preventDefault()
    const ft = num(feet)
    const inch = num(inches)
    const heightCm = us ? (ft === undefined && inch === undefined ? undefined : round1(((ft ?? 0) * 12 + (inch ?? 0)) * CM_PER_IN)) : num(cm)
    const baseline = adult ? num(start) : undefined
    const w = num(weight)
    const next: Profile = {
      ...p,
      name: p.name?.trim() || undefined,
      ageYears: num(age),
      heightCm,
      startingWeightKg: baseline === undefined ? undefined : us ? baseline * KG_PER_LB : baseline,
      weightKg: w === undefined ? undefined : us ? w * KG_PER_LB : w,
      restrictions: splitList(restrictions),
      dietaryPreferences: [...p.dietaryPreferences.filter((d) => (DIETARY_PREFERENCES as readonly string[]).includes(d)), ...splitList(otherPrefs)],
      sports: splitList(sports).slice(0, 12),
    }
    const errs = validateProfile(next)
    setErrors(errs)
    setSaveError(null)
    if (Object.keys(errs).length) {
      // The athletic section makes the form long: bring the first problem into view.
      requestAnimationFrame(() => (e.target as HTMLFormElement).querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    setSaving(true)
    // The form's own starting point limits the save to what was changed here (BUG-07).
    saveProfile(next, base ? { ...initial, sports: initial.sports ?? [] } : null)
      .then(onSaved)
      .catch((err: unknown) => {
        setSaveError(`Your profile wasn't saved (${err instanceof Error ? err.message : 'storage error'}). Your entries are still in the form: try Save again. If it keeps failing, check that the browser isn't in private mode and has storage space.`)
      })
      .finally(() => setSaving(false))
  }
  const errorList = Object.values(errors).filter(Boolean)

  return (
    <form className="form" onSubmit={submit} aria-label="Personal profile">
      <label className="field">
        First name or nickname
        <input value={p.name ?? ''} onChange={(e) => set({ name: e.target.value })} maxLength={40} autoComplete="nickname" aria-invalid={!!errors.name} />
      </label>
      <div className="form__grid">
        <label className="field">
          Age (years)
          <input inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} aria-invalid={!!errors.ageYears} />
        </label>
        <label className="field">
          Sex for nutrition reference values
          <select value={p.sex} onChange={(e) => set({ sex: e.target.value as Sex })}>
            <option value="unspecified">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
      </div>
      {errors.ageYears && <p className="note model__error" role="alert">{errors.ageYears}</p>}
      <div className="form__grid">
        {us ? (
          <div className="field">
            Height (optional)
            <span className="row" style={{ flexWrap: 'nowrap' }}>
              <input inputMode="numeric" value={feet} onChange={(e) => setFeet(e.target.value)} aria-label="Height, feet" placeholder="ft" aria-invalid={!!errors.heightCm} />
              <input inputMode="decimal" value={inches} onChange={(e) => setInches(e.target.value)} aria-label="Height, inches" placeholder="in" />
            </span>
          </div>
        ) : (
          <label className="field">
            Height, cm (optional)
            <input inputMode="decimal" value={cm} onChange={(e) => setCm(e.target.value)} aria-invalid={!!errors.heightCm} />
          </label>
        )}
        <label className="field">
          Weight, {us ? 'lb' : 'kg'} (optional)
          <input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} aria-invalid={!!errors.weightKg} />
        </label>
      </div>
      {adult && (
        <label className="field">
          Starting weight, {us ? 'lb' : 'kg'} (optional)
          <input inputMode="decimal" value={start} onChange={e => setStart(e.target.value)} aria-invalid={!!errors.startingWeightKg} />
          <span className="note">Update your current weight above to see the change in Nutrition.</span>
          {errors.startingWeightKg && <span role="alert">{errors.startingWeightKg}</span>}
        </label>
      )}
      {(errors.heightCm || errors.weightKg) && <p className="note model__error" role="alert">{errors.heightCm ?? errors.weightKg}</p>}
      <label className="field">
        General activity
        <select
          value={p.activity ?? ''}
          onChange={(e) => {
            const activity = (e.target.value || undefined) as ActivityLevel | undefined
            set({ activity, ...(activity === 'athlete' ? { athleteMode: true } : {}) })
          }}
        >
          <option value="">Not specified</option>
          {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((a) => (
            <option key={a} value={a}>{ACTIVITY_LABELS[a]}</option>
          ))}
        </select>
      </label>
      <h3 className="card__title" id="athletic">Exercise and athletic fueling</h3>
      <p className="note" style={{ marginTop: 0 }}>Two separate switches. Turning athlete mode off keeps exercise context, your sports and everything else.</p>
      <label className="check">
        <input type="checkbox" checked={p.athleteMode} onChange={(e) => set({ athleteMode: e.target.checked, ...(!e.target.checked && p.athleteMode ? { exerciseContext: true } : {}) })} />
        Competitive athlete mode — show optional training context when logging
      </label>
      <label className="check">
        <input type="checkbox" checked={Boolean(p.exerciseContext || p.athleteMode)} disabled={p.athleteMode} onChange={(e) => set({ exerciseContext: e.target.checked || undefined })} />
        Exercise nutrition context — show Fueling (schedule, timeline, guidance around activity){p.athleteMode ? ' (on with athlete mode)' : ''}
      </label>
      {(p.exerciseContext || p.athleteMode) && (
        <fieldset className="field" id="athletic-details">
          <legend>Your activity (optional)</legend>
          <label className="field">
            How you'd describe it
            <select value={p.athleticLevel ?? ''} onChange={(e) => set({ athleticLevel: (e.target.value || undefined) as AthleticLevel | undefined })}>
              <option value="">Not specified</option>
              {(Object.keys(ATHLETIC_LEVEL_LABELS) as AthleticLevel[]).map((a) => (
                <option key={a} value={a}>{ATHLETIC_LEVEL_LABELS[a]}</option>
              ))}
            </select>
          </label>
          <div className="checks">
            {(Object.keys(ACTIVITY_KIND_LABELS) as ActivityKind[]).map((k) => (
              <label key={k} className="check">
                <input type="checkbox" checked={(p.activityKinds ?? []).includes(k)} onChange={() => set({ activityKinds: toggle(p.activityKinds ?? [], k) })} />
                {ACTIVITY_KIND_LABELS[k]}
              </label>
            ))}
          </div>
          <label className="field">
            Sports and activities
            <input value={sports} onChange={(e) => setSports(e.target.value)} placeholder="e.g. Wrestling, Track, Lifting" />
          </label>
          <p className="note">Guidance in Fueling depends on your age group. Under 19 it stays food-based; weight is used only for adult ranges and never needs updating.</p>
        </fieldset>
      )}
      <fieldset className="field">
        <legend>Wellness goals</legend>
        <div className="checks">
          {(Object.keys(GOAL_LABELS) as WellnessGoal[]).map((g) => (
            <label key={g} className="check">
              <input type="checkbox" checked={p.goals.includes(g)} onChange={() => set({ goals: toggle(p.goals, g) })} />
              {GOAL_LABELS[g]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>Dietary preferences</legend>
        <div className="checks">
          {DIETARY_PREFERENCES.map((d) => (
            <label key={d} className="check">
              <input type="checkbox" checked={p.dietaryPreferences.includes(d)} onChange={() => set({ dietaryPreferences: toggle(p.dietaryPreferences, d) })} />
              {d}
            </label>
          ))}
        </div>
        <input value={otherPrefs} onChange={(e) => setOtherPrefs(e.target.value)} placeholder="Other, separated by commas" aria-label="Other dietary preferences" />
      </fieldset>
      <label className="field">
        Restrictions and allergies
        <input value={restrictions} onChange={(e) => setRestrictions(e.target.value)} placeholder="e.g. peanuts, shellfish" />
      </label>
      <fieldset className="field">
        <legend>Nutrients of particular interest</legend>
        <div className="checks">
          {INTEREST_NUTRIENTS.map((k) => (
            <label key={k} className="check">
              <input type="checkbox" checked={p.nutrientsOfInterest.includes(k)} onChange={() => set({ nutrientsOfInterest: toggle(p.nutrientsOfInterest, k) })} />
              {NUTRIENTS[k].label}
            </label>
          ))}
        </div>
      </fieldset>
      {errorList.length > 0 && (
        <p className="note model__error" role="alert">
          Not saved yet: {errorList.join(' ')}
        </p>
      )}
      {saveError && (
        <p className="note model__error" role="alert">
          {saveError}
        </p>
      )}
      <div className="row">
        <button type="submit" className="btn" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}
