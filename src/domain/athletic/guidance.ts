/**
 * Athletic fueling guidance engine (1G). Deterministic and pure: the same
 * profile and session always give the same guidance. 1H is expected to
 * consume `evaluateGuidance` / `dailyGuidance` rather than re-deriving rules.
 *
 * Separation kept on purpose:
 *  - guidance.json holds published sports-nutrition guidance with sources;
 *  - DRI reference values (dri/) are never changed or replaced by it;
 *  - recorded intake is computed elsewhere (timeline.ts) and only shown
 *    beside guidance, never scored against it.
 */
import data from './guidance.json'
import type { Profile } from '../profile'
import type { Intensity, Occurrence } from './schedule'
import { isTrainingSession, NON_TRAINING } from './schedule'

export type Population = 'adult' | 'adolescent' | 'child' | 'unknown'
export type Phase = 'before' | 'during' | 'after' | 'day'
export type Topic = 'carbohydrate' | 'protein' | 'fluid' | 'sodium' | 'comfort' | 'general'

export interface RuleAmount {
  low?: number
  high: number
  unit: 'g' | 'mL' | 'g/h' | 'L/h' | 'g/day'
  perKg: boolean
  upTo?: boolean
  nutrient: 'carbohydrate' | 'protein' | 'fluids'
  /** Absolute alternative stated by the source (e.g. "15–25 g"). */
  alternative?: string
}

export interface RuleConditions {
  durationOverMin?: number
  durationUnderMin?: number
  durationMinMin?: number
  durationMaxMin?: number
  intensities?: Intensity[]
  excludeIntensities?: Intensity[]
  heat?: boolean
  nextSessionWithinHours?: number
}

export interface Evidence {
  source: string
  fixture: string
}

export interface GuidanceRule {
  id: string
  phase: Phase
  topic: Topic
  populations: Population[]
  when: RuleConditions
  amount?: RuleAmount
  timing?: string
  title: string
  text: string
  evidence: Evidence[]
  limitations: string[]
}

export const GUIDANCE_VERSION: string = data.version
export const RULES = data.rules as GuidanceRule[]
export const POPULATIONS = data.populations as Record<Population, { label: string; basis: string; minAge?: number; maxAge?: number }>
export const WINDOWS = data.windows as { beforeHours: number; afterHours: number; basis: string }
export const NOT_IMPLEMENTED = data.notImplemented as { topic: string; reason: string }[]

/**
 * Which guidance population a profile belongs to. Missing age is "unknown"
 * (never assumed adult); the adult population starts at 19, so 18-year-olds
 * keep adolescent guidance.
 */
export function athleticPopulation(profile: Profile | null | undefined): Population {
  const age = profile?.ageYears
  if (age === undefined) return 'unknown'
  if (age >= 19) return 'adult'
  if (age >= 13) return 'adolescent'
  return 'child'
}

/** Whether exercise-nutrition features are shown for this profile. */
export const athleticEnabled = (p: Profile | null | undefined): boolean => Boolean(p && (p.athleteMode || p.exerciseContext))

export interface SessionContext {
  durationMin: number
  intensity?: Intensity
  heat: boolean
  /** Hours from this session's end to the next fuel-demanding session's start, if any. */
  hoursToNextSession?: number
}

export interface ComputedAmount {
  low?: number
  high: number
  unit: string
  upTo?: boolean
  /** How it was worked out, in words. */
  calculation: string
}

export interface GuidanceItem {
  rule: GuidanceRule
  /** "population": published range for your group; "education": general information. */
  kind: 'population' | 'education'
  /** Per-kg ranges multiplied by the profile weight (adults only), or the published per-hour range. */
  amount?: ComputedAmount
  /** Shown when a per-kg amount could not be personalised (no weight). */
  perKgText?: string
  /** Which inputs made this rule apply. */
  why: string[]
}

export type SuppressionReason = 'population' | 'age-missing' | 'conditions'

export interface Suppressed {
  rule: GuidanceRule
  reason: SuppressionReason
}

export interface GuidanceResult {
  population: Population
  items: GuidanceItem[]
  /** Rules for this phase that were not shown, and why (for "About this guidance"). */
  suppressed: Suppressed[]
}

const round = (n: number, unit: string) => (unit === 'L/h' ? Math.round(n * 10) / 10 : unit === 'mL' ? Math.round(n / 10) * 10 : Math.round(n))

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(n)
}

/** Render a published amount as text, e.g. "1–4 g per kg". */
export function perKgLabel(a: RuleAmount): string {
  const range = a.low !== undefined ? `${fmtNum(a.low)}–${fmtNum(a.high)}` : `up to ${fmtNum(a.high)}`
  const unit = a.unit === 'g/h' ? 'g per kg per hour' : a.unit === 'g/day' ? 'g per kg per day' : `${a.unit} per kg`
  return a.perKg ? `${range} ${unit}` : `${range} ${a.unit === 'g/h' ? 'g per hour' : a.unit === 'L/h' ? 'L per hour' : a.unit}`
}

