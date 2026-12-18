import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { draftFromReference, draftToEntry } from '../domain/entryDraft'
import type { JournalEntry } from '../domain/journal'
import { buildManualEntry } from '../domain/manualEntry'
import { mealEntries } from '../domain/meal'
import { hydrationShortcuts, parseShortcut } from '../domain/measurement'
import { EMPTY_PROFILE } from '../domain/profile'
import { applyCorrections, itemFromEntry, mealFromItems, type Correction } from '../domain/saved'
import { newId } from '../lib/id'
import { localNutritionDb } from '../services/nutrition/localNutritionDb'
import { createBackup, parseBackup, restoreBackup } from './backup'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { addEntry, listEntriesForDate, updateEntry } from './journalRepository'
import { saveMeal } from './mealRepository'
import {
  clearProfile,
  correctionsFor,
  listFavorites,
  listTemplates,
  recordCorrection,
  saveProfile,
  saveTemplate,
  templateFromEntries,
  toggleFavorite,
  weakenCorrection,
  withRememberedPortion,
} from './savedRepository'
import { loadSettings, saveSetting } from './settingsRepository'
import { deleteEntryUndoable, deleteMealUndoable, undoDelete } from './undo'

let n = 0
beforeEach(() => setDatabase(new ProsperDatabase(`prosper-1e-${n++}`)))

const AT = '2026-12-17T08:00:00.000Z'
const manual = (name: string, energy: string) =>
  buildManualEntry({ name, kind: 'food', quantity: 1, unit: 'serving', consumedAt: AT, nutrients: { energy }, fromLabel: false })

async function banana(quantity = 1, consumedAt = AT): Promise<JournalEntry> {
  const rec = (await localNutritionDb.genericForLabel!('banana'))!
  const d = { ...draftFromReference(rec.name, rec.reference, { system: 'us', consumedAt }), quantity }
  return addEntry(draftToEntry(d))
}

async function loggedMeal(): Promise<JournalEntry[]> {
  const meal = mealFromItems([itemFromEntry(await addEntry(manual('Toast', '150'))), itemFromEntry(await addEntry(manual('Tea', '2')))], { meal: 'm1', item: newId })
  await getDatabase().journalEntries.clear()
  return saveMeal(meal)
}

describe('favorites', () => {
  it('toggles one favorite per food and ranks favorites without burying exact matches', async () => {
    const bread = await addEntry(manual('Banana bread', '320'))
    expect(await toggleFavorite(bread)).toBe(true)
    expect(await toggleFavorite({ ...bread, id: 'other' })).toBe(false) // same food → removed
    expect(await toggleFavorite(bread)).toBe(true)
    expect(await listFavorites()).toHaveLength(1)

    const breadResults = await localNutritionDb.search('banana bread')
    expect(breadResults[0]).toMatchObject({ origin: 'favorite' })
    // "banana" is an exact generic food: it stays first even though a favorite contains the word.
    const results = await localNutritionDb.search('banana')
    expect(results[0].food.name).toBe('Banana')
    expect(results[1]).toMatchObject({ origin: 'favorite' })
  })
})

describe('saved meals', () => {
  it('saves a journal meal as a template that edits independently of history', async () => {
    const entries = await loggedMeal()
    const t = await templateFromEntries('Breakfast', entries)
    expect(t.items.map((i) => i.food.name)).toEqual(['Toast', 'Tea'])

    // Editing the journal does not change the template…
    await updateEntry(entries[0].id, { food: { ...entries[0].food, name: 'Rye toast' } })
    expect((await listTemplates())[0].items[0].food.name).toBe('Toast')
    // …and editing the template does not change the journal.
    await saveTemplate({ id: t.id, name: 'Weekday breakfast', items: t.items.slice(1) })
    const [saved] = await listTemplates()
    expect(saved).toMatchObject({ id: t.id, name: 'Weekday breakfast', createdAt: t.createdAt })
    expect(saved.items).toHaveLength(1)
    expect((await getDatabase().journalEntries.toArray()).map((e) => e.food.name).sort()).toEqual(['Rye toast', 'Tea'])
  })

  it('logs a saved meal as new entries, and saving twice never duplicates them', async () => {
    const entries = await loggedMeal()
    const t = await templateFromEntries('Breakfast', entries)
    const relog = mealFromItems(t.items, { meal: newId(), item: newId }, { consumedAt: '2026-12-18T07:30:00.000Z' })
    await saveMeal(relog)
    await saveMeal(relog) // double tap / retry
    const all = await getDatabase().journalEntries.toArray()
    expect(all).toHaveLength(4)
    const again = all.filter((e) => e.meal?.id === relog.id)
    expect(again.map((e) => e.food.name).sort()).toEqual(['Tea', 'Toast'])
    expect(again.every((e) => e.localDate === '2026-12-18' && e.nutrients.energy)).toBe(true)
    // Originals untouched.
    expect(all.filter((e) => e.meal?.id === 'm1').map((e) => e.updatedAt)).toEqual(entries.map((e) => e.updatedAt))
    expect(mealEntries(relog).map((e) => e.nutrients.energy?.status === 'unknown' ? null : e.nutrients.energy?.amount)).toEqual([150, 2])
  })
})

