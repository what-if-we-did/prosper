import { portionCertainty, portionGrams, scaleReference, type FoodReference, type PortionOption } from './foodReference'
import type { ActivityTiming, FoodKind as EntryKind, JournalEntry, MealOccasion, NewJournalEntry, Serving, ServingUnit } from './journal'
import { defaultPortionIndex, defaultPortionQuantity } from './portion'
import { buildManualEntry, parseAmount, type ConfirmedIdentity } from './manualEntry'
import type { NutrientKey, NutrientProfile } from './nutrients'
import { manualProvenance, type Provenance } from './provenance'
import { defaultMeasure, type MeasurementSystem } from './measurement'
import { massUnitToGrams, roundAmount, volumeUnitToMl } from './units'
import { estimated, verified, type QuantifiedValue } from './values'

/** How the amount is expressed: one of the reference's portions, grams of it, or a free unit. */
export type PortionChoice = { type: 'option'; index: number } | { type: 'g' } | { type: 'unit'; unit: ServingUnit }

/**
 * Everything the entry form edits. Nutrients are derived, in order of
 * precedence, from: values the user typed (`manual`), the per-100 g
 * `reference`, or the previous totals (`base`) rescaled by quantity.
 */
export interface EntryDraft {
  kind: EntryKind
  name: string
  brand?: string
  quantity: number
  portion: PortionChoice
  consumedAt: string
  occasion?: MealOccasion
  reference?: FoodReference
  manual?: Partial<Record<NutrientKey, string>>
  /** Typed values were copied from a label (verified). */
  fromLabel: boolean
  base?: { nutrients: NutrientProfile; quantity: number; unit: ServingUnit }
  /**
   * Drinks: fluid is the beverage volume. Absent = follows the portion;
   * a string is what the user typed, and '' means record none.
   */
  fluidMl?: string
  /** Fluid the entry already had, for this portion, so it follows later portion changes. */
  fluidPer?: { ml: number; quantity: number; portion: PortionChoice }
  activityTiming?: ActivityTiming
  identity?: ConfirmedIdentity
}

export function occasionFor(iso: string): MealOccasion {
  const d = new Date(iso)
  const h = d.getHours() + d.getMinutes() / 60
  if (h >= 5 && h < 10.5) return 'breakfast'
  if (h >= 11 && h < 14.5) return 'lunch'
  if (h >= 17 && h < 21.5) return 'dinner'
  return 'snack'
}

/**
 * The meal after the time is changed: it follows the new time while it still
 * matches what the old time implied. A meal the person chose is left alone.
 */
export function retimedOccasion(occasion: MealOccasion | undefined, from: string, to: string): MealOccasion | undefined {
  return occasion === occasionFor(from) ? occasionFor(to) : occasion
}

export function portionOption(d: Pick<EntryDraft, 'portion' | 'reference'>): PortionOption | 'g' | null {
  if (d.portion.type === 'g') return 'g'
  if (d.portion.type === 'option') return d.reference?.servings[d.portion.index] ?? null
  return null
}

/**
 * Grams consumed (millilitres for a per-100 ml reference) when they can be
 * worked out, with their certainty. A weight or volume the user states is
 * treated as measured; typical portions are estimates.
 */
export function draftGrams(d: EntryDraft): { grams: number; certainty: 'verified' | 'estimated' } | null {
  const opt = portionOption(d)
  if (opt) return { grams: portionGrams(d.quantity, opt), certainty: portionCertainty(opt) }
  if (d.portion.type === 'unit') {
    const g = d.reference?.basis === 'per-100ml' ? volumeUnitToMl(d.quantity, d.portion.unit) : massUnitToGrams(d.quantity, d.portion.unit)
    if (g !== null) return { grams: g, certainty: 'verified' }
  }
  return null
}

/** A volume stated in a portion label ("591 ml", "1 can (12 fl oz)", "1/2 cup"). */
function labelMl(label: string): number | null {
  for (const [unit, ml] of [['ml', 1], ['fl\\.? ?oz', 29.5735295625], ['(?:l|liters?|litres?)', 1000], ['cups?', 240]] as const) {
    const m = label.match(new RegExp(`(\\d+/\\d+|\\d+(?:[.,]\\d+)?)\\s*${unit}(?![a-z])`, 'i'))
    if (!m) continue
    const [a, b] = m[1].replace(',', '.').split('/').map(Number)
    const n = (b ? a / b : a) * ml
    return n > 0 && Number.isFinite(n) ? n : null
  }
  return null
}

