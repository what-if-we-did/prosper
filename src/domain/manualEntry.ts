import type { ActivityTiming, EntryKind, NewJournalEntry, ServingUnit } from './journal'
import type { NutrientKey, NutrientProfile } from './nutrients'
import { manualProvenance } from './provenance'
import { estimated, unknown, verified, type QuantifiedValue } from './values'

export interface ManualEntryInput {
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

  return {
    kind: input.kind,
    food: { name: input.name.trim(), identification: { method: 'manual', status: 'confirmed' } },
    consumedAt: input.consumedAt,
    serving: { quantity: input.quantity, unit: input.unit },
    nutrients,
    hydration: fluid && fluid.status !== 'unknown' ? { fluidMl: fluid } : undefined,
    provenance: [prov],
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
