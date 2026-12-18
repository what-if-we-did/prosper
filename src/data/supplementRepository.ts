/**
 * Supplement persistence (Assignment 11): supplement journal entries, saved
 * supplement products (in the shared products table, `kind: 'supplement'`)
 * and routines. Each supplement taken is one journal entry, so it is counted
 * once everywhere the journal is analysed.
 */
import { JOURNAL_SCHEMA_VERSION, type JournalEntry, type MealOccasion, type NewJournalEntry } from '../domain/journal'
import type { Provenance } from '../domain/provenance'
import { factsProblem, supplementNutrients, type SupplementFacts, type SupplementSource } from '../domain/supplement'
import { routineEntryId, routineProblem, skipKey, type SupplementRoutine } from '../domain/supplementRoutine'
import { toLocalDate } from '../lib/dates'
import { newId } from '../lib/id'
import { getDatabase, isSupplementProduct, type StoredSupplementProduct } from './db'

export interface SupplementInput {
  name: string
  brand?: string
  /** Barcode digits, when known. */
  barcode?: string
  facts: SupplementFacts
  /** Amount taken, in the printed serving unit. */
  taken: number
  consumedAt: string
  source: SupplementSource
  productKey?: string
  routineId?: string
  occasion?: MealOccasion
  notes?: string
}

const PROVENANCE: Record<SupplementSource, Omit<Provenance, 'retrievedAt'>> = {
  'label-scan': { id: 'label', method: 'label-ocr', source: 'user-labels', note: 'Supplement Facts read on this device and confirmed by you' },
  barcode: { id: 'label', method: 'manual', source: 'user', note: 'Product found by barcode; amounts entered or confirmed by you' },
  manual: { id: 'label', method: 'manual', source: 'user', note: 'Supplement Facts entered by you' },
}

/** Null when the input can be saved; otherwise what to fix. */
export function supplementInputProblem(i: Pick<SupplementInput, 'name' | 'facts' | 'taken'>): string | null {
  if (!i.name.trim()) return 'Add the product name.'
  if (!(i.taken > 0) || i.taken > 1000) return 'Enter how much you took.'
  const p = factsProblem(i.facts)
  return p ? `Check the label details (${p}).` : null
}

/** The journal entry for an amount taken. Pure; nutrients come only from counted label rows. */
export function buildSupplementEntry(i: SupplementInput, retrievedAt = new Date().toISOString()): NewJournalEntry {
  const prov: Provenance = { ...PROVENANCE[i.source], retrievedAt }
  return {
    kind: 'supplement',
    food: {
      name: i.name.trim(),
      ...(i.brand?.trim() ? { brand: i.brand.trim() } : {}),
      ...(i.barcode ? { gtin: i.barcode } : {}),
      identification: { method: i.source === 'label-scan' ? 'label-ocr' : i.source === 'barcode' ? 'barcode' : 'manual', status: 'confirmed' },
    },
    consumedAt: i.consumedAt,
    ...(i.occasion ? { occasion: i.occasion } : {}),
    serving: { quantity: i.taken, unit: i.facts.servingSize.unit },
    nutrients: supplementNutrients(i.facts, i.taken, prov.id),
    provenance: [prov],
    supplement: {
      facts: structuredClone(i.facts),
      source: i.source,
      ...(i.productKey ? { productKey: i.productKey } : {}),
      ...(i.routineId ? { routineId: i.routineId } : {}),
    },
    ...(i.notes?.trim() ? { notes: i.notes.trim() } : {}),
  }
}

function complete(n: NewJournalEntry, id: string): JournalEntry {
  const now = new Date().toISOString()
  return { ...n, id, schemaVersion: JOURNAL_SCHEMA_VERSION, localDate: n.localDate ?? toLocalDate(n.consumedAt), createdAt: now, updatedAt: now }
}

export async function logSupplement(i: SupplementInput): Promise<JournalEntry> {
  const problem = supplementInputProblem(i)
  if (problem) throw new Error(problem)
  const entry = complete(buildSupplementEntry(i), newId())
  await getDatabase().journalEntries.add(entry)
  return entry
}

