/**
 * Nutritional reference engine (1F). Deterministic lookups in the
 * version-controlled DRI dataset (`dri.json`); no AI, no multipliers.
 *
 * Rules (see docs/NUTRITION_SCIENCE.md):
 * - Reference values are population planning references (RDA or AI), never
 *   individual clinical requirements. RDA, AI, UL, CDRR and AMDR are kept
 *   distinct and labelled as such.
 * - No age → no references. Ages below 9 are not supported (suppressed).
 * - Sex unspecified → a reference is shown only where the published value is
 *   the same for both sexes at that age; otherwise it is suppressed.
 * - Adolescent values are never replaced with adult ones: the age band
 *   comes from the age alone.
 * - Upper Intake Levels are only compared when the UL applies to total
 *   intake from food; ULs for supplements, synthetic or preformed forms are
 *   shown as information only.
 * - No energy targets of any kind.
 */
import data from './dri.json'
import manifest from './verification.json'
import { NUTRIENTS, type NutrientKey } from '../nutrients'
import type { Profile, Sex } from '../profile'
import { getSource, type Source, SOURCE_STATUS_LABELS, type SourceStatus } from '../sources/registry'

export type ReferenceKey = NutrientKey | 'fluids'
export type IntakeType = 'RDA' | 'AI'

export const INTAKE_TYPE_LABELS: Record<IntakeType | 'UL' | 'CDRR' | 'AMDR', string> = {
  RDA: 'Recommended Dietary Allowance',
  AI: 'Adequate Intake',
  UL: 'Tolerable Upper Intake Level',
  CDRR: 'Chronic Disease Risk Reduction intake',
  AMDR: 'Acceptable Macronutrient Distribution Range',
}

export type { Source }

interface Band {
  id: string
  min: number
  max: number
}

type SixValues = [number, number, number, number, number, number]
interface RawNutrient {
  intake: { type: IntakeType; male: SixValues; female: SixValues; approximate?: string }
  perKg?: { type: IntakeType; values: SixValues; equation: string }
  ul?: { values: SixValues; appliesTo: 'total' | 'supplemental' | 'synthetic' | 'preformed'; comparable: boolean; note?: string }
  cdrr?: { values: SixValues; note: string }
  sources: string[]
  form?: string
  limitations?: string[]
  factSheet?: string
}

const BANDS = data.bands as Band[]
const RAW = data.nutrients as unknown as Record<string, RawNutrient>

export const DRI_DATASET = { version: data.version, compiled: data.compiled, scope: data.scope }

export type VerificationStatus = SourceStatus
export const VERIFICATION_LABELS = SOURCE_STATUS_LABELS
export interface Verification {
  status: VerificationStatus
  evidence: string
  date: string
}
interface ManifestItem {
  status: VerificationStatus
  evidence: string
  pendingBands?: string[]
}
const MANIFEST = manifest as unknown as {
  datasetVersion: string
  verifiedOn: string
  nutrients: Record<string, { intake: ManifestItem; perKg?: ManifestItem; ul?: ManifestItem; cdrr?: ManifestItem }>
  amdr: ManifestItem
}
if (MANIFEST.datasetVersion !== data.version) throw new Error('verification.json does not match the DRI dataset version')
const verification = (m: ManifestItem | undefined): Verification =>
  m ? { status: m.status, evidence: m.evidence, date: MANIFEST.verifiedOn } : { status: 'pending', evidence: 'No verification record.', date: '' }

/** Verification record of a nutrient's intake reference (manifest tied to the dataset version). */
export const intakeVerification = (key: ReferenceKey): Verification => verification(MANIFEST.nutrients[key]?.intake)
export const amdrVerification = (): Verification => verification(MANIFEST.amdr)
export const MIN_SUPPORTED_AGE = BANDS[0].min

export const REFERENCE_KEYS = Object.keys(RAW) as ReferenceKey[]

/** Sources come from the central registry (`domain/sources`); dri.json only names their ids. */
export const source = (id: string): Source => getSource(id)

export const unitOf = (key: ReferenceKey): string => (key === 'fluids' ? 'mL' : NUTRIENTS[key].unit)

