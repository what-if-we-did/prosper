import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { restrictionsFor } from '../domain/coach/restrictions'
import type { GenericFoodData } from '../domain/coach/foods'
import { buildManualEntry } from '../domain/manualEntry'
import { itemFromEntry } from '../domain/saved'
import { findSources } from '../domain/sources'
import { createBackup, parseBackup } from './backup'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import generic from './genericFoods.json'
import { addEntry } from './journalRepository'
import { listTemplates, removeHabit, saveHabit } from './savedRepository'
import { loadSettings, saveSetting } from './settingsRepository'

const foods = generic.foods as unknown as Record<string, GenericFoodData>
const find = (hidden: string[] = [], restrictions: string[] = []) =>
  findSources({ key: 'vitaminA', reference: 700, own: [], generic: foods, hidden, restrictions: restrictionsFor({ restrictions, dietaryPreferences: [] } as never) })
const names = (r: ReturnType<typeof find>) => [...r.yours, ...r.addIns, ...r.others].map((s) => s.food.name)

beforeEach(() => setDatabase(new ProsperDatabase(crypto.randomUUID())))

describe('other ways to get a nutrient', () => {
  it('shows what a spoonful of canned pumpkin gives, from the USDA record', () => {
    const pumpkin = find().addIns.find((s) => s.food.name === 'Pumpkin, canned')!
    expect(pumpkin.food.portionLabel).toBe('1 tbsp')
    expect(Math.round(pumpkin.amount)).toBe(119)
    expect(Math.round(pumpkin.share! * 100)).toBe(17)
  })

  it('never lists liver, rejected foods, restricted foods or token amounts', () => {
    expect(names(find()).some((n) => /liver|^butter/i.test(n))).toBe(false)
    expect(names(find(['pumpkin, canned']))).not.toContain('Pumpkin, canned')
    expect(names(find([], ['dairy'])).some((n) => /milk|cheddar|yogurt/i.test(n))).toBe(false)
    expect([...find().addIns, ...find().others].every((s) => s.share! >= 0.05)).toBe(true)
  })
})

describe('habits', () => {
  it('are saved meals that survive a backup, and can be removed from Today', async () => {
    const e = await addEntry(buildManualEntry({ name: 'Coffee', kind: 'drink', quantity: 1, unit: 'serving', consumedAt: new Date().toISOString(), nutrients: {}, fromLabel: false }))
    await saveHabit('Coffee + Pumpkin', [itemFromEntry(e)])
    await saveSetting('notForMe', ['kale'])
    const [t] = await listTemplates()
    expect((await loadSettings()).habits).toEqual([t.id])
    const backup = parseBackup(await (await createBackup()).text())
    expect(backup.ok && JSON.stringify(backup)).toContain('notForMe')
    await removeHabit(t.id)
    expect((await loadSettings()).habits).toEqual([])
    expect(await getDatabase().mealTemplates.count()).toBe(1)
  })
})
