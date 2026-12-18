import type { StoredSupplementProduct } from '../../data/db'
import type { SupplementInput } from '../../data/supplementRepository'
import type { JournalEntry } from '../../domain/journal'
import type { NutrientKey } from '../../domain/nutrients'
import { isLabelUnit, matchNutrient, type LabelUnit, type SupplementFacts, type SupplementIngredient, type SupplementSource, type SupplementUnit } from '../../domain/supplement'
import type { LabelRead } from '../../domain/supplementCapture'
import { DSLD_NAME, type DsldCandidate } from '../../services/nutrition/dsld'
import { newId } from '../../lib/id'

/** One printed row while editing: numbers stay text until saved, blank = not stated. */
export interface RowDraft {
  id: string
  name: string
  amount: string
  unit: LabelUnit | ''
  form: string
  dv: string
  /** '' = not a nutrient Prosper tracks; 'auto' = from the name. */
  nutrient: NutrientKey | '' | 'auto'
  compound: boolean
  folicAcid: string
  /** Printed as "less than" the amount (an upper bound, never added to totals). */
  lessThan: boolean
  /** Scanned row to check against the label before saving (why). Cleared when confirmed or edited. */
  check?: string
}

export interface SupplementDraft {
  name: string
  brand: string
  barcode?: string
  servingAmount: string
  servingUnit: SupplementUnit
  servingsPerContainer: string
  rows: RowDraft[]
  otherIngredients: string
  taken: string
  consumedAt: string
  source: SupplementSource
  productKey?: string
  routineId?: string
  notes: string
  /** A label scan couldn't read the serving size: it must be entered from the label before saving. */
  servingUnread?: boolean
  /** Two label photos read different serving sizes (shown with servingUnread). */
  servingConflict?: boolean
  /** Amounts were prefilled from a label database (which one): the person must confirm them against their label. */
  confirmLabel?: string
}

const txt = (n: number | undefined) => (n === undefined ? '' : String(n))
export const emptyRow = (): RowDraft => ({ id: newId(), name: '', amount: '', unit: 'mg', form: '', dv: '', nutrient: 'auto', compound: false, folicAcid: '', lessThan: false })

export function rowFromIngredient(i: SupplementIngredient): RowDraft {
  const auto = matchNutrient(i.name)
  return {
    id: newId(),
    name: i.name,
    amount: txt(i.amount),
    unit: i.unit ?? '',
    form: i.form ?? '',
    dv: txt(i.dailyValuePercent),
    nutrient: i.nutrient === auto ? 'auto' : (i.nutrient ?? ''),
    compound: i.basis === 'compound',
    folicAcid: txt(i.folicAcidMcg),
    lessThan: i.qualifier === 'less-than',
  }
}

export function draftFromFacts(facts: SupplementFacts, extra: Partial<SupplementDraft> = {}): SupplementDraft {
  return {
    name: '',
    brand: '',
    servingAmount: String(facts.servingSize.amount),
    servingUnit: facts.servingSize.unit,
    servingsPerContainer: txt(facts.servingsPerContainer),
    rows: facts.ingredients.map(rowFromIngredient),
    otherIngredients: facts.otherIngredients ?? '',
    taken: String(facts.servingSize.amount),
    consumedAt: new Date().toISOString(),
    source: 'manual',
    notes: '',
    ...extra,
  }
}

/** A draft from scanned label rows, with the rows to check flagged. */
export function draftFromRead(read: LabelRead, extra: Partial<SupplementDraft> = {}): SupplementDraft {
  const d = draftFromFacts(read.facts, {
    source: 'label-scan',
    ...(read.servingRead ? {} : { servingAmount: '', taken: '', servingUnread: true, ...(read.servingConflict ? { servingConflict: true } : {}) }),
    ...extra,
  })
  return { ...d, rows: d.rows.map((r, i) => (read.checks[i] ? { ...r, check: read.checks[i] } : r)) }
}

/**
 * A draft prefilled from a DSLD label the person chose. Rows the converter
 * couldn't use cleanly are flagged, and the whole label must be confirmed
 * against the product before saving.
 */
export function draftFromDsld(c: DsldCandidate, extra: Partial<SupplementDraft> = {}): SupplementDraft {
  const d = draftFromRead({ facts: c.facts, servingRead: c.servingRead, servingConflict: false, titled: true, checks: c.checks, captures: 1 }, {
    name: c.name,
    brand: c.brand ?? '',
    source: extra.barcode ? 'barcode' : 'manual',
    confirmLabel: `${DSLD_NAME}, label ${c.id}${c.entryDate ? ` (entered ${c.entryDate})` : ''}`,
    notes: `Amounts prefilled from the ${DSLD_NAME} (label ${c.id}) and checked against my label.`,
    ...extra,
  })
  return d
}

