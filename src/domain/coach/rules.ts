/**
 * Silent Nutrition Coach (1H): rule dataset and evidence resolution.
 *
 * The coach adds no nutritional science of its own. Each rule points at:
 *  - verified 1G athletic guidance (by rule id or by phase, evaluated with
 *    `evaluateGuidance` / `dailyGuidance` at run time);
 *  - the verified 1F DRI reference engine (`referenceFor`);
 *  - USDA food composition (registry source);
 *  - or a Prosper heuristic, which organises or ranks information and is
 *    labelled as such everywhere it is shown.
 */
import data from './coaching.json'
import { RULES as ATHLETIC_RULES, type Population } from '../athletic/guidance'
import { getSource, SOURCE_STATUS_LABELS } from '../sources/registry'

export type CoachTopic = 'balanced' | 'variety' | 'hydration' | 'energy' | 'timing' | 'recovery' | 'athletic' | 'nutrients'
export type CoachKind = 'activity' | 'meal' | 'nutrient' | 'pattern' | 'education'

export const TOPIC_LABELS: Record<CoachTopic, string> = {
  balanced: 'Everyday balanced nutrition',
  variety: 'Nutritional variety',
  hydration: 'Hydration',
  energy: 'Energy and nourishment',
  timing: 'Meal timing',
  recovery: 'Strength and recovery',
  athletic: 'Athletic fueling',
  nutrients: 'Specific nutrients',
}
export const TOPICS = Object.keys(TOPIC_LABELS) as CoachTopic[]

/**
 * Product ordering (not a medical risk ranking): 1 upcoming activity,
 * 2 current meal or snack, 3 chosen nutrients, 4 longer-term observations,
 * 5 general education.
 */
export const KIND_TIER: Record<CoachKind, number> = { activity: 1, meal: 2, nutrient: 3, pattern: 4, education: 5 }

export type EvidenceRef =
  | { type: 'athletic-rule'; id: string }
  | { type: 'athletic-phase'; phase: 'before' | 'during' | 'after' | 'day' }
  | { type: 'dri' }
  | { type: 'source'; id: string }
  | { type: 'heuristic'; id: string }

export interface CoachRule {
  id: string
  kind: CoachKind
  topics: CoachTopic[]
  populations: Population[]
  /** True when the rule may show a numerical comparison (adults only). */
  numeric: boolean
  insightsOnly?: boolean
  title: string
  summary: string
  evidence: EvidenceRef[]
  limitations: string[]
}

export interface Heuristic {
  value: unknown
  unit: string
  label: string
  basis: string
}

export const COACH_VERSION: string = data.version
export const COACH_RULES = data.rules as CoachRule[]
export const HEURISTICS = data.heuristics as Record<string, Heuristic>
export const COACH_SUPPRESSED = data.suppressed as { topic: string; reason: string }[]

export function coachRule(id: string): CoachRule {
  const r = COACH_RULES.find((x) => x.id === id)
  if (!r) throw new Error(`Unknown coaching rule ${id}`)
  return r
}

export const heuristic = <T = number>(id: string): T => {
  const h = HEURISTICS[id]
  if (!h) throw new Error(`Unknown heuristic ${id}`)
  return h.value as T
}

/** Evidence in words, for "About this suggestion". */
export interface ResolvedEvidence {
  kind: 'guidance' | 'reference' | 'composition' | 'heuristic'
  label: string
  detail: string
  status: string
  url?: string
}

export function resolveEvidence(e: EvidenceRef): ResolvedEvidence {
  switch (e.type) {
    case 'athletic-rule': {
      const r = ATHLETIC_RULES.find((x) => x.id === e.id)
      if (!r) throw new Error(`Unknown athletic rule ${e.id}`)
      const s = getSource(r.evidence[0].source)
      return { kind: 'guidance', label: `Fueling guidance: ${r.title}`, detail: `${s.organization}, ${s.title}`, status: s.status ? SOURCE_STATUS_LABELS[s.status] : '', url: s.url }
    }
    case 'athletic-phase':
      return { kind: 'guidance', label: `Fueling guidance (${e.phase === 'day' ? 'daily' : e.phase})`, detail: 'The verified 1G rules that apply to your age group and this session (see each item).', status: 'Each rule shows its own source status' }
    case 'dri':
      return { kind: 'reference', label: 'Dietary Reference Intakes', detail: 'NASEM DRI Summary Tables via Prosper\'s verified reference engine (567 values verified in 1F.1).', status: SOURCE_STATUS_LABELS.verified, url: getSource('nasem-tables').url }
    case 'source': {
      const s = getSource(e.id)
      return { kind: 'composition', label: s.title, detail: `${s.organization}. ${s.role}`, status: s.status ? SOURCE_STATUS_LABELS[s.status] : '', url: s.url }
    }
    case 'heuristic': {
      const h = HEURISTICS[e.id]
      if (!h) throw new Error(`Unknown heuristic ${e.id}`)
      return { kind: 'heuristic', label: `Prosper heuristic: ${h.label}`, detail: h.basis, status: 'Product heuristic, not scientific evidence' }
    }
  }
}
