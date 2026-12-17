import { describe, expect, it } from 'vitest'
import { NUTRIENTS } from '../domain/nutrients'
import vocabulary from '../services/recognition/vocabulary.json'
import data from './genericFoods.json'

type Food = {
  name: string
  fdcId: number | null
  dataset?: string
  description: string
  f101?: string
  per?: string
  aliases?: string[]
  per100g: Record<string, number>
  portions: { label: string; grams: number }[]
}
const foods = data.foods as Record<string, Food>

describe('bundled generic food library', () => {
  it('is broader than 1C and stays compact', () => {
    expect(Object.keys(foods).length).toBeGreaterThan(200)
    expect(JSON.stringify(data).length).toBeLessThan(300_000)
  })

  it('has traceable USDA records with known units and plausible values', () => {
    for (const [id, f] of Object.entries(foods)) {
      expect(id, id).toMatch(/^[a-z0-9-]+$/)
      expect(f.description, id).toBeTruthy()
      expect(f.fdcId === null || Number.isInteger(f.fdcId), id).toBe(true)
      expect(f.per100g.energy, `${id} energy`).toBeGreaterThanOrEqual(0)
      expect(f.per100g.energy, `${id} energy`).toBeLessThan(950)
      for (const [k, v] of Object.entries(f.per100g)) {
        expect(k in NUTRIENTS, `${id}.${k}`).toBe(true)
        expect(Number.isFinite(v) && v >= 0, `${id}.${k}`).toBe(true)
      }
      const macros = (f.per100g.protein ?? 0) + (f.per100g.fat ?? 0) + (f.per100g.carbohydrate ?? 0)
      expect(macros, `${id} macros`).toBeLessThanOrEqual(101)
      for (const p of f.portions) expect(p.grams > 0 && p.grams <= 1000, `${id} ${p.label}`).toBe(true)
    }
  })

  it('distinguishes raw and cooked forms', () => {
    expect(foods['chicken-breast-raw'].per100g.energy).toBeLessThan(foods['chicken-breast-cooked'].per100g.energy)
    expect(foods['white-rice-dry'].per100g.energy).toBeGreaterThan(foods['white-rice'].per100g.energy * 2)
    expect(foods['pasta-dry'].per100g.energy).toBeGreaterThan(foods['pasta-cooked'].per100g.energy * 2)
  })

  it('keeps 1C Food-101 values and links every vocabulary label it can', () => {
    expect(foods['hamburger'].f101).toBe('hamburger')
    expect(foods['apple-pie'].per100g.energy).toBe(296)
    const ids = new Set(Object.keys(foods))
    for (const v of vocabulary as Array<{ id: string; food?: string }>) if (v.food) expect(ids.has(v.food), v.id).toBe(true)
  })

  it('records drinks per 100 mL', () => {
    expect(foods['milk'].per).toBe('ml')
    expect(foods['water'].per100g.energy).toBe(0)
  })
})
