import { describe, expect, it } from 'vitest'
import { associationMap, NOTHING_RECORDED, type PlannedItem } from '../athletic/timeline'
import { expandOccurrences, type ActivityPlan, type OccurrenceOverride } from '../athletic/schedule'
import { RULES as ATHLETIC_RULES } from '../athletic/guidance'
import type { JournalEntry, MealOccasion } from '../journal'
import type { NutrientProfile } from '../nutrients'
import { EMPTY_PROFILE, type Profile } from '../profile'
import type { Favorite, MealTemplate, SavedItem } from '../saved'
import { verified } from '../values'
import { coachAudience } from './applicability'
import { buildCoaching, type CoachInput, type CoachResult, type Suggestion } from './coach'
import { buildPool, candidateFromFavorite, candidateFromGeneric, candidateFromTemplate, eligibleGeneric, familiarity, rankFoods, type FoodCandidate, type GenericFoodData } from './foods'
import { nutrientPattern } from './observations'
import { coverageOf, foodHighlights, ideasOf, loosePlanned, recordCalendar, todayFocus, upcomingSessions } from './insights'
import { DEFAULT_COACH_PREFS, dismiss, EMPTY_HISTORY, effectiveInterests, markShown, parseCoachHistory, parseCoachPrefs, pause, resume, type CoachHistory, type CoachPrefs } from './preferences'
import { restrictionsFor, screenFood } from './restrictions'
import { COACH_RULES, COACH_SUPPRESSED, HEURISTICS, resolveEvidence } from './rules'

// ---------- fixtures ----------