describe('remembered portions and corrections', () => {
  it('starts a food at the portion the user chose last time', async () => {
    await banana(2)
    const rec = (await localNutritionDb.genericForLabel!('banana'))!
    const fresh = draftFromReference(rec.name, rec.reference, { system: 'us' })
    expect(fresh.quantity).toBe(1)
    const remembered = await withRememberedPortion(fresh)
    expect(remembered.quantity).toBe(2)
    expect(remembered.portion).toEqual(fresh.portion)
    // A different food is unaffected.
    const apple = (await localNutritionDb.genericForLabel!('apple'))!
    expect((await withRememberedPortion(draftFromReference(apple.name, apple.reference, { system: 'us' }))).quantity).toBe(1)
  })

  it('does not remember suggested plate portions', async () => {
    const e = await banana(3)
    await getDatabase().portionMemory.clear()
    await saveMeal({ ...mealFromItems([{ ...itemFromEntry(e) }], { meal: 'p', item: newId }), items: mealFromItems([itemFromEntry(e)], { meal: 'p', item: newId }).items.map((i) => ({ ...i, suggestedPortion: true })) })
    expect(await getDatabase().portionMemory.count()).toBe(0)
  })

  it('reorders only among the model’s own candidates after an explicit correction', async () => {
    const c = (labelId: string) => ({ labelId })
    await recordCorrection('muffin', 'cupcake')
    await recordCorrection('muffin', 'cupcake')
    const list: Correction[] = await correctionsFor('muffin')
    expect(list[0].count).toBe(2)
    expect(applyCorrections([c('muffin'), c('bread'), c('cupcake')], list)).toEqual({ candidates: [c('cupcake'), c('muffin'), c('bread')], corrected: true })
    // Not proposed by the model this time → nothing is invented.
    expect(applyCorrections([c('muffin'), c('bread')], list).corrected).toBe(false)
    // Unrelated first answers are left alone.
    expect(applyCorrections([c('apple'), c('cupcake')], list).corrected).toBe(false)
    await weakenCorrection('muffin', 'cupcake')
    await weakenCorrection('muffin', 'cupcake')
    expect(await correctionsFor('muffin')).toEqual([])
  })
})

describe('journal history', () => {
  it('undoes an accidental delete of an entry or a whole meal exactly', async () => {
    const e = await addEntry(manual('Soup', '200'))
    await deleteEntryUndoable(e.id)
    expect(await listEntriesForDate(e.localDate)).toHaveLength(0)
    await undoDelete()
    expect(await getDatabase().journalEntries.get(e.id)).toEqual(e)

    const meal = await loggedMeal()
    await deleteMealUndoable('m1')
    expect(await getDatabase().journalEntries.where('meal.id').equals('m1').count()).toBe(0)
    await undoDelete()
    expect(await getDatabase().journalEntries.where('meal.id').equals('m1').sortBy('id')).toEqual([...meal].sort((a, b) => a.id.localeCompare(b.id)))
    expect(await undoDelete()).toBe(0) // nothing left to undo
  })
})

describe('profile, hydration and theme settings', () => {
  it('persists the profile, syncs athlete mode and clears it without touching the journal', async () => {
    await addEntry(manual('Oats', '300'))
    await saveProfile({ ...EMPTY_PROFILE, name: 'Sam', ageYears: 15, athleteMode: false })
    let s = await loadSettings()
    expect(s.profile).toMatchObject({ name: 'Sam', ageYears: 15, sex: 'unspecified' })
    expect(s.showActivityContext).toBe(false) // training features hidden when not an athlete
    await saveProfile({ ...s.profile!, athleteMode: true })
    expect((await loadSettings()).showActivityContext).toBe(true)
    await saveSetting('theme', 'golden-hour')
    await clearProfile()
    s = await loadSettings()
    expect(s.profile).toBeNull()
    expect(s.theme).toBe('golden-hour')
    expect(await getDatabase().journalEntries.count()).toBe(1)
  })

  it('keeps theme and appearance independent and persisted', async () => {
    expect((await loadSettings()).theme).toBe('floral') // overhaul 01: Floral for new installations
    await saveSetting('theme', 'open-air')
    await saveSetting('appearance', 'dark')
    await saveSetting('appearance', 'light')
    const s = await loadSettings()
    expect([s.theme, s.appearance]).toEqual(['open-air', 'light'])
  })

  it('keeps the Visual/Data view independent of theme and appearance (1I-A)', async () => {
    expect((await loadSettings()).view).toBe('visual')
    await saveSetting('theme', 'floral')
    await saveSetting('view', 'data')
    await saveSetting('appearance', 'dark')
    await saveSetting('theme', 'alpine')
    const s = await loadSettings()
    expect([s.theme, s.view, s.appearance]).toEqual(['alpine', 'data', 'dark'])
  })

  it('converts hydration shortcuts and falls back to the earlier single amount', () => {
    expect(parseShortcut('16.9', 'us')).toBeCloseTo(499.8, 1)
    expect(parseShortcut('500', 'metric')).toBe(500)
    expect(parseShortcut('0', 'metric')).toBeNull()
    expect(parseShortcut('5000', 'metric')).toBeNull()
    expect(parseShortcut('abc', 'us')).toBeNull()
    expect(hydrationShortcuts({ hydrationShortcuts: null, quickWaterMl: null, measurement: 'us' })).toEqual([236.6])
    expect(hydrationShortcuts({ hydrationShortcuts: null, quickWaterMl: 330, measurement: 'metric' })).toEqual([330])
    expect(hydrationShortcuts({ hydrationShortcuts: [250, 500, 750, 1000, 1500], quickWaterMl: 330, measurement: 'metric' })).toEqual([250, 500, 750, 1000])
  })
})