/** Re-save an existing supplement entry. Its id and creation time are kept; the stored label is replaced by the edited one. */
export async function updateSupplementEntry(id: string, i: SupplementInput): Promise<JournalEntry | undefined> {
  const problem = supplementInputProblem(i)
  if (problem) throw new Error(problem)
  const db = getDatabase()
  return db.transaction('rw', db.journalEntries, async () => {
    const existing = await db.journalEntries.get(id)
    if (!existing || existing.kind !== 'supplement') return undefined
    const built = buildSupplementEntry({ ...i, routineId: i.routineId ?? existing.supplement?.routineId })
    const next: JournalEntry = { ...existing, ...built, id, localDate: toLocalDate(built.consumedAt), updatedAt: new Date().toISOString() }
    if (!built.notes) delete next.notes
    if (!built.occasion) delete next.occasion
    await db.journalEntries.put(next)
    return next
  })
}

/** What a journal entry needs to be logged again (same label, same amount). */
export function inputFromEntry(e: JournalEntry): SupplementInput | null {
  if (e.kind !== 'supplement' || !e.supplement) return null
  return {
    name: e.food.name,
    brand: e.food.brand,
    barcode: e.food.gtin,
    facts: structuredClone(e.supplement.facts),
    taken: e.serving.quantity,
    consumedAt: e.consumedAt,
    source: e.supplement.source,
    productKey: e.supplement.productKey,
    routineId: e.supplement.routineId,
    occasion: e.occasion,
    notes: e.notes,
  }
}

// ---------- saved supplement products ----------

export async function listSupplementProducts(): Promise<StoredSupplementProduct[]> {
  const rows = await getDatabase().products.where('kind').equals('supplement').toArray()
  return rows.filter(isSupplementProduct).sort((a, b) => a.name.localeCompare(b.name))
}

export async function getSupplementProduct(key: string): Promise<StoredSupplementProduct | undefined> {
  const p = await getDatabase().products.get(key)
  return p && isSupplementProduct(p) ? p : undefined
}

export interface SupplementProductInput {
  key?: string
  name: string
  brand?: string
  barcode?: string
  origin: StoredSupplementProduct['origin']
  facts: SupplementFacts
  usualAmount?: number
}

/**
 * Save (or update) a supplement for quick logging. Keyed by barcode when
 * there is one, else by a local id. Past journal entries keep their own copy
 * of the label, so editing a product never changes history.
 */
export async function saveSupplementProduct(i: SupplementProductInput): Promise<string> {
  const problem = factsProblem(i.facts)
  if (problem) throw new Error(`Label details invalid (${problem}).`)
  if (!i.name.trim()) throw new Error('Add the product name.')
  if (i.barcode !== undefined && !/^\d{8,14}$/.test(i.barcode)) throw new Error('Invalid barcode.')
  const db = getDatabase()
  // A barcode already saved as a food keeps its food record; the supplement gets its own key.
  const barcodeFree = i.barcode !== undefined && !(await db.products.get(i.barcode).then((p) => p && !isSupplementProduct(p)))
  const key = i.key ?? (barcodeFree ? i.barcode! : `sup-${newId()}`)
  const product: StoredSupplementProduct = {
    kind: 'supplement',
    gtin: key,
    name: i.name.trim(),
    ...(i.brand?.trim() ? { brand: i.brand.trim() } : {}),
    ...(i.barcode ? { barcode: i.barcode } : {}),
    origin: i.origin,
    facts: structuredClone(i.facts),
    ...(i.usualAmount && i.usualAmount > 0 ? { usualAmount: i.usualAmount } : {}),
    savedAt: new Date().toISOString(),
  }
  await db.transaction('rw', db.products, db.supplementRoutines, async () => {
    // Moving a product to its barcode key keeps its routines pointing at it.
    if (i.key && i.key !== key) {
      await db.products.delete(i.key)
      const linked = await db.supplementRoutines.where('productKey').equals(i.key).toArray()
      await db.supplementRoutines.bulkPut(linked.map((r) => ({ ...r, productKey: key, updatedAt: product.savedAt })))
    }
    await db.products.put(product)
  })
  return key
}

/** Remove a saved supplement and its routines. Journal entries are kept unchanged. */
export async function deleteSupplementProduct(key: string): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', db.products, db.supplementRoutines, db.routineSkips, async () => {
    const p = await db.products.get(key)
    if (!p || !isSupplementProduct(p)) return
    const routines = await db.supplementRoutines.where('productKey').equals(key).primaryKeys()
    await db.routineSkips.where('routineId').anyOf(routines).delete()
    await db.supplementRoutines.bulkDelete(routines)
    await db.products.delete(key)
  })
}