function computeAmount(a: RuleAmount, weightKg: number | undefined): ComputedAmount | undefined {
  if (!a.perKg) {
    return { ...(a.low !== undefined ? { low: a.low } : {}), high: a.high, unit: a.unit, ...(a.upTo ? { upTo: true } : {}), calculation: 'Published range, the same for everyone in this group.' }
  }
  if (weightKg === undefined) return undefined
  const unit = a.unit === 'g/h' ? 'g/h' : a.unit === 'g/day' ? 'g/day' : a.unit
  const low = a.low !== undefined ? round(a.low * weightKg, unit) : undefined
  return {
    ...(low !== undefined ? { low } : {}),
    high: round(a.high * weightKg, unit),
    unit,
    calculation: `${perKgLabel(a)} × your profile weight (${Math.round(weightKg * 10) / 10} kg)${unit === 'mL' ? ', rounded to 10 mL' : ', rounded'}.`,
  }
}

function conditionsMet(c: RuleConditions, s: SessionContext, phase: Phase): { ok: boolean; why: string[] } {
  const why: string[] = []
  if (phase === 'day') return { ok: true, why }
  const d = s.durationMin
  if (c.durationOverMin !== undefined) {
    if (!(d > c.durationOverMin)) return { ok: false, why }
    why.push(`Duration ${d} min (over ${c.durationOverMin} min)`)
  }
  if (c.durationUnderMin !== undefined) {
    if (!(d < c.durationUnderMin)) return { ok: false, why }
    why.push(`Duration ${d} min (under ${c.durationUnderMin} min)`)
  }
  if (c.durationMinMin !== undefined || c.durationMaxMin !== undefined) {
    if ((c.durationMinMin !== undefined && d < c.durationMinMin) || (c.durationMaxMin !== undefined && d > c.durationMaxMin)) return { ok: false, why }
    why.push(`Duration ${d} min (${c.durationMinMin ?? 0}–${c.durationMaxMin ?? '∞'} min)`)
  }
  if (c.intensities) {
    if (!s.intensity || !c.intensities.includes(s.intensity)) return { ok: false, why }
    why.push(`Intensity: ${s.intensity}`)
  }
  if (c.excludeIntensities && s.intensity && c.excludeIntensities.includes(s.intensity)) return { ok: false, why }
  if (c.heat) {
    if (!s.heat) return { ok: false, why }
    why.push('Hot or humid conditions noted')
  }
  if (c.nextSessionWithinHours !== undefined) {
    if (s.hoursToNextSession === undefined || s.hoursToNextSession >= c.nextSessionWithinHours) return { ok: false, why }
    why.push(`Next session starts ${Math.round(s.hoursToNextSession * 10) / 10} h after this one ends`)
  }
  return { ok: true, why }
}

function evaluateRules(rules: readonly GuidanceRule[], profile: Profile | null | undefined, s: SessionContext, phase: Phase): GuidanceResult {
  const population = athleticPopulation(profile)
  const weight = population === 'adult' ? profile?.weightKg : undefined
  const items: GuidanceItem[] = []
  const suppressed: Suppressed[] = []
  for (const rule of rules) {
    if (rule.phase !== phase) continue
    if (!rule.populations.includes(population)) {
      suppressed.push({ rule, reason: population === 'unknown' ? 'age-missing' : 'population' })
      continue
    }
    const { ok, why } = conditionsMet(rule.when, s, phase)
    if (!ok) {
      suppressed.push({ rule, reason: 'conditions' })
      continue
    }
    const popWhy = population === 'unknown' ? 'Age not provided: general guidance only' : `Age group: ${POPULATIONS[population].label}`
    const item: GuidanceItem = { rule, kind: rule.amount ? 'population' : 'education', why: [popWhy, ...why] }
    if (rule.amount) {
      const amount = computeAmount(rule.amount, weight)
      if (amount) item.amount = amount
      else item.perKgText = perKgLabel(rule.amount)
      if (rule.amount.perKg) item.why.push(weight !== undefined ? 'Profile weight' : 'No weight in your profile, so the amount is shown per kg')
    }
    items.push(item)
  }
  return { population, items, suppressed }
}

/** Guidance for one phase of a session. Rest days and recovery sessions get none. */
export function evaluateGuidance(profile: Profile | null | undefined, s: SessionContext & { type?: Occurrence['type'] }, phase: Exclude<Phase, 'day'>, rules: readonly GuidanceRule[] = RULES): GuidanceResult {
  if (s.type && NON_TRAINING.has(s.type)) return { population: athleticPopulation(profile), items: [], suppressed: [] }
  return evaluateRules(rules, profile, s, phase)
}

/** Daily-context guidance (not tied to a session). */
export function dailyGuidance(profile: Profile | null | undefined, rules: readonly GuidanceRule[] = RULES): GuidanceResult {
  return evaluateRules(rules, profile, { durationMin: 0, heat: false }, 'day')
}

/** Session context for an occurrence, including spacing to the next fuel-demanding session. */
export function sessionContext(o: Occurrence, all: readonly Occurrence[]): SessionContext & { type: Occurrence['type'] } {
  const next = all.find((n) => n.key !== o.key && isTrainingSession(n) && n.intensity !== 'light' && n.start >= o.end)
  return {
    type: o.type,
    durationMin: o.durationMin,
    intensity: o.intensity,
    heat: o.heat,
    ...(next ? { hoursToNextSession: (next.start - o.end) / 3_600_000 } : {}),
  }
}

/** Sessions shorter than this many minutes apart get "closely spaced" wording in the timeline. */
export const CLOSE_SPACING_HOURS = 8