describe('backup (v3)', () => {
  it('round-trips profile, favorites, saved meals, portions, corrections and theme', async () => {
    const e = await banana(2)
    await toggleFavorite(e)
    await templateFromEntries('Snack', [e])
    await recordCorrection('muffin', 'cupcake')
    await saveProfile({ ...EMPTY_PROFILE, name: 'Ana', ageYears: 41, sex: 'female' })
    await saveSetting('theme', 'open-air')
    await saveSetting('view', 'data')
    await saveSetting('hydrationShortcuts', [250, 500])
    const parsed = parseBackup(await (await createBackup()).text())
    if (!parsed.ok) throw new Error(parsed.error)

    setDatabase(new ProsperDatabase(`prosper-1e-restore-${n++}`))
    await restoreBackup(parsed.data, 'replace')
    const s = await loadSettings()
    expect(s.profile).toMatchObject({ name: 'Ana', ageYears: 41, sex: 'female' })
    expect([s.theme, s.view, s.hydrationShortcuts]).toEqual(['open-air', 'data', [250, 500]])
    expect(await listFavorites()).toHaveLength(1)
    expect((await listTemplates())[0].name).toBe('Snack')
    expect(await getDatabase().portionMemory.count()).toBe(1)
    expect(await correctionsFor('muffin')).toHaveLength(1)
    // Merging the same backup again adds nothing twice.
    const r = await restoreBackup(parsed.data, 'merge')
    expect(r.added).toBe(0)
    expect(await listFavorites()).toHaveLength(1)
    expect(await listTemplates()).toHaveLength(1)
  })

  it('restores 1D-era (v2) backups unchanged and rejects malformed 1E data', async () => {
    const v2 = { format: 'prosper-backup', version: 2, data: { journalEntries: [{ ...(await addEntry(manual('Oats', '300'))) }], settings: [{ key: 'appearance', value: 'dark' }], products: [] } }
    const parsed = parseBackup(JSON.stringify(v2))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect([parsed.data.favorites, parsed.data.mealTemplates, parsed.data.portionMemory, parsed.data.corrections]).toEqual([[], [], [], []])

    const bad = (data: object) => parseBackup(JSON.stringify({ format: 'prosper-backup', version: 3, data: { journalEntries: [], ...data } }))
    expect(bad({ mealTemplates: [{ id: 't', name: 'x', items: [{ kind: 'food' }] }] }).ok).toBe(false)
    expect(bad({ settings: [{ key: 'profile', value: 'me' }] }).ok).toBe(false)
    expect(bad({ settings: [{ key: 'hydrationShortcuts', value: [-1] }] }).ok).toBe(false)
    // A theme from a newer version is ignored, not fatal.
    const future = bad({ settings: [{ key: 'theme', value: 'aurora' }] })
    expect(future.ok && future.data.settings).toEqual([])
    // 1I-A: the new themes and the view restore; an unknown view is skipped.
    const ia = bad({ settings: [{ key: 'theme', value: 'alpine' }, { key: 'view', value: 'data' }, { key: 'view', value: 'gallery' }] })
    expect(ia.ok && ia.data.settings).toEqual([{ key: 'theme', value: 'alpine' }, { key: 'view', value: 'data' }])
    // Profiles are normalised on restore (out-of-range age dropped, not defaulted).
    const odd = bad({ settings: [{ key: 'profile', value: { ageYears: 300, sex: 'x' } }] })
    expect(odd.ok && odd.data.settings[0].value).toMatchObject({ sex: 'unspecified' })
    expect(odd.ok && 'ageYears' in (odd.data.settings[0].value as object)).toBe(false)
  })
})

