/**
 * 1G athletic schedule persistence. Everything here is separate from the
 * journal: deleting or editing sessions never changes or deletes journal
 * entries (only the optional manual associations that point at them).
 */
import { getDatabase } from './db'
import { newId } from '../lib/id'
import { addDays, occurrenceKey, type ActivityPlan, type Competition, type OccurrenceOverride } from '../domain/athletic/schedule'
import type { EntryLink, PlannedItem } from '../domain/athletic/timeline'
import { JOURNAL_SCHEMA_VERSION, type JournalEntry, type NewJournalEntry } from '../domain/journal'
import type { MealDraft } from '../domain/meal'
import { toLocalDate } from '../lib/dates'
import { writeMealRows } from './mealRepository'
import { rememberPortions } from './savedRepository'

const now = () => new Date().toISOString()

export const listPlans = () => getDatabase().activityPlans.toArray()
export const listOverrides = () => getDatabase().activityOverrides.toArray()
export const listCompetitions = async () => (await getDatabase().competitions.toArray()).sort((a, b) => b.startDate.localeCompare(a.startDate))
export const getCompetition = (id: string) => getDatabase().competitions.get(id)
export const listLinks = () => getDatabase().entryLinks.toArray()
export const listPlanned = () => getDatabase().plannedFueling.toArray()

export async function savePlan(input: Omit<ActivityPlan, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<ActivityPlan> {
  const db = getDatabase()
  const existing = input.id ? await db.activityPlans.get(input.id) : undefined
  const plan: ActivityPlan = { ...input, id: input.id ?? newId(), createdAt: existing?.createdAt ?? now(), updatedAt: now() } as ActivityPlan
  await db.activityPlans.put(plan)
  return plan
}

/** Remove a plan with its overrides and associations. Journal entries are kept. */
export async function deletePlan(id: string): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', [db.activityPlans, db.activityOverrides, db.entryLinks, db.plannedFueling], () => removePlans([id]))
}

/**
 * Remove plans with their overrides, manual associations and stale plan anchors.
 * Must run inside a transaction over activityPlans, activityOverrides,
 * entryLinks and plannedFueling. Journal entries are never touched.
 */
async function removePlans(ids: string[]): Promise<void> {
  if (!ids.length) return
  const db = getDatabase()
  const owned = (key: string | null | undefined) => Boolean(key && ids.some((id) => key.startsWith(`${id}|`)))
  // Plans anchored to these sessions keep their food and date; only the obsolete anchor goes.
  const anchored = (await db.plannedFueling.toArray()).filter((p) => owned(p.anchor?.occurrenceKey))
  await db.plannedFueling.bulkPut(anchored.map(({ anchor: _a, ...p }) => ({ ...p, updatedAt: now() })))
  const keys = await db.activityOverrides.where('planId').anyOf(ids).primaryKeys()
  await db.activityOverrides.bulkDelete(keys)
  const links = (await db.entryLinks.toArray()).filter((l) => owned(l.occurrenceKey))
  await db.entryLinks.bulkDelete(links.map((l) => l.entryId))
  await db.activityPlans.bulkDelete(ids)
}

/** Change one occurrence (done, cancelled, moved, actual duration…). */
export async function updateOccurrence(planId: string, date: string, patch: Partial<Omit<OccurrenceOverride, 'key' | 'planId' | 'date' | 'updatedAt'>>): Promise<void> {
  const db = getDatabase()
  const key = occurrenceKey(planId, date)
  const cur = await db.activityOverrides.get(key)
  const next: OccurrenceOverride = { ...(cur ?? { key, planId, date }), ...patch, updatedAt: now() } as OccurrenceOverride
  // Drop fields explicitly cleared with undefined.
  for (const [k, v] of Object.entries(patch)) if (v === undefined) delete (next as unknown as Record<string, unknown>)[k]
  await db.activityOverrides.put(next)
}