export const blankDraft = (consumedAt?: string): SupplementDraft => ({
  ...draftFromFacts({ servingSize: { amount: 1, unit: 'capsule' }, ingredients: [] }),
  rows: [emptyRow()],
  ...(consumedAt ? { consumedAt } : {}),
})

export function draftFromProduct(p: StoredSupplementProduct, consumedAt?: string): SupplementDraft {
  return draftFromFacts(p.facts, {
    name: p.name,
    brand: p.brand ?? '',
    barcode: p.barcode,
    source: p.origin,
    productKey: p.gtin,
    taken: String(p.usualAmount ?? p.facts.servingSize.amount),
    ...(consumedAt ? { consumedAt } : {}),
  })
}

export function draftFromEntry(e: JournalEntry, mode: 'edit' | 'new', consumedAt?: string): SupplementDraft | null {
  const s = e.supplement
  if (!s) return null
  return draftFromFacts(s.facts, {
    name: e.food.name,
    brand: e.food.brand ?? '',
    barcode: e.food.gtin,
    taken: String(e.serving.quantity),
    consumedAt: mode === 'edit' ? e.consumedAt : (consumedAt ?? new Date().toISOString()),
    source: s.source,
    productKey: s.productKey,
    routineId: mode === 'edit' ? s.routineId : undefined,
    notes: mode === 'edit' ? (e.notes ?? '') : '',
  })
}

/** Decimal from a field: '' → undefined; invalid → NaN. Accepts a comma decimal separator. */
export function parseNum(s: string): number | undefined {
  const t = s.trim().replace(/\s+/g, '').replace(',', '.')
  if (!t) return undefined
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? n : Number.NaN
}

export function rowToIngredient(r: RowDraft): SupplementIngredient | null {
  const name = r.name.trim()
  if (!name) return null
  const amount = parseNum(r.amount)
  const dv = parseNum(r.dv)
  const fa = parseNum(r.folicAcid)
  const nutrient = r.nutrient === 'auto' ? matchNutrient(name) : r.nutrient || undefined
  return {
    name,
    ...(amount !== undefined && !Number.isNaN(amount) && isLabelUnit(r.unit) ? { amount, unit: r.unit } : {}),
    ...(r.form.trim() ? { form: r.form.trim() } : {}),
    ...(dv !== undefined && !Number.isNaN(dv) ? { dailyValuePercent: dv } : {}),
    ...(nutrient ? { nutrient } : {}),
    ...(r.compound ? { basis: 'compound' as const } : {}),
    ...(nutrient === 'folate' && fa !== undefined && !Number.isNaN(fa) ? { folicAcidMcg: fa } : {}),
    ...(r.lessThan && amount !== undefined && !Number.isNaN(amount) ? { qualifier: 'less-than' as const } : {}),
  }
}

/** Problems a person can fix, row by row (null when fine). */
export function rowProblem(r: RowDraft): string | null {
  if (!r.name.trim()) return r.amount.trim() ? 'Add the ingredient name.' : null
  const a = parseNum(r.amount)
  if (a !== undefined && Number.isNaN(a)) return 'Amount must be a number.'
  if (a !== undefined && !isLabelUnit(r.unit)) return 'Choose a unit.'
  if (Number.isNaN(parseNum(r.dv) ?? 0)) return '%DV must be a number.'
  if (Number.isNaN(parseNum(r.folicAcid) ?? 0)) return 'Folic acid must be a number.'
  return null
}

export function draftToFacts(d: SupplementDraft): SupplementFacts | null {
  const amount = parseNum(d.servingAmount)
  if (amount === undefined || Number.isNaN(amount) || amount <= 0) return null
  const per = parseNum(d.servingsPerContainer)
  return {
    servingSize: { amount, unit: d.servingUnit },
    ...(per !== undefined && !Number.isNaN(per) && per > 0 ? { servingsPerContainer: per } : {}),
    ingredients: d.rows.map(rowToIngredient).filter((i): i is SupplementIngredient => i !== null),
    ...(d.otherIngredients.trim() ? { otherIngredients: d.otherIngredients.trim() } : {}),
  }
}

export function draftToInput(d: SupplementDraft): SupplementInput | null {
  const facts = draftToFacts(d)
  const taken = parseNum(d.taken)
  if (!facts || taken === undefined || Number.isNaN(taken)) return null
  return {
    name: d.name,
    brand: d.brand,
    ...(d.barcode ? { barcode: d.barcode } : {}),
    facts,
    taken,
    consumedAt: d.consumedAt,
    source: d.source,
    ...(d.productKey ? { productKey: d.productKey } : {}),
    ...(d.routineId ? { routineId: d.routineId } : {}),
    notes: d.notes,
  }
}
