/**
 * Dietary restriction and allergy screening for food ideas (1H).
 *
 * Conservative by design:
 *  - a food whose name, category or saved ingredient list matches a listed
 *    restriction is excluded (a known conflict);
 *  - generic mixed dishes and baked goods have no ingredient list, so when
 *    any restriction is listed they are excluded as "ingredients unknown";
 *  - everything else is labelled with how far it was checked. Nothing is
 *    ever called allergy-safe: generic USDA records carry no allergen
 *    information, and products change, so labels must be checked.
 */
import type { Profile } from '../profile'

export interface RestrictionRule {
  label: string
  terms: string[]
  categories: string[]
  /** Certification (halal, kosher) can't be known from a food name. */
  certification?: boolean
  /** Typed by the user and not recognised: matched by name only. */
  freeText?: boolean
}

const MILK = ['milk', 'cheese', 'yogurt', 'yoghurt', 'cream', 'butter', 'whey', 'casein', 'kefir', 'custard', 'pudding', 'latte', 'cappuccino', 'ghee', 'lactose', 'queso', 'paneer', 'ricotta', 'mozzarella', 'cheddar', 'parmesan', 'milkshake']
const EGG = ['egg', 'eggs', 'mayonnaise', 'meringue', 'omelet', 'omelette', 'quiche']
const GLUTEN = ['wheat', 'bread', 'bagel', 'pasta', 'spaghetti', 'macaroni', 'noodle', 'noodles', 'flour', 'cracker', 'crackers', 'cereal', 'muffin', 'pancake', 'waffle', 'tortilla', 'pizza', 'cookie', 'cake', 'pie', 'biscuit', 'barley', 'rye', 'couscous', 'bulgur', 'semolina', 'pretzel', 'croissant', 'bun', 'roll', 'sandwich', 'burger', 'dumpling', 'seitan', 'beer', 'malt', 'oat', 'oats', 'oatmeal', 'granola', 'breaded', 'toast']
const TREE_NUTS = ['almond', 'cashew', 'walnut', 'pecan', 'pistachio', 'hazelnut', 'filbert', 'macadamia', 'brazil nut', 'pine nut', 'nut', 'nuts', 'praline', 'marzipan', 'nutella', 'pesto']
const SHELLFISH = ['shrimp', 'crab', 'lobster', 'prawn', 'clam', 'clams', 'oyster', 'scallop', 'mussel', 'crayfish', 'squid', 'octopus', 'calamari', 'shellfish']
const MEAT = ['beef', 'pork', 'chicken', 'turkey', 'ham', 'bacon', 'sausage', 'pepperoni', 'salami', 'meat', 'lamb', 'veal', 'hot dog', 'frankfurter', 'hamburger', 'cheeseburger', 'jerky', 'lard', 'meatball', 'meatballs', 'gelatin', 'ribs', 'steak', 'duck', 'venison', 'bologna', 'chorizo', 'prosciutto', 'liver']
const FISH = ['fish', 'tuna', 'salmon', 'cod', 'tilapia', 'sardine', 'sardines', 'anchovy', 'anchovies', 'trout', 'halibut', 'catfish', 'mackerel', 'sushi', 'sashimi', 'fish sauce']
const PORK = ['pork', 'ham', 'bacon', 'pepperoni', 'prosciutto', 'lard', 'salami', 'chorizo', 'gelatin']
const ALCOHOL = ['wine', 'beer', 'liquor', 'rum', 'vodka', 'whiskey', 'alcohol', 'cocktail']

/** Recognised allergies and restrictions, matched against what the user typed. */
const KNOWN: { match: RegExp; rule: RestrictionRule }[] = [
  { match: /peanut|groundnut/i, rule: { label: 'Peanuts', terms: ['peanut', 'peanuts', 'groundnut'], categories: [] } },
  { match: /tree ?nut|almond|cashew|walnut|pecan|pistachio|hazelnut|macadamia|^nuts?$/i, rule: { label: 'Tree nuts', terms: TREE_NUTS, categories: ['Nuts & seeds'] } },
  { match: /milk|dairy|lactose|casein|whey/i, rule: { label: 'Milk', terms: MILK, categories: ['Dairy'] } },
  { match: /\beggs?\b/i, rule: { label: 'Eggs', terms: EGG, categories: ['Eggs'] } },
  { match: /wheat|gluten|celiac|coeliac/i, rule: { label: 'Wheat / gluten', terms: GLUTEN, categories: [] } },
  { match: /\bsoy|soya|tofu|edamame/i, rule: { label: 'Soy', terms: ['soy', 'soya', 'tofu', 'edamame', 'tempeh', 'miso', 'soybean', 'soybeans'], categories: [] } },
  { match: /shellfish|shrimp|crab|lobster|prawn|crustacean|mollus|clam|oyster|scallop|mussel/i, rule: { label: 'Shellfish', terms: SHELLFISH, categories: [] } },
  { match: /\bfish\b|salmon|tuna|\bcod\b/i, rule: { label: 'Fish', terms: [...FISH, ...SHELLFISH], categories: ['Fish & seafood'] } },
  { match: /sesame|tahini/i, rule: { label: 'Sesame', terms: ['sesame', 'tahini', 'hummus', 'halva'], categories: [] } },
]