/** Undo all changes to one occurrence. */
export const resetOccurrence = (planId: string, date: string) => getDatabase().activityOverrides.delete(occurrenceKey(planId, date))

/**
 * Change a weekly plan from `fromDate` on: the original rule ends the day
 * before and a new plan continues with the changes. Occurrence changes and
 * associations from that date move to the new plan, so history stays put.
 */
export async function changeFrom(plan: ActivityPlan, fromDate: string, changes: Partial<ActivityPlan>): Promise<ActivityPlan> {
  const db = getDatabase()
  if (!plan.recurrence || fromDate <= plan.date) return savePlan({ ...plan, ...changes, id: plan.id })
  const next: ActivityPlan = { ...plan, ...changes, id: newId(), date: changes.date ?? fromDate, createdAt: now(), updatedAt: now() }
  await db.transaction('rw', [db.activityPlans, db.activityOverrides, db.entryLinks, db.plannedFueling], async () => {
    await db.activityPlans.put({ ...plan, recurrence: { ...plan.recurrence!, until: addDays(fromDate, -1) }, updatedAt: now() })
    await db.activityPlans.put(next)
    const moved = (await db.activityOverrides.where('planId').equals(plan.id).toArray()).filter((o) => o.date >= fromDate)
    await db.activityOverrides.bulkDelete(moved.map((o) => o.key))
    await db.activityOverrides.bulkPut(moved.map((o) => ({ ...o, planId: next.id, key: occurrenceKey(next.id, o.date) })))
    const links = (await db.entryLinks.toArray()).filter((l) => l.occurrenceKey?.startsWith(`${plan.id}|`) && l.occurrenceKey.slice(plan.id.length + 1) >= fromDate)
    await db.entryLinks.bulkPut(links.map((l) => ({ ...l, occurrenceKey: occurrenceKey(next.id, l.occurrenceKey!.slice(plan.id.length + 1)), updatedAt: now() })))
    const planned = (await db.plannedFueling.toArray()).filter((p) => p.anchor?.occurrenceKey.startsWith(`${plan.id}|`) && p.anchor.occurrenceKey.slice(plan.id.length + 1) >= fromDate)
    await db.plannedFueling.bulkPut(planned.map((p) => ({ ...p, anchor: { ...p.anchor!, occurrenceKey: occurrenceKey(next.id, p.anchor!.occurrenceKey.slice(plan.id.length + 1)) }, updatedAt: now() })))
  })
  return next
}

export async function saveCompetition(input: Omit<Competition, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<Competition> {
  const db = getDatabase()
  const existing = input.id ? await db.competitions.get(input.id) : undefined
  const c: Competition = { ...input, id: input.id ?? newId(), createdAt: existing?.createdAt ?? now(), updatedAt: now() } as Competition
  await db.competitions.put(c)
  return c
}

/**
 * Delete a competition, its events (with their overrides and manual
 * associations) and its competition-specific planned items, all in one
 * transaction. Journal entries, other sessions and other planned items are
 * kept (a plan elsewhere anchored to a deleted event only loses that anchor).
 */
export async function deleteCompetition(id: string): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', [db.competitions, db.activityPlans, db.activityOverrides, db.entryLinks, db.plannedFueling], async () => {
    await db.plannedFueling.where('competitionId').equals(id).delete()
    await removePlans(await db.activityPlans.where('competitionId').equals(id).primaryKeys())
    await db.competitions.delete(id)
  })
}

