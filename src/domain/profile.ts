/**
 * Personal profile (1E). Every field is optional and stored only on this
 * device. Nothing here calculates requirements, targets or deficiencies:
 * 1F builds on `referenceInputs`, which reports unknown values as unknown
 * instead of filling in adult defaults.
 */
import { NUTRIENTS, type NutrientKey } from './nutrients'

export type Sex = 'female' | 'male' | 'unspecified'
export type ActivityLevel = 'light' | 'moderate' | 'very' | 'athlete'
export type WellnessGoal = 'wellness' | 'balanced' | 'energy' | 'habits' | 'hydration' | 'strength' | 'performance' | 'awareness'

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  light: 'Lightly active',
  moderate: 'Moderately active',
  very: 'Very active',
  athlete: 'Competitive athlete',
}

export type AthleticLevel = 'competitive' | 'recreational' | 'occasional'
export type ActivityKind = 'competitive-sport' | 'recreational-sport' | 'strength' | 'endurance' | 'fitness' | 'multi-sport'

export const ATHLETIC_LEVEL_LABELS: Record<AthleticLevel, string> = {
  competitive: 'Competitive athlete',
  recreational: 'Recreational athlete',
  occasional: 'I exercise now and then',
}

export const ACTIVITY_KIND_LABELS: Record<ActivityKind, string> = {
  'competitive-sport': 'Competitive sports',
  'recreational-sport': 'Recreational sports',
  strength: 'Strength training',
  endurance: 'Endurance training',
  fitness: 'General fitness',
  'multi-sport': 'Several sports',
}

export const GOAL_LABELS: Record<WellnessGoal, string> = {
  wellness: 'General health and wellness',
  balanced: 'Balanced nutrition',
  energy: 'Consistent energy',
  habits: 'Healthy eating habits',
  hydration: 'Hydration',
  strength: 'Strength and recovery',
  performance: 'Athletic performance',
  awareness: 'Nutritional awareness',
}

export const DIETARY_PREFERENCES = ['Vegetarian', 'Vegan', 'Pescatarian', 'Plant-forward', 'Halal', 'Kosher', 'Gluten-free', 'Dairy-free'] as const

/** Nutrients offered as "of particular interest" (all are tracked anyway). */
export const INTEREST_NUTRIENTS: NutrientKey[] = ['protein', 'carbohydrate', 'fiber', 'sugars', 'sodium', 'potassium', 'calcium', 'iron', 'magnesium', 'zinc', 'vitaminD', 'vitaminC', 'vitaminB12', 'folate']

export interface Profile {
  /** Preferred first name or nickname, for the greeting. */
  name?: string
  ageYears?: number
  /** For nutritional reference values only. */
  sex: Sex
  heightCm?: number
  weightKg?: number
  startingWeightKg?: number
  activity?: ActivityLevel
  /** Shows training-specific options (training context when logging). */
  athleteMode: boolean
  /**
   * 1G: show exercise nutrition context (Fueling) without identifying as a
   * competitive athlete. Fueling is shown when this or athleteMode is on.
   */
  exerciseContext?: boolean
  /** 1G: how the person describes their activity (optional). */
  athleticLevel?: AthleticLevel
  /** 1G: kinds of activity (optional, several allowed). */
  activityKinds?: ActivityKind[]
  /** 1G: sports and activities, e.g. "Wrestling", "Track". Offered when adding sessions. */
  sports?: string[]
  goals: WellnessGoal[]
  dietaryPreferences: string[]
  /** Entered by the user, e.g. "peanuts", "lactose". */
  restrictions: string[]
  nutrientsOfInterest: NutrientKey[]
  updatedAt: string
}

export const EMPTY_PROFILE: Profile = { sex: 'unspecified', athleteMode: false, goals: [], dietaryPreferences: [], restrictions: [], nutrientsOfInterest: [], updatedAt: '' }

export const LIMITS = {
  ageYears: [5, 120],
  heightCm: [50, 250],
  weightKg: [15, 350],
} as const

export type ProfileErrors = Partial<Record<'ageYears' | 'heightCm' | 'weightKg' | 'startingWeightKg' | 'name', string>>

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const strings = (v: unknown, max = 20): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string').map((s) => s.trim().slice(0, 60)).filter(Boolean))].slice(0, max) : []

function inRange(v: unknown, [min, max]: readonly [number, number]): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined
}

/** Check user input; out-of-range numbers are errors, never silently replaced. */
export function validateProfile(p: Profile): ProfileErrors {
  const e: ProfileErrors = {}
  if (p.ageYears !== undefined && (!Number.isInteger(p.ageYears) || inRange(p.ageYears, LIMITS.ageYears) === undefined)) e.ageYears = `Enter whole years between ${LIMITS.ageYears[0]} and ${LIMITS.ageYears[1]}, or leave blank.`
  if (p.heightCm !== undefined && inRange(p.heightCm, LIMITS.heightCm) === undefined) e.heightCm = 'That height looks out of range.'
  if (p.startingWeightKg !== undefined && inRange(p.startingWeightKg, LIMITS.weightKg) === undefined) e.startingWeightKg = 'That starting weight looks out of range.'
  if (p.weightKg !== undefined && inRange(p.weightKg, LIMITS.weightKg) === undefined) e.weightKg = 'That weight looks out of range.'
  if (p.name && p.name.length > 40) e.name = 'Keep the name under 40 characters.'
  return e
}

