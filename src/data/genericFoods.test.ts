import { describe, expect, it } from 'vitest'
import { NUTRIENTS } from '../domain/nutrients'
import vocabulary from '../services/recognition/vocabulary.json'
import baseline from './genericFoods.baseline.json'
import data from './genericFoods.json'

type Food = {
  name: string
  fdcId: number | null
  dataset?: string
  description: string
  f101?: string
  per?: string
  aliases?: string[]
  category?: string
  per100g: Record<string, number>
  portions: { label: string; grams: number }[]
}
const foods = data.foods as Record<string, Food>

describe('bundled generic food library', () => {
  it('covers everyday foods (1D-C) and stays a lazily loaded chunk', () => {
    const n = Object.keys(foods).length
    expect(n).toBeGreaterThan(1500)
    expect(n).toBeLessThan(2600)
    // ~1.9 MB raw, ~0.3 MB gzipped; loaded on first search, precached for offline use.
    expect(JSON.stringify(data).length).toBeLessThan(2_200_000)
  })

  it('keeps every earlier record, id and value', () => {
    const old = baseline.foods as Record<string, (number | null)[]>
    expect(Object.keys(old)).toHaveLength(251)
    for (const [id, [fdcId, energy, protein, fat, carbohydrate, sodium]] of Object.entries(old)) {
      const f = foods[id]
      expect(f, id).toBeDefined()
      expect([f.fdcId, ...['energy', 'protein', 'fat', 'carbohydrate', 'sodium'].map((k) => f.per100g[k] ?? null)], id).toEqual([fdcId, energy, protein, fat, carbohydrate, sodium])
    }
  })

  it('has one record per USDA food and unique names', () => {
    // Curated recognition labels may share a record (steak / filet-mignon); bulk records never repeat one.
    const curated = new Set(Object.entries(foods).flatMap(([id, f]) => (id.startsWith('usda-') ? [] : [f.fdcId])))
    const fdc = Object.entries(foods).flatMap(([id, f]) => (id.startsWith('usda-') ? [f.fdcId] : []))
    expect(new Set(fdc).size).toBe(fdc.length)
    for (const id of fdc) expect(curated.has(id), String(id)).toBe(false)
    for (const [id, f] of Object.entries(foods)) if (id.startsWith('usda-')) expect(id).toBe(`usda-${f.fdcId}`)
    const names = Object.values(foods).map((f) => f.name.toLowerCase())
    expect(new Set(names).size).toBe(names.length)
  })

  it('leaves nutrients USDA does not report absent rather than zero', () => {
    // SR Legacy has no vitamin D for many foods: unknown, not 0.
    const missing = Object.values(foods).filter((f) => f.dataset?.startsWith('SR') && !('vitaminD' in f.per100g))
    expect(missing.length).toBeGreaterThan(0)
    for (const f of Object.values(foods)) expect(f.per100g.energy, f.name).toBeGreaterThanOrEqual(0)
  })

  it('offers tablespoon and fluid-ounce servings for cream and other liquids', () => {
    const hh = foods['usda-2705594']
    expect(hh.name).toBe('Cream, half and half')
    expect(hh.per).toBe('ml')
    expect(hh.aliases).toEqual(expect.arrayContaining(['half & half', 'half-and-half']))
    const tbsp = hh.portions.find((p) => p.label === '1 tbsp')!
    const floz = hh.portions.find((p) => p.label === '1 fl oz')!
    expect(tbsp.grams).toBeCloseTo(14.79, 1)
    expect(floz.grams).toBeCloseTo(29.6, 0)
    // 1 tbsp of half-and-half is ~20 kcal (USDA: 130 kcal per 100 g, ~1.01 g/mL).
    expect((hh.per100g.energy * tbsp.grams) / 100).toBeGreaterThan(18)
    expect((hh.per100g.energy * tbsp.grams) / 100).toBeLessThan(22)
    for (const f of Object.values(foods)) if (f.per === 'ml' && f.portions.length) expect(f.portions.some((p) => p.label === '1 tbsp' || /tbsp|tablespoon/i.test(p.label)), f.name).toBe(true)
  })

  it('covers the everyday categories', () => {
    const count: Record<string, number> = {}
    for (const f of Object.values(foods)) count[f.category ?? 'Other'] = (count[f.category ?? 'Other'] ?? 0) + 1
    for (const c of ['Dairy', 'Meat & poultry', 'Fish & seafood', 'Eggs', 'Vegetables', 'Fruit', 'Grains', 'Legumes', 'Nuts & seeds', 'Fats, oils & dressings', 'Condiments & sauces', 'Drinks', 'Snacks', 'Dishes', 'Sweets & desserts', 'Pantry'])
      expect(count[c] ?? 0, c).toBeGreaterThanOrEqual(10)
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
    // 1D-C: labels that had no record now resolve to USDA records.
    for (const id of ['bread-pudding', 'chocolate-mousse', 'escargots', 'lobster-bisque', 'sashimi', 'spaghetti-bolognese', 'tuna-tartare', 'meatballs', 'sausage', 'brownie'])
      expect(foods[id]?.fdcId, id).toBeGreaterThan(0)
    const ids = new Set(Object.keys(foods))
    for (const v of vocabulary as Array<{ id: string; food?: string }>) if (v.food) expect(ids.has(v.food), v.id).toBe(true)
  })

  it('records drinks per 100 mL', () => {
    expect(foods['milk'].per).toBe('ml')
    expect(foods['water'].per100g.energy).toBe(0)
  })
})
