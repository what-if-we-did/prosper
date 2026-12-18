import type { ActivityTiming, FoodKind as EntryKind, NewJournalEntry, ServingUnit } from './journal'
import type { NutrientKey, NutrientProfile } from './nutrients'
import { manualProvenance, type Provenance } from './provenance'
import { estimated, unknown, verified, type QuantifiedValue } from './values'

/** How the food was identified before the user confirmed it in the form. */
export type ConfirmedIdentity =
  | { method: 'recognition'; labelId: string; confidence: number; modelId: string; modelVersion?: string; f101?: string }
  | { method: 'barcode'; gtin: string; format?: string }
  /** Picked from food search (a generic USDA food, a saved product or a previous entry). */
  | { method: 'search'; source: string; id: string; gtin?: string }

export interface ManualEntryInput {
  identity?: ConfirmedIdentity
  name: string
  kind: EntryKind
  quantity: number
  unit: ServingUnit
  consumedAt: string
  /** Raw form strings; blank means unknown. */
  nutrients: Partial<Record<NutrientKey, string>>
  fluidMl?: string
  /** True when the user copied values from a nutrition label. */
  fromLabel: boolean
  activityTiming?: ActivityTiming
}

/** Parse a form field. Blank or invalid → unknown, never zero. */
export function parseAmount(raw: string | undefined, fromLabel: boolean, provenanceId: string): QuantifiedValue {
  const text = raw?.trim()
  if (!text) return unknown()
  const n = Number(text.replace(',', '.'))
  if (!Number.isFinite(n) || n < 0) return unknown('invalid input')
  return fromLabel ? verified(n, provenanceId) : estimated(n, { provenanceId })
}

export function buildManualEntry(input: ManualEntryInput): NewJournalEntry {
  const prov = manualProvenance()
  if (input.fromLabel) prov.note = 'Copied from a nutrition label by the user'

  const nutrients: NutrientProfile = {}
  for (const [key, raw] of Object.entries(input.nutrients) as [NutrientKey, string][]) {
    const v = parseAmount(raw, input.fromLabel, prov.id)
    if (v.status !== 'unknown') nutrients[key] = v
  }

  const fluid = input.fluidMl !== undefined ? parseAmount(input.fluidMl, input.fromLabel, prov.id) : undefined

  const provenance: Provenance[] = [prov]
  const food: NewJournalEntry['food'] = { name: input.name.trim(), identification: { method: 'manual', status: 'confirmed' } }
  const id = input.identity
  if (id?.method === 'recognition') {
    // The user confirmed (or corrected) a suggestion; the model's confidence is kept for the record.
    food.identification = { method: 'recognition', status: 'confirmed', confidence: id.confidence }
    // Food-101 dishes keep their Food-101 class (as in 1B/1C); every label also has its Prosper vocabulary id.
    food.externalIds = id.f101 ? [{ source: 'food-101', id: id.f101 }] : []
    food.externalIds.push({ source: 'prosper-recognition', id: id.labelId })
    provenance.push({
      id: 'recognition',
      method: 'recognition',
      source: 'on-device-model',
      reference: id.modelId,
      sourceVersion: id.modelVersion,
      confidence: id.confidence,
      retrievedAt: new Date().toISOString(),
      note: 'Identification only; no nutrient values come from recognition',
    })
  } else if (id?.method === 'search') {
    food.identification = { method: 'search', status: 'confirmed' }
    if (id.gtin) food.gtin = id.gtin
  } else if (id?.method === 'barcode') {
    food.gtin = id.gtin
    food.identification = { method: 'barcode', status: 'confirmed' }
    provenance.push({
      id: 'barcode',
      method: 'barcode',
      source: 'on-device-scan',
      reference: id.gtin,
      retrievedAt: new Date().toISOString(),
      note: id.format ? `Scanned ${id.format}` : undefined,
    })
  }

  return {
    kind: input.kind,
    food,
    consumedAt: input.consumedAt,
    serving: { quantity: input.quantity, unit: input.unit },
    nutrients,
    hydration: fluid && fluid.status !== 'unknown' ? { fluidMl: fluid } : undefined,
    provenance,
    activity: input.activityTiming ? { timing: input.activityTiming } : undefined,
  }
}

/** A glass of water: volume is what the user chose, so it is verified. */
export function buildWaterEntry(ml: number, consumedAt = new Date().toISOString()): NewJournalEntry {
  const prov = manualProvenance()
  return {
    kind: 'drink',
    food: { name: 'Water', identification: { method: 'manual', status: 'confirmed' } },
    consumedAt,
    serving: { quantity: ml, unit: 'ml', millilitres: verified(ml, prov.id) },
    // Plain water is a genuine, known zero for energy and macronutrients.
    nutrients: {
      energy: verified(0, prov.id),
      protein: verified(0, prov.id),
      carbohydrate: verified(0, prov.id),
      fat: verified(0, prov.id),
      sugars: verified(0, prov.id),
    },
    hydration: { fluidMl: verified(ml, prov.id) },
    provenance: [prov],
  }
}