export async function savePlanned(input: Omit<PlannedItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<PlannedItem> {
  const db = getDatabase()
  const existing = input.id ? await db.plannedFueling.get(input.id) : undefined
  // Editing a plan never forgets that it was logged.
  const logged = input.logged ?? existing?.logged
  const p: PlannedItem = { ...input, ...(logged ? { logged } : {}), id: input.id ?? newId(), createdAt: existing?.createdAt ?? now(), updatedAt: now() } as PlannedItem
  await db.plannedFueling.put(p)
  return p
}

/** Deterministic ids, so a repeated confirmation (double tap, retry) rewrites the same record. */
export const plannedEntryId = (plannedId: string) => `planned-${plannedId}`

/** Whether a planned item's confirmed record still exists (deleting it in the Journal makes the plan plain again). */
export async function isPlannedLogged(p: PlannedItem): Promise<boolean> {
  const db = getDatabase()
  if (!p.logged) return false
  if (p.logged.entryId) return Boolean(await db.journalEntries.get(p.logged.entryId))
  if (p.logged.mealId) return (await db.journalEntries.where('meal.id').equals(p.logged.mealId).count()) > 0
  return false
}

/**
 * Log a planned item as one journal entry, after the user confirmed it in the
 * entry form. Idempotent: at most one entry per plan; the time is the one the
 * user confirmed (the actual time), never the planned time.
 */
export async function logPlannedEntry(plannedId: string, entry: NewJournalEntry): Promise<'logged' | 'already' | 'missing'> {
  const db = getDatabase()
  const result = await db.transaction('rw', db.plannedFueling, db.journalEntries, async () => {
    const p = await db.plannedFueling.get(plannedId)
    if (!p) return 'missing' as const
    if (await isPlannedLogged(p)) return 'already' as const
    const id = plannedEntryId(plannedId)
    const at = now()
    await db.journalEntries.put({ ...entry, id, schemaVersion: JOURNAL_SCHEMA_VERSION, localDate: entry.localDate ?? toLocalDate(entry.consumedAt), createdAt: at, updatedAt: at } as JournalEntry)
    await db.plannedFueling.put({ ...p, logged: { entryId: id, at }, updatedAt: at })
    return 'logged' as const
  })
  if (result === 'logged') {
    const e = await db.journalEntries.get(plannedEntryId(plannedId))
    if (e) await rememberPortions([e]).catch(() => {})
  }
  return result
}

/** Log a planned saved meal (already confirmed in Meal Review). The meal id is fixed per plan, so it is saved once. */
export async function logPlannedMeal(plannedId: string, meal: MealDraft): Promise<'logged' | 'already' | 'missing'> {
  const db = getDatabase()
  // Primary transaction: the meal's entries and the plan's logged state are written together or not at all.
  // Remembered portions are secondary and are written only after it has committed.
  const result = await db.transaction('rw', [db.plannedFueling, db.journalEntries, db.mealDrafts], async () => {
    const p = await db.plannedFueling.get(plannedId)
    if (!p) return { status: 'missing' as const, rows: [] }
    if (await isPlannedLogged(p)) return { status: 'already' as const, rows: [] }
    const mealId = plannedEntryId(plannedId)
    const rows = await writeMealRows({ ...meal, id: mealId })
    await db.plannedFueling.update(plannedId, { logged: { mealId, at: now() }, updatedAt: now() })
    return { status: 'logged' as const, rows }
  })
  if (result.rows.length) await rememberPortions(result.rows)
  return result.status
}

export const deletePlanned = (id: string) => getDatabase().plannedFueling.delete(id)

/** Manually associate an entry with a session (`null` = no session). */
export const setLink = (entryId: string, key: string | null) => getDatabase().entryLinks.put({ entryId, occurrenceKey: key, updatedAt: now() } satisfies EntryLink)
/** Back to automatic association by time. */
export const clearLink = (entryId: string) => getDatabase().entryLinks.delete(entryId)

/** Delete all schedule data (sessions, competitions, plans, associations). The food journal is not touched. */
export async function deleteAthleticData(): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', [db.activityPlans, db.activityOverrides, db.competitions, db.plannedFueling, db.entryLinks], async () => {
    for (const t of [db.activityPlans, db.activityOverrides, db.competitions, db.plannedFueling, db.entryLinks]) await t.clear()
  })
}
