import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildManualEntry } from '../domain/manualEntry'
import { expandOccurrences, occurrenceKey } from '../domain/athletic/schedule'
import { changeFrom, deleteAthleticData, deleteCompetition, deletePlan, isPlannedLogged, listLinks, listOverrides, listPlanned, listPlans, logPlannedEntry, logPlannedMeal, plannedEntryId, saveCompetition, savePlan, savePlanned, setLink, updateOccurrence } from './athleticRepository'
import { BACKUP_VERSION, createBackup, parseBackup, restoreBackup } from './backup'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntry, countEntries, deleteEntry } from './journalRepository'
import { newMeal } from '../domain/meal'
import { deleteEntryUndoable, deleteMealUndoable, subscribeUndo, undoDelete, type Deleted } from './undo'
import { saveMeal } from './mealRepository'
import { relogDraft } from '../domain/saved'

let n = 0
beforeEach(() => setDatabase(new ProsperDatabase(`prosper-athletic-${n++}`)))

const food = () => buildManualEntry({ name: 'Bagel', kind: 'food', quantity: 1, unit: 'piece', consumedAt: new Date(2026, 11, 14, 13).toISOString(), nutrients: { carbohydrate: '48' }, fromLabel: false })
const practice = { sport: 'Wrestling', type: 'practice' as const, date: '2026-12-14', time: '15:30', durationMin: 120, intensity: 'hard' as const, recurrence: { weekdays: [1, 3] } }

async function seed() {
  const e = await addEntry(food())
  const p = await savePlan(practice)
  await updateOccurrence(p.id, '2026-12-16', { status: 'cancelled' })
  const c = await saveCompetition({ name: 'County', sport: 'Wrestling', startDate: '2026-12-19', endDate: '2026-12-20' })
  const ev = await savePlan({ sport: 'Wrestling', type: 'competition', date: '2026-12-19', time: '09:00', durationMin: 10, timeUncertain: true, competitionId: c.id })
  await savePlanned({ label: 'PB&J', kind: 'snack', date: '2026-12-19', anchor: { occurrenceKey: occurrenceKey(ev.id, '2026-12-19'), relation: 'after', minutes: 15 }, competitionId: c.id })
  await setLink(e.id, occurrenceKey(p.id, '2026-12-14'))
  return { e, p, c, ev }
}