/**
 * Beverage volume of the portion, when it states one. Weights are never turned
 * into volumes (no density is assumed).
 */
export function draftVolume(d: Pick<EntryDraft, 'quantity' | 'portion' | 'reference'>): { ml: number; certainty: 'verified' | 'estimated' } | null {
  if (d.portion.type === 'unit') {
    const ml = volumeUnitToMl(d.quantity, d.portion.unit)
    return ml === null ? null : { ml, certainty: 'verified' }
  }
  const opt = portionOption(d)
  if (!opt) return null
  const certainty = portionCertainty(opt)
  if (d.reference?.basis === 'per-100ml') return { ml: portionGrams(d.quantity, opt), certainty }
  const each = opt === 'g' ? null : labelMl(opt.label)
  return each === null ? null : { ml: d.quantity * each, certainty }
}

const samePortion = (a: PortionChoice, b: PortionChoice) => JSON.stringify(a) === JSON.stringify(b)

/** The fluid a draft will record, in mL; null when none. `typed` is the user's own figure. */
export function draftFluid(d: EntryDraft): { ml: number; certainty: 'verified' | 'estimated'; source: 'typed' | 'portion' | 'scaled' } | null {
  if (d.kind !== 'drink') return null
  if (d.fluidMl !== undefined) {
    const n = Number(d.fluidMl.trim().replace(',', '.'))
    return d.fluidMl.trim() && Number.isFinite(n) && n >= 0 ? { ml: n, certainty: 'estimated', source: 'typed' } : null
  }
  const volume = draftVolume(d)
  const per = d.fluidPer
  if (!per) return volume ? { ...volume, ml: roundAmount(volume.ml), source: 'portion' } : null
  let ratio: number | null = null
  if (samePortion(d.portion, per.portion)) ratio = d.quantity / per.quantity
  else {
    const before = draftVolume({ ...d, portion: per.portion, quantity: per.quantity })
    if (volume && before) ratio = volume.ml / before.ml
  }
  if (ratio !== null) return { ml: roundAmount(per.ml * ratio), certainty: 'estimated', source: 'scaled' }
  return { ml: roundAmount(volume?.ml ?? per.ml), certainty: 'estimated', source: 'scaled' }
}

function scaleValue(v: QuantifiedValue, ratio: number): QuantifiedValue {
  if (v.status === 'unknown') return v
  const amount = roundAmount(v.amount * ratio)
  if (v.status === 'verified') return verified(amount, v.provenanceId)
  return estimated(amount, {
    provenanceId: v.provenanceId,
    ...(v.confidence !== undefined ? { confidence: v.confidence } : {}),
    ...(v.range ? { range: { low: roundAmount(v.range.low * ratio), high: roundAmount(v.range.high * ratio) } } : {}),
  })
}

export function draftNutrients(d: EntryDraft): NutrientProfile {
  if (d.manual) {
    const out: NutrientProfile = {}
    for (const [k, raw] of Object.entries(d.manual) as [NutrientKey, string][]) {
      const v = parseAmount(raw, d.fromLabel, 'manual')
      if (v.status !== 'unknown') out[k] = v
    }
    return out
  }
  if (d.reference) {
    const g = draftGrams(d)
    return g ? scaleReference(d.reference, g.grams, g.certainty) : {}
  }
  if (d.base) {
    const unit = d.portion.type === 'unit' ? d.portion.unit : 'g'
    let ratio: number | null = null
    if (unit === d.base.unit) ratio = d.quantity / d.base.quantity
    else {
      const a = massUnitToGrams(d.quantity, unit)
      const b = massUnitToGrams(d.base.quantity, d.base.unit)
      if (a !== null && b) ratio = a / b
    }
    // Unit changed to something not convertible: keep the totals as they were.
    if (ratio === null || !Number.isFinite(ratio)) return d.base.nutrients
    const out: NutrientProfile = {}
    for (const [k, v] of Object.entries(d.base.nutrients) as [NutrientKey, QuantifiedValue][]) out[k] = scaleValue(v, ratio)
    return out
  }
  return {}
}

