import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildManualEntry } from '../domain/manualEntry'
import { expandOccurrences, occurrenceKey } from '../domain/athletic/schedule'
import { changeFrom, deleteAthleticData, deleteCompetition, deletePlan, listLinks, listOverrides, listPlans, saveCompetition, savePlan, savePlanned, setLink, updateOccurrence } from './athleticRepository'
import { BACKUP_VERSION, createBackup, parseBackup, restoreBackup } from './backup'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntry, countEntries } from './journalRepository'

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
    expect(BACKUP_VERSION).toBe(4)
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
    expect(parseBackup(JSON.stringify({ format: 'prosper-backup', version: 5, data: { journalEntries: [] } })).ok).toBe(false)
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
