#!/usr/bin/env node
/**
 * Build src/data/genericFoods.json — the bundled generic food library.
 *
 * Two parts:
 *  1. Food-101 dishes selected in 1C from NutriLens's compiled USDA FNDDS table
 *     (unmodified USDA values only; entries changed by its AI-assisted overlay
 *     were excluded). Carried over unchanged from the existing file so logged
 *     and future nutrition for these dishes stays identical; pass
 *     `--nutrilens <checkout>` to re-select them from NutriLens instead.
 *  3. (1D-C) Everyday foods selected by rule from the same two datasets
 *     (tools/data/usda-selection.mjs), ids `usda-<fdcId>`. Curated ids and
 *     values never change; selected records that duplicate a curated food
 *     are skipped.
 *  2. The curated catalogue in tools/data/generic-catalogue.mjs: each entry is
 *     one USDA FoodData Central record pinned by FDC id, read straight from the
 *     official CSV downloads (no AI-generated or edited values):
 *       https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip
 *       https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_csv_2024-10-31.zip
 *     Nutrients USDA does not report stay absent (unknown), never zero-filled.
 *     Portions are USDA household measures for that record.
 *
 * Usage: node tools/build-generic-foods.mjs --sr <sr_legacy csv dir> --fndds <survey csv dir> [--nutrilens <dir>]
 */
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { CATALOGUE } from './data/generic-catalogue.mjs'
import { aliasesFor, capFamilies, firstWord, sameFoodKey, selectFndds, selectSr } from './data/usda-selection.mjs'
import { VOCABULARY } from './recognition/vocabulary.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : undefined
}
const srDir = arg('--sr')
const fnddsDir = arg('--fndds')
if (!srDir || !fnddsDir) throw new Error('usage: build-generic-foods.mjs --sr <dir> --fndds <dir> [--nutrilens <dir>]')

/** FDC nutrient ids → Prosper nutrient keys (units already match the catalogue in src/domain/nutrients.ts). */
const NUTRIENT_IDS = {
  1008: 'energy', 1003: 'protein', 1005: 'carbohydrate', 1004: 'fat', 1079: 'fiber', 2000: 'sugars',
  1258: 'saturatedFat', 1257: 'transFat', 1235: 'addedSugars', 1253: 'cholesterol', 1093: 'sodium',
  1092: 'potassium', 1087: 'calcium', 1089: 'iron', 1090: 'magnesium', 1095: 'zinc', 1091: 'phosphorus',
  1098: 'copper', 1103: 'selenium', 1100: 'iodine', 1106: 'vitaminA', 1162: 'vitaminC', 1114: 'vitaminD',
  1109: 'vitaminE', 1185: 'vitaminK', 1165: 'thiamin', 1166: 'riboflavin', 1167: 'niacin', 1175: 'vitaminB6',
  1190: 'folate', 1178: 'vitaminB12', 1180: 'choline',
  // 1F: present in SR Legacy only (FNDDS does not report them; biotin is not in either dataset).
  1170: 'pantothenicAcid', 1176: 'biotin', 1101: 'manganese',
}
const WATER = 1051
const ML_PER_CUP = 236.5882365
const ML_PER_FL_OZ = 29.5735295625

/** Minimal CSV line parser (USDA files quote every field). */
function parseLine(line) {
  const out = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (c === '"') q = false
      else cur += c
    } else if (c === '"') q = true
    else if (c === ',') {
      out.push(cur)
      cur = ''
    } else cur += c
  }
  out.push(cur)
  return out
}

async function readCsv(path, onRow) {
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity })
  let header = null
  for await (const line of rl) {
    const cells = parseLine(line)
    if (!header) header = cells
    else onRow(Object.fromEntries(header.map((h, i) => [h, cells[i]])))
  }
}

const datasetDir = { sr: srDir, fndds: fnddsDir }
const datasetName = { sr: 'SR Legacy (2018)', fndds: 'FNDDS 2021–2023' }

