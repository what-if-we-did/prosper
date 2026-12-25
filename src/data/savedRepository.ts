import { draftToEntry, type EntryDraft } from '../domain/entryDraft'
import type { JournalEntry, MealOccasion } from '../domain/journal'
import { applyProfileEdits, parseProfile, type Profile } from '../domain/profile'
import type { NutrientKey } from '../domain/nutrients'
import {
  applyPortion,
  correctionKey,
  foodKey,
  itemFromEntry,
  portionFromEntry,
  type Correction,
  type MealTemplate,
  type SavedItem,
} from '../domain/saved'
import { newId } from '../lib/id'
import { getDatabase } from './db'
import { loadSettings, saveSetting } from './settingsRepository'

// ---------- favorites ----------

export const listFavorites = () => getDatabase().favorites.orderBy('updatedAt').reverse().toArray()

export async function isFavorite(e: JournalEntry): Promise<boolean> {
  return (await getDatabase().favorites.where('key').equals(foodKey(e)).count()) > 0
}

/** Add the food (with this entry's portion) to favorites, or remove it. Returns the new state. */
export async function toggleFavorite(e: JournalEntry): Promise<boolean> {
  const db = getDatabase()
  const key = foodKey(e)
  return db.transaction('rw', db.favorites, async () => {
    const existing = await db.favorites.where('key').equals(key).first()
    if (existing) {
      await db.favorites.delete(existing.id)
      return false
    }
    const now = new Date().toISOString()
    await db.favorites.add({ id: newId(), key, item: itemFromEntry(e), createdAt: now, updatedAt: now })
    return true
  })
}

export const removeFavorite = (id: string) => getDatabase().favorites.delete(id)

/**
 * Save a food the user is looking at (e.g. a suggested food, 1H) as a favorite,
 * with the portion in the draft. Nothing is logged. Returns false when it was
 * already a favorite.
 */
export async function addFavoriteFromDraft(d: EntryDraft): Promise<boolean> {
  const db = getDatabase()
  const now = new Date().toISOString()
  const e = { ...draftToEntry(d), id: '', createdAt: now, updatedAt: now } as JournalEntry
  const key = foodKey(e)
  return db.transaction('rw', db.favorites, async () => {
    if (await db.favorites.where('key').equals(key).first()) return false
    await db.favorites.add({ id: newId(), key, item: itemFromEntry(e), createdAt: now, updatedAt: now })
    return true
  })
}

// ---------- saved meal templates ----------

export const listTemplates = () => getDatabase().mealTemplates.orderBy('updatedAt').reverse().toArray()

export async function saveTemplate(input: { id?: string; name: string; occasion?: MealOccasion; items: SavedItem[] }): Promise<MealTemplate> {
  const db = getDatabase()
  const now = new Date().toISOString()
  const prev = input.id ? await db.mealTemplates.get(input.id) : undefined
  const t: MealTemplate = {
    id: input.id ?? newId(),
    name: input.name.trim().slice(0, 60) || 'My meal',
    ...(input.occasion ? { occasion: input.occasion } : {}),
    items: input.items,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  }
  await db.mealTemplates.put(t)
  return t
}

/** A journal meal (its entries) as a new template; the entries themselves are not changed. */
export const templateFromEntries = (name: string, entries: JournalEntry[]) =>
  saveTemplate({ name, occasion: entries[0]?.occasion, items: entries.map(itemFromEntry) })

export const deleteTemplate = (id: string) => getDatabase().mealTemplates.delete(id)

/** A saved meal that Today logs in one tap (owner-approved for habits; other saved meals still confirm). */
export async function saveHabit(name: string, items: SavedItem[]): Promise<void> {
  const t = await saveTemplate({ name, items })
  await saveSetting('habits', [...(await loadSettings()).habits, t.id])
}

export async function removeHabit(id: string): Promise<void> {
  await saveSetting('habits', (await loadSettings()).habits.filter((x) => x !== id))
}

// ---------- remembered portions ----------

/** Remember the portions of entries the user just saved (called by the journal and meal repositories). */
export async function rememberPortions(entries: JournalEntry[]): Promise<void> {
  const rows = entries.map((e) => portionFromEntry(e)).filter((m) => m !== null)
  // Secondary convenience data: a failure here must never make a saved journal write look failed.
  if (rows.length) await getDatabase().portionMemory.bulkPut(rows).catch((err: unknown) => console.warn('Remembered portions not updated', err))
}

