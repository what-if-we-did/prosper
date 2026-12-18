/**
 * Release readiness (overhaul 10): cross-feature integration. Representative
 * data from every feature survives backup → replace on a fresh device, merge
 * is idempotent, and nothing planned or duplicated inflates recorded totals.
 */
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { occurrenceKey } from '../domain/athletic/schedule'
import { buildManualEntry, buildWaterEntry } from '../domain/manualEntry'
import { newMeal } from '../domain/meal'
import { analyzeDay } from '../domain/nutritionAnalysis'
import { EMPTY_PROFILE } from '../domain/profile'
import { itemFromEntry, relogDraft } from '../domain/saved'
import { logPlannedEntry, logPlannedMeal, saveCompetition, savePlan, savePlanned, setLink, updateOccurrence } from './athleticRepository'
import { createBackup, parseBackup, restoreBackup } from './backup'
import { saveCoachPrefs } from './coachRepository'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntry, listEntriesForDate } from './journalRepository'
import { saveMeal } from './mealRepository'
import { saveProfile, saveTemplate, toggleFavorite } from './savedRepository'
import { saveSetting } from './settingsRepository'

let n = 0
beforeEach(() => setDatabase(new ProsperDatabase(`prosper-int-${n++}`)))

const DAY = '2026-12-19'
const at = (h: number, m = 0) => new Date(2026, 11, 19, h, m).toISOString()
const bagel = (h: number) => buildManualEntry({ name: 'Bagel', kind: 'food', quantity: 1, unit: 'piece', consumedAt: at(h), nutrients: { carbohydrate: '48', protein: '10' }, fromLabel: false })
const TABLES = ['journalEntries', 'products', 'favorites', 'mealTemplates', 'activityPlans', 'activityOverrides', 'competitions', 'plannedFueling', 'entryLinks'] as const

async function seedEverything() {
  await saveSetting('theme', 'alpine')
  await saveSetting('view', 'data')
  await saveSetting('measurement', 'metric')
  await saveSetting('loggingMode', 'multiple')
  await saveProfile({ ...EMPTY_PROFILE, name: 'Riley', ageYears: 16, athleteMode: false, exerciseContext: true, sports: ['Wrestling'], restrictions: ['peanuts'], nutrientsOfInterest: ['iron'] })
  await saveSetting('showActivityContext', true)
  await saveCoachPrefs({ frequency: 'fewer', athletic: false })
  const e = await addEntry(bagel(7))
  await addEntry({ ...buildWaterEntry(500), consumedAt: at(8) })
  await toggleFavorite(e)
  await saveTemplate({ name: 'Breakfast', occasion: 'breakfast', items: [itemFromEntry(e)] })
  await saveMeal({ ...newMeal('lunch', at(12), 'lunch'), items: [{ key: 'l1', draft: relogDraft(e), addedAt: at(12) }, { key: 'l2', draft: relogDraft(e), addedAt: at(12) }] })
  // Two overlapping sessions and a competition with a planned item (anchored) and a logged plan.
  const practice = await savePlan({ sport: 'Wrestling', type: 'practice', date: DAY, time: '15:00', durationMin: 120, recurrence: { weekdays: [6] } })
  await savePlan({ sport: 'Running', type: 'practice', date: DAY, time: '16:00', durationMin: 60 })
  await updateOccurrence(practice.id, '2026-12-26', { status: 'cancelled' })
  const c = await saveCompetition({ name: 'County', sport: 'Wrestling', startDate: DAY, endDate: '2026-12-20', notes: 'Bring bottles' })
  const ev = await savePlan({ sport: 'Wrestling', type: 'competition', date: DAY, time: '09:00', durationMin: 10, timeUncertain: true, competitionId: c.id })
  await savePlanned({ label: 'PB&J', kind: 'snack', date: DAY, anchor: { occurrenceKey: occurrenceKey(ev.id, DAY), relation: 'after', minutes: 20 }, competitionId: c.id })
  const snack = await savePlanned({ label: 'Bagel', kind: 'snack', date: DAY, time: '15:45', source: { kind: 'entry', id: e.id } })
  await logPlannedEntry(snack.id, bagel(16))
  const dinner = await savePlanned({ label: 'Pasta', kind: 'meal', date: DAY })
  await logPlannedMeal(dinner.id, { ...newMeal('ignored', at(19), 'dinner'), items: [{ key: 'd1', draft: relogDraft(e), addedAt: at(19) }] })
  await setLink(e.id, occurrenceKey(practice.id, DAY))
}

async function snapshot() {
  const db = getDatabase()
  const out: Record<string, unknown> = {}
  for (const t of TABLES) out[t] = (await db[t].toArray()).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
  const settings = Object.fromEntries((await db.settings.toArray()).map((r) => [r.key, r.value]))
  delete settings.lastBackupAt
  delete settings.coachHistory
  out.settings = settings
  return out
}

describe('release integration', () => {
  it('backup → replace on a fresh device restores every feature exactly; merge adds nothing twice', async () => {
    await seedEverything()
    const before = await snapshot()
    const text = await (await createBackup()).text()
    setDatabase(new ProsperDatabase(`prosper-int-fresh-${n++}`))
    const parsed = parseBackup(text)
    if (!parsed.ok) throw new Error(parsed.error)
    await restoreBackup(parsed.data, 'replace')
    expect(await snapshot()).toEqual(before)
    await restoreBackup(parsed.data, 'merge')
    const after = await snapshot()
    for (const t of TABLES) expect((after[t] as unknown[]).length).toBe((before[t] as unknown[]).length)
  })

  it('a failed replace leaves every feature’s data in place', async () => {
    await seedEverything()
    const before = await snapshot()
    const parsed = parseBackup(await (await createBackup()).text())
    if (!parsed.ok) throw new Error(parsed.error)
    // A duplicate primary key in the batch fails inside the restore transaction, after other tables were cleared.
    const e = parsed.data.journalEntries[0]
    await expect(restoreBackup({ ...parsed.data, journalEntries: [...parsed.data.journalEntries, { ...e }] }, 'replace')).rejects.toThrow()
    expect(await snapshot()).toEqual(before)
  })

  it('recorded totals count each entry once: plans and overlapping sessions never add to them', async () => {
    await seedEverything()
    const entries = await listEntriesForDate(DAY)
    // Bagel at 7, two lunch items, planned bagel logged at 16, planned dinner item: 5 bagels × 48 g carbohydrate.
    const day = analyzeDay(DAY, entries)
    expect(day.tallies.carbohydrate.amount).toBe(5 * 48)
    expect(day.tallies.fluids.amount).toBeGreaterThanOrEqual(500)
    // The unlogged PB&J plan contributes nothing; no entry appears twice.
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length)
    expect(entries.some((e) => e.food.name === 'PB&J')).toBe(false)
  })
})