describe('athletic persistence', () => {
  it('stores weekly sessions as one record', async () => {
    await savePlan(practice)
    expect(await listPlans()).toHaveLength(1)
    expect(await getDatabase().activityOverrides.count()).toBe(0)
  })

  it('backup v4 round-trips the schedule, and restore validates it', async () => {
    await seed()
    const text = await (await createBackup()).text()
    expect(JSON.parse(text).version).toBe(BACKUP_VERSION)
    expect(BACKUP_VERSION).toBeGreaterThanOrEqual(4)
    const parsed = parseBackup(text)
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.data.activityPlans).toHaveLength(2)
    expect(parsed.data.activityOverrides).toHaveLength(1)
    expect(parsed.data.competitions).toHaveLength(1)
    expect(parsed.data.plannedFueling).toHaveLength(1)
    expect(parsed.data.entryLinks).toHaveLength(1)

    setDatabase(new ProsperDatabase(`prosper-athletic-restore-${n++}`))
    await restoreBackup(parsed.data, 'merge')
    expect(await countEntries()).toBe(1)
    expect(await listPlans()).toHaveLength(2)
    expect(await listLinks()).toHaveLength(1)
    // Merge again: nothing duplicated.
    await restoreBackup(parsed.data, 'merge')
    expect(await listPlans()).toHaveLength(2)
    await restoreBackup(parsed.data, 'replace')
    expect(await getDatabase().competitions.count()).toBe(1)
  })

  it('earlier backup versions (v3, no schedule) still restore', async () => {
    const e = { ...(await addEntry(food())) }
    const v3 = JSON.stringify({ format: 'prosper-backup', version: 3, data: { journalEntries: [e], settings: [], products: [], favorites: [], mealTemplates: [], portionMemory: [], corrections: [] } })
    setDatabase(new ProsperDatabase(`prosper-athletic-v3-${n++}`))
    const parsed = parseBackup(v3)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.data.activityPlans).toEqual([])
    await restoreBackup(parsed.data, 'merge')
    expect(await countEntries()).toBe(1)
  })

  it('rejects malformed schedule records without writing anything', () => {
    const bad = (data: object) => parseBackup(JSON.stringify({ format: 'prosper-backup', version: 4, data: { journalEntries: [], ...data } }))
    expect(bad({ activityPlans: [{ id: 'x', sport: 'A', type: 'practice', date: '2026-13-01', time: '10:00', durationMin: 30 }] }).ok).toBe(false)
    expect(bad({ activityPlans: [{ id: 'x', sport: 'A', type: 'weigh-in', date: '2026-12-01', time: '10:00', durationMin: 30 }] }).ok).toBe(false)
    expect(bad({ activityOverrides: [{ key: 'wrong', planId: 'x', date: '2026-12-01' }] }).ok).toBe(false)
    expect(bad({ competitions: [{ id: 'c', name: 'n', sport: 's', startDate: '2026-12-02', endDate: '2026-12-01' }] }).ok).toBe(false)
    expect(bad({ entryLinks: [{ entryId: 'e', occurrenceKey: 5 }] }).ok).toBe(false)
    expect(parseBackup(JSON.stringify({ format: 'prosper-backup', version: BACKUP_VERSION + 1, data: { journalEntries: [] } })).ok).toBe(false)
  })

  it('deleting schedule data never touches the food journal', async () => {
    const { p, c } = await seed()
    await deletePlan(p.id)
    expect(await countEntries()).toBe(1)
    expect(await listLinks()).toHaveLength(0) // link pointed at the deleted plan
    await deleteCompetition(c.id)
    expect(await countEntries()).toBe(1)
    expect(await getDatabase().plannedFueling.count()).toBe(0)
    await seed()
    await deleteAthleticData()
    expect(await countEntries()).toBe(2)
    for (const t of ['activityPlans', 'activityOverrides', 'competitions', 'plannedFueling', 'entryLinks'] as const) expect(await getDatabase()[t].count()).toBe(0)
  })

  it('"this and later" changes keep history, exceptions and links in place', async () => {
    const { e, p } = await seed()
    await updateOccurrence(p.id, '2026-12-21', { status: 'completed', actualDurationMin: 100 })
    await setLink(e.id, occurrenceKey(p.id, '2026-12-21'))
    const next = await changeFrom(p, '2026-12-21', { time: '16:00' })
    const plans = (await listPlans()).filter((x) => !x.competitionId)
    const overrides = await listOverrides()
    const occ = expandOccurrences(plans, overrides, '2026-12-14', '2026-12-23')
    expect(occ.map((o) => [o.date, o.time, o.status])).toEqual([
      ['2026-12-14', '15:30', 'scheduled'],
      ['2026-12-16', '15:30', 'cancelled'],
      ['2026-12-21', '16:00', 'completed'],
      ['2026-12-23', '16:00', 'scheduled'],
    ])
    expect((await listLinks())[0].occurrenceKey).toBe(occurrenceKey(next.id, '2026-12-21'))
  })
})