export type ProfileStatus =
  | { status: 'ok'; band: string; ageYears: number; sex: Sex; lifeStage: 'adolescent' | 'adult' }
  | { status: 'no-age' }
  | { status: 'unsupported-age'; ageYears: number }

/** Which reference population applies. Nothing is assumed for missing fields. */
export function referenceProfile(p: Profile | null | undefined): ProfileStatus {
  const age = p?.ageYears
  if (age === undefined) return { status: 'no-age' }
  const band = BANDS.find((b) => age >= b.min && age <= b.max)
  if (!band) return { status: 'unsupported-age', ageYears: age }
  return { status: 'ok', band: band.id, ageYears: age, sex: p?.sex ?? 'unspecified', lifeStage: age < 19 ? 'adolescent' : 'adult' }
}

export interface UpperLimit {
  value: number
  /** True only when the UL applies to total intake including food. */
  comparable: boolean
  appliesTo: 'total' | 'supplemental' | 'synthetic' | 'preformed'
  note?: string
}

export interface NutrientReference {
  key: ReferenceKey
  type: IntakeType
  value: number
  unit: string
  band: string
  /** `per-kg`: RDA per kilogram × the profile's weight. */
  basis: 'tabulated' | 'per-kg'
  equation?: string
  form?: string
  /** Set when the value is an approximate reference comparison (fluids: beverage portion of the total water AI). */
  approximate?: string
  ul?: UpperLimit & { verification: Verification }
  cdrr?: { value: number; note: string; verification: Verification }
  /** Source-verification of this value (1F.1 manifest). */
  verification: Verification
  sources: Source[]
  factSheet?: string
  limitations: string[]
  /** True when the value differs by sex (and the profile's sex was used). */
  sexSpecific: boolean
}

export type ReferenceResult =
  | { status: 'available'; reference: NutrientReference }
  | { status: 'none'; reason: string }
  | { status: 'suppressed'; reason: 'no-age' | 'unsupported-age' | 'needs-sex' | 'pending-verification'; message: string }

export const NO_REFERENCE = data.noReference as Partial<Record<ReferenceKey, string>>

const round = (v: number) => Math.round(v * 100) / 100

export function referenceFor(key: ReferenceKey, p: Profile | null | undefined): ReferenceResult {
  const raw = RAW[key]
  if (!raw) return { status: 'none', reason: NO_REFERENCE[key] ?? 'No Dietary Reference Intake applies to this nutrient.' }
  const mv = MANIFEST.nutrients[key]
  // Values not yet checked against an inspected authoritative source are not shown as comparisons.
  if (!mv || mv.intake.status === 'pending')
    return { status: 'suppressed', reason: 'pending-verification', message: 'The reference value for this nutrient has not yet been verified against the published tables, so it is not shown.' }
  const prof = referenceProfile(p)
  if (prof.status === 'no-age') return { status: 'suppressed', reason: 'no-age', message: 'Add your age in your profile to see reference values.' }
  if (prof.status === 'unsupported-age')
    return { status: 'suppressed', reason: 'unsupported-age', message: `Prosper's reference values cover ages ${MIN_SUPPORTED_AGE} and older.` }
  const i = BANDS.findIndex((b) => b.id === prof.band)
  const male = raw.intake.male[i]
  const female = raw.intake.female[i]
  const sexSpecific = male !== female
  const limitations = [...(raw.limitations ?? [])]
  let value: number
  let basis: NutrientReference['basis'] = 'tabulated'
  let equation: string | undefined
  if (raw.perKg && p?.weightKg !== undefined) {
    // The per-kilogram RDA is the same for both sexes, so sex is not needed here.
    value = Math.round(raw.perKg.values[i] * p.weightKg)
    basis = 'per-kg'
    equation = `${raw.perKg.values[i]} g/kg × ${round(p.weightKg)} kg (${raw.perKg.equation})`
  } else if (!sexSpecific) {
    value = male
  } else if (prof.sex === 'male' || prof.sex === 'female') {
    value = prof.sex === 'male' ? male : female
  } else {
    return { status: 'suppressed', reason: 'needs-sex', message: 'This reference differs for females and males. Choose a sex for reference values in your profile to see it.' }
  }
  return {
    status: 'available',
    reference: {
      key,
      type: basis === 'per-kg' ? raw.perKg!.type : raw.intake.type,
      ...(raw.intake.approximate ? { approximate: raw.intake.approximate } : {}),
      value,
      unit: unitOf(key),
      band: prof.band,
      basis,
      ...(equation ? { equation } : {}),
      ...(raw.form ? { form: raw.form } : {}),
      ...(raw.ul ? { ul: { value: raw.ul.values[i], comparable: raw.ul.comparable, appliesTo: raw.ul.appliesTo, ...(raw.ul.note ? { note: raw.ul.note } : {}), verification: verification(mv.ul) } } : {}),
      ...(raw.cdrr && !mv.cdrr?.pendingBands?.includes(prof.band) ? { cdrr: { value: raw.cdrr.values[i], note: raw.cdrr.note, verification: verification(mv.cdrr) } } : {}),
      verification: verification(basis === 'per-kg' ? mv.perKg : mv.intake),
      sources: raw.sources.map(source),
      ...(raw.factSheet ? { factSheet: raw.factSheet } : {}),
      limitations,
      sexSpecific: basis === 'per-kg' ? false : sexSpecific,
    },
  }
}