async function loadDataset(key, ids) {
  const dir = datasetDir[key]
  const want = new Set(ids.map(String))
  const foods = new Map()
  // FNDDS survey files put the legacy nutrient number (208 = energy) in
  // food_nutrient.nutrient_id; SR Legacy uses the FDC nutrient id (1008).
  const byNumber = new Map()
  await readCsv(join(dir, 'nutrient.csv'), (r) => r.nutrient_nbr && byNumber.set(String(Number(r.nutrient_nbr)), Number(r.id)))
  await readCsv(join(dir, 'food.csv'), (r) => want.has(r.fdc_id) && foods.set(r.fdc_id, { description: r.description, nutrients: {}, water: null, portions: [] }))
  await readCsv(join(dir, 'food_nutrient.csv'), (r) => {
    const f = foods.get(r.fdc_id)
    if (!f || r.amount === '') return
    const id = key === 'fndds' ? byNumber.get(String(Number(r.nutrient_id))) : Number(r.nutrient_id)
    if (id === WATER) f.water = Number(r.amount)
    const nutrient = NUTRIENT_IDS[id]
    if (nutrient) f.nutrients[nutrient] = Number(r.amount)
  })
  const units = new Map()
  await readCsv(join(dir, 'measure_unit.csv'), (r) => units.set(r.id, r.name))
  await readCsv(join(dir, 'food_portion.csv'), (r) => {
    const f = foods.get(r.fdc_id)
    if (!f) return
    const grams = Number(r.gram_weight)
    let label = r.portion_description?.trim()
    if (!label) {
      const unit = units.get(r.measure_unit_id)
      label = [r.amount ? Number(r.amount) : '', unit && unit !== 'undetermined' ? unit : '', r.modifier].filter(Boolean).join(' ').replace(/\s+,/g, ',').trim()
    }
    if (grams > 0 && grams <= 1000 && label && !/quantity not specified/i.test(label)) f.portions.push({ label, grams, seq: Number(r.seq_num) || 0 })
  })
  for (const id of want) if (!foods.has(id)) throw new Error(`${key}: FDC ${id} not found`)
  return foods
}

const round = (v) => (v === 0 ? 0 : Math.abs(v) >= 100 ? Math.round(v) : Math.abs(v) >= 1 ? Math.round(v * 100) / 100 : Math.round(v * 1000) / 1000)

/** Density (g/mL) of a drink from a cup or fl oz portion; null when USDA gives neither. */
function density(portions) {
  for (const p of portions) {
    const m = p.label.match(/^(\d+(?:\.\d+)?)?\s*(cup|fl oz)\b/i)
    if (m) return p.grams / ((Number(m[1] ?? 1) || 1) * (m[2].toLowerCase() === 'cup' ? ML_PER_CUP : ML_PER_FL_OZ))
  }
  return null
}

// ── Part 1: Food-101 dishes from 1C ─────────────────────────────────────────
const byF101 = new Map(VOCABULARY.filter((v) => v.f101).map((v) => [v.f101, v]))
const previous = JSON.parse(readFileSync(join(root, 'src/data/genericFoods.json'), 'utf8'))
let carried = {}
if (arg('--nutrilens')) {
  carried = await selectFromNutriLens(arg('--nutrilens'))
} else {
  for (const [key, g] of Object.entries(previous.foods)) {
    if (g.origin === 'nutrilens' || !g.dataset) carried[key] = g
  }
}
const foods = {}
for (const [key, g] of Object.entries(carried)) {
  // 1C keyed these by Food-101 label; 1D keys every food by its vocabulary id.
  const f101 = g.f101 ?? key
  const v = byF101.get(f101)
  if (!v) throw new Error(`no vocabulary entry for Food-101 label ${f101}`)
  foods[v.id] = { ...g, f101, category: g.category ?? 'Dishes', dataset: 'FNDDS 2021–2023', origin: 'nutrilens' }
}

// ── Part 2: curated USDA records; Part 3: rule-based selection ─────────────
const ML_PER_TBSP = 14.78676478125
const foodRows = {}
for (const ds of ['sr', 'fndds']) {
  foodRows[ds] = []
  await readCsv(join(datasetDir[ds], 'food.csv'), (r) => foodRows[ds].push(r))
}
const eaten = new Set(foodRows.fndds.flatMap((r) => [firstWord(r.description), ...r.description.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3).map(firstWord)]))
const selected = capFamilies(
  [...selectFndds(foodRows.fndds, Number(arg('--per-category') ?? 13)), ...selectSr(foodRows.sr, eaten)],
  Number(arg('--per-family') ?? 3),
)
const loaded = {}
for (const ds of ['sr', 'fndds'])
  loaded[ds] = await loadDataset(ds, [...CATALOGUE.filter((c) => c[3] === ds).map((c) => c[4]), ...selected.filter((c) => c.ds === ds).map((c) => c.fdcId)])

