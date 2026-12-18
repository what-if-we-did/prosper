import { describe, expect, it } from 'vitest'
import { draftFromRead } from '../features/supplements/draft'
import { LOW_CONFIDENCE_CHECK, labelRead, mergeReads } from './supplementCapture'
import { parseSupplementFacts } from './supplementFactsParser'

// Synthetic panel text (not a real product).
const TOP = ['Supplement Facts', 'Serving Size 1 Tablet', 'Servings Per Container 60', 'Amount Per Serving % Daily Value', 'Vitamin D (as cholecalciferol) 25 mcg 125%', 'Zinc (as zinc gluconate) 15 mg 136%']
const BOTTOM = ['Zinc 15 mg 136%', 'Selenium (as sodium selenite) 55 mcg 100%', 'Other ingredients: cellulose.']

const read = (lines: string[], conf?: number[]) => labelRead(parseSupplementFacts(lines.join('\n'))!, conf?.map((confidence) => ({ confidence })))

describe('Supplement Facts captures', () => {
  it('maps each row to its OCR line and flags only low-confidence lines', () => {
    const p = parseSupplementFacts(['', ...TOP].join('\n'))!
    expect(p.rowLines).toEqual([5, 6])
    const r = read(TOP, [95, 95, 95, 95, 52, 91])
    expect(r.checks).toEqual([LOW_CONFIDENCE_CHECK, undefined])
    expect(read(TOP).checks).toEqual([undefined, undefined])
  })

  it('merges two photos without duplicating a row read in both', () => {
    const m = mergeReads(read(TOP), read(BOTTOM))
    expect(m.facts.ingredients.map((i) => i.name)).toEqual(['Vitamin D', 'Zinc', 'Selenium'])
    // The form read in the first photo is kept; amounts are as printed.
    expect(m.facts.ingredients[1]).toMatchObject({ amount: 15, unit: 'mg', form: 'zinc gluconate' })
    expect(m.facts.servingSize).toEqual({ amount: 1, unit: 'tablet' })
    expect(m.servingRead).toBe(true)
    expect(m.facts.otherIngredients).toBe('cellulose.')
    expect(m.captures).toBe(2)
  })

  it('flags a row read with different amounts instead of choosing one or adding both', () => {
    const m = mergeReads(read(TOP), read(['Zinc (as zinc gluconate) 16 mg 145%']))
    expect(m.facts.ingredients.filter((i) => i.name === 'Zinc')).toHaveLength(1)
    expect(m.facts.ingredients[1].amount).toBe(15)
    expect(m.checks[1]).toMatch(/15 mg in one photo and 16 mg/)
  })

  it('clears a low-confidence flag only when another photo reads the same value confidently', () => {
    const shaky = read(TOP, [95, 95, 95, 95, 40, 40])
    const again = read(['Vitamin D (as cholecalciferol) 25 mcg 125%', 'Zinc (as zinc gluconate) 15 mg'], [93, 41])
    const m = mergeReads(shaky, again)
    expect(m.checks).toEqual([undefined, LOW_CONFIDENCE_CHECK])
  })

  it('treats different serving sizes as unread, so the person enters it', () => {
    const m = mergeReads(read(TOP), read(['Serving Size 2 Tablets', 'Zinc 15 mg']))
    expect(m.servingRead).toBe(false)
    expect(m.servingConflict).toBe(true)
    const d = draftFromRead(m)
    expect(d).toMatchObject({ servingAmount: '', servingUnread: true, servingConflict: true, source: 'label-scan' })
  })

  it('carries row checks into the draft for confirmation', () => {
    const d = draftFromRead(read(TOP, [95, 95, 95, 95, 52, 91]))
    expect(d.rows.map((r) => r.check)).toEqual([LOW_CONFIDENCE_CHECK, undefined])
    expect(d.rows[0]).toMatchObject({ name: 'Vitamin D', amount: '25', unit: 'mcg', form: 'cholecalciferol' })
  })
})
