/**
 * Coach preferences and history (1H). Preferences travel in backups (a
 * validated `coach` setting); history — dismissals, pauses and what was
 * shown — stays on this device and can be cleared on its own. Neither is
 * analytics: nothing leaves the device and nothing is inferred from it.
 */
import type { Profile, WellnessGoal } from '../profile'
import { athleticEnabled } from '../athletic/guidance'
import { TOPICS, type CoachTopic } from './rules'

export type Frequency = 'fewer' | 'standard' | 'more'
export const FREQUENCY_LABELS: Record<Frequency, string> = { fewer: 'Fewer (1 on Today)', standard: 'Standard (2)', more: 'More (3)' }

export interface CoachPrefs {
  enabled: boolean
  showOnToday: boolean
  /** null: follow the wellness goals in the profile. */
  interests: CoachTopic[] | null
  /** Athletic ideas (also needs exercise context in the profile). */
  athletic: boolean
  frequency: Frequency
  hiddenTopics: CoachTopic[]
}

export const DEFAULT_COACH_PREFS: CoachPrefs = { enabled: true, showOnToday: true, interests: null, athletic: true, frequency: 'standard', hiddenTopics: [] }

export interface CoachHistory {
  /** Suggestion id → ISO time until which it stays dismissed. */
  dismissed: Record<string, string>
  /** Suggestion id → local date it was last shown on Today. */
  shown: Record<string, string>
  /** All guidance paused until this ISO time. */
  pausedUntil?: string
}

export const EMPTY_HISTORY: CoachHistory = { dismissed: {}, shown: {} }

const isTopic = (v: unknown): v is CoachTopic => typeof v === 'string' && (TOPICS as string[]).includes(v)
const topics = (v: unknown): CoachTopic[] => (Array.isArray(v) ? [...new Set(v.filter(isTopic))] : [])
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Validate stored or restored preferences; null when it isn't a preferences object. */
export function parseCoachPrefs(v: unknown): CoachPrefs | null {
  if (!isObj(v)) return null
  return {
    enabled: v.enabled !== false,
    showOnToday: v.showOnToday !== false,
    interests: v.interests === null || v.interests === undefined ? null : topics(v.interests),
    athletic: v.athletic !== false,
    frequency: v.frequency === 'fewer' || v.frequency === 'more' ? v.frequency : 'standard',
    hiddenTopics: topics(v.hiddenTopics),
  }
}

export function parseCoachHistory(v: unknown): CoachHistory {
  if (!isObj(v)) return { dismissed: {}, shown: {} }
  const strMap = (m: unknown) => (isObj(m) ? Object.fromEntries(Object.entries(m).filter(([, x]) => typeof x === 'string')) as Record<string, string> : {})
  return { dismissed: strMap(v.dismissed), shown: strMap(v.shown), ...(typeof v.pausedUntil === 'string' ? { pausedUntil: v.pausedUntil } : {}) }
}

/** Reuses the profile's wellness goals (1E) so nothing is asked twice. */
const GOAL_TOPICS: Record<WellnessGoal, CoachTopic[]> = {
  wellness: ['balanced'],
  balanced: ['balanced', 'variety'],
  energy: ['energy'],
  habits: ['balanced', 'timing'],
  hydration: ['hydration'],
  strength: ['recovery'],
  performance: ['athletic', 'recovery'],
  awareness: ['nutrients'],
}

/** Areas of interest in effect: the chosen ones, or those that follow from the profile. */
export function effectiveInterests(prefs: CoachPrefs | null | undefined, profile: Profile | null | undefined): CoachTopic[] {
  if (prefs?.interests) return prefs.interests
  const out = new Set<CoachTopic>()
  for (const g of profile?.goals ?? []) for (const t of GOAL_TOPICS[g] ?? []) out.add(t)
  if (!out.size) out.add('balanced')
  if (profile?.nutrientsOfInterest.length) out.add('nutrients')
  if (athleticEnabled(profile)) {
    out.add('athletic')
    out.add('recovery')
  }
  return TOPICS.filter((t) => out.has(t))
}

/** Whether athletic coaching is on: needs exercise context (1G) and the coach's own switch. */
export const athleticCoaching = (prefs: CoachPrefs | null | undefined, profile: Profile | null | undefined) => athleticEnabled(profile) && (prefs ?? DEFAULT_COACH_PREFS).athletic

export const isPaused = (h: CoachHistory, now: number) => Boolean(h.pausedUntil && Date.parse(h.pausedUntil) > now)

export function dismiss(h: CoachHistory, id: string, days: number, now: number): CoachHistory {
  return { ...h, dismissed: { ...h.dismissed, [id]: new Date(now + days * 86_400_000).toISOString() } }
}

export const isDismissed = (h: CoachHistory, id: string, now: number) => Boolean(h.dismissed[id] && Date.parse(h.dismissed[id]) > now)

export function pause(h: CoachHistory, until: number): CoachHistory {
  return { ...h, pausedUntil: new Date(until).toISOString() }
}

export function resume(h: CoachHistory): CoachHistory {
  const { pausedUntil: _p, ...rest } = h
  return rest
}

/** Record the suggestions shown on Today (once per day each). Returns the same object when nothing changed. */
export function markShown(h: CoachHistory, ids: readonly string[], today: string): CoachHistory {
  if (ids.every((id) => h.shown[id] === today)) return h
  return { ...h, shown: { ...h.shown, ...Object.fromEntries(ids.map((id) => [id, today])) } }
}

/** Drop expired dismissals and old "shown" dates so history stays small. */
export function pruneHistory(h: CoachHistory, now: number, today: string): CoachHistory {
  const cutoff = new Date(now - 30 * 86_400_000).toISOString().slice(0, 10)
  return {
    ...h,
    dismissed: Object.fromEntries(Object.entries(h.dismissed).filter(([, until]) => Date.parse(until) > now)),
    shown: Object.fromEntries(Object.entries(h.shown).filter(([, d]) => d >= cutoff && d <= today)),
  }
}