function buildFood(rec, name, category, ds, fdcId, aliases, opts = {}) {
  const portions = rec.portions.filter((p) => !/guideline amount/i.test(p.label)).sort((a, b) => a.seq - b.seq)
  let per100 = rec.nutrients
  let outPortions = portions.map((p) => ({ label: p.label, grams: round(p.grams) }))
  let note
  const d = opts.per === 'ml' ? density(portions) : null
  if (opts.per === 'ml') {
    if (d === null) note = 'density assumed 1 g/mL'
    const k = d ?? 1
    per100 = Object.fromEntries(Object.entries(per100).map(([key, v]) => [key, v * k]))
    outPortions = portions.map((p) => ({ label: p.label, grams: round(p.grams / k) }))
  }
  const uniq = []
  for (const p of outPortions) if (!uniq.some((u) => u.label === p.label)) uniq.push(p)
  const kept = uniq.slice(0, 5)
  // Small measures for liquids (creamers, milk, syrups): a volume conversion, not a new value.
  if (opts.per === 'ml') {
    if (!kept.some((p) => /tbsp|tablespoon/i.test(p.label))) kept.push({ label: '1 tbsp', grams: round(ML_PER_TBSP) })
    if (!kept.some((p) => /fl oz/i.test(p.label))) kept.push({ label: '1 fl oz', grams: round(ML_PER_FL_OZ) })
  }
  const cup = opts.tbsp && kept.find((p) => /^1 cup$/i.test(p.label))
  if (opts.tbsp && !cup) throw new Error(`no cup portion for ${name}`)
  if (cup) kept.unshift({ label: '1 tbsp', grams: round(cup.grams / 16) })
  return {
    name,
    ...(aliases?.length ? { aliases } : {}),
    category,
    fdcId,
    dataset: datasetName[ds],
    description: rec.description,
    recipe: false,
    ...(opts.common ? { common: true } : {}),
    ...(opts.f101 ? { f101: opts.f101 } : {}),
    ...(opts.form ? { form: opts.form } : {}),
    ...(opts.per === 'ml' ? { per: 'ml' } : {}),
    ...(note ? { note } : {}),
    per100g: Object.fromEntries(Object.entries(per100).map(([k, v]) => [k, round(v)])),
    ...(rec.water !== null && opts.per === 'ml' ? { waterPer100: round(rec.water * (d ?? 1)) } : {}),
    portions: kept,
  }
}

for (const [id, name, category, ds, fdcId, aliases, opts = {}] of CATALOGUE) {
  if (foods[id]) throw new Error(`duplicate food id ${id}`)
  foods[id] = buildFood(loaded[ds].get(String(fdcId)), name, category, ds, fdcId, aliases, { ...opts, common: true })
}
for (const f of Object.values(foods)) if (f.origin === 'nutrilens') f.common = true

// Part 3: skip anything the curated list already covers (same record or same food).
const usedIds = new Set(Object.values(foods).map((f) => f.fdcId).filter(Boolean))
const usedKeys = new Set(Object.values(foods).flatMap((f) => [sameFoodKey(f.name), sameFoodKey(f.description ?? '')]))
let added = 0
for (const c of selected) {
  const keyName = sameFoodKey(c.name)
  const keyDesc = sameFoodKey(c.description)
  if (usedIds.has(c.fdcId) || usedKeys.has(keyName) || usedKeys.has(keyDesc)) continue
  const rec = loaded[c.ds].get(String(c.fdcId))
  if (rec.nutrients.energy === undefined) continue
  usedIds.add(c.fdcId)
  usedKeys.add(keyName)
  usedKeys.add(keyDesc)
  foods[`usda-${c.fdcId}`] = buildFood(rec, c.name, c.category, c.ds, c.fdcId, aliasesFor(c.name), { per: c.per })
  added++
}
console.log(`selected ${added} additional USDA foods`)

const out = {
  source: 'USDA FoodData Central (SR Legacy 2018; FNDDS 2021–2023), public domain',
  selection:
    'Curated everyday foods pinned by FDC id (tools/data/generic-catalogue.mjs) plus Food-101 dishes with unmodified USDA values via NutriLens (MIT)',
  count: Object.keys(foods).length,
  foods,
}
writeFileSync(join(root, 'src/data/genericFoods.json'), JSON.stringify(out))
const f101Count = Object.values(foods).filter((f) => f.f101).length
console.log(`wrote ${out.count} generic foods (${f101Count} serve Food-101 classes)`)

/** 1C selection from a NutriLens checkout (kept for reproducibility). */
async function selectFromNutriLens(src) {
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
  const selected = {}
  for (const v of vocab.filter((x) => x.f101)) {
    const rec = db.foods[v.id]
    const source = overlay[v.id]?.source
    if (!rec || !KEEP.has(source) || (rec.src && !KEEP.has(rec.src))) continue
    const per100g = {}
    for (const [k, val] of Object.entries(rec.per100g)) if (KEY[k] && Number.isFinite(val)) per100g[KEY[k]] = val
    const portions = (rec.portions ?? [])
      .filter(([label, g]) => g > 0 && g <= 1000 && !/quantity not specified/i.test(label))
      .slice(0, 4)
      .map(([label, grams]) => ({ label, grams }))
    selected[v.f101] = { name: v.name, fdcId: rec.fdcId ?? null, description: rec.fdcDesc, recipe: String(rec.fdcDesc).startsWith('mixture:'), per100g, portions }
  }
  return selected
}