const PREFERENCES: Record<string, RestrictionRule> = {
  Vegetarian: { label: 'Vegetarian', terms: [...MEAT, ...FISH, ...SHELLFISH], categories: ['Meat & poultry', 'Fish & seafood'] },
  Vegan: { label: 'Vegan', terms: [...MEAT, ...FISH, ...SHELLFISH, ...MILK, ...EGG, 'honey'], categories: ['Meat & poultry', 'Fish & seafood', 'Dairy', 'Eggs'] },
  Pescatarian: { label: 'Pescatarian', terms: MEAT, categories: ['Meat & poultry'] },
  'Gluten-free': { label: 'Gluten-free', terms: GLUTEN, categories: [] },
  'Dairy-free': { label: 'Dairy-free', terms: MILK, categories: ['Dairy'] },
  Halal: { label: 'Halal', terms: [...PORK, ...ALCOHOL], categories: [], certification: true },
  Kosher: { label: 'Kosher', terms: [...PORK, ...SHELLFISH], categories: [], certification: true },
}

/** Words that contain a restricted term but aren't that food. */
const FALSE_FRIENDS = ['eggplant', 'butternut', 'coconut', 'nutmeg', 'cream of tartar', 'buttermilk biscuit mix']

/** Generic categories that are mixtures with no ingredient list. */
export const MIXED_CATEGORIES = new Set(['Dishes', 'Meals', 'Baked goods', 'Sweets & desserts', 'Snacks'])

export interface RestrictionSet {
  rules: RestrictionRule[]
  /** True when the user listed any restriction, allergy or exclusive diet. */
  any: boolean
}

export function restrictionsFor(profile: Profile | null | undefined): RestrictionSet {
  const rules: RestrictionRule[] = []
  for (const p of profile?.dietaryPreferences ?? []) if (PREFERENCES[p]) rules.push(PREFERENCES[p])
  for (const raw of profile?.restrictions ?? []) {
    const text = raw.trim()
    if (!text) continue
    const known = KNOWN.filter((k) => k.match.test(text)).map((k) => k.rule)
    if (known.length) rules.push(...known)
    else rules.push({ label: text, terms: [normaliseTerm(text)], categories: [], freeText: true })
  }
  return { rules, any: rules.length > 0 }
}

const normaliseTerm = (s: string) => s.toLowerCase().replace(/\b(allergy|allergic to|intolerance|intolerant|no|avoid|free)\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

function containsTerm(text: string, term: string): boolean {
  if (!term) return false
  let t = text
  for (const f of FALSE_FRIENDS) t = t.replaceAll(f, ' ')
  const esc = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Whole word, allowing a plural "s" / "es".
  return new RegExp(`\\b${esc}(e?s)?\\b`).test(t)
}

export type ScreenStatus =
  /** No restrictions listed. */
  | 'none-listed'
  /** A listed restriction matches the name, category or saved ingredients: excluded. */
  | 'conflict'
  /** A generic mixed food without an ingredient list while restrictions are listed: excluded. */
  | 'ingredients-unknown'
  /** Name (and category) checked; no ingredient list available. */
  | 'name-only'
  /** A saved ingredient list was checked and nothing listed matched. */
  | 'ingredients-checked'

export interface ScreenResult {
  status: ScreenStatus
  matched: string[]
  note: string
}

export const isExcluded = (s: ScreenResult) => s.status === 'conflict' || s.status === 'ingredients-unknown'

export function screenFood(food: { name: string; category?: string; ingredients?: string; generic: boolean }, set: RestrictionSet): ScreenResult {
  if (!set.any) return { status: 'none-listed', matched: [], note: '' }
  const name = food.name.toLowerCase()
  const ingredients = food.ingredients?.toLowerCase()
  const matched: string[] = []
  for (const r of set.rules) {
    const hit = (food.category !== undefined && r.categories.includes(food.category)) || r.terms.some((t) => containsTerm(name, t) || (ingredients !== undefined && containsTerm(ingredients, t)))
    if (hit) matched.push(r.label)
  }
  if (matched.length) return { status: 'conflict', matched, note: `Left out: may conflict with ${matched.join(', ')}.` }
  const cert = set.rules.filter((r) => r.certification).map((r) => r.label)
  const certNote = cert.length ? ` ${cert.join(' and ')} status depends on preparation and certification, which Prosper can't know.` : ''
  const free = set.rules.filter((r) => r.freeText).map((r) => r.label)
  const freeNote = free.length ? ` "${free.join('", "')}" was matched by food name only.` : ''
  if (food.generic && food.category && MIXED_CATEGORIES.has(food.category))
    return { status: 'ingredients-unknown', matched: [], note: 'Left out: a mixed food with no ingredient list, so it could not be checked against your restrictions.' }
  if (ingredients) return { status: 'ingredients-checked', matched: [], note: `No listed restriction found in the saved ingredient list. Products change — check the label.${certNote}${freeNote}` }
  return { status: 'name-only', matched: [], note: `Checked by name only: ${food.generic ? 'generic USDA records' : 'this record'} list no ingredients or allergens. Check labels; this doesn't mean it's safe for you.${certNote}${freeNote}` }
}