// ---------- routines ----------

export async function listRoutines(): Promise<SupplementRoutine[]> {
  return (await getDatabase().supplementRoutines.toArray()).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99') || a.name.localeCompare(b.name))
}

export async function saveRoutine(r: Omit<SupplementRoutine, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<SupplementRoutine> {
  const db = getDatabase()
  const now = new Date().toISOString()
  return db.transaction('rw', db.supplementRoutines, db.products, async () => {
    const product = await db.products.get(r.productKey)
    if (!product || !isSupplementProduct(product)) throw new Error('Save the supplement first.')
    const prev = r.id ? await db.supplementRoutines.get(r.id) : undefined
    const next: SupplementRoutine = { ...r, id: r.id ?? newId(), name: product.name, createdAt: prev?.createdAt ?? now, updatedAt: now }
    if (!next.weekdays?.length) delete next.weekdays
    if (!next.time) delete next.time
    const problem = routineProblem(next)
    if (problem) throw new Error(problem)
    await db.supplementRoutines.put(next)
    return next
  })
}

/** Remove a routine. Entries already confirmed from it stay in the journal. */
export async function deleteRoutine(id: string): Promise<void> {
  const db = getDatabase()
  await db.transaction('rw', db.supplementRoutines, db.routineSkips, async () => {
    await db.routineSkips.where('routineId').equals(id).delete()
    await db.supplementRoutines.delete(id)
  })
}

export type ConfirmResult = { status: 'logged'; entry: JournalEntry } | { status: 'already-logged'; entry: JournalEntry } | { status: 'unavailable'; reason: string }

/**
 * Confirm a routine for a day: log it with the amount chosen. Only on an
 * explicit tap; never automatic. The first confirmation uses a deterministic
 * id, so repeated taps can't log it twice; `another` logs a further serving on
 * purpose. One transaction: the entry is written and that day's skip cleared,
 * or nothing changes.
 */
export async function confirmRoutine(routineId: string, date: string, opts: { amount?: number; consumedAt?: string; another?: boolean } = {}): Promise<ConfirmResult> {
  const db = getDatabase()
  return db.transaction('rw', [db.journalEntries, db.supplementRoutines, db.products, db.routineSkips], async (): Promise<ConfirmResult> => {
    const routine = await db.supplementRoutines.get(routineId)
    if (!routine) return { status: 'unavailable', reason: 'This routine no longer exists.' }
    const product = await db.products.get(routine.productKey)
    if (!product || !isSupplementProduct(product)) return { status: 'unavailable', reason: 'The saved supplement for this routine was removed.' }
    const id = opts.another ? newId() : routineEntryId(routineId, date)
    if (!opts.another) {
      const existing = await db.journalEntries.get(id)
      if (existing) return { status: 'already-logged', entry: existing }
    }
    const consumedAt = opts.consumedAt ?? (date === toLocalDate() ? new Date().toISOString() : new Date(`${date}T${routine.time ?? '12:00'}`).toISOString())
    const input: SupplementInput = {
      name: product.name,
      brand: product.brand,
      barcode: product.barcode,
      facts: product.facts,
      taken: opts.amount ?? routine.amount,
      consumedAt,
      source: product.origin,
      productKey: product.gtin,
      routineId,
    }
    const problem = supplementInputProblem(input)
    if (problem) return { status: 'unavailable', reason: problem }
    const entry = complete(buildSupplementEntry(input), id)
    entry.localDate = date
    await db.journalEntries.add(entry)
    await db.routineSkips.delete(skipKey(routineId, date))
    return { status: 'logged', entry }
  })
}

export async function skipRoutine(routineId: string, date: string): Promise<void> {
  await getDatabase().routineSkips.put({ key: skipKey(routineId, date), routineId, date, at: new Date().toISOString() })
}

export async function unskipRoutine(routineId: string, date: string): Promise<void> {
  await getDatabase().routineSkips.delete(skipKey(routineId, date))
}

export async function listSkips(date: string) {
  return getDatabase().routineSkips.where('date').equals(date).toArray()
}
