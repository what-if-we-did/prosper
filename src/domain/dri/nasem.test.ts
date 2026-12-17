/**
 * Independent verification (1F.1) against the primary source: the NASEM DRI
 * Summary Tables (2019 Sodium and Potassium report, Appendix J). Expected
 * values are the published cells, extracted verbatim into nasem-fixtures.json
 * — never Prosper's own output.
 */
import { describe, expect, it } from 'vitest'
import nasem from './nasem-fixtures.json'
import { EMPTY_PROFILE, type Profile } from '../profile'
import { amdrFor, referenceFor, unitOf, type ReferenceKey } from './references'

type Cells = { table: string; unit: string; male: string[]; female: string[] }
const AGES = [9, 14, 19, 31, 51, 71, 13, 18, 30, 50, 70, 80] // band starts, then band ends
const bandIndex = (age: number) => [13, 18, 30, 50, 70, Infinity].findIndex((max) => age <= max)
const SCALE: Record<string, number> = { 'μg/d': 1e-6, 'mg/d': 1e-3, 'g/d': 1 }
const PROSPER: Record<string, number> = { µg: 1e-6, mg: 1e-3, g: 1 }

/** "1,300" / "60*" / "2.4^i" / "ND^h" in the table's unit → Prosper's unit; null for ND. */
function cell(raw: string, tableUnit: string, key: ReferenceKey): number | null {
  if (raw.startsWith('ND')) return null
  const n = Number(raw.replace(/\^.*$/, '').replace(/[*a-z]$/, '').replace(/[ ,*]/g, ''))
  return Math.round(((n * SCALE[tableUnit]) / PROSPER[unitOf(key)]) * 1e6) / 1e6
}
const prof = (ageYears: number, sex: 'female' | 'male'): Profile => ({ ...EMPTY_PROFILE, ageYears, sex })

describe('NASEM DRI Summary Tables (primary source)', () => {
  const intake = nasem.intake as Record<string, Cells>
  const keys = Object.keys(intake).filter((k) => k !== 'totalWater') as ReferenceKey[]

  it.each(keys)('%s: RDA/AI value and type match every band and boundary, both sexes', (k) => {
    for (const sex of ['female', 'male'] as const)
      for (const age of AGES) {
        const raw = intake[k][sex][bandIndex(age)]
        const r = referenceFor(k, prof(age, sex))
        expect(r.status, `${k} ${sex} ${age}`).toBe('available')
        if (r.status !== 'available') continue
        if (k !== 'protein') expect(r.reference.value, `${k} ${sex} ${age}`).toBe(cell(raw, intake[k].unit, k))
        expect(r.reference.type, `${k} type`).toBe(raw.includes('*') ? 'AI' : 'RDA')
      }
  })

  it('protein: tabulated g/day at reference body weight when no weight is entered', () => {
    for (const sex of ['female', 'male'] as const)
      for (const age of AGES) {
        const r = referenceFor('protein', prof(age, sex))
        expect(r.status === 'available' && r.reference.value, `${sex} ${age}`).toBe(Number(intake.protein[sex][bandIndex(age)]))
      }
  })

  it.each(Object.keys(nasem.ul))('%s: UL matches (ND = no UL)', (k) => {
    const c = (nasem.ul as Record<string, Cells>)[k]
    for (const sex of ['female', 'male'] as const)
      for (const age of AGES) {
        const r = referenceFor(k as ReferenceKey, prof(age, sex))
        if (r.status !== 'available') throw new Error(`${k} not available`)
        expect(r.reference.ul?.value ?? null, `${k} ${sex} ${age}`).toBe(cell(c[sex][bandIndex(age)], c.unit, k as ReferenceKey))
      }
  })

  it('sodium CDRR matches the Chronic Disease Risk Reduction table', () => {
    const at = (label: string) => Number(/above ([\d,]+) mg/.exec(nasem.cdrr.rows.find((r) => r.includes(label))!)![1].replace(',', ''))
    for (const [age, label] of [[9, '9–13'], [13, '9–13'], [14, '14–18'], [18, '14–18'], [19, '≥ 19'], [80, '≥ 19']] as const) {
      const r = referenceFor('sodium', prof(age, 'female'))
      expect(r.status === 'available' && r.reference.cdrr?.value, `age ${age}`).toBe(at(label))
    }
  })

  it('beverage AI (fluids) matches IOM 2005 Table S-2 "From Beverages" (includes drinking water)', () => {
    const b = nasem.beverageAI
    for (const sex of ['female', 'male'] as const)
      for (const age of AGES) {
        const r = referenceFor('fluids', prof(age, sex))
        const i = Math.min(bandIndex(age), 2)
        expect(r.status === 'available' && r.reference.value, `${sex} ${age}`).toBe(Math.round(Number(b[sex].fromBeverages[i]) * 1000))
        expect(r.status === 'available' && r.reference.type).toBe('AI')
        expect(r.status === 'available' && r.reference.approximate).toBeTruthy()
      }
  })

  it('AMDRs match (4–18 y column for adolescents, adults for 19+)', () => {
    const row = (name: string) => nasem.amdr.rows.find((r) => r.startsWith(name + ' |'))!.split(' | ').slice(1).map((s) => s.split('–').map(Number))
    for (const [name, key] of [['Fat', 'fat'], ['Carbohydrate', 'carbohydrate'], ['Protein', 'protein']] as const) {
      const [, teen, adult] = row(name)
      expect(amdrFor(prof(16, 'female'))![key], name).toEqual(teen)
      expect(amdrFor(prof(40, 'male'))![key], name).toEqual(adult)
    }
  })
})