describe('planned items: logging needs confirmation and happens once', () => {
  it('a planned item is never logged by time passing, logs once at the confirmed time, and reverts if the entry is deleted', async () => {
    const p = await savePlanned({ label: 'Bagel', kind: 'snack', date: '2026-12-14', time: '13:00', source: { kind: 'entry', id: 'x' } })
    expect(await isPlannedLogged(p)).toBe(false)
    expect(await countEntries()).toBe(0)
    const actual = { ...food(), consumedAt: new Date(2026, 11, 14, 13, 40).toISOString() }
    expect(await logPlannedEntry(p.id, actual)).toBe('logged')
    expect(await logPlannedEntry(p.id, actual)).toBe('already')
    expect(await countEntries()).toBe(1)
    const e = (await getDatabase().journalEntries.toArray())[0]
    expect([e.id, e.consumedAt, e.localDate]).toEqual([plannedEntryId(p.id), actual.consumedAt, '2026-12-14'])
    // Editing the plan keeps its logged state.
    await savePlanned({ ...p, label: 'Bagel with jam' })
    expect(await isPlannedLogged((await listPlanned())[0])).toBe(true)
    await deleteEntry(e.id)
    expect(await isPlannedLogged((await listPlanned())[0])).toBe(false)
    expect(await logPlannedEntry(p.id, actual)).toBe('logged')
    expect(await countEntries()).toBe(1)
  })

  it('a planned saved meal logs its items once', async () => {
    const p = await savePlanned({ label: 'Pasta dinner', kind: 'meal', date: '2026-12-14' })
    const at = new Date(2026, 11, 14, 19).toISOString()
    const meal = { ...newMeal('m1', at, 'dinner'), items: [{ key: 'i1', draft: relogDraft({ ...(await addEntry(food())) }), addedAt: at }] }
    await getDatabase().journalEntries.clear()
    expect(await logPlannedMeal(p.id, meal)).toBe('logged')
    expect(await logPlannedMeal(p.id, meal)).toBe('already')
    expect(await countEntries()).toBe(1)
    expect((await listPlanned())[0].logged?.mealId).toBe(plannedEntryId(p.id))
  })

  it('backups keep plan sources and logged state, and reject malformed ones', async () => {
    const p = await savePlanned({ label: 'Trail mix', kind: 'snack', date: '2026-12-14', source: { kind: 'favorite', id: 'f1' } })
    await logPlannedEntry(p.id, food())
    const text = await (await createBackup()).text()
    const parsed = parseBackup(text)
    expect(parsed.ok && parsed.data.plannedFueling[0]).toMatchObject({ source: { kind: 'favorite', id: 'f1' }, logged: { entryId: plannedEntryId(p.id) } })
    const bad = JSON.parse(text)
    bad.data.plannedFueling[0].source = { kind: 'magic' }
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false)
  })
})

