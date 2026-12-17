import { describe, expect, it } from 'vitest'
import { EMPTY_PROFILE, lifeStage, parseProfile, referenceInputs, splitList, validateProfile } from './profile'

describe('personal profile', () => {
  it('accepts an empty profile: every field is optional', () => {
    expect(validateProfile(EMPTY_PROFILE)).toEqual({})
    expect(parseProfile({})).toMatchObject({ sex: 'unspecified', athleteMode: false, goals: [], restrictions: [] })
  })

  it('rejects out-of-range input instead of replacing it', () => {
    expect(validateProfile({ ...EMPTY_PROFILE, ageYears: 3 }).ageYears).toBeTruthy()
    expect(validateProfile({ ...EMPTY_PROFILE, ageYears: 15.5 }).ageYears).toBeTruthy()
    expect(validateProfile({ ...EMPTY_PROFILE, heightCm: 900 }).heightCm).toBeTruthy()
    expect(validateProfile({ ...EMPTY_PROFILE, weightKg: 2 }).weightKg).toBeTruthy()
    expect(validateProfile({ ...EMPTY_PROFILE, ageYears: 15, heightCm: 170, weightKg: 60 })).toEqual({})
  })

  it('normalises stored data: unknown or invalid values become "not given", never defaults', () => {
    const p = parseProfile({ name: '  Sam ', ageYears: 400, sex: 'other', heightCm: 'tall', activity: 'couch', goals: ['hydration', 'weight-loss'], nutrientsOfInterest: ['iron', 'kryptonite'], extra: 1 })!
    expect(p.name).toBe('Sam')
    expect(p.ageYears).toBeUndefined()
    expect(p.heightCm).toBeUndefined()
    expect(p.activity).toBeUndefined()
    expect(p.sex).toBe('unspecified')
    expect(p.goals).toEqual(['hydration'])
    expect(p.nutrientsOfInterest).toEqual(['iron'])
    expect('extra' in p).toBe(false)
    expect(parseProfile('nope')).toBeNull()
  })

  it('treats adolescents and adults equally and never assumes an adult when age is missing', () => {
    expect(lifeStage({ ...EMPTY_PROFILE, ageYears: 15 })).toBe('adolescent')
    expect(lifeStage({ ...EMPTY_PROFILE, ageYears: 34 })).toBe('adult')
    expect(lifeStage(EMPTY_PROFILE)).toBe('unknown')
    expect(lifeStage(null)).toBe('unknown')
    expect(referenceInputs(null)).toEqual({ ageYears: null, lifeStage: 'unknown', sex: 'unspecified', heightCm: null, weightKg: null, activity: null, athlete: false })
    expect(referenceInputs({ ...EMPTY_PROFILE, ageYears: 16, athleteMode: true, activity: 'athlete' })).toMatchObject({ lifeStage: 'adolescent', athlete: true, sex: 'unspecified', weightKg: null })
  })

  it('splits typed restriction lists', () => {
    expect(splitList('peanuts, shellfish;\nlactose, peanuts,')).toEqual(['peanuts', 'shellfish', 'lactose'])
  })
})
