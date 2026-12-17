import { describe, expect, it } from 'vitest'
import { EMPTY_PROFILE, type Profile } from '../profile'
import { AI_KEYS, BOUNDARIES, INTAKE_FIXTURES, RDA_KEYS, SODIUM_CDRR, UL_NOT_COMPARABLE, UL_TOTAL } from './fixtures'
import { amdrFor, NO_REFERENCE, REFERENCE_KEYS, referenceFor, referenceProfile, type ReferenceKey } from './references'

const p = (ageYears: number | undefined, sex: Profile['sex'] = 'unspecified', extra: Partial<Profile> = {}): Profile => ({
  ...EMPTY_PROFILE,
  ...(ageYears !== undefined ? { ageYears } : {}),
  sex,
  ...extra,
})

/** Pending verification (1F.1): suppressed, so excluded from value comparisons. */
const PENDING = ['carbohydrate', 'fiber', 'fluids']
const drop = (row: Record<string, number>) => Object.fromEntries(Object.entries(row).filter(([k]) => !PENDING.includes(k)))

const value = (key: string, prof: Profile) => {
  const r = referenceFor(key as ReferenceKey, prof)
  return r.status === 'available' ? r.reference.value : r.status
}

describe('DRI reference values (independent fixtures)', () => {
  it('covers every supported nutrient in every fixture', () => {
    for (const f of INTAKE_FIXTURES) expect(Object.keys(f.expected).sort()).toEqual([...REFERENCE_KEYS].sort())
  })

  it.each(INTAKE_FIXTURES)('age $age $sex matches the published tables', ({ age, sex, expected }) => {
    const prof = p(age, sex)
    const exp = drop(expected)
    const got = Object.fromEntries(Object.keys(exp).map((k) => [k, value(k, prof)]))
    expect(got).toEqual(exp)
  })

  it.each(BOUNDARIES)('age %i selects the right band for both sexes', (age, f, m) => {
    for (const [sex, row] of [['female', f], ['male', m]] as const)
      for (const [k, v] of Object.entries(drop(row))) expect(value(k, p(age, sex)), `${age} ${sex} ${k}`).toBe(v)
  })

  it('never substitutes adult values for adolescents', () => {
    expect(value('calcium', p(18, 'female'))).toBe(1300)
    expect(value('calcium', p(19, 'female'))).toBe(1000)
    expect(value('phosphorus', p(17, 'male'))).toBe(1250)
    expect(value('iron', p(16, 'female'))).toBe(15)
  })
})

describe('missing or incomplete profiles', () => {
  it('suppresses every reference without an age (never assumes adult)', () => {
    for (const k of REFERENCE_KEYS.filter((x) => !PENDING.includes(x))) expect(referenceFor(k, p(undefined, 'female'))).toMatchObject({ status: 'suppressed', reason: 'no-age' })
    expect(referenceFor('iron', null)).toMatchObject({ status: 'suppressed', reason: 'no-age' })
    expect(amdrFor(null)).toBeNull()
  })

  it('suppresses ages below 9 (unsupported life stage)', () => {
    expect(referenceProfile(p(8))).toEqual({ status: 'unsupported-age', ageYears: 8 })
    expect(referenceFor('calcium', p(8, 'female'))).toMatchObject({ status: 'suppressed', reason: 'unsupported-age' })
  })

  it('with sex unspecified, shows only references that are the same for both sexes', () => {
    const prof = p(16)
    expect(value('calcium', prof)).toBe(1300)
    expect(value('vitaminD', prof)).toBe(15)
    expect(referenceFor('iron', prof)).toMatchObject({ status: 'suppressed', reason: 'needs-sex' })
    expect(referenceFor('protein', prof)).toMatchObject({ status: 'suppressed', reason: 'needs-sex' })
    // Same for both at 9–13, different at 14–18.
    expect(value('vitaminA', p(11))).toBe(600)
    expect(value('vitaminA', p(15))).toBe('suppressed')
  })

  it('reports no reference (not a target) for nutrients without a DRI', () => {
    for (const k of ['energy', 'fat', 'saturatedFat', 'sugars', 'addedSugars', 'transFat', 'cholesterol'] as const) {
      expect(referenceFor(k, p(30, 'male')).status).toBe('none')
      expect(NO_REFERENCE[k]).toBeTruthy()
    }
  })
})

