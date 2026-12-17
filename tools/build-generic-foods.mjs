#!/usr/bin/env node
/**
 * Build src/data/genericFoods.json — generic USDA nutrition for Food-101
 * labels — from a local NutriLens checkout (never committed here).
 *
 * Selection rules (see docs/reference/NUTRILENS_REVIEW.md):
 *  - only foods in the Food-101 vocabulary (the recognition model's labels);
 *  - only records whose values are unmodified USDA FNDDS data (NutriLens
 *    sources `usda-verified`, `usda-kept-on-review`, or no overlay); records
 *    whose values were replaced by AI-generated estimates are excluded;
 *  - portions: USDA FNDDS household portion weights only.
 *
 * Usage: node tools/build-generic-foods.mjs /path/to/nutrilens-main
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const src = process.argv[2]
if (!src) throw new Error('usage: build-generic-foods.mjs <nutrilens-main>')
const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const vocabMod = await import(pathToFileURL(join(src, 'tools/vocabulary.mjs')).href)
const vocab = vocabMod.VOCABULARY ?? vocabMod.default ?? Object.values(vocabMod).find(Array.isArray)
const db = JSON.parse(readFileSync(join(src, 'app/public/data/nutrition-db.json'), 'utf8'))
const overlay = JSON.parse(readFileSync(join(src, 'tools/data/claude-overlay.json'), 'utf8'))

const KEEP = new Set(['usda-verified', 'usda-kept-on-review', undefined])
const KEY = {
  kcal: 'energy', protein: 'protein', carbs: 'carbohydrate', fat: 'fat', fiber: 'fiber', sugars: 'sugars',
  satFat: 'saturatedFat', cholesterol: 'cholesterol', sodium: 'sodium', potassium: 'potassium', calcium: 'calcium',
  iron: 'iron', magnesium: 'magnesium', zinc: 'zinc', phosphorus: 'phosphorus', copper: 'copper', selenium: 'selenium',
  vitA: 'vitaminA', vitC: 'vitaminC', vitD: 'vitaminD', vitE: 'vitaminE', vitK: 'vitaminK', thiamin: 'thiamin',
  riboflavin: 'riboflavin', niacin: 'niacin', vitB6: 'vitaminB6', folate: 'folate', vitB12: 'vitaminB12', choline: 'choline',
}

const foods = {}
const excluded = []
for (const v of vocab.filter((x) => x.f101)) {
  const rec = db.foods[v.id]
  const source = overlay[v.id]?.source
  if (!rec || !KEEP.has(source) || (rec.src && !KEEP.has(rec.src))) {
    excluded.push(v.f101)
    continue
  }
  const per100g = {}
  for (const [k, val] of Object.entries(rec.per100g)) if (KEY[k] && Number.isFinite(val)) per100g[KEY[k]] = val
  const portions = (rec.portions ?? [])
    .filter(([label, g]) => g > 0 && g <= 1000 && !/quantity not specified/i.test(label))
    .slice(0, 4)
    .map(([label, grams]) => ({ label, grams }))
  foods[v.f101] = {
    name: v.name,
    fdcId: rec.fdcId ?? null,
    description: rec.fdcDesc,
    recipe: String(rec.fdcDesc).startsWith('mixture:'),
    per100g,
    portions,
  }
}

const out = {
  source: 'USDA FoodData Central — Food and Nutrient Database for Dietary Studies (FNDDS) 2021–2023, public domain',
  selection: 'Food-101 labels with unmodified USDA values, via NutriLens (MIT) nutrition-db.json',
  count: Object.keys(foods).length,
  excluded,
  foods,
}
writeFileSync(join(root, 'src/data/genericFoods.json'), JSON.stringify(out))
console.log(`wrote ${out.count} generic foods; excluded ${excluded.length}: ${excluded.join(', ')}`)