export function draftServing(d: EntryDraft): Serving {
  const opt = portionOption(d)
  const g = draftGrams(d)
  const value = g && d.reference?.basis !== 'per-serving' ? (g.certainty === 'verified' ? verified(roundAmount(g.grams)) : estimated(roundAmount(g.grams))) : undefined
  // A per-100 ml reference measures volume: the canonical amount is millilitres, not grams.
  const amount = value ? (d.reference?.basis === 'per-100ml' ? { millilitres: value } : { grams: value }) : {}
  if (opt && opt !== 'g') return { quantity: d.quantity, unit: 'serving', description: opt.label, ...amount }
  if (opt === 'g') return { quantity: d.quantity, unit: d.reference?.basis === 'per-100ml' ? 'ml' : 'g', ...amount }
  const unit = d.portion.type === 'unit' ? d.portion.unit : 'serving'
  return { quantity: d.quantity, unit, ...amount }
}

/**
 * Build a journal entry from a draft. `prior` is the entry being edited (or
 * re-logged): its identity and provenance carry over unchanged.
 */
export function draftToEntry(d: EntryDraft, prior?: JournalEntry): NewJournalEntry {
  const seed = buildManualEntry({
    name: d.name,
    kind: d.kind,
    quantity: d.quantity,
    unit: 'serving',
    consumedAt: d.consumedAt,
    nutrients: {},
    fromLabel: d.fromLabel,
    activityTiming: d.activityTiming,
    identity: prior ? undefined : d.identity,
  })
  const food = prior ? { ...prior.food, name: d.name.trim() } : seed.food
  if (d.brand?.trim()) food.brand = d.brand.trim()

  const provenance: Provenance[] = prior ? [...prior.provenance] : seed.provenance.filter((p) => p.id !== 'manual')
  const add = (p: Provenance) => {
    if (!provenance.some((q) => q.id === p.id)) provenance.push(p)
  }
  const reference = d.manual ? manualReference(d) : d.reference
  if (reference && !d.manual) add(reference.provenance)
  const fluid = draftFluid(d)
  const fluidSource = fluid?.source === 'portion' && reference && !d.manual ? reference.provenance.id : 'manual'
  // Unchanged since it was recorded: keep the original value and certainty.
  const unchanged = fluid?.source === 'scaled' && d.fluidPer && d.quantity === d.fluidPer.quantity && samePortion(d.portion, d.fluidPer.portion) ? prior?.hydration : undefined
  const hydration =
    unchanged ??
    (fluid
      ? {
          fluidMl:
            fluid.certainty === 'verified' || (fluid.source === 'typed' && d.fromLabel)
              ? verified(fluid.ml, fluidSource)
              : estimated(fluid.ml, { provenanceId: fluidSource }),
        }
      : undefined)
  if (d.manual || (hydration?.fluidMl.status !== 'unknown' && hydration?.fluidMl.provenanceId === 'manual') || provenance.length === 0) {
    const m = manualProvenance()
    if (d.fromLabel) m.note = 'Copied from a nutrition label by the user'
    add(m)
  }
  if (reference?.source === 'usda-fdc' && !food.externalIds?.some((x) => x.source === 'usda-fdc') && reference.provenance.reference) {
    food.externalIds = [...(food.externalIds ?? []), { source: 'usda-fdc', id: reference.provenance.reference.replace(/^FNDDS /, '') }]
  }

  return {
    kind: d.kind,
    food,
    consumedAt: d.consumedAt,
    occasion: d.occasion,
    serving: draftServing(d),
    nutrients: draftNutrients(d),
    hydration,
    reference,
    provenance,
    activity: d.activityTiming ? { ...prior?.activity, timing: d.activityTiming } : undefined,
    notes: prior?.notes,
    photoId: prior?.photoId,
  }
}

/**
 * When the user overrides values on a food with a reference, the typed totals
 * become the new reference (per 100 g of the same portion), so later edits
 * still rescale. Without a known weight the reference is dropped.
 */