describe('reference types', () => {
  it('distinguishes RDA and AI', () => {
    for (const k of AI_KEYS.filter((x) => !PENDING.includes(x))) expect(referenceFor(k as ReferenceKey, p(30, 'female'))).toMatchObject({ reference: { type: 'AI' } })
    for (const k of RDA_KEYS.filter((x) => !PENDING.includes(x))) expect(referenceFor(k as ReferenceKey, p(30, 'female'))).toMatchObject({ reference: { type: 'RDA' } })
  })

  it.each(UL_TOTAL)('ULs for total intake at age $age', ({ age, expected }) => {
    for (const sex of ['female', 'male'] as const)
      for (const [k, v] of Object.entries(expected)) {
        const r = referenceFor(k as ReferenceKey, p(age, sex))
        expect(r.status === 'available' && r.reference.ul, `${k} ${age}`).toMatchObject({ value: v, comparable: true, appliesTo: 'total' })
      }
  })

  it('never compares supplement-, synthetic- or preformed-only ULs with food totals', () => {
    for (const { key, adult, appliesTo } of UL_NOT_COMPARABLE) {
      const r = referenceFor(key as ReferenceKey, p(40, 'male'))
      expect(r.status === 'available' && r.reference.ul).toMatchObject({ value: adult, comparable: false, appliesTo })
    }
  })

  it('has no UL where none is set', () => {
    for (const k of ['vitaminK', 'thiamin', 'riboflavin', 'vitaminB12', 'pantothenicAcid', 'biotin', 'potassium', 'sodium', 'protein'] as const) {
      const r = referenceFor(k, p(40, 'male'))
      expect(r.status === 'available' && r.reference.ul, k).toBeUndefined()
    }
  })

  it('keeps the sodium CDRR separate from the AI (no sodium UL)', () => {
    // 1F.1: the 9–13 CDRR is pending verification and not shown.
    expect(referenceFor('sodium', p(11, 'female'))).toMatchObject({ reference: { type: 'AI', value: 1200 } })
    expect(referenceFor('sodium', p(11, 'female')).status === 'available' && (referenceFor('sodium', p(11, 'female')) as { reference: { cdrr?: unknown } }).reference.cdrr).toBeUndefined()
    for (const [age, cdrr] of SODIUM_CDRR.filter(([a]) => a >= 14)) {
      const r = referenceFor('sodium', p(age, 'female'))
      expect(r.status === 'available' && r.reference).toMatchObject({ type: 'AI', cdrr: { value: cdrr } })
    }
  })

  it('gives AMDRs by life stage, not by sex', () => {
    expect(amdrFor(p(16))).toMatchObject({ stage: 'adolescent', protein: [10, 30], carbohydrate: [45, 65], fat: [25, 35] })
    expect(amdrFor(p(18))).toMatchObject({ stage: 'adolescent' })
    expect(amdrFor(p(19))).toMatchObject({ stage: 'adult', protein: [10, 35], fat: [20, 35] })
  })
})

describe('weight-based protein RDA', () => {
  it('uses the per-kilogram RDA when weight is known (USDA calculator method)', () => {
    // 0.8 g/kg × 70 kg = 56; 0.85 × 60 = 51; 0.95 × 40 = 38.
    expect(value('protein', p(30, 'female', { weightKg: 70 }))).toBe(56)
    expect(value('protein', p(16, 'male', { weightKg: 60 }))).toBe(51)
    expect(value('protein', p(12, 'female', { weightKg: 40 }))).toBe(38)
    const r = referenceFor('protein', p(30, 'unspecified', { weightKg: 70 }))
    expect(r).toMatchObject({ status: 'available', reference: { basis: 'per-kg', sexSpecific: false } })
  })

  it('ignores height and activity (no unsupported adjustments)', () => {
    const base = Object.fromEntries(REFERENCE_KEYS.map((k) => [k, value(k, p(25, 'male'))]))
    const active = Object.fromEntries(REFERENCE_KEYS.map((k) => [k, value(k, p(25, 'male', { heightCm: 190, activity: 'athlete', athleteMode: true }))]))
    expect(active).toEqual(base)
  })
})

describe('provenance', () => {
  it('documents source, type, unit, band and verification for every shown reference', () => {
    for (const k of REFERENCE_KEYS.filter((x) => !PENDING.includes(x))) {
      const r = referenceFor(k, p(40, 'female'))
      expect(r.status).toBe('available')
      if (r.status !== 'available') continue
      expect(r.reference.sources.length).toBeGreaterThan(0)
      for (const s of r.reference.sources) expect(s.url).toMatch(/^https:\/\//)
      expect(r.reference.unit).toBeTruthy()
      expect(r.reference.band).toBe('31-50')
      expect(['verified', 'partial']).toContain(r.reference.verification.status)
    }
  })
})