describe('competitive athlete profile', () => {
  it('saves athlete mode and optional athletic fields, and keeps the rest of the profile', async () => {
    await saveProfile({ ...EMPTY_PROFILE, name: 'Riley', ageYears: 16, sex: 'female', weightKg: 60.1, goals: ['performance'], restrictions: ['peanuts'] })
    await saveProfile({ ...(await loadSettings()).profile!, activity: 'athlete', athleteMode: true, athleticLevel: 'competitive', activityKinds: ['competitive-sport', 'strength'], sports: ['Wrestling'], exerciseContext: undefined })
    const s = await loadSettings()
    expect(s.profile).toMatchObject({ name: 'Riley', ageYears: 16, weightKg: 60.1, goals: ['performance'], restrictions: ['peanuts'], activity: 'athlete', athleteMode: true, athleticLevel: 'competitive', activityKinds: ['competitive-sport', 'strength'], sports: ['Wrestling'] })
    expect(s.showActivityContext).toBe(true)
  })
})

describe('profile save regression (athlete mode off)', () => {
  it('keeps the profile and the separate logging setting across saves and reloads', async () => {
    await saveProfile({ ...EMPTY_PROFILE, ageYears: 30, athleteMode: true, sports: ['Soccer'] })
    await saveSetting('showActivityContext', true)
    await saveProfile({ ...EMPTY_PROFILE, ageYears: 30, athleteMode: false, exerciseContext: true, sports: ['Soccer'] })
    let s = await loadSettings()
    expect(s.profile).toMatchObject({ ageYears: 30, athleteMode: false, exerciseContext: true, sports: ['Soccer'] })
    expect(s.showActivityContext).toBe(false) // athlete mode changed: follows it once
    await saveSetting('showActivityContext', true)
    await saveProfile({ ...s.profile!, name: 'Sam' })
    s = await loadSettings()
    expect(s.profile).toMatchObject({ name: 'Sam', ageYears: 30, exerciseContext: true })
    expect(s.showActivityContext).toBe(true) // unrelated edit: user's choice kept
  })
})

describe('profile consistency (BUG-06, BUG-07)', () => {
  it('a stale form only applies its own edits over the latest stored profile', async () => {
    await saveProfile({ ...EMPTY_PROFILE, name: 'Sam', ageYears: 30, nutrientsOfInterest: ['iron'] })
    const opened = (await loadSettings()).profile!
    // Meanwhile a nutrient is pinned elsewhere (Insights) and the profile timestamp changes.
    await saveProfile({ ...opened, nutrientsOfInterest: ['iron', 'calcium'] })
    // The form, opened before that, changes only the name and age.
    await saveProfile({ ...opened, name: 'Sammy', ageYears: undefined }, opened)
    const p = (await loadSettings()).profile!
    expect(p.name).toBe('Sammy')
    expect(p.ageYears).toBeUndefined()
    expect(p.nutrientsOfInterest).toEqual(['iron', 'calcium'])
  })

  it('turning athlete mode off keeps personal information, exercise context and other preferences', async () => {
    await saveSetting('measurement', 'metric')
    await saveSetting('loggingMode', 'multiple')
    await saveProfile({ ...EMPTY_PROFILE, name: 'Riley', ageYears: 16, weightKg: 60, athleteMode: true, sports: ['Wrestling'], restrictions: ['peanuts'] })
    const base = (await loadSettings()).profile!
    await saveProfile({ ...base, athleteMode: false, exerciseContext: true }, base)
    const s = await loadSettings()
    expect(s.profile).toMatchObject({ name: 'Riley', ageYears: 16, weightKg: 60, athleteMode: false, exerciseContext: true, sports: ['Wrestling'], restrictions: ['peanuts'] })
    expect([s.measurement, s.loggingMode]).toEqual(['metric', 'multiple'])
  })

  it('profile and its linked logging preference are written together or not at all', async () => {
    await saveProfile({ ...EMPTY_PROFILE, name: 'Sam', athleteMode: false })
    await saveSetting('showActivityContext', false)
    const db = getDatabase()
    const orig = db.settings.put.bind(db.settings)
    let calls = 0
    db.settings.put = ((row: { key: string; value: unknown }) => (++calls === 2 ? Promise.reject(new Error('disk')) : orig(row))) as unknown as typeof db.settings.put
    try {
      await expect(saveProfile({ ...(await loadSettings()).profile!, athleteMode: true, name: 'Changed' })).rejects.toThrow('disk')
    } finally {
      db.settings.put = orig
    }
    const s = await loadSettings()
    expect(s.profile).toMatchObject({ name: 'Sam', athleteMode: false })
    expect(s.showActivityContext).toBe(false)
  })
})