export function manualReference(d: EntryDraft): FoodReference | undefined {
  if (!d.reference || !d.manual) return undefined
  const g = draftGrams(d)
  if (!g || !(g.grams > 0)) return undefined
  const factor = d.reference.basis === 'per-serving' ? 1 / g.grams : 100 / g.grams
  const nutrients: NutrientProfile = {}
  for (const [k, v] of Object.entries(draftNutrients(d)) as [NutrientKey, QuantifiedValue][]) {
    if (v.status === 'unknown') continue
    const amount = roundAmount(v.amount * factor)
    nutrients[k] = v.status === 'verified' ? verified(amount, 'manual') : estimated(amount, { provenanceId: 'manual' })
  }
  const provenance = manualProvenance()
  if (d.fromLabel) provenance.note = 'Copied from a nutrition label by the user'
  return { ...d.reference, nutrients, provenance }
}

/** Draft for editing or re-logging an existing entry. */
export function draftFromEntry(e: JournalEntry): EntryDraft {
  let portion: PortionChoice = { type: 'unit', unit: e.serving.unit }
  let quantity = e.serving.quantity
  if (e.reference) {
    const i = e.reference.servings.findIndex((s) => s.label === e.serving.description)
    if (i >= 0) portion = { type: 'option', index: i }
    else if (e.serving.unit === 'g' || (e.serving.unit === 'ml' && e.reference.basis === 'per-100ml')) portion = { type: 'g' }
    else if (!e.serving.description && (massUnitToGrams(1, e.serving.unit) !== null || (e.reference.basis === 'per-100ml' && volumeUnitToMl(1, e.serving.unit) !== null))) {
      // Weighed or measured in oz, lb, kg, fl oz…: keep the unit it was recorded in.
      portion = { type: 'unit', unit: e.serving.unit }
    } else {
      const g = massUnitToGrams(e.serving.quantity, e.serving.unit) ?? (e.serving.grams?.status !== 'unknown' ? e.serving.grams?.amount : undefined)
      if (g !== undefined && g !== null) {
        portion = { type: 'g' }
        quantity = roundAmount(g)
      }
    }
  }
  const fluid = e.hydration?.fluidMl
  const recorded = fluid && fluid.status !== 'unknown' ? fluid.amount : undefined
  return {
    kind: e.kind === 'drink' ? 'drink' : 'food',
    name: e.food.name,
    brand: e.food.brand,
    quantity,
    portion,
    consumedAt: e.consumedAt,
    occasion: e.occasion,
    reference: e.reference,
    fromLabel: false,
    base: e.reference ? undefined : { nutrients: e.nutrients, quantity: e.serving.quantity, unit: e.serving.unit },
    // A drink recorded without fluid stays without it: editing never backfills.
    ...(recorded !== undefined && quantity > 0 ? { fluidPer: { ml: recorded, quantity, portion } } : e.kind === 'drink' ? { fluidMl: '' } : {}),
    activityTiming: e.activity?.timing,
  }
}

/** Draft from a reference food (product, label scan or generic record). */
export function draftFromReference(
  name: string,
  reference: FoodReference | undefined,
  opts: { brand?: string; identity?: ConfirmedIdentity; kind?: EntryKind; consumedAt?: string; system?: MeasurementSystem } = {},
): EntryDraft {
  const consumedAt = opts.consumedAt ?? new Date().toISOString()
  const hasServing = reference && reference.servings.length > 0
  // Without a stated serving: 100 g / 250 mL, or 3 oz / 8 fl oz in US units (only with a known system).
  const measure = reference && !hasServing && reference.basis !== 'per-serving' && opts.system ? defaultMeasure(opts.system, reference.basis) : null
  return {
    kind: opts.kind ?? (reference?.drink || reference?.basis === 'per-100ml' ? 'drink' : 'food'),
    name,
    brand: opts.brand,
    quantity: hasServing ? defaultPortionQuantity(reference.servings[defaultPortionIndex(reference.servings)].label) : measure ? measure.quantity : reference ? 100 : 1,
    portion: hasServing ? { type: 'option', index: defaultPortionIndex(reference.servings) } : measure && measure.unit !== 'g' && measure.unit !== 'ml' ? { type: 'unit', unit: measure.unit } : reference ? { type: 'g' } : { type: 'unit', unit: 'serving' },
    consumedAt,
    occasion: occasionFor(consumedAt),
    reference,
    fromLabel: false,
    identity: opts.identity,
  }
}
