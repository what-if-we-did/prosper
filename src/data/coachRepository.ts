/**
 * Nutrition guidance (1H) persistence. Preferences are the `coach` setting
 * (included in backups); history — dismissals, pauses, what was shown — is
 * the device-only `coachHistory` setting. Clearing history never touches the
 * journal, favorites or preferences.
 */
import { DEFAULT_COACH_PREFS, EMPTY_HISTORY, markShown, parseCoachHistory, parseCoachPrefs, pruneHistory, type CoachHistory, type CoachPrefs } from '../domain/coach/preferences'
import type { CoachTopic } from '../domain/coach/rules'
import { getDatabase } from './db'
import { saveSetting } from './settingsRepository'

export async function loadCoachPrefs(): Promise<CoachPrefs> {
  const row = await getDatabase().settings.get('coach')
  return parseCoachPrefs(row?.value) ?? DEFAULT_COACH_PREFS
}

export async function loadCoachHistory(): Promise<CoachHistory> {
  const row = await getDatabase().settings.get('coachHistory')
  return row ? parseCoachHistory(row.value) : EMPTY_HISTORY
}

export async function saveCoachPrefs(patch: Partial<CoachPrefs>): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', db.settings, async () => {
    const next = parseCoachPrefs({ ...(await loadCoachPrefs()), ...patch })!
    await saveSetting('coach', next)
  })
}

/** Read-modify-write of the history in one transaction. */
export async function updateCoachHistory(fn: (h: CoachHistory) => CoachHistory): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', db.settings, async () => {
    const prev = await loadCoachHistory()
    const next = fn(prev)
    if (next !== prev) await saveSetting('coachHistory', next)
  })
}

export const recordShown = (ids: string[], today: string, now = Date.now()) => updateCoachHistory((h) => {
  const next = markShown(h, ids, today)
  return next === h ? h : pruneHistory(next, now, today)
})

export async function hideTopic(topic: CoachTopic): Promise<void> {
  const prefs = await loadCoachPrefs()
  if (!prefs.hiddenTopics.includes(topic)) await saveCoachPrefs({ hiddenTopics: [...prefs.hiddenTopics, topic] })
}

/** Show one hidden topic again. */
export async function unhideTopic(topic: CoachTopic): Promise<void> {
  const prefs = await loadCoachPrefs()
  if (prefs.hiddenTopics.includes(topic)) await saveCoachPrefs({ hiddenTopics: prefs.hiddenTopics.filter((t) => t !== topic) })
}

/** Restore hidden topics and dismissed suggestions. */
export async function restoreDismissed(): Promise<void> {
  await saveCoachPrefs({ hiddenTopics: [] })
  await updateCoachHistory((h) => ({ ...h, dismissed: {} }))
}

/** Forget all guidance history (dismissals, pauses, what was shown). Journal and preferences stay. */
export const clearCoachHistory = () => getDatabase().settings.delete('coachHistory')
