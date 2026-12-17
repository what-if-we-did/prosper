/**
 * Rule-based selection of everyday foods from the full USDA datasets (1D-C).
 * Complements the hand-pinned catalogue (generic-catalogue.mjs), whose ids
 * and values are never changed. Selected records keep their USDA values
 * untouched; only which records are included, their display name, category,
 * search aliases and basis (per 100 g or per 100 mL) are decided here.
 *
 *  - FNDDS 2021–2023 ("foods as eaten"): everything except baby foods,
 *    formulas and human milk, minus ambiguous "NS as to …" defaults, school
 *    lunch variants and redundant cooking-fat variants (kept: no added fat,
 *    fat added / made with oil).
 *  - SR Legacy 2018: ingredients FNDDS lacks — spices, flours and grains,
 *    oils, sugars and baking ingredients, raw meat cuts and ground meats by
 *    fat %, raw poultry parts, raw and plainly cooked fish, vegetables,
 *    fruit, legumes, nuts and dairy. Branded, industrial, salted duplicates
 *    and butchery-grade variants are left out.
 */

const has = (s, re) => re.test(s)
const BRAND = /\b[A-Z][A-Z'&.-]{2,}\b/ // KRAFT, McDONALD'S, USDA …
const FAT_VARIANT = /, (made with|cooked with|fried in) (butter|margarine|animal fat|lard|shortening|cooking spray|butter and oil|vegetable oil spread)[^,]*/i

/** Qualifiers that only say where a food came from: variants that differ by these are one food. */
const SOURCE_QUALIFIER = /, (from (fresh|frozen|canned|raw|pre-cooked|dried|restaurant|fast food|school cafeteria)|home recipe|homemade|made from home recipe|purchased at a bakery|restaurant|ready-to-heat|ready-to-eat|frozen meal|fast food|from a mix|store bought|commercial|from concentrate|bottled|canned|frozen|NFS)\b/gi
/** Preference when collapsing: the plainest description, then home recipe, then restaurant. */
const sourceRank = (d) => (/home recipe|homemade/i.test(d) ? 1 : /restaurant|fast food/i.test(d) ? 2 : /ready-to-heat|frozen meal|commercial|from a mix/i.test(d) ? 3 : 0)
/** At most this many records share the same first two description parts (e.g. "Cookie, chocolate chip"). */
const PER_PAIR = 4

/** FNDDS records worth offering. `cat` = WWEIA category number. */
export function selectFndds(rows, perCategory = Infinity) {
  const byBase = new Map()
  for (const r of rows) {
    const d = r.description
    const cat = Number(r.food_category_id)
    if (cat >= 9002 && cat <= 9602) continue // baby food, formula, human milk
    if (has(d, /\bNS as to\b|school lunch|\bschool\b|Puerto Rican style|infant|toddler|baby food|diet frozen meal/i)) continue
    if (FAT_VARIANT.test(d)) continue
    const base = d.replace(SOURCE_QUALIFIER, '').replace(/\s{2,}/g, ' ').trim().toLowerCase()
    const prev = byBase.get(base)
    const rank = sourceRank(d) * 1000 + d.length
    if (prev && prev.rank <= rank) continue
    byBase.set(base, { r, d, cat, base, rank })
  }
  // Cap near-identical variants of one food, keeping the shortest (most general) descriptions.
  const byPair = new Map()
  for (const x of byBase.values()) {
    const pair = x.base.split(',').slice(0, 2).join(',')
    const list = byPair.get(pair) ?? []
    list.push(x)
    byPair.set(pair, list)
  }
  // Then at most `perCategory` per WWEIA category, most general (shortest) first: plain foods over specific combinations.
  const byCat = new Map()
  for (const list of byPair.values()) {
    list.sort((a, b) => a.d.length - b.d.length)
    for (const x of list.slice(0, PER_PAIR)) byCat.set(x.cat, [...(byCat.get(x.cat) ?? []), x])
  }
  const keep = []
  for (const list of byCat.values()) {
    list.sort((a, b) => a.d.length - b.d.length)
    for (const { r, d, cat } of list.slice(0, perCategory))
      keep.push({ ds: 'fndds', fdcId: Number(r.fdc_id), description: d, cat, name: fnddsName(d), category: fnddsCategory(cat), per: fnddsPerMl(cat, d) ? 'ml' : undefined })
  }
  return keep
}

const fnddsName = (d) => d.replace(/, NFS\b/g, '').replace(/\s{2,}/g, ' ').trim()

function fnddsPerMl(cat, d) {
  if (has(d, /powder|dry mix|frozen|whipped|pudding|ice cream|cereal|yogurt/i)) return false
  return (cat >= 1002 && cat <= 1402) || cat === 1902 || cat === 8008 || (cat >= 7002 && cat <= 7804)
}

function fnddsCategory(cat) {
  if (cat < 1600 || cat === 1902) return cat <= 1402 || cat === 1902 ? 'Drinks' : 'Dairy'
  if (cat < 2000) return 'Dairy'
  if (cat < 2400) return 'Meat & poultry'
  if (cat < 2500) return 'Fish & seafood'
  if (cat < 2600) return 'Eggs'
  if (cat < 2800) return 'Meat & poultry'
  if (cat === 2802) return 'Legumes'
  if (cat === 2804) return 'Nuts & seeds'
  if (cat === 2806) return 'Legumes'
  if (cat < 4000) return 'Dishes'
  if (cat < 4200) return 'Grains'
  if (cat < 4600) return 'Baked goods'
  if (cat < 5000) return 'Grains'
  if (cat < 5500) return 'Snacks'
  if (cat < 6000) return 'Sweets & desserts'
  if (cat < 6400) return 'Fruit'
  if (cat < 7000) return 'Vegetables'
  if (cat < 8000) return 'Drinks'
  if (cat < 8400) return cat === 8006 || cat === 8008 ? 'Dairy' : 'Fats, oils & dressings'
  if (cat < 8800) return 'Condiments & sauces'
  if (cat < 9000) return 'Sweeteners & spreads'
  if (cat === 9802) return 'Drinks'
  return 'Other'
}

/** SR Legacy food_category_id → rule. Categories not listed are covered by FNDDS. */
const SR_RULES = {
  1: { category: 'Dairy', ok: (d) => !has(d, /imitation|dried|powder|substitute|whey|human/i) },
  2: { category: 'Spices & herbs', ok: () => true },
  4: { category: 'Fats, oils & dressings', ok: (d) => !(has(d, /commercial/) && !has(d, /^Salad dressing/)) && !has(d, /industrial|household|confectionery|frying|pourable|Margarine-like|Shortening/i) },
  5: {
    category: 'Meat & poultry',
    ok: (d) =>
      (has(d, /^Chicken, broilers or fryers, (breast|thigh|drumstick|wing|leg), meat (only|and skin), (raw|cooked, roasted)$/) ||
        has(d, /^(Chicken|Turkey), ground, (raw|cooked)/) ||
        has(d, /^Turkey, (whole, )?breast, meat only, (raw|roasted)/) ||
        has(d, /^Duck, domesticated, meat only, (raw|cooked, roasted)$/)),
  },
  9: { category: 'Fruit', ok: (d) => has(d, /, raw$|frozen, unsweetened$|canned, juice pack, solids and liquids$|, dried(, sulfured)?$|uncooked$/) && !has(d, /juice|nectar/) },
  10: {
    category: 'Meat & poultry',
    ok: (d) =>
      has(d, /^Pork, fresh, ground, (raw|cooked)/) ||
      has(d, /^Pork, fresh, loin, (tenderloin|center loin \(chops\)|blade \(chops\)), boneless?,? ?separable lean and fat, raw$/) ||
      has(d, /^Pork, fresh, loin, tenderloin, separable lean only, (raw|cooked, roasted)$/) ||
      has(d, /^Pork, fresh, spareribs, separable lean and fat, (raw|cooked, braised)$/) ||
      has(d, /^Pork, fresh, shoulder, whole, separable lean and fat, raw$/) ||
      has(d, /^Pork, cured, (bacon, pre-sliced, raw|bacon, cooked, baked|ham, boneless, regular \(approximately 11% fat\), roasted)/),
  },
  11: {
    category: 'Vegetables',
    ok: (d) => has(d, /, raw$|cooked, boiled, drained, without salt$|canned, (regular pack, )?drained solids$/) && !has(d.replace(/\s*\([^)]*\)/g, ''), /with salt|mature seeds|Seaweed, Canadian|leaves|tops|sprouted|pods|seeds/),
  },
  12: { category: 'Nuts & seeds', ok: (d) => !has(d, /with salt added|salt added|dried \(decorticated\)|defatted|flour, (partially|low fat)|lightly salted/) },
  13: {
    category: 'Meat & poultry',
    ok: (d) =>
      has(d, /^Beef, ground, \d+% lean meat \/ \d+% fat, (raw|crumbles, cooked, pan-browned|patty, cooked, broiled)$/) ||
      has(d, /^Beef, (top sirloin, steak|rib eye, small end \(ribs 10-12\)|tenderloin, steak|flank, steak|brisket, flat half|chuck, arm pot roast|round, eye of round, roast|short loin, t-bone steak|skirt steak), separable lean and fat, trimmed to 0" fat, (all grades|choice), raw$/),
  },
  15: { category: 'Fish & seafood', ok: (d) => has(d, /, raw$|cooked, (dry heat|moist heat)$|canned( in (water|oil))?(, drained solids)?(, without salt)?$/) && !has(d, /with salt|mixed species, (canned|cooked)/) },
  16: {
    category: 'Legumes',
    ok: (d) =>
      (has(d, /mature seeds, (raw|cooked, boiled, without salt)$|canned(, drained solids)?$|^Tofu, (raw|firm|soft)|^Tempeh$|^Hummus, commercial$|^Peanut butter, (smooth|chunky) style, without salt$|^Soymilk|^Edamame/) &&
        !has(d, /with salt|sprouted|Soymilk.*(fluid, unfortified|chocolate)/)),
  },
  17: { category: 'Meat & poultry', ok: (d) => has(d, /^(Lamb|Veal), ground, (raw|cooked, broiled)$|^Game meat, bison, ground, (raw|cooked, pan-broiled)$|^Game meat, venison, ground, (raw|cooked, pan-broiled)$/) },
  19: {
    category: 'Sweeteners & spreads',
    ok: (d) => has(d, /^(Sugars?, (granulated|brown|powdered|maple)|Honey$|Syrups?, (maple|corn, light|corn, dark|table blends)|Molasses$|Jams and preserves$|Jellies$|Cocoa, dry powder, unsweetened$|Baking chocolate, unsweetened|Chocolate, dark, (60-69|70-85)% cacao solids|Agave|Marshmallows$|Gelatin desserts, dry mix$)/i),
  },
  20: { category: 'Grains', ok: (d) => !has(d, /enriched, with added salt|with salt|unenriched, cooked, with salt|fresh-refrigerated|Macaroni, protein-fortified|noodles, japanese, soba, cooked|Rice noodles, dry$/) },
}

const SR_PANTRY = /Leavening|Baking|Yeast|Vinegar|Salt, table|Vanilla extract|Cornstarch|Flour|Arrowroot|Gelatin/i

/**
 * SR Legacy records worth offering. `eaten`: first words of FNDDS
 * descriptions — foods Americans report eating (NHANES); SR foods outside it
 * (arrowhead, burdock, balsam-pear…) are left out unless they are pantry items.
 */
export function selectSr(rows, eaten = null) {
  const keep = []
  for (const r of rows) {
    const rule = SR_RULES[Number(r.food_category_id)]
    const d = r.description
    const pantry = SR_PANTRY.test(d) && has(d, /^(Leavening agents|Yeast|Vinegar|Salt, table|Vanilla extract|Cornstarch|Arrowroot flour|Gelatins, dry powder, unsweetened|Wheat flour|Rice flour|Rye flour|Corn flour|Spelt|Semolina|Buckwheat flour|Almond flour)/i)
    if (!pantry && (!rule || !rule.ok(d))) continue
    if (BRAND.test(d.replace(/\bUSDA\b/, ''))) continue
    if (has(d, /low sodium|filled|fortified|with added vitamin|with added nonfat milk solids|Natreon|oleic|linoleic|cold pressed|spray-style|no cholesterol|with salt\b|low calorie or diet/i)) continue
    if (eaten && !pantry && ![2, 4, 13, 10, 5, 17, 20].includes(Number(r.food_category_id)) && !eaten.has(firstWord(d))) continue
    keep.push({ ds: 'sr', fdcId: Number(r.fdc_id), description: d, name: srName(d), category: pantry ? 'Pantry' : /^Eggs?,/.test(d) ? 'Eggs' : rule.category })
  }
  return keep
}

export function srName(d) {
  return d
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^Salad dressing, ([a-z][a-z ]*?)(?: dressing)?, (?:commercial, )?/i, (_, k) => `${k[0].toUpperCase()}${k.slice(1)} dressing, `)
    .replace(/ dressing, regular$/, ' dressing')
    .replace(/^Chicken, broilers or fryers, /, 'Chicken ')
    .replace(/^Beef, ground, (\d+)% lean meat \/ (\d+)% fat/, 'Ground beef, $1% lean / $2% fat')
    .replace(/^Pork, fresh, ground/, 'Ground pork')
    .replace(/^Pork, fresh, /, 'Pork ')
    .replace(/^Pork, cured, /, '')
    .replace(/^(Chicken|Turkey|Lamb|Veal), ground/, 'Ground $1')
    .replace(/^Game meat, (bison|venison), ground/, 'Ground $1')
    .replace(/, separable lean and fat/, '')
    .replace(/, trimmed to 0" fat/, '')
    .replace(/, (all grades|choice)/, '')
    .replace(/, mature seeds/, '')
    .replace(/, cooked, boiled, drained, without salt$/, ', boiled')
    .replace(/, cooked, boiled, without salt$/, ', cooked')
    .replace(/, without salt/, '')
    .replace(/ ,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Search aliases for common alternative names (matched on the display name). */
export const ALIAS_RULES = [
  [/\bhalf and half\b/i, ['half & half', 'half-and-half', 'half n half']],
  [/^Cream, heavy/i, ['heavy cream', 'heavy whipping cream', 'whipping cream']],
  [/^Cream, light/i, ['light cream', 'coffee cream', 'table cream']],
  [/^Coffee creamer/i, ['creamer', 'non-dairy creamer', 'coffee whitener']],
  [/scallion|spring onion/i, ['green onions', 'scallions', 'spring onions']],
  [/chickpea|garbanzo/i, ['garbanzo beans', 'chickpeas', 'chick peas']],
  [/^Ground beef|^Beef, ground/i, ['hamburger meat', 'hamburger', 'minced beef', 'mince']],
  [/^Ground (pork|turkey|chicken|lamb)/i, ['minced']],
  [/^Nutrition bar|protein bar/i, ['protein bar', 'energy bar']],
  [/^Soft drink|cola\b/i, ['soda', 'pop', 'soft drink']],
  [/^Peppers?, sweet|bell pepper/i, ['bell pepper', 'capsicum']],
  [/^Squash, summer, zucchini|zucchini/i, ['zucchini', 'courgette']],
  [/^Coriander|cilantro/i, ['cilantro', 'coriander']],
  [/^Eggplant/i, ['aubergine']],
  [/^Shrimp/i, ['prawns']],
  [/^Cheese, Cheddar/i, ['cheddar cheese']],
  [/^Cheese, Mozzarella/i, ['mozzarella cheese']],
  [/^Cheese, Parmesan/i, ['parmesan cheese', 'parmigiano']],
  [/^Cheese, cream|^Cream cheese/i, ['cream cheese']],
  [/^Sour cream/i, ['soured cream']],
  [/^Egg, whole/i, ['eggs', 'whole egg']],
  [/^Egg, white|^Egg white/i, ['egg whites']],
  [/^Egg, yolk|^Egg yolk/i, ['egg yolks']],
  [/^Oil, olive|^Olive oil/i, ['olive oil', 'extra virgin olive oil', 'evoo']],
  [/^((Ranch|Italian|French|Caesar|Thousand island|Blue or roquefort cheese|Honey mustard|Green goddess|Russian|Creamy|Poppyseed|Sesame seed|Peppercorn|Coleslaw|Buttermilk) dressing|Vinaigrette)/i, ['salad dressing']],
  [/^Wheat flour, white, all-purpose/i, ['all purpose flour', 'plain flour', 'flour']],
  [/^Sugars?, granulated/i, ['white sugar', 'table sugar', 'sugar']],
  [/^Leavening agents, baking soda/i, ['baking soda', 'bicarbonate of soda']],
  [/^Leavening agents, baking powder/i, ['baking powder']],
  [/^Spices, pepper, black/i, ['black pepper', 'pepper']],
  [/^Salt, table/i, ['salt']],
  [/^Frankfurter|hot dog/i, ['hot dog', 'frankfurter', 'wiener']],
  [/^Popcorn/i, ['popcorn']],
  [/^Potato chips/i, ['crisps', 'chips']],
  [/^Oatmeal|^Oats/i, ['oats', 'porridge']],
  [/^Tortilla, flour/i, ['flour tortilla', 'wrap']],
  [/^Seltzer|carbonated water|sparkling water/i, ['sparkling water', 'seltzer', 'club soda']],
  [/^Sports drink/i, ['gatorade', 'electrolyte drink']],
  [/^Tea, hot|^Tea, iced|^Tea, brewed/i, ['tea']],
]

export function aliasesFor(name) {
  const out = []
  for (const [re, list] of ALIAS_RULES) if (re.test(name)) for (const a of list) if (!out.includes(a) && a.toLowerCase() !== name.toLowerCase()) out.push(a)
  return out
}

/** Key for spotting the same food twice (across datasets or vs the curated list). */
export function sameFoodKey(text) {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/\bnfs\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** First words that name a class rather than a food ("Fish, salmon"): the family is then the first two parts. */
const CLASS_WORDS = new Set(
  'fish|cheese|bread|cookie|nuts|beans|spices|seeds|oil|cereal|crackers|soup|salad dressing|pie|cake|cake or cupcake|candy|juice|tea|coffee|soft drink|pork|beef|lamb|veal|chicken|turkey|game meat|sauce|vegetable|squash|peppers|lettuce|cabbage|onions|mushrooms|potato|rice|pasta|noodles|tortilla|roll|muffin|ice cream|yogurt|milk|cream|wheat flour|syrups|sugars|sweetener|wine|beer|liquor|cocktail|pizza|sandwich|burrito|taco|egg|egg omelet or scrambled egg|chips|popcorn|pretzels|granola|nutrition bar|cereal bar|soy|tofu|meatless|shrimp|crab|clams|oysters|lobster|scallops|salmon|tuna|seaweed|greens|peas|corn|tomatoes|apples|grapes|plums|melons|berries|cherries|pears|peaches|frankfurter or hot dog|sausage|bologna|ham|bacon|leavening agents|vinegar'
    .split('|'),
)
export function familyOf(description) {
  const parts = description.toLowerCase().replace(/\([^)]*\)/g, '').split(',').map((p) => p.trim())
  return CLASS_WORDS.has(parts[0]) ? parts.slice(0, 2).join(', ') : parts[0]
}

/** Keep at most `n` records per family, shortest (most general) descriptions first; order otherwise kept. */
export function capFamilies(list, n) {
  const groups = new Map()
  for (const x of list) {
    const k = `${x.ds === 'sr' ? 'sr:' : ''}${familyOf(x.description)}`
    const g = groups.get(k) ?? []
    g.push(x)
    groups.set(k, g)
  }
  const keep = new Set()
  for (const g of groups.values()) for (const x of [...g].sort((a, b) => a.description.length - b.description.length).slice(0, n)) keep.add(x)
  return list.filter((x) => keep.has(x))
}

/** First word of a description, singular and lower-case ("Apples, raw" → "apple"). */
export function firstWord(d) {
  const w = d.toLowerCase().split(/[ ,(]/)[0]
  return w.length > 3 && w.endsWith('es') && !w.endsWith('ses') ? w.replace(/ies$/, 'y').replace(/oes$/, 'o').replace(/es$/, 'e') : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w
}