/**
 * Normalise a stored or restored profile. Unknown fields are dropped and
 * invalid values become "not given" (never a default). Returns null when the
 * value is not a profile at all.
 */
export function parseProfile(v: unknown): Profile | null {
  if (!isObj(v)) return null
  const name = typeof v.name === 'string' && v.name.trim() ? v.name.trim().slice(0, 40) : undefined
  const age = inRange(v.ageYears, LIMITS.ageYears)
  return {
    ...(name ? { name } : {}),
    ...(age !== undefined && Number.isInteger(age) ? { ageYears: age } : {}),
    sex: v.sex === 'female' || v.sex === 'male' ? v.sex : 'unspecified',
    ...(inRange(v.heightCm, LIMITS.heightCm) !== undefined ? { heightCm: v.heightCm as number } : {}),
    ...(age !== undefined && Number.isInteger(age) && age >= 18 && inRange(v.startingWeightKg, LIMITS.weightKg) !== undefined ? { startingWeightKg: v.startingWeightKg as number } : {}),
    ...(inRange(v.weightKg, LIMITS.weightKg) !== undefined ? { weightKg: v.weightKg as number } : {}),
    ...(typeof v.activity === 'string' && v.activity in ACTIVITY_LABELS ? { activity: v.activity as ActivityLevel } : {}),
    athleteMode: v.athleteMode === true,
    ...(v.exerciseContext === true ? { exerciseContext: true } : {}),
    ...(typeof v.athleticLevel === 'string' && v.athleticLevel in ATHLETIC_LEVEL_LABELS ? { athleticLevel: v.athleticLevel as AthleticLevel } : {}),
    ...(Array.isArray(v.activityKinds) ? { activityKinds: strings(v.activityKinds).filter((k): k is ActivityKind => k in ACTIVITY_KIND_LABELS) } : {}),
    ...(Array.isArray(v.sports) ? { sports: strings(v.sports, 12) } : {}),
    goals: strings(v.goals).filter((g): g is WellnessGoal => g in GOAL_LABELS),
    dietaryPreferences: strings(v.dietaryPreferences),
    restrictions: strings(v.restrictions, 30),
    nutrientsOfInterest: strings(v.nutrientsOfInterest).filter((k): k is NutrientKey => k in NUTRIENTS),
    updatedAt: typeof v.updatedAt === 'string' ? v.updatedAt : '',
  }
}

export type LifeStage = 'adolescent' | 'adult' | 'unknown'

/** Adolescent below 18. Without an age the stage is unknown — never assumed adult. */
export function lifeStage(p: Profile | null | undefined): LifeStage {
  if (p?.ageYears === undefined) return 'unknown'
  return p.ageYears < 18 ? 'adolescent' : 'adult'
}

/**
 * What 1F may use to choose reference values. Missing information is
 * reported as null / 'unspecified' so callers must handle it explicitly.
 */
export function referenceInputs(p: Profile | null | undefined) {
  return {
    ageYears: p?.ageYears ?? null,
    lifeStage: lifeStage(p),
    sex: p?.sex ?? 'unspecified',
    heightCm: p?.heightCm ?? null,
    weightKg: p?.weightKg ?? null,
    activity: p?.activity ?? null,
    athlete: p?.athleteMode ?? false,
  }
}

/** Split a comma- or line-separated list the user typed. */
export const splitList = (text: string) => strings(text.split(/[,;\n]/), 30)

export const CM_PER_IN = 2.54
export const KG_PER_LB = 0.45359237

/**
 * Apply a profile form's edits over the latest stored profile (BUG-07):
 * only fields that differ between the form's starting point (`base`) and what
 * was submitted (`edited`) are taken from the form; every other field keeps
 * its latest stored value, so a change made elsewhere while the form was open
 * (a nutrient pinned in Insights, another tab) is not overwritten.
 */
export function applyProfileEdits(current: Profile, base: Profile, edited: Profile): Profile {
  const out: Record<string, unknown> = { ...current }
  const keys = new Set([...Object.keys(base), ...Object.keys(edited)])
  keys.delete('updatedAt')
  for (const k of keys) {
    const b = (base as unknown as Record<string, unknown>)[k]
    const e = (edited as unknown as Record<string, unknown>)[k]
    if (JSON.stringify(b) === JSON.stringify(e)) continue
    if (e === undefined) delete out[k]
    else out[k] = e
  }
  return out as unknown as Profile
}