const TODAY = '2026-12-17' // Thursday
const at = (h: number, m = 0, d = 17) => new Date(2026, 11, d, h, m).getTime()
const dateOf = (offset: number) => {
  const t = new Date(2026, 11, 17 + offset)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

const profile = (p: Partial<Profile>): Profile => ({ ...EMPTY_PROFILE, sex: 'female', ...p })
const adult = profile({ ageYears: 34, weightKg: 65 })
const teenAthlete = profile({ ageYears: 16, weightKg: 58, athleteMode: true, sports: ['Wrestling'] })
const adultAthlete = profile({ ageYears: 30, weightKg: 70, athleteMode: true })

let n = 0
function entry(name: string, date: string, hour: number, nutrients: NutrientProfile, extra: Partial<JournalEntry> = {}): JournalEntry {
  n++
  const [y, m, d] = date.split('-').map(Number)
  return {
    id: `e${n}`,
    schemaVersion: 3,
    kind: 'food',
    food: { name, identification: { method: 'manual', status: 'confirmed' } },
    consumedAt: new Date(y, m - 1, d, hour).toISOString(),
    localDate: date,
    serving: { quantity: 1, unit: 'serving' },
    nutrients,
    provenance: [{ id: 'manual', method: 'manual', source: 'user', retrievedAt: '' }],
    createdAt: '',
    updatedAt: '',
    ...extra,
  }
}
const water = (date: string, hour: number) =>
  entry('Water', date, hour, { energy: verified(0) }, { kind: 'drink', hydration: { fluidMl: verified(250) } })

/** Seven past days of lunch and dinner with complete calcium values, `mg` a day in total. */
const calciumWeek = (mg: number) =>
  Array.from({ length: 7 }, (_, i) => (['lunch', 'dinner'] as const).map((occasion, j) => entry('Rice bowl', dateOf(-1 - i), 12 + j * 6, { calcium: verified(mg / 2), protein: verified(10) }, { occasion }))).flat()

const g = (name: string, category: string, per100g: Record<string, number>, portion = { label: '1 cup', grams: 150 }, common = true): GenericFoodData => ({
  name,
  category,
  fdcId: 1,
  common,
  per100g,
  portions: [portion],
})
const CATALOGUE: [string, GenericFoodData][] = [
  ['yogurt', g('Yogurt, plain, low fat', 'Dairy', { calcium: 183, protein: 5.3, carbohydrate: 7, fat: 1.6, fiber: 0 }, { label: '1 container (6 oz)', grams: 170 })],
  ['milk', g('Milk, low fat (1%)', 'Dairy', { calcium: 125, protein: 3.4, carbohydrate: 5, fat: 1, fiber: 0 })],
  ['tofu', g('Tofu, calcium set', 'Legumes', { calcium: 350, protein: 8, carbohydrate: 2, fat: 4.8, fiber: 0.3 }, { label: '1/2 cup', grams: 126 })],
  ['kale', g('Kale, cooked', 'Vegetables', { calcium: 150, carbohydrate: 5.6, fiber: 2, fat: 0.4, protein: 1.9 }, { label: '1 cup', grams: 118 })],
  ['almonds', g('Almonds', 'Nuts & seeds', { calcium: 269, protein: 21, carbohydrate: 22, fat: 50, fiber: 12 }, { label: '1 oz', grams: 28 })],
  ['pb', g('Peanut butter', 'Legumes', { calcium: 49, protein: 22, carbohydrate: 22, fat: 51, fiber: 5 }, { label: '2 tbsp', grams: 32 })],
  ['banana', g('Banana, raw', 'Fruit', { carbohydrate: 23, fat: 0.3, fiber: 2.6, protein: 1.1, calcium: 5 }, { label: '1 medium', grams: 118 })],
  ['rice', g('Rice, white, cooked', 'Grains', { carbohydrate: 28, fat: 0.3, fiber: 0.4, protein: 2.7, calcium: 10 }, { label: '1 cup', grams: 158 })],
  ['bagel', g('Bagel, plain', 'Baked goods', { carbohydrate: 50, fat: 1.5, fiber: 2.3, protein: 10, calcium: 20 }, { label: '1 bagel', grams: 105 })],
  ['chicken', g('Chicken breast, roasted', 'Meat & poultry', { protein: 31, carbohydrate: 0, fat: 3.6, calcium: 15 }, { label: '3 oz', grams: 85 })],
  ['lasagna', g('Lasagna with meat', 'Dishes', { calcium: 150, protein: 10, carbohydrate: 15, fat: 6, fiber: 1 }, { label: '1 piece', grams: 250 })],
  ['soda', g('Soft drink, cola', 'Drinks', { carbohydrate: 10.6, calcium: 2 }, { label: '1 can', grams: 240 })],
  ['oil', g('Olive oil', 'Fats, oils & dressings', { fat: 100 }, { label: '1 tbsp', grams: 14 })],
  ['chickenRaw', g('Chicken, raw', 'Meat & poultry', { protein: 23 }, { label: '3 oz', grams: 85 })],
  ['beans', g('Black beans, cooked', 'Legumes', { protein: 8.9, carbohydrate: 23.7, fiber: 8.7, fat: 0.5, calcium: 27, iron: 2.1 }, { label: '1/2 cup', grams: 86 })],
]
const genericCandidates = (): FoodCandidate[] => CATALOGUE.filter(([, d]) => eligibleGeneric(d)).map(([id, d]) => candidateFromGeneric(id, d)!).filter(Boolean)

const item = (name: string, nutrients: NutrientProfile): SavedItem =>
  ({
    food: { name, identification: { method: 'manual', status: 'confirmed' } },
    kind: 'food',
    serving: { quantity: 1, unit: 'serving' },
    nutrients,
    provenance: [{ id: 'manual', method: 'manual', source: 'user', retrievedAt: '' }],
  }) as unknown as SavedItem
const favorite = (name: string, nutrients: NutrientProfile): Favorite => ({ id: `fav-${name}`, key: `name:${name.toLowerCase()}`, item: item(name, nutrients), createdAt: '', updatedAt: '' })
const template = (name: string, occasion: MealOccasion, items: SavedItem[]): MealTemplate => ({ id: `tpl-${name}`, name, occasion, items, createdAt: '', updatedAt: '' })

const plan = (p: Partial<ActivityPlan>): ActivityPlan => ({ id: 'p1', sport: 'Wrestling', type: 'practice', date: TODAY, time: '15:30', durationMin: 120, intensity: 'hard', createdAt: '', updatedAt: '', ...p })

interface Scenario {
  now?: number
  profile?: Profile | null
  prefs?: Partial<CoachPrefs> | null
  history?: CoachHistory
  entries?: JournalEntry[]
  plans?: ActivityPlan[]
  overrides?: OccurrenceOverride[]
  planned?: PlannedItem[]
  favorites?: Favorite[]
  templates?: MealTemplate[]
  catalogue?: boolean
}

function input(s: Scenario = {}): CoachInput {
  const entries = s.entries ?? []
  const occurrences = expandOccurrences(s.plans ?? [], s.overrides ?? [], dateOf(-14), dateOf(1))
  const favorites = s.favorites ?? []
  const templates = s.templates ?? []
  const fam = familiarity(entries)
  const candidates = [...favorites.map((f) => candidateFromFavorite(f, fam)), ...templates.map(candidateFromTemplate), ...(s.catalogue === false ? [] : genericCandidates())]
  return {
    now: s.now ?? at(15, 0),
    today: TODAY,
    profile: s.profile === undefined ? adult : s.profile,
    prefs: s.prefs === null ? null : { ...DEFAULT_COACH_PREFS, ...(s.prefs ?? {}) },
    history: s.history ?? EMPTY_HISTORY,
    entries,
    occurrences,
    associations: associationMap(entries, occurrences, []),
    planned: s.planned ?? [],
    favorites,
    templates,
    candidates,
    categoryOf: () => undefined,
  }
}
const coach = (s: Scenario = {}) => buildCoaching(input(s))
const byRule = (r: CoachResult, ruleId: string) => r.suggestions.find((s) => s.ruleId === ruleId)

/**
 * Affirmative sentences only: Prosper's own disclaimers ("not a deficiency",
 * "never infers dehydration") name the very things it refuses to do.
 */
const affirmative = (t: string) =>
  t
    .split(/(?<=[.;:])\s+/)
    .filter((x) => !/\b(not|never|no|can't|isn't|doesn't|without|nor)\b/i.test(x))
    .join(' ')

/** Every user-visible string of a suggestion. */
const texts = (s: Suggestion): string[] => [
  s.title,
  s.observation,
  s.why,
  s.action ?? '',
  ...s.details,
  ...s.calculations,
  ...s.limitations,
  ...s.foods.map((f) => f.screen.note),
  ...s.guidance.flatMap((gi) => [gi.rule.title, gi.rule.text, gi.amount ? JSON.stringify(gi.amount) : '', gi.perKgText ?? '']),
]

// ---------- the evidence registry ----------

describe('coaching rules and evidence', () => {
  it('every rule resolves its evidence; athletic evidence points to existing 1G rules', () => {
    const athletic = new Set(ATHLETIC_RULES.map((r) => r.id))
    for (const r of COACH_RULES) {
      expect(r.evidence.length, r.id).toBeGreaterThan(0)
      for (const e of r.evidence) {
        if (e.type === 'athletic-rule') expect(athletic.has(e.id), `${r.id} → ${e.id}`).toBe(true)
        const ev = resolveEvidence(e)
        expect(ev.label).toBeTruthy()
        expect(ev.status).toBeTruthy()
      }
    }
  })

  it('heuristics are labelled as heuristics, not science', () => {
    for (const [id, h] of Object.entries(HEURISTICS)) {
      expect(h.basis, id).toMatch(/heuristic|product|conservative|Prosper/i)
      expect(h.label).toBeTruthy()
    }
    expect(resolveEvidence({ type: 'heuristic', id: 'nutrient-window' }).status).toMatch(/not scientific evidence/)
  })

  it('numeric comparisons are adult-only and suppressed topics are documented', () => {
    for (const r of COACH_RULES.filter((x) => x.numeric)) expect(r.populations).toEqual(['adult'])
    const topics = COACH_SUPPRESSED.map((s) => s.topic.toLowerCase()).join(' | ')
    for (const t of ['deficien', 'dehydrat', 'supplement', 'quality score']) expect(topics).toContain(t)
  })
})

// ---------- applicability ----------

describe('audience and applicability', () => {
  it('assigns populations by age; unknown age is never treated as adult', () => {
    expect(coachAudience(adult)).toMatchObject({ population: 'adult', numeric: true, minor: false })
    expect(coachAudience(profile({ ageYears: 18 }))).toMatchObject({ population: 'adolescent', numeric: false, minor: false })
    expect(coachAudience(profile({ ageYears: 16 }))).toMatchObject({ population: 'adolescent', numeric: false, minor: true })
    expect(coachAudience(profile({}))).toMatchObject({ population: 'unknown', numeric: false, minor: true })
    expect(coachAudience(null)).toMatchObject({ population: 'unknown', numeric: false, minor: true })
  })

  it('marks unsupported life stages and conditions and turns numeric comparisons off', () => {
    const a = coachAudience(profile({ ageYears: 30, restrictions: ['Pregnant', 'type 2 diabetes'] }))
    expect(a.numeric).toBe(false)
    expect(a.unsupported.length).toBe(2)
    expect(coachAudience(profile({ ageYears: 7 })).unsupported.join()).toMatch(/under 9/)
  })

  it('shows an education note instead of numbers for unsupported profiles', () => {
    const r = coach({ profile: profile({ ageYears: 30, restrictions: ['pregnancy'], nutrientsOfInterest: ['calcium'] }), entries: calciumWeek(300) })
    expect(byRule(r, 'education-unsupported')).toBeTruthy()
    expect(byRule(r, 'nutrient-pattern')).toBeUndefined()
    expect(byRule(r, 'nutrient-foods')).toBeTruthy()
  })

  it('asks for an age (without assuming adult) when it is missing', () => {
    const r = coach({ profile: profile({ nutrientsOfInterest: ['calcium'] }), entries: calciumWeek(300) })
    expect(byRule(r, 'education-age')).toBeTruthy()
    expect(byRule(r, 'nutrient-pattern')).toBeUndefined()
  })
})

// ---------- nutrient observations ----------

describe('nutrient observations', () => {
  it('describes a consistent multi-day pattern against a verified reference for adults', () => {
    const r = coach({ profile: { ...adult, nutrientsOfInterest: ['calcium'] }, entries: calciumWeek(400) })
    const s = byRule(r, 'nutrient-pattern')!
    expect(s.id).toBe('nutrient-pattern:calcium')
    expect(s.observation).toMatch(/On 7 of 7 days with 2 or more meals logged and complete calcium data, recorded calcium was below the RDA of 1,000 mg/)
    expect(s.why).toMatch(/not a deficiency/)
    expect(s.calculations.join(' ')).toMatch(/today left out/)
    expect(s.foods.length).toBeGreaterThan(0)
    expect(s.evidence.some((e) => e.kind === 'reference' && /Dietary Reference/i.test(e.label))).toBe(true)
  })

  it('never compares numbers for adolescents: food ideas instead', () => {
    const r = coach({ profile: { ...teenAthlete, nutrientsOfInterest: ['calcium'] }, entries: calciumWeek(400) })
    expect(byRule(r, 'nutrient-pattern')).toBeUndefined()
    const s = byRule(r, 'nutrient-foods')!
    expect(s.observation).not.toMatch(/\d+ mg|RDA|AI\b/)
    expect(s.why).toMatch(/food ideas rather than numerical comparisons/)
    // Teen athletes see the verified 1G food-based guidance, never adult numbers.
    expect(s.guidance.map((x) => x.rule.id)).toContain('teen-day-nutrients')
    expect(s.guidance.every((x) => !x.rule.id.startsWith('adult-'))).toBe(true)
  })

  it('does not describe a pattern from incomplete data (missing is never low)', () => {
    const entries = calciumWeek(400).map((e, i) => (i < 10 ? { ...e, nutrients: { protein: verified(20) } } : e))
    const res = nutrientPattern('calcium', entries, TODAY, adult)
    expect(res.status).toBe('none')
    if (res.status === 'none') expect(res.reason).toMatch(/never treated as low/)
    const r = coach({ profile: { ...adult, nutrientsOfInterest: ['calcium'] }, entries })
    expect(byRule(r, 'nutrient-pattern')).toBeUndefined()
    expect(r.insufficient.some((i) => i.ruleId === 'nutrient-pattern')).toBe(true)
  })

  it('requires enough history and ignores today', () => {
    const two = calciumWeek(400).slice(0, 4)
    expect(nutrientPattern('calcium', two, TODAY, adult)).toMatchObject({ status: 'none' })
    const onlyToday = Array.from({ length: 7 }, () => entry('Rice', TODAY, 8, { calcium: verified(100) }))
    expect(nutrientPattern('calcium', onlyToday, TODAY, adult)).toMatchObject({ status: 'none' })
  })

  it('does not describe a pattern when most days meet the reference', () => {
    const entries = calciumWeek(1200).map((e, i) => (i < 4 ? { ...e, nutrients: { calcium: verified(250) } } : e))
    expect(nutrientPattern('calcium', entries, TODAY, adult)).toMatchObject({ status: 'none', reason: 'No consistent pattern to describe.' })
  })

  it('never suggests sodium or sugars', () => {
    const r = coach({ profile: { ...adult, nutrientsOfInterest: ['sodium', 'sugars'] }, entries: calciumWeek(400) })
    expect(r.suggestions.some((s) => s.nutrient === 'sodium' || s.nutrient === 'sugars')).toBe(false)
  })
})

// ---------- food ideas ----------

describe('food ideas: ranking, provenance and restrictions', () => {
  const pool = () => buildPool(genericCandidates())

  it('skips oils, raw meats and other non-everyday catalogue records', () => {
    const names = genericCandidates().map((c) => c.name)
    expect(names).not.toContain('Olive oil')
    expect(names).not.toContain('Chicken, raw')
    expect(names).toContain('Yogurt, plain, low fat')
  })

  it('ranks deterministically, with values from the actual composition and its source', () => {
    const none = restrictionsFor(adult)
    const a = rankFoods(pool(), { kind: 'nutrient', key: 'calcium' }, none)
    const b = rankFoods(pool(), { kind: 'nutrient', key: 'calcium' }, none)
    expect(a.foods.map((f) => f.food.key)).toEqual(b.foods.map((f) => f.food.key))
    const yogurt = a.foods.find((f) => f.food.name.startsWith('Yogurt'))!
    expect(yogurt.food.nutrients.calcium).toBeCloseTo((183 * 170) / 100)
    expect(yogurt.food.basis).toBe('estimated')
    expect(yogurt.food.sourceLabel).toMatch(/USDA FoodData Central/)
    // Catalogue soft drinks are never offered.
    expect(a.foods.some((f) => /cola/i.test(f.food.name))).toBe(false)
  })

  it('never offers a food whose value is unknown', () => {
    const r = rankFoods(pool(), { kind: 'nutrient', key: 'iron' }, restrictionsFor(adult))
    expect(r.foods.every((f) => f.food.nutrients.iron !== undefined)).toBe(true)
  })

  it('puts familiar foods first and screens them like any other', () => {
    const fam = familiarity([])
    const fav = candidateFromFavorite(favorite('Cheese stick', { calcium: verified(200), protein: verified(7) }), fam)
    const p = buildPool([fav, ...genericCandidates()])
    const r = rankFoods(p, { kind: 'nutrient', key: 'calcium' }, restrictionsFor(adult))
    // Familiarity lifts a favorite above catalogue foods with more calcium per portion (yogurt), not above every one.
    const names = r.foods.map((f) => f.food.name)
    expect(names.indexOf('Cheese stick')).toBeGreaterThanOrEqual(0)
    expect(names.indexOf('Cheese stick')).toBeLessThan(names.indexOf('Yogurt, plain, low fat'))
    const dairyFree = rankFoods(p, { kind: 'nutrient', key: 'calcium' }, restrictionsFor(profile({ dietaryPreferences: ['Dairy-free'] })))
    expect(dairyFree.foods.some((f) => f.food.name === 'Cheese stick' || f.food.category === 'Dairy')).toBe(false)
    expect(dairyFree.conflicts).toBeGreaterThan(0)
  })

  it('excludes known allergen conflicts and mixed foods without ingredients; never says "safe"', () => {
    const set = restrictionsFor(profile({ restrictions: ['peanut allergy'] }))
    const r = rankFoods(pool(), { kind: 'nutrient', key: 'calcium' }, set)
    expect(r.foods.some((f) => /peanut/i.test(f.food.name))).toBe(false)
    expect(r.foods.some((f) => f.food.category === 'Dishes')).toBe(false)
    for (const f of r.foods) {
      expect(f.screen.status).toBe('name-only')
      expect(f.screen.note).toMatch(/Check labels/)
      expect(f.screen.note).not.toMatch(/\bis safe\b|allergy-safe|allergen-free/i)
    }
    expect(screenFood({ name: 'Granola bar', ingredients: 'oats, honey, peanuts', generic: false }, set).status).toBe('conflict')
    expect(screenFood({ name: 'Granola bar', ingredients: 'oats, honey', generic: false }, set)).toMatchObject({ status: 'ingredients-checked' })
    expect(screenFood({ name: 'Eggplant, cooked', generic: true }, restrictionsFor(profile({ restrictions: ['eggs'] }))).status).toBe('name-only')
  })

  it('matches unrecognised restrictions by name only and says so', () => {
    const set = restrictionsFor(profile({ restrictions: ['mango'] }))
    expect(screenFood({ name: 'Mango, raw', generic: true }, set).status).toBe('conflict')
    expect(screenFood({ name: 'Banana', generic: true }, set).note).toMatch(/"mango" was matched by food name only/)
  })

  it('notes certification limits for halal and kosher', () => {
    const set = restrictionsFor(profile({ dietaryPreferences: ['Halal'] }))
    expect(screenFood({ name: 'Rice', generic: true }, set).note).toMatch(/certification/)
  })

  it('uses saved meals at their usual time and stops once that meal is recorded', () => {
    const tpl = template('Oat breakfast', 'breakfast', [item('Oats', { carbohydrate: verified(27) }), item('Milk', { calcium: verified(300) })])
    const r = coach({ now: at(8), templates: [tpl] })
    const meal = byRule(r, 'meal-ideas')!
    expect(meal.id).toBe(`meal-ideas:${TODAY}:breakfast`)
    expect(meal.foods[0].food.origin).toBe('saved-meal')
    const after = coach({ now: at(8, 30), templates: [tpl], entries: [entry('Toast', TODAY, 7, {}, { occasion: 'breakfast' })] })
    expect(byRule(after, 'meal-ideas')).toBeUndefined()
  })

  it('does not offer the same food in two suggestions', () => {
    const r = coach({ profile: { ...adult, nutrientsOfInterest: ['calcium', 'protein'] }, entries: calciumWeek(400) })
    const keys = r.suggestions.flatMap((s) => s.foods.slice(0, HEURISTICS['food-ideas'].value as number).map((f) => f.food.key))
    expect(new Set(keys).size).toBe(keys.length)
  })
})

// ---------- activity and competition ----------

describe('activity-aware guidance', () => {
  it('puts an upcoming session first and lets it cover the current meal', () => {
    const r = coach({ profile: adultAthlete, now: at(13), plans: [plan({ time: '15:30' })], templates: [template('Lunch bowl', 'lunch', [item('Rice', { carbohydrate: verified(45) })])] })
    expect(r.suggestions[0].ruleId).toBe('activity-before')
    expect(r.suggestions[0].id).toBe(`activity-before:p1|${TODAY}`)
    expect(r.suggestions[0].guidance.map((x) => x.rule.id)).toContain('adult-pre-carbohydrate')
    expect(byRule(r, 'meal-ideas')).toBeUndefined()
    expect(r.today[0].ruleId).toBe('activity-before')
  })

  it('gives adolescents food-based activity guidance with no adult quantities', () => {
    const r = coach({ profile: teenAthlete, now: at(13), plans: [plan({ time: '15:30' })] })
    const s = byRule(r, 'activity-before')!
    expect(s.guidance.every((x) => !x.rule.id.startsWith('adult-') && !x.amount)).toBe(true)
    expect(s.foods.length).toBeGreaterThan(0)
  })

  it('follows a session after it ends and says when nothing was recorded', () => {
    const r = coach({ profile: adultAthlete, now: at(18), plans: [plan({ time: '15:30', durationMin: 120 })] })
    const s = byRule(r, 'activity-after')!
    expect(s.observation).toBe(NOTHING_RECORDED)
    expect(s.why).toMatch(/not a deadline/)
  })

  it('stays quiet while a session is in progress and when athletic coaching is off', () => {
    expect(byRule(coach({ profile: adultAthlete, now: at(16), plans: [plan({})] }), 'activity-before')).toBeUndefined()
    expect(byRule(coach({ profile: adultAthlete, now: at(13), plans: [plan({})], prefs: { athletic: false } }), 'activity-before')).toBeUndefined()
    expect(byRule(coach({ profile: { ...adultAthlete, athleteMode: false }, now: at(13), plans: [plan({})] }), 'activity-before')).toBeUndefined()
  })

  const events = [
    plan({ id: 'b1', type: 'competition', competitionId: 'c1', time: '09:00', durationMin: 10, timeUncertain: true }),
    plan({ id: 'b2', type: 'competition', competitionId: 'c1', time: '11:00', durationMin: 10, timeUncertain: true }),
    plan({ id: 'b3', type: 'competition', competitionId: 'c1', time: '14:00', durationMin: 10, timeUncertain: true }),
  ]
  const snack: PlannedItem = { id: 'pl1', label: 'Banana and crackers', kind: 'snack', date: TODAY, anchor: { occurrenceKey: `b2|${TODAY}`, relation: 'before', minutes: 30 }, competitionId: 'c1', createdAt: '', updatedAt: '' }

  it('coaches a multi-event competition day in one place, with breaks and planned items', () => {
    const r = coach({ profile: teenAthlete, now: at(9, 30), plans: events, planned: [snack] })
    const s = byRule(r, 'competition-day')!
    expect(s.id).toBe(`competition-day:${TODAY}`)
    expect(r.suggestions[0].ruleId).toBe('competition-day')
    expect(s.observation).toMatch(/Next: Wrestling competition about/)
    expect(s.details.join(' ')).toMatch(/Break before/)
    expect(s.details.join(' ')).toMatch(/Planned snack: Banana and crackers .*a plan, not counted as eaten/)
    // The events' own before/after cards are covered by competition mode.
    expect(r.suggestions.some((x) => x.ruleId === 'activity-before' || x.ruleId === 'activity-after')).toBe(false)
    for (const t of texts(s).map(affirmative)) expect(t).not.toMatch(/weigh-?in|weight class|cut(ting)? weight|make weight|fast(ing)?\b|sauna|dehydrat/i)
  })

  it('follows schedule changes', () => {
    const moved: OccurrenceOverride = { key: `b2|${TODAY}`, planId: 'b2', date: TODAY, newTime: '12:30', updatedAt: '' }
    const before = byRule(coach({ profile: teenAthlete, now: at(9, 30), plans: events }), 'competition-day')!
    const after = byRule(coach({ profile: teenAthlete, now: at(9, 30), plans: events, overrides: [moved] }), 'competition-day')!
    expect(before.observation).not.toEqual(after.observation)
    const cancelled = byRule(coach({ profile: teenAthlete, now: at(15), plans: events }), 'competition-day')!
    expect(cancelled.observation).toMatch(/finished for today/)
  })
})

// ---------- longer-term patterns ----------

describe('journal patterns', () => {
  it('needs enough recorded days before describing drinks', () => {
    const few = [water(dateOf(-1), 9), entry('Toast', dateOf(-2), 8, {})]
    const r = coach({ profile: { ...adult, goals: ['hydration'] }, entries: few })
    expect(byRule(r, 'hydration-recording')).toBeUndefined()
    expect(r.insufficient.some((i) => i.ruleId === 'hydration-recording')).toBe(true)
  })

  it('describes drink recording gently, with no target or reminder', () => {
    const entries = [water(dateOf(-1), 9), ...[-2, -3, -4, -5].map((d) => entry('Toast', dateOf(d), 8, {}))]
    const r = coach({ profile: { ...adult, goals: ['hydration'] }, entries, prefs: { interests: ['hydration'] } })
    const s = byRule(r, 'hydration-recording')!
    expect(s.observation).toMatch(/Drinks were recorded on 1 of 5 recorded days/)
    for (const t of texts(s).map(affirmative)) expect(t).not.toMatch(/dehydrat|you should drink|\d+\s?(ml|L) (a|per) day|reminder/i)
  })

  it('always shows how much is recorded, and keeps patterns off Today', () => {
    const r = coach({ entries: calciumWeek(400) })
    const rec = byRule(r, 'pattern-recording')!
    expect(rec.observation).toMatch(/Recorded days: 6 of the last 7, 1 of the 7 before/)
    expect(rec.why).toMatch(/Recording less is not the same as eating less/)
    expect(r.today.some((s) => s.insightsOnly)).toBe(false)
  })

  it('a sparse journal gives no observations and no errors', () => {
    const r = coach({ profile: profile({}), entries: [] })
    expect(r.state).toBe('active')
    expect(r.suggestions.some((s) => s.kind === 'nutrient')).toBe(false)
    expect(r.insufficient.length).toBeGreaterThan(0)
  })
})

// ---------- preferences, dismissal and rotation ----------

describe('preferences and history', () => {
  const base: Scenario = { profile: { ...adult, nutrientsOfInterest: ['calcium', 'iron'] }, entries: calciumWeek(400) }

  it('disabled guidance shows nothing anywhere', () => {
    const r = coach({ ...base, prefs: { enabled: false } })
    expect(r.state).toBe('disabled')
    expect(r.suggestions).toEqual([])
    expect(r.today).toEqual([])
  })

  it('pause hides Today but keeps Insights; resume restores', () => {
    const h = pause(EMPTY_HISTORY, at(15) + 86_400_000)
    const r = coach({ ...base, history: h })
    expect(r.state).toBe('paused')
    expect(r.today).toEqual([])
    expect(r.suggestions.length).toBeGreaterThan(0)
    expect(coach({ ...base, history: resume(h) }).today.length).toBeGreaterThan(0)
  })

  it('"Not now" hides a suggestion until its cooldown ends', () => {
    const first = coach(base).today[0]
    const h = dismiss(EMPTY_HISTORY, first.id, first.dismissDays, at(15))
    const r = coach({ ...base, history: h })
    expect(r.suggestions.some((s) => s.id === first.id)).toBe(false)
    expect(r.hidden.find((x) => x.suggestion.id === first.id)?.reason).toBe('dismissed')
    const later = coach({ ...base, history: h, now: at(15) + (first.dismissDays + 1) * 86_400_000 })
    expect(later.suggestions.some((s) => s.id === first.id)).toBe(true)
  })

  it('hidden topics stay hidden; frequency limits Today', () => {
    const r = coach({ ...base, prefs: { hiddenTopics: ['nutrients'] } })
    expect(r.suggestions.some((s) => s.topic === 'nutrients')).toBe(false)
    expect(r.hidden.some((x) => x.reason === 'topic-hidden')).toBe(true)
    expect(coach({ ...base, prefs: { frequency: 'fewer' } }).today.length).toBeLessThanOrEqual(1)
    expect(coach({ ...base, prefs: { frequency: 'more' } }).today.length).toBeLessThanOrEqual(3)
    expect(coach({ ...base, prefs: { showOnToday: false } }).today).toEqual([])
  })

  it('rotates: a suggestion shown recently moves behind others of the same tier', () => {
    const r1 = coach(base)
    const tier3 = r1.suggestions.filter((s) => s.tier === 3)
    expect(tier3.length).toBeGreaterThanOrEqual(2)
    const h = markShown(EMPTY_HISTORY, [tier3[0].id], dateOf(-1))
    const r2 = coach({ ...base, history: h })
    expect(r2.suggestions.filter((s) => s.tier === 3)[0].id).toBe(tier3[1].id)
    // Shown today does not demote (it stays stable within the day).
    expect(coach({ ...base, history: markShown(EMPTY_HISTORY, [tier3[0].id], TODAY) }).suggestions.filter((s) => s.tier === 3)[0].id).toBe(tier3[0].id)
  })

  it('ids are stable for the same situation', () => {
    expect(coach(base).suggestions.map((s) => s.id)).toEqual(coach(base).suggestions.map((s) => s.id))
  })

  it('interests follow profile goals unless chosen', () => {
    expect(effectiveInterests(null, adult)).toEqual(['balanced'])
    expect(effectiveInterests(null, { ...adultAthlete, nutrientsOfInterest: ['iron'] })).toEqual(expect.arrayContaining(['nutrients', 'athletic', 'recovery']))
    expect(effectiveInterests({ ...DEFAULT_COACH_PREFS, interests: ['variety'] }, adultAthlete)).toEqual(['variety'])
  })

  it('parses stored preferences and history defensively', () => {
    expect(parseCoachPrefs('nope')).toBeNull()
    expect(parseCoachPrefs({ enabled: false, frequency: 'loud', interests: ['variety', 'bogus'], hiddenTopics: [7] })).toMatchObject({ enabled: false, frequency: 'standard', interests: ['variety'], hiddenTopics: [] })
    expect(parseCoachHistory(null)).toEqual(EMPTY_HISTORY)
    expect(parseCoachHistory({ dismissed: { a: '2027-01-01T00:00:00.000Z', b: 4 }, shown: { c: '2026-12-16' } })).toMatchObject({ dismissed: { a: '2027-01-01T00:00:00.000Z' }, shown: { c: '2026-12-16' } })
  })
})

// ---------- safeguards across every path ----------

describe('no restrictive, diagnostic or scoring language', () => {
  const FORBIDDEN = /deficien(t|cy)|diagnos(is|e)|risk score|lose weight|weight loss|calorie (budget|deficit|limit)|remaining (calories|allowance)|cut(ting)? weight|make weight|eat less|skip (a )?meal|compensat|burn off|good food|bad food|healthy score|quality score|dehydrated\b|RED-?S risk|you need to take|supplement dose/i
  const profiles: [string, Profile | null][] = [
    ['adult', { ...adult, nutrientsOfInterest: ['calcium', 'iron', 'protein', 'fiber'], goals: ['hydration'] }],
    ['adult athlete', { ...adultAthlete, nutrientsOfInterest: ['iron'] }],
    ['teen athlete', { ...teenAthlete, nutrientsOfInterest: ['calcium', 'iron', 'vitaminD'] }],
    ['child', profile({ ageYears: 10, athleteMode: true, nutrientsOfInterest: ['calcium'] })],
    ['no age', profile({ athleteMode: true, nutrientsOfInterest: ['calcium'] })],
    ['no profile', null],
  ]
  it('the check itself catches affirmative claims', () => {
    expect(affirmative('Your calcium is deficient. This is not a diagnosis.')).toMatch(FORBIDDEN)
    expect(affirmative('This describes your records, not a deficiency.')).not.toMatch(FORBIDDEN)
  })
  it.each(profiles)('%s', (_, p) => {
    const entries = [...calciumWeek(300), water(dateOf(-1), 9)]
    for (const now of [at(8), at(13), at(18)]) {
      const r = coach({ profile: p, entries, now, plans: [plan({ time: '15:30' })], prefs: { interests: ['balanced', 'variety', 'hydration', 'energy', 'timing', 'recovery', 'athletic', 'nutrients'] } })
      for (const s of r.suggestions) {
        for (const t of texts(s).map(affirmative)) expect(t, `${s.id}: ${t}`).not.toMatch(FORBIDDEN)
        if (!coachAudience(p).numeric) expect(s.ruleId).not.toBe('nutrient-pattern')
        // Every suggestion carries a source and the professional-review disclosure.
        expect(s.evidence.length).toBeGreaterThan(0)
        expect(s.limitations.join(' ')).toMatch(/not been reviewed by a qualified professional/)
        // Never the REDs education on Today (kept in Fueling).
        expect(s.guidance.some((x) => x.rule.id === 'all-energy-availability')).toBe(false)
      }
    }
  })
})

// ---------- Insights tabs (overhaul 06) ----------

describe('Insights selections', () => {
  it('Today takes focus and at most three tiles in the coach order, never patterns', () => {
    const r = coach({ profile: { ...adult, nutrientsOfInterest: ['calcium', 'iron', 'fiber', 'protein'] }, entries: calciumWeek(300) })
    const { focus, tiles } = todayFocus(r)
    expect(tiles.length).toBeLessThanOrEqual(3)
    expect(tiles).toEqual(ideasOf(r).slice(0, 3))
    expect(focus).toBe(ideasOf(r)[0])
    expect(tiles.some((s) => s.kind === 'pattern' || s.insightsOnly)).toBe(false)
  })

  it('does not invent a focus when guidance is off or nothing applies', () => {
    expect(todayFocus(coach({ prefs: { enabled: false } }))).toEqual({ focus: undefined, tiles: [] })
    const quiet = coach({ profile: null, prefs: { interests: [] }, catalogue: false })
    expect(todayFocus(quiet).tiles.every((s) => quiet.suggestions.includes(s))).toBe(true)
  })

  it('keeps age safeguards: no numerical reference comparison for a teen or unknown age', () => {
    for (const p of [{ ...teenAthlete, nutrientsOfInterest: ['calcium' as const] }, { ...EMPTY_PROFILE, nutrientsOfInterest: ['calcium' as const] }]) {
      const r = coach({ profile: p, entries: calciumWeek(300) })
      expect(r.audience.numeric).toBe(false)
      expect(byRule(r, 'nutrient-pattern')).toBeUndefined()
      for (const s of r.suggestions) expect(s.observation).not.toMatch(/\d+ mg|RDA|AI\b/)
    }
  })

  it('food highlights respect dietary restrictions and never repeat a food', () => {
    const r = coach({ profile: { ...adult, restrictions: ['dairy', 'milk'], nutrientsOfInterest: ['calcium'] }, entries: calciumWeek(300) })
    const picks = foodHighlights(ideasOf(r), 6)
    expect(picks.some((p) => p.food.food.category === 'Dairy' || /milk|yogurt/i.test(p.food.food.name))).toBe(false)
    expect(new Set(picks.map((p) => p.food.food.key)).size).toBe(picks.length)
  })

  it('record calendar describes recording only: water counts as a drink, not a food entry; cancelled sessions are left out', () => {
    const entries = [entry('Oats', dateOf(-1), 8, { energy: verified(300) }), water(dateOf(-1), 9), water(dateOf(-2), 9)]
    const occ = expandOccurrences([plan({ date: dateOf(-2), recurrence: undefined })], [{ key: `p1|${dateOf(-2)}`, planId: 'p1', date: dateOf(-2), status: 'cancelled', updatedAt: '' }], dateOf(-3), TODAY)
    const days = recordCalendar(entries, occ, dateOf(-2), TODAY)
    expect(days.map((d) => [d.entries, d.drink, d.sessions])).toEqual([[0, true, 0], [1, true, 0], [0, false, 0]])
    expect(coverageOf(days)).toEqual({ recorded: 1, total: 3 })
  })

  it('upcoming sessions are actual scheduled ones; planned items stay plans', () => {
    const plans = [plan({ id: 'a', time: '08:00', durationMin: 60 }), plan({ id: 'b', time: '17:00' }), plan({ id: 'c', date: dateOf(2), time: '10:00' })]
    const occ = expandOccurrences(plans, [], TODAY, dateOf(7))
    const snack: PlannedItem = { id: 's', label: 'Banana', kind: 'snack', date: TODAY, anchor: { occurrenceKey: `b|${TODAY}`, relation: 'before', minutes: 60 }, createdAt: '', updatedAt: '' }
    const loose: PlannedItem = { id: 'l', label: 'Pasta', kind: 'meal', date: dateOf(1), time: '18:00', createdAt: '', updatedAt: '' }
    const up = upcomingSessions(occ, [snack, loose], at(12), at(0, 0, 25))
    expect(up.map((u) => u.occurrence.planId)).toEqual(['b', 'c'])
    expect(up[0].planned.map((p) => [p.item.id, p.at])).toEqual([['s', at(16)]])
    expect(loosePlanned([snack, loose], occ, TODAY).map((p) => p.item.id)).toEqual(['l'])
  })
})