/** A UL for one age band: the same for females and males in the DRI tables. */
export interface BandUpperLimit extends UpperLimit {
  key: ReferenceKey
  unit: string
  band: string
  verification: Verification
  sources: Source[]
}

export type UpperLimitResult =
  | { status: 'available'; ul: BandUpperLimit }
  | { status: 'none' }
  | { status: 'suppressed'; reason: 'no-age' | 'unsupported-age' | 'pending-verification'; message: string }

/**
 * The UL for a profile's age band, without the intake reference (ULs don't
 * differ by sex, so sex isn't needed). No age → nothing; under 9 → nothing; a
 * UL not verified (or pending for that band) → nothing.
 */
export function upperLimitFor(key: ReferenceKey, p: Profile | null | undefined): UpperLimitResult {
  const raw = RAW[key]
  if (!raw?.ul) return { status: 'none' }
  const prof = referenceProfile(p)
  if (prof.status === 'no-age') return { status: 'suppressed', reason: 'no-age', message: 'Add your age in your profile to see upper-limit context.' }
  if (prof.status === 'unsupported-age') return { status: 'suppressed', reason: 'unsupported-age', message: `Upper-limit context covers ages ${MIN_SUPPORTED_AGE} and older.` }
  const mv = MANIFEST.nutrients[key]?.ul
  if (!mv || mv.status !== 'verified' || mv.pendingBands?.includes(prof.band))
    return { status: 'suppressed', reason: 'pending-verification', message: 'This upper limit has not been verified against the published tables, so it is not compared.' }
  const i = BANDS.findIndex((b) => b.id === prof.band)
  return {
    status: 'available',
    ul: {
      key,
      value: raw.ul.values[i],
      unit: unitOf(key),
      band: prof.band,
      comparable: raw.ul.comparable,
      appliesTo: raw.ul.appliesTo,
      ...(raw.ul.note ? { note: raw.ul.note } : {}),
      verification: verification(mv),
      sources: raw.sources.map(source),
    },
  }
}

export interface Amdr {
  protein: [number, number]
  carbohydrate: [number, number]
  fat: [number, number]
  stage: 'adolescent' | 'adult'
  sources: Source[]
  note: string
}

/** AMDRs depend on age only (4–18 vs adults); null without a supported age. */
export function amdrFor(p: Profile | null | undefined): Amdr | null {
  const prof = referenceProfile(p)
  if (prof.status !== 'ok') return null
  const stage = prof.lifeStage
  const a = data.amdr
  return {
    protein: a.protein[stage] as [number, number],
    carbohydrate: a.carbohydrate[stage] as [number, number],
    fat: a.fat[stage] as [number, number],
    stage,
    sources: a.sources.map(source),
    note: a.note,
  }
}

/** Plain-language description of the population whose references are shown. */
export function populationLabel(p: Profile | null | undefined): string {
  const prof = referenceProfile(p)
  if (prof.status !== 'ok') return 'No reference population (age not available)'
  const sex = prof.sex === 'female' ? 'females' : prof.sex === 'male' ? 'males' : 'sex not specified'
  return `Ages ${prof.band.replace('+', ' and older')} · ${sex}`
}