/** A fresh draft with the portion last used for that food, if any. */
export async function withRememberedPortion(d: EntryDraft): Promise<EntryDraft> {
  const m = await getDatabase().portionMemory.get(foodKey(d))
  return applyPortion(d, m)
}

// ---------- recognition corrections ----------

/** The user explicitly chose `to` instead of recognition's first answer `from`. */
export async function recordCorrection(from: string, to: string): Promise<void> {
  if (!from || !to || from === to) return
  const db = getDatabase()
  const key = correctionKey(from, to)
  await db.transaction('rw', db.corrections, async () => {
    const prev = await db.corrections.get(key)
    await db.corrections.put({ key, from, to, count: (prev?.count ?? 0) + 1, updatedAt: new Date().toISOString() })
  })
}

/** The user accepted the model's own answer after a correction had moved another one first: weaken that correction. */
export async function weakenCorrection(from: string, to: string): Promise<void> {
  const db = getDatabase()
  const key = correctionKey(from, to)
  await db.transaction('rw', db.corrections, async () => {
    const prev = await db.corrections.get(key)
    if (!prev) return
    if (prev.count <= 1) await db.corrections.delete(key)
    else await db.corrections.put({ ...prev, count: prev.count - 1, updatedAt: new Date().toISOString() })
  })
}

export const correctionsFor = (from: string): Promise<Correction[]> => getDatabase().corrections.where('from').equals(from).toArray()

export const clearCorrections = () => getDatabase().corrections.clear()

// ---------- personal profile ----------

/**
 * Save the personal profile. Profile and the logging preference that follows
 * athlete mode are written in one transaction (BUG-06). With `base` (the
 * profile the form started from), only the fields the user changed are applied
 * over the latest stored profile (BUG-07), so edits made elsewhere meanwhile
 * are kept. Other preferences are never touched.
 */
export async function saveProfile(p: Profile, base?: Profile | null): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', db.settings, async () => {
    const before = parseProfile((await db.settings.get('profile'))?.value)
    const merged = base && before ? applyProfileEdits(before, base, p) : p
    const clean = parseProfile({ ...merged, updatedAt: new Date().toISOString() })!
    await db.settings.put({ key: 'profile', value: clean })
    // Training context when logging follows athlete mode (1E), but only when athlete mode
    // changes: other profile edits never overwrite the user's own logging setting.
    if (!before || before.athleteMode !== clean.athleteMode) await db.settings.put({ key: 'showActivityContext', value: clean.athleteMode })
  })
}

/**
 * Pin or unpin a nutrient of interest (Insights → Goals). Changes only that
 * list of an existing profile; returns false when there is no profile yet.
 */
export async function toggleNutrientOfInterest(key: NutrientKey): Promise<boolean> {
  const db = getDatabase()
  return db.transaction('rw', db.settings, async () => {
    const p = parseProfile((await db.settings.get('profile'))?.value)
    if (!p) return false
    const list = p.nutrientsOfInterest.includes(key) ? p.nutrientsOfInterest.filter((k) => k !== key) : [...p.nutrientsOfInterest, key]
    await saveSetting('profile', parseProfile({ ...p, nutrientsOfInterest: list, updatedAt: new Date().toISOString() })!)
    return true
  })
}

/** Remove the profile only; journal, favorites and preferences stay. */
export async function clearProfile(): Promise<void> {
  await getDatabase().settings.delete('profile')
}

// ---------- frequency ----------

/** How often each food was logged in the given entries (for ranking shortcuts and search). */
export function frequency(entries: JournalEntry[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const e of entries) m.set(foodKey(e), (m.get(foodKey(e)) ?? 0) + 1)
  return m
}

/** A recipe is kept as a favorite: pinned on Today, found by search, and in backups. */
export async function saveRecipe(item: SavedItem): Promise<boolean> {
  const db = getDatabase()
  const now = new Date().toISOString()
  const key = foodKey(item)
  return db.transaction('rw', db.favorites, async () => {
    if (await db.favorites.where('key').equals(key).first()) return false
    await db.favorites.add({ id: newId(), key, item, createdAt: now, updatedAt: now })
    return true
  })
}
