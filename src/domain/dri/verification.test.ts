/**
 * Independent verification (1F.1): Prosper's references against the USDA DRI
 * Calculator for Healthcare Professionals. Expected values are the
 * calculator's own output (calculator-fixtures.json), never Prosper's.
 */
import { describe, expect, it } from 'vitest'
import calc from './calculator-fixtures.json'
import nasem from './nasem-fixtures.json'
import manifest from './verification.json'
import dri from './dri.json'
import { EMPTY_PROFILE, type Profile } from '../profile'
import { amdrVerification, intakeVerification, referenceFor, REFERENCE_KEYS, type ReferenceKey } from './references'
import { getSource } from '../sources/registry'

type Fixture = { inputs: Record<string, string>; macro: Record<string, string>; micro: Record<string, { rec: string; ul: string }> }
const PROFILES = Object.entries(calc.profiles as Record<string, Fixture>)
const FACTOR: Record<string, number> = { mcg: 1e-6, mg: 1e-3, g: 1 }
const OURS: Record<string, string> = { µg: 'mcg', mg: 'mg', g: 'g' }

/** "1,300 mg" / "0.55 g" / "890 mcg" → number in Prosper's unit; null for "ND". */
function parse(s: string, unit: string): number | null {
  const m = /^([\d,.]+)\s*(mcg|mg|g|grams)\b/.exec(s)
  if (!m) return null
  const u = m[2] === 'grams' ? 'g' : m[2]
  return Math.round(((Number(m[1].replace(/,/g, '')) * FACTOR[u]) / FACTOR[OURS[unit]]) * 1e6) / 1e6
}

const profileOf = (f: Fixture): Profile => ({
  ...EMPTY_PROFILE,
  ageYears: parseInt(f.inputs.Age),
  sex: f.inputs.Sex.toLowerCase() as Profile['sex'],
  weightKg: parseFloat(f.inputs.Weight),
})

/** Calculator errors, resolved against the NASEM tables (SCIENTIFIC_VALIDATION.md, D2/D3). */
const isKnownDiscrepancy = (id: string, k: string, what: 'ul') =>
  what === 'ul' && k === 'niacin' && id.startsWith('f') && parseInt(id.slice(1)) <= 50

describe('USDA DRI Calculator comparison', () => {
  it('covers every band, both sexes and every boundary age', () => {
    const ages = new Set(PROFILES.map(([, f]) => `${f.inputs.Sex}-${parseInt(f.inputs.Age)}`))
    for (const sex of ['Male', 'Female']) for (const a of [9, 13, 14, 18, 19, 30, 31, 50, 51, 70, 71]) expect(ages.has(`${sex}-${a}`), `${sex} ${a}`).toBe(true)
  })

  it.each(PROFILES)('%s: every RDA/AI matches the calculator', (_id, f) => {
    const p = profileOf(f)
    for (const [k, v] of Object.entries(f.micro)) {
      const r = referenceFor(k as ReferenceKey, p)
      expect(r.status, k).toBe('available')
      if (r.status !== 'available') continue
      expect(r.reference.value, k).toBe(parse(v.rec, r.reference.unit))
    }
  })

  it.each(PROFILES)('%s: every UL matches the calculator (except documented discrepancies)', (id, f) => {
    const p = profileOf(f)
    for (const [k, v] of Object.entries(f.micro)) {
      const r = referenceFor(k as ReferenceKey, p)
      if (r.status !== 'available') continue
      if (k === 'sodium') {
        // The calculator lists 2,300 mg (14+) in its UL column, equal to the 2019 CDRR. For 9–13 it shows
        // 2,200 mg where the NASEM table and the 2019 report give a CDRR of 1,800 mg (D3, calculator error).
        const cdrr = r.reference.cdrr?.value ?? null
        expect(cdrr, 'sodium').toBe(parseInt(f.inputs.Age) < 14 ? 1800 : parse(v.ul, 'mg'))
        continue
      }
      if (isKnownDiscrepancy(id, k, 'ul')) continue
      expect(r.reference.ul?.value ?? null, `${k} UL`).toBe(parse(v.ul, r.reference.unit))
    }
  })

  it.each(PROFILES)('%s: protein = calculator (g/kg × entered weight)', (_id, f) => {
    const r = referenceFor('protein', profileOf(f))
    expect(r.status === 'available' && r.reference.value).toBe(parse(f.macro.protein, 'g'))
  })
})

describe('verification manifest', () => {
  it('is tied to the dataset version and covers every reference', () => {
    expect(manifest.datasetVersion).toBe(dri.version)
    for (const k of REFERENCE_KEYS) expect(['verified', 'partial', 'pending']).toContain(intakeVerification(k).status)
    expect(amdrVerification().status).toBe('verified')
  })

  it('suppresses pending references and labels the rest', () => {
    const adult: Profile = { ...EMPTY_PROFILE, ageYears: 30, sex: 'female' }
    for (const k of REFERENCE_KEYS) {
      const r = referenceFor(k, adult)
      if (intakeVerification(k).status === 'pending') expect(r).toMatchObject({ status: 'suppressed', reason: 'pending-verification' })
      else expect(r.status === 'available' && r.reference.verification.status).toBe(intakeVerification(k).status)
    }
  })

  it('marks verified only what was compared with an inspected source', () => {
    const verified = Object.entries(manifest.nutrients).filter(([, v]) => v.intake.status === 'verified').map(([k]) => k)
    for (const k of verified) expect([...Object.keys(nasem.intake), 'fluids']).toContain(k)
    expect(nasem.beverageAI.male.fromBeverages).toHaveLength(3)
    for (const id of ['usda-dri-calculator', 'nasem-tables', 'nasem-2019']) expect(getSource(id).status).toBe('verified')
    expect(getSource('ods').status).toBe('partial')
  })
})
