import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildManualEntry } from '../domain/manualEntry'
import { DEFAULT_COACH_PREFS } from '../domain/coach/preferences'
import { createBackup, parseBackup, restoreBackup } from './backup'
import { clearCoachHistory, hideTopic, unhideTopic, loadCoachHistory, loadCoachPrefs, recordShown, restoreDismissed, saveCoachPrefs, updateCoachHistory } from './coachRepository'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntry, countEntries } from './journalRepository'
import { saveProfile, toggleNutrientOfInterest } from './savedRepository'
import { EMPTY_PROFILE, parseProfile } from '../domain/profile'

let n = 0
beforeEach(() => setDatabase(new ProsperDatabase(`prosper-coach-${n++}`)))

const oats = () => buildManualEntry({ name: 'Oats', kind: 'food', quantity: 1, unit: 'cup', consumedAt: '2026-12-17T08:00:00.000Z', nutrients: { energy: '300' }, fromLabel: false })

describe('guidance preferences and history', () => {
  it('defaults until changed, then persists validated preferences', async () => {
    expect(await loadCoachPrefs()).toEqual(DEFAULT_COACH_PREFS)
    await saveCoachPrefs({ frequency: 'fewer', interests: ['variety'] })
    await hideTopic('hydration')
    expect(await loadCoachPrefs()).toMatchObject({ frequency: 'fewer', interests: ['variety'], hiddenTopics: ['hydration'], enabled: true })
  })

  it('records shown suggestions once a day and restores dismissed ones', async () => {
    await recordShown(['a', 'b'], '2026-12-17')
    await recordShown(['a', 'b'], '2026-12-17')
    await updateCoachHistory((h) => ({ ...h, dismissed: { a: '2099-01-01T00:00:00.000Z' } }))
    await hideTopic('variety')
    expect((await loadCoachHistory()).shown).toEqual({ a: '2026-12-17', b: '2026-12-17' })
    await restoreDismissed()
    expect((await loadCoachHistory()).dismissed).toEqual({})
    expect((await loadCoachPrefs()).hiddenTopics).toEqual([])
  })

  it('clearing guidance history keeps the journal and preferences', async () => {
    await addEntry(oats())
    await saveCoachPrefs({ frequency: 'more' })
    await recordShown(['a'], '2026-12-17')
    await clearCoachHistory()
    expect((await loadCoachHistory()).shown).toEqual({})
    expect(await countEntries()).toBe(1)
    expect((await loadCoachPrefs()).frequency).toBe('more')
  })

  it('backs up preferences but keeps history on this device', async () => {
    await saveCoachPrefs({ frequency: 'fewer', hiddenTopics: ['timing'] })
    await recordShown(['a'], '2026-12-17')
    const text = await (await createBackup()).text()
    const keys = (JSON.parse(text).data.settings as { key: string }[]).map((s) => s.key)
    expect(keys).toContain('coach')
    expect(keys).not.toContain('coachHistory')

    setDatabase(new ProsperDatabase(`prosper-coach-${n++}`))
    await recordShown(['local'], '2026-12-16')
    const parsed = parseBackup(text)
    if (!parsed.ok) throw new Error(parsed.error)
    await restoreBackup(parsed.data, 'replace')
    expect(await loadCoachPrefs()).toMatchObject({ frequency: 'fewer', hiddenTopics: ['timing'] })
    // This device's history survives a replace restore.
    expect((await loadCoachHistory()).shown).toEqual({ local: '2026-12-16' })
  })

  it('ignores history smuggled into a backup and rejects a malformed coach setting', async () => {
    const base = JSON.parse(await (await createBackup()).text())
    base.data.settings.push({ key: 'coachHistory', value: { dismissed: { x: '2099-01-01T00:00:00.000Z' }, shown: {} } })
    const ok = parseBackup(JSON.stringify(base))
    if (!ok.ok) throw new Error(ok.error)
    await restoreBackup(ok.data, 'replace')
    expect((await loadCoachHistory()).dismissed).toEqual({})

    base.data.settings.push({ key: 'coach', value: 'loud' })
    expect(parseBackup(JSON.stringify(base)).ok).toBe(false)
  })

  it('restores an older backup without guidance settings', async () => {
    await addEntry(oats())
    const text = await (await createBackup()).text()
    const old = JSON.parse(text)
    old.data.settings = old.data.settings.filter((s: { key: string }) => s.key !== 'coach')
    setDatabase(new ProsperDatabase(`prosper-coach-${n++}`))
    const parsed = parseBackup(JSON.stringify(old))
    if (!parsed.ok) throw new Error(parsed.error)
    await restoreBackup(parsed.data, 'replace')
    expect(await countEntries()).toBe(1)
    expect(await loadCoachPrefs()).toEqual(DEFAULT_COACH_PREFS)
    expect(await getDatabase().settings.get('coach')).toBeUndefined()
  })
})

describe('Insights → Goals persistence', () => {
  it('pins and unpins a nutrient on an existing profile only, and unhides one topic', async () => {
    expect(await toggleNutrientOfInterest('iron')).toBe(false)
    expect((await getDatabase().settings.get('profile'))).toBeUndefined()
    await saveProfile({ ...EMPTY_PROFILE, ageYears: 30, nutrientsOfInterest: ['fiber'] })
    expect(await toggleNutrientOfInterest('iron')).toBe(true)
    expect(parseProfile((await getDatabase().settings.get('profile'))?.value)?.nutrientsOfInterest).toEqual(['fiber', 'iron'])
    await toggleNutrientOfInterest('fiber')
    expect(parseProfile((await getDatabase().settings.get('profile'))?.value)).toMatchObject({ nutrientsOfInterest: ['iron'], ageYears: 30 })
    await hideTopic('variety')
    await hideTopic('hydration')
    await unhideTopic('variety')
    expect((await loadCoachPrefs()).hiddenTopics).toEqual(['hydration'])
  })
})
