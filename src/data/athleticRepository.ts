/**
 * 1G athletic schedule persistence. Everything here is separate from the
 * journal: deleting or editing sessions never changes or deletes journal
 * entries (only the optional manual associations that point at them).
 */
import { getDatabase } from './db'
import { newId } from '../lib/id'
import { addDays, occurrenceKey, type ActivityPlan, type Competition, type OccurrenceOverride } from '../domain/athletic/schedule'
import type { EntryLink, PlannedItem } from '../domain/athletic/timeline'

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
  await db.transaction('rw', [db.activityPlans, db.activityOverrides, db.entryLinks], async () => {
    const keys = await db.activityOverrides.where('planId').equals(id).primaryKeys()
    await db.activityOverrides.bulkDelete(keys)
    const links = (await db.entryLinks.toArray()).filter((l) => l.occurrenceKey?.startsWith(`${id}|`))
    await db.entryLinks.bulkDelete(links.map((l) => l.entryId))
    await db.activityPlans.delete(id)
  })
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
  await db.transaction('rw', [db.activityPlans, db.activityOverrides, db.entryLinks], async () => {
    await db.activityPlans.put({ ...plan, recurrence: { ...plan.recurrence!, until: addDays(fromDate, -1) }, updatedAt: now() })
    await db.activityPlans.put(next)
    const moved = (await db.activityOverrides.where('planId').equals(plan.id).toArray()).filter((o) => o.date >= fromDate)
    await db.activityOverrides.bulkDelete(moved.map((o) => o.key))
    await db.activityOverrides.bulkPut(moved.map((o) => ({ ...o, planId: next.id, key: occurrenceKey(next.id, o.date) })))
    const links = (await db.entryLinks.toArray()).filter((l) => l.occurrenceKey?.startsWith(`${plan.id}|`) && l.occurrenceKey.slice(plan.id.length + 1) >= fromDate)
    await db.entryLinks.bulkPut(links.map((l) => ({ ...l, occurrenceKey: occurrenceKey(next.id, l.occurrenceKey!.slice(plan.id.length + 1)), updatedAt: now() })))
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

/** Delete a competition, its events and its planned items. Journal entries are kept. */
export async function deleteCompetition(id: string): Promise<void> {
  const db = getDatabase()
  const plans = await db.activityPlans.where('competitionId').equals(id).primaryKeys()
  for (const p of plans) await deletePlan(p)
  await db.transaction('rw', [db.competitions, db.plannedFueling], async () => {
    await db.plannedFueling.where('competitionId').equals(id).delete()
    await db.competitions.delete(id)
  })
}

export async function savePlanned(input: Omit<PlannedItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<PlannedItem> {
  const db = getDatabase()
  const existing = input.id ? await db.plannedFueling.get(input.id) : undefined
  const p: PlannedItem = { ...input, id: input.id ?? newId(), createdAt: existing?.createdAt ?? now(), updatedAt: now() } as PlannedItem
  await db.plannedFueling.put(p)
  return p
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