describe('audit fixes', () => {
  it('"this and later" moves future planned anchors; deleting a plan keeps plans without the stale anchor', async () => {
    const p = await savePlan(practice)
    const early = await savePlanned({ label: 'Early', kind: 'snack', date: '2026-12-14', anchor: { occurrenceKey: occurrenceKey(p.id, '2026-12-14'), relation: 'before', minutes: 30 } })
    const late = await savePlanned({ label: 'Late', kind: 'snack', date: '2026-12-21', anchor: { occurrenceKey: occurrenceKey(p.id, '2026-12-21'), relation: 'before', minutes: 30 } })
    const next = await changeFrom(p, '2026-12-16', { time: '16:00' })
    const byId = new Map((await listPlanned()).map((x) => [x.id, x]))
    expect(byId.get(early.id)!.anchor!.occurrenceKey).toBe(occurrenceKey(p.id, '2026-12-14'))
    expect(byId.get(late.id)!.anchor!.occurrenceKey).toBe(occurrenceKey(next.id, '2026-12-21'))
    await addEntry(food())
    await deletePlan(next.id)
    const after = (await listPlanned()).find((x) => x.id === late.id)!
    expect([after.label, after.date, after.anchor]).toEqual(['Late', '2026-12-21', undefined])
    expect(await countEntries()).toBe(1)
  })

  it('a journal write succeeds even when remembered portions cannot be written', async () => {
    const db = getDatabase()
    const orig = db.portionMemory.bulkPut.bind(db.portionMemory)
    db.portionMemory.bulkPut = (() => Promise.reject(new Error('quota'))) as unknown as typeof db.portionMemory.bulkPut
    try {
      await expect(addEntry(food())).resolves.toBeTruthy()
    } finally {
      db.portionMemory.bulkPut = orig
    }
    expect(await countEntries()).toBe(1)
  })

  it('undo of a multi-entry meal deletion restores missing entries and keeps a newer re-created one', async () => {
    const at = new Date(2026, 11, 14, 12).toISOString()
    const meal = { ...newMeal('lunch', at, 'lunch'), items: ['Bagel', 'Toast', 'Juice'].map((name, i) => ({ key: `k${i}`, draft: relogDraft({ ...food(), id: `x${i}`, food: { ...food().food, name } } as never), addedAt: at })) }
    const rows = await saveMeal(meal)
    expect(rows).toHaveLength(3)
    expect(await deleteMealUndoable('lunch')).toBe(3)
    expect(await countEntries()).toBe(0)
    // One deleted entry is re-created with the same id and newer information.
    const newer = { ...rows[0], food: { ...rows[0].food, name: 'Newer bagel' }, updatedAt: new Date(2027, 0, 1).toISOString() }
    await getDatabase().journalEntries.put(newer)
    expect(await undoDelete()).toBe(2)
    expect((await getDatabase().journalEntries.get(rows[0].id))!.food.name).toBe('Newer bagel')
    expect((await getDatabase().journalEntries.toArray()).map((e) => e.food.name).sort()).toEqual(['Juice', 'Newer bagel', 'Toast'])
  })

  it('a failed undo stays retryable', async () => {
    const at = new Date(2026, 11, 14, 12).toISOString()
    const meal = { ...newMeal('m2', at, 'lunch'), items: ['A', 'B'].map((name, i) => ({ key: `r${i}`, draft: relogDraft({ ...food(), food: { ...food().food, name } } as never), addedAt: at })) }
    await saveMeal(meal)
    await deleteMealUndoable('m2')
    const db = getDatabase()
    const orig = db.journalEntries.bulkAdd.bind(db.journalEntries)
    db.journalEntries.bulkAdd = (() => Promise.reject(new Error('disk'))) as unknown as typeof db.journalEntries.bulkAdd
    try {
      await expect(undoDelete()).rejects.toThrow('disk')
    } finally {
      db.journalEntries.bulkAdd = orig
    }
    expect(await countEntries()).toBe(0)
    expect(await undoDelete()).toBe(2)
    expect(await countEntries()).toBe(2)
  })

  it('an older failed undo never replaces a newer pending undo', async () => {
    const a = await addEntry(food())
    const b = await addEntry({ ...food(), food: { ...food().food, name: 'Toast' } })
    await deleteEntryUndoable(a.id)
    const db = getDatabase()
    let pending: Deleted | null = null
    const unsub = subscribeUndo((d) => (pending = d))
    const origTx = db.transaction.bind(db)
    db.transaction = (async () => {
      // A newer delete completes while the older undo is in progress, then the older undo fails.
      await deleteEntryUndoable(b.id)
      throw new Error('disk')
    }) as unknown as typeof db.transaction
    try {
      await expect(undoDelete()).rejects.toThrow('disk')
    } finally {
      db.transaction = origTx
    }
    expect((pending as Deleted | null)?.entries.map((e) => e.id)).toEqual([b.id])
    expect(await undoDelete()).toBe(1)
    // Only the newer deletion (b) is restored; the older one (a) was dropped, never resurrected over it.
    expect((await db.journalEntries.toArray()).map((e) => e.id)).toEqual([b.id])
    unsub()
  })

  it('planned meal: rollback when the primary write fails, success when only portion memory fails', async () => {
    const db = getDatabase()
    const p = await savePlanned({ label: 'Pasta dinner', kind: 'meal', date: '2026-12-14' })
    const at = new Date(2026, 11, 14, 19).toISOString()
    const meal = { ...newMeal('m3', at, 'dinner'), items: [{ key: 'i1', draft: relogDraft({ ...food() } as never), addedAt: at }] }
    // Primary failure: the plan update fails after the entries were written; nothing is kept.
    const origUpdate = db.plannedFueling.update.bind(db.plannedFueling)
    db.plannedFueling.update = (() => Promise.reject(new Error('plan write'))) as unknown as typeof db.plannedFueling.update
    try {
      await expect(logPlannedMeal(p.id, meal)).rejects.toThrow('plan write')
    } finally {
      db.plannedFueling.update = origUpdate
    }
    expect(await countEntries()).toBe(0)
    expect((await listPlanned())[0].logged).toBeUndefined()
    // Secondary failure: portion memory cannot be written, but the meal log stands.
    const origPortions = db.portionMemory.bulkPut.bind(db.portionMemory)
    db.portionMemory.bulkPut = (() => Promise.reject(new Error('quota'))) as unknown as typeof db.portionMemory.bulkPut
    try {
      expect(await logPlannedMeal(p.id, meal)).toBe('logged')
    } finally {
      db.portionMemory.bulkPut = origPortions
    }
    expect(await countEntries()).toBe(1)
    expect(await isPlannedLogged((await listPlanned())[0])).toBe(true)
    expect(await logPlannedMeal(p.id, meal)).toBe('already')
    expect(await countEntries()).toBe(1)
  })

  it('deleting a competition removes its events, overrides, links and plans, and keeps journal and unrelated plans', async () => {
    const { e, p, c, ev } = await seed()
    const db = getDatabase()
    const eventEntry = await addEntry({ ...food(), consumedAt: new Date(2026, 11, 19, 9, 30).toISOString() })
    await setLink(eventEntry.id, occurrenceKey(ev.id, '2026-12-19'))
    await updateOccurrence(ev.id, '2026-12-19', { status: 'completed' })
    const unrelated = await savePlanned({ label: 'Practice snack', kind: 'snack', date: '2026-12-14', anchor: { occurrenceKey: occurrenceKey(p.id, '2026-12-14'), relation: 'before', minutes: 30 } })
    // An ordinary plan the user anchored to a competition event: kept, only the anchor goes.
    const crossAnchored = await savePlanned({ label: 'Family dinner', kind: 'meal', date: '2026-12-19', anchor: { occurrenceKey: occurrenceKey(ev.id, '2026-12-19'), relation: 'after', minutes: 120 } })
    await logPlannedEntry((await db.plannedFueling.where('competitionId').equals(c.id).first())!.id, { ...food(), consumedAt: new Date(2026, 11, 19, 10).toISOString() })
    const entriesBefore = await countEntries()
    await deleteCompetition(c.id)
    expect(await db.competitions.count()).toBe(0)
    expect((await listPlans()).map((x) => x.id)).toEqual([p.id])
    expect((await listOverrides()).every((o) => o.planId === p.id)).toBe(true)
    expect((await listLinks()).map((l) => l.entryId)).toEqual([e.id])
    const planned = new Map((await listPlanned()).map((x) => [x.id, x]))
    expect([...planned.keys()].sort()).toEqual([unrelated.id, crossAnchored.id].sort())
    expect(planned.get(unrelated.id)!.anchor).toBeDefined()
    expect(planned.get(crossAnchored.id)!.anchor).toBeUndefined()
    expect(await countEntries()).toBe(entriesBefore)
  })

  it('a failed competition deletion changes nothing', async () => {
    const { c } = await seed()
    const db = getDatabase()
    const counts = async () => Promise.all((['competitions', 'activityPlans', 'activityOverrides', 'entryLinks', 'plannedFueling', 'journalEntries'] as const).map((t) => db[t].count()))
    const before = await counts()
    const orig = db.competitions.delete.bind(db.competitions)
    db.competitions.delete = (() => Promise.reject(new Error('disk'))) as unknown as typeof db.competitions.delete
    try {
      await expect(deleteCompetition(c.id)).rejects.toThrow('disk')
    } finally {
      db.competitions.delete = orig
    }
    expect(await counts()).toEqual(before)
  })
})
