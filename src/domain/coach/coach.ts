/**
 * Silent Nutrition Coach (1H): builds a small, prioritised set of
 * suggestions from the profile, journal, schedule, favorites and saved
 * meals. Pure and deterministic: the same inputs and time give the same
 * suggestions. No runtime AI; no new nutritional values.
 *
 * Layers (each its own module):
 *  - rules.ts / coaching.json: what each suggestion is and its evidence;
 *  - applicability.ts: who a rule applies to;
 *  - observations.ts: journal observations with data-sufficiency checks;
 *  - foods.ts + restrictions.ts: food idea ranking and screening;
 *  - this file: assembling suggestions and prioritising them;
 *  - preferences.ts: user choices, dismissals and pauses.
 */
import { dailyGuidance, POPULATIONS, type GuidanceItem } from '../athletic/guidance'
import type { Occurrence } from '../athletic/schedule'
import { SESSION_TYPE_LABELS, formatDuration } from '../athletic/schedule'
import type { Association, PlannedItem } from '../athletic/timeline'
import { PLANNED_KIND_LABELS, NOTHING_RECORDED } from '../athletic/timeline'
import { occasionFor } from '../entryDraft'
import type { JournalEntry, MealOccasion } from '../journal'
import { NUTRIENTS, type NutrientKey } from '../nutrients'
import type { Profile } from '../profile'
import type { Favorite, MealTemplate } from '../saved'
import { INTAKE_TYPE_LABELS } from '../dri/references'
import { coachAudience, ruleApplies, type CoachAudience } from './applicability'
import { activityContext, type ActivityContext, type SessionFocus } from './context'
import { buildPool, rankFoods, type FoodCandidate, type FoodNeed, type FoodPool, type RankedFood } from './foods'
import { hydrationRecording, nutrientPattern, recordingObservation, SUGGESTIBLE, timingObservation, trainingRecording, varietyObservation } from './observations'
import { athleticCoaching, effectiveInterests, isDismissed, isPaused, type CoachHistory, type CoachPrefs, DEFAULT_COACH_PREFS } from './preferences'
import { restrictionsFor, type RestrictionSet } from './restrictions'
import { coachRule, heuristic, KIND_TIER, resolveEvidence, type CoachKind, type CoachTopic, type ResolvedEvidence } from './rules'

export interface Suggestion {
  /** Stable id: the same situation gives the same id (used for dismissals and rotation). */
  id: string
  ruleId: string
  kind: CoachKind
  tier: number
  /** Topic used for "Hide this topic". */
  topic: CoachTopic
  title: string
  /** Concise observation or idea. */
  observation: string
  /** Why it is relevant now. */
  why: string
  action?: string
  /** Ranked food ideas (the UI shows a few at a time). */
  foods: RankedFood[]
  excluded?: { conflicts: number; unknownIngredients: number }
  /** Verified 1G guidance items shown with this suggestion. */
  guidance: GuidanceItem[]
  /** Extra context lines (recorded so far, planned items, gaps between events). */
  details: string[]
  calculations: string[]
  limitations: string[]
  evidence: ResolvedEvidence[]
  population: string
  insightsOnly: boolean
  dismissDays: number
  nutrient?: NutrientKey
}

export interface CoachInput {
  now: number
  today: string
  profile: Profile | null | undefined
  prefs: CoachPrefs | null | undefined
  history: CoachHistory
  /** Journal entries for at least the last 30 days. */
  entries: readonly JournalEntry[]
  occurrences: readonly Occurrence[]
  associations: ReadonlyMap<string, Association[]>
  planned: readonly PlannedItem[]
  favorites: readonly Favorite[]
  templates: readonly MealTemplate[]
  /** Food candidates (favorites, saved meals, recent, products, catalogue). */
  candidates: FoodCandidate[]
  /** Catalogue category of a journal entry, when known. */
  categoryOf: (e: JournalEntry) => string | undefined
}

export interface Insufficient {
  ruleId: string
  title: string
  reason: string
}

export interface CoachResult {
  state: 'disabled' | 'paused' | 'active'
  audience: CoachAudience
  interests: CoachTopic[]
  /** Every applicable suggestion after preferences, de-duplication and ordering. */
  suggestions: Suggestion[]
  /** The few shown on Today. */
  today: Suggestion[]
  hidden: { suggestion: Suggestion; reason: 'topic-hidden' | 'dismissed' | 'not-selected' }[]
  /** Observations not shown because the data isn't enough yet. */
  insufficient: Insufficient[]
  restrictions: RestrictionSet
}

const OCCASION_LABEL: Record<MealOccasion, string> = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'a snack', other: 'this meal' }
const WHOLE_GROUPS = ['Fruit', 'Vegetables', 'Legumes', 'Nuts & seeds', 'Grains', 'Dairy', 'Fish & seafood', 'Eggs', 'Meat & poultry']
const PROFESSIONAL = 'Not a personal prescription or medical advice. Prosper has not been reviewed by a qualified professional.'

const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
const sessionName = (o: Pick<Occurrence, 'sport' | 'type'>) => `${o.sport} ${SESSION_TYPE_LABELS[o.type].toLowerCase()}`
const fmt = (n: number) => (n >= 100 ? Math.round(n).toLocaleString('en-US') : n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10))
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

function relative(ms: number, now: number): string {
  const min = Math.round((ms - now) / 60_000)
  if (min < 60) return `in ${min} min`
  const h = Math.floor(min / 60)
  return `in ${h} h${min % 60 ? ` ${min % 60} min` : ''}`
}

function populationText(a: CoachAudience): string {
  return POPULATIONS[a.population].label + (a.unsupported.length ? ` · not designed for ${a.unsupported.join(', ')}` : '')
}

function base(ruleId: string, a: CoachAudience): Pick<Suggestion, 'ruleId' | 'kind' | 'tier' | 'limitations' | 'evidence' | 'population' | 'insightsOnly' | 'dismissDays' | 'calculations' | 'guidance' | 'details' | 'foods'> {
  const r = coachRule(ruleId)
  return {
    ruleId,
    kind: r.kind,
    tier: KIND_TIER[r.kind],
    limitations: [...r.limitations, PROFESSIONAL],
    evidence: r.evidence.map(resolveEvidence),
    population: populationText(a),
    insightsOnly: Boolean(r.insightsOnly),
    dismissDays: heuristic<Record<CoachKind, number>>('dismiss-days')[r.kind],
    calculations: [],
    guidance: [],
    details: [],
    foods: [],
  }
}

/** Guidance items to show beside a suggestion: the coach never repeats the REDs education. */
const pickGuidance = (items: GuidanceItem[], n = 2) => items.filter((i) => i.rule.id !== 'all-energy-availability').slice(0, n)

function intakeLine(f: SessionFocus): string {
  if (f.intake.nothingRecorded) return NOTHING_RECORDED
  return `${plural(f.intake.entries.length, 'item')} recorded ${f.phase === 'before' ? 'in the 4 hours before' : 'since it ended'}.`
}

function plannedLines(planned: { item: PlannedItem; at?: number }[]): string[] {
  return planned.map((p) => `Planned ${PLANNED_KIND_LABELS[p.item.kind].toLowerCase()}: ${p.item.label}${p.at !== undefined ? ` at ${time(p.at)}` : ''} (a plan, not counted as eaten).`)
}

function withFoods(s: Suggestion, pool: FoodPool, need: FoodNeed, r: RestrictionSet, calc: string): Suggestion {
  const ranked = rankFoods(pool, need, r)
  s.foods = ranked.foods
  if (ranked.conflicts || ranked.unknownIngredients) s.excluded = { conflicts: ranked.conflicts, unknownIngredients: ranked.unknownIngredients }
  s.calculations.push(calc)
  return s
}

const RANK_NOTE = 'Food ideas are ordered by a Prosper heuristic (composition per typical portion and how familiar the food is). It is not a nutritional assessment and scores are not shown.'

// ---------- builders ----------

function activitySuggestion(f: SessionFocus, a: CoachAudience, pool: FoodPool, r: RestrictionSet, now: number): Suggestion {
  const o = f.occurrence
  const before = f.phase === 'before'
  const ruleId = before ? 'activity-before' : 'activity-after'
  const s: Suggestion = {
    id: `${ruleId}:${o.key}`,
    ...base(ruleId, a),
    topic: before ? 'athletic' : 'recovery',
    title: before ? `Before ${sessionName(o)} ${o.timeUncertain ? 'about ' : ''}${time(o.start)}` : `After ${sessionName(o)}`,
    observation: intakeLine(f),
    why: before
      ? `Starts ${relative(o.start, now)} · ${formatDuration(o.durationMin)}${o.intensity ? `, ${o.intensity}` : ''}${o.heat ? ', hot conditions noted' : ''}.`
      : `Ended at ${time(o.end)}. Eating and drinking in the couple of hours afterwards is a helpful habit, not a deadline.`,
    guidance: pickGuidance(f.guidance.items),
    details: plannedLines(f.planned),
  }
  const ids = new Set(f.guidance.items.map((i) => i.rule.id))
  if (before) {
    if (ids.has('adult-pre-carbohydrate') || a.population === 'adolescent') {
      const comfort = ids.has('adult-pre-comfort')
      s.action = comfort ? 'A familiar choice with carbohydrate that sits well with you, and a drink on hand.' : 'A familiar meal or snack with carbohydrate, and a drink on hand.'
      withFoods(s, pool, { kind: 'pre-activity', comfort }, r, comfort ? `${RANK_NOTE} Lighter choices (less fat and fibre per gram of carbohydrate) come first for sessions over 60 minutes.` : RANK_NOTE)
      if (a.population === 'adolescent') s.evidence.push(resolveEvidence({ type: 'athletic-rule', id: 'teen-day-spread' }))
    } else {
      s.action = 'Have water or another drink you like within reach.'
    }
  } else {
    s.action = 'A regular meal or snack with carbohydrate and protein, plus a drink.'
    withFoods(s, pool, { kind: 'recovery' }, r, RANK_NOTE)
  }
  return s
}

function competitionSuggestion(ctx: NonNullable<ActivityContext['competition']>, a: CoachAudience, pool: FoodPool, r: RestrictionSet, now: number): Suggestion {
  const next = ctx.next
  const s: Suggestion = {
    id: `competition-day:${ctx.date}`,
    ...base('competition-day', a),
    topic: 'athletic',
    title: 'Competition day',
    observation: next
      ? next.start > now
        ? `Next: ${sessionName(next)} ${next.timeUncertain ? 'about ' : ''}${time(next.start)} (${relative(next.start, now)}).`
        : `${sessionName(next)} in progress.`
      : 'Events are finished for today.',
    why: `${plural(ctx.events.length, 'event')} today. Times follow your latest changes.`,
    action: next ? 'Portable food and drinks you know work for you, for the breaks between events.' : 'A regular meal or snack with carbohydrate and protein, plus a drink.',
    guidance: pickGuidance(ctx.guidance.items),
    details: [
      ...ctx.gaps.filter((g) => g.before.end > now).map((g) => `Break before ${sessionName(g.before)} ${g.before.timeUncertain ? 'about ' : ''}${time(g.before.start)}: ${g.minutes > 0 ? formatDuration(g.minutes) : 'none'}.`),
      ...plannedLines(ctx.planned),
    ],
  }
  return withFoods(s, pool, next ? { kind: 'portable' } : { kind: 'recovery' }, r, `${RANK_NOTE} Portable means a favorite, a saved snack, or a catalogue food with a hand-held portion (a medium fruit, a bar, a container).`)
}

function mealSuggestion(occasion: MealOccasion, today: string, a: CoachAudience, pool: FoodPool, r: RestrictionSet): Suggestion | null {
  const s: Suggestion = {
    id: `meal-ideas:${today}:${occasion}`,
    ...base('meal-ideas', a),
    topic: 'balanced',
    title: `Ideas for ${OCCASION_LABEL[occasion]}`,
    observation: `Foods and meals you've recorded at ${OCCASION_LABEL[occasion]} before.`,
    why: 'Familiar choices for this time of day, from your own journal.',
  }
  withFoods(s, pool, { kind: 'occasion', occasion }, r, 'Ordered by how often you logged each food at this time of day; saved meals first among equals.')
  return s.foods.length ? s : null
}

function nutrientSuggestion(key: NutrientKey, input: CoachInput, a: CoachAudience, pool: FoodPool, r: RestrictionSet, insufficient: Insufficient[], athletic: boolean): Suggestion | null {
  const label = NUTRIENTS[key].label
  const lower = label.charAt(0).toLowerCase() + label.slice(1)
  let s: Suggestion
  const pattern = a.numeric ? nutrientPattern(key, input.entries, input.today, input.profile) : null
  if (pattern?.status === 'pattern') {
    const p = pattern.pattern
    const ref = p.reference
    s = {
      id: `nutrient-pattern:${key}`,
      ...base('nutrient-pattern', a),
      topic: 'nutrients',
      nutrient: key,
      title: `Recorded ${lower} this week`,
      observation: `On ${p.belowDays} of ${p.completeDays} days with 2 or more meals logged and complete ${lower} data, recorded ${lower} was below the ${ref.type} of ${fmt(ref.value)} ${ref.unit}.`,
      why: `You chose ${lower} as a nutrient of interest. This describes your records, not a deficiency.`,
      action: `If you'd like more ${lower}, here are foods with it.`,
    }
    s.calculations.push(
      `Daily recorded totals for ${p.from} to ${p.to} (today left out). Only days with food logged in 2 or more meals, where every entry had a ${lower} value, count; ${p.mealDays - p.completeDays} such day(s) with missing values were left out. Average over counted days: ${fmt(p.averageComplete)} ${ref.unit}.`,
      `Reference: ${INTAKE_TYPE_LABELS[ref.type]} for ages ${ref.band}${ref.basis === 'per-kg' && ref.equation ? ` (${ref.equation})` : ''}; verification: ${ref.verification.status}.`,
    )
  } else {
    if (pattern?.status === 'none' && a.numeric) insufficient.push({ ruleId: 'nutrient-pattern', title: `Recorded ${lower}`, reason: pattern.reason })
    s = {
      id: `nutrient-foods:${key}`,
      ...base('nutrient-foods', a),
      topic: 'nutrients',
      nutrient: key,
      title: `Foods with ${lower}`,
      observation: `Foods whose recorded composition includes ${lower}, familiar ones first.`,
      why: `You chose ${lower} as a nutrient of interest.${a.numeric ? '' : ' Prosper shows food ideas rather than numerical comparisons for your profile.'}`,
    }
  }
  if (athletic && a.population === 'adolescent' && (key === 'calcium' || key === 'iron' || key === 'vitaminD')) {
    const daily = dailyGuidance(input.profile).items.filter((i) => i.rule.id === 'teen-day-nutrients' || i.rule.id === 'young-supplements')
    s.guidance = daily
    s.evidence.push(...coachRule('teen-nutrient-context').evidence.map(resolveEvidence))
  }
  withFoods(s, pool, { kind: 'nutrient', key }, r, RANK_NOTE)
  return s.foods.length || s.ruleId === 'nutrient-pattern' ? s : null
}

function weekKey(today: string): string {
  const [y, m, d] = today.split('-').map(Number)
  const t = new Date(y, m - 1, d)
  t.setDate(t.getDate() - t.getDay())
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

// ---------- prioritisation ----------

/**
 * Order, filter and de-duplicate. The order is a product heuristic, not a
 * medical risk ranking. Returns the shown list and what was hidden and why.
 */
export function prioritize(all: Suggestion[], o: { prefs: CoachPrefs; history: CoachHistory; interests: CoachTopic[]; now: number; today: string; competitionKeys?: ReadonlySet<string> }) {
  const hidden: CoachResult['hidden'] = []
  const kept: Suggestion[] = []
  const ids = new Set<string>()
  for (const s of all) {
    if (ids.has(s.id)) continue
    ids.add(s.id)
    const always = s.kind === 'education' || s.ruleId === 'pattern-recording'
    if (o.prefs.hiddenTopics.includes(s.topic) && !always) hidden.push({ suggestion: s, reason: 'topic-hidden' })
    else if (isDismissed(o.history, s.id, o.now)) hidden.push({ suggestion: s, reason: 'dismissed' })
    else if (!always && !interested(s, o.interests)) hidden.push({ suggestion: s, reason: 'not-selected' })
    else kept.push(s)
  }
  // Conflicts: competition mode covers its own events; an activity idea covers the current meal.
  const hasCompetition = kept.some((s) => s.ruleId === 'competition-day')
  const hasActivity = kept.some((s) => s.kind === 'activity')
  const coveredByCompetition = (s: Suggestion) =>
    hasCompetition && (s.ruleId === 'activity-before' || s.ruleId === 'activity-after') && Boolean(o.competitionKeys?.has(s.id.slice(s.ruleId.length + 1)))
  const filtered = kept.filter((s) => !coveredByCompetition(s) && !(hasActivity && s.kind === 'meal'))
  const recentDays = heuristic('recently-shown-days')
  const cutoff = shift(o.today, -recentDays)
  const recentlyShown = (s: Suggestion) => s.tier >= 3 && Boolean(o.history.shown[s.id] && o.history.shown[s.id] >= cutoff && o.history.shown[s.id] < o.today)
  const order = new Map(filtered.map((s, i) => [s.id, i]))
  filtered.sort((a, b) => a.tier - b.tier || Number(recentlyShown(a)) - Number(recentlyShown(b)) || order.get(a.id)! - order.get(b.id)!)
  // The same food is not suggested twice: later suggestions drop foods already offered above.
  const n = heuristic('food-ideas')
  const used = new Set<string>()
  const out: Suggestion[] = []
  for (const s of filtered) {
    const foods = s.foods.filter((f) => !used.has(f.food.key))
    if (s.foods.length && !foods.length && !s.guidance.length && s.ruleId !== 'nutrient-pattern') continue
    for (const f of foods.slice(0, n)) used.add(f.food.key)
    out.push({ ...s, foods })
  }
  return { shown: out, hidden }
}

function interested(s: Suggestion, interests: CoachTopic[]): boolean {
  const topics = coachRule(s.ruleId).topics
  return topics.some((t) => interests.includes(t))
}

function shift(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(y, m - 1, d + days)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

// ---------- entry point ----------

export function buildCoaching(input: CoachInput): CoachResult {
  const prefs = input.prefs ?? DEFAULT_COACH_PREFS
  const audience = coachAudience(input.profile)
  const interests = effectiveInterests(input.prefs, input.profile)
  const restrictions = restrictionsFor(input.profile)
  const empty: CoachResult = { state: 'disabled', audience, interests, suggestions: [], today: [], hidden: [], insufficient: [], restrictions }
  if (!prefs.enabled) return empty
  const paused = isPaused(input.history, input.now)
  const pool = buildPool(input.candidates)
  const all: Suggestion[] = []
  const insufficient: Insufficient[] = []
  const applies = (id: string) => ruleApplies(coachRule(id), audience).applies
  const athletic = athleticCoaching(input.prefs, input.profile)

  // 1. Activity context (only with exercise context and athletic coaching on).
  let competitionKeys = new Set<string>()
  if (athletic) {
    const ctx = activityContext(input.profile, input.occurrences, input.entries, input.associations, input.planned, input.now, input.today)
    if (ctx.competition) {
      competitionKeys = new Set(ctx.competition.events.map((e) => e.key))
      all.push(competitionSuggestion(ctx.competition, audience, pool, restrictions, input.now))
    }
    if (!ctx.inProgress) {
      if (ctx.after) all.push(activitySuggestion(ctx.after, audience, pool, restrictions, input.now))
      if (ctx.before) all.push(activitySuggestion(ctx.before, audience, pool, restrictions, input.now))
    }
  }

  // 2. The current meal or snack, when nothing is recorded for it yet today.
  const occasion = occasionFor(new Date(input.now).toISOString())
  const recordedNow = input.entries.some((e) => e.localDate === input.today && e.occasion === occasion)
  if (!recordedNow) {
    const m = mealSuggestion(occasion, input.today, audience, pool, restrictions)
    if (m) all.push(m)
  }

  // 3. Chosen nutrients (from the profile's nutrients of interest).
  for (const key of input.profile?.nutrientsOfInterest ?? []) {
    if (!SUGGESTIBLE.includes(key)) continue
    const s = nutrientSuggestion(key, input, audience, pool, restrictions, insufficient, athletic)
    if (s) all.push(s)
  }

  // 4. Longer-term observations.
  const hyd = hydrationRecording(input.entries, input.today)
  if (hyd.status === 'ok') {
    const { loggedDays, daysWithDrinks } = hyd.value
    if (daysWithDrinks / loggedDays < heuristic('hydration-recorded-share')) {
      const s: Suggestion = {
        id: `hydration-recording:${weekKey(input.today)}`,
        ...base('hydration-recording', audience),
        topic: 'hydration',
        title: 'Drinks in your journal',
        observation: `Drinks were recorded on ${daysWithDrinks} of ${loggedDays} recorded days last week.`,
        why: 'You chose hydration. Fluid totals only include drinks you record, so the picture may be incomplete.',
        action: 'If you want a fuller picture, the water shortcuts on Today record a drink in one tap.',
      }
      s.calculations.push('Counts days before today with at least one drink entry that has a fluid amount.')
      s.limitations.unshift('The beverage reference in Nutrition is approximate; individual needs vary with activity and heat, and drinking more than you need isn\'t better.')
      all.push(s)
    }
  } else insufficient.push({ ruleId: 'hydration-recording', title: 'Drinks in your journal', reason: hyd.reason })

  const variety = varietyObservation(input.entries, input.today, input.categoryOf)
  if (variety.status === 'ok') {
    const v = variety.value
    const excludedGroups = new Set(WHOLE_GROUPS.filter((g) => restrictions.rules.some((r) => r.categories.includes(g))))
    const missing = WHOLE_GROUPS.filter((g) => !v.categories.includes(g) && !excludedGroups.has(g))
    const s: Suggestion = {
      id: `variety:${weekKey(input.today)}`,
      ...base('variety', audience),
      topic: 'variety',
      title: 'Variety in your journal',
      observation: `${plural(v.distinctFoods, 'different food')} recorded over ${v.loggedDays} days${missing.length ? `; food groups not recorded in the last 2 weeks: ${missing.slice(0, 3).join(', ')}` : ''}.`,
      why: 'You chose nutritional variety. Familiar foods you haven\'t had lately, and everyday foods from groups you haven\'t recorded.',
    }
    s.calculations.push(`Distinct foods and USDA catalogue categories in entries from ${v.from} to ${v.to}.`)
    withFoods(s, pool, { kind: 'variety', recentKeys: v.recentKeys, recentCategories: new Set(v.categories) }, restrictions, RANK_NOTE)
    all.push(s)
    if (v.frequent.length)
      all.push({
        id: `pattern-frequent:${weekKey(input.today)}`,
        ...base('pattern-frequent', audience),
        topic: 'variety',
        title: 'Foods you record most',
        observation: v.frequent.map((f) => `${f.name} (${f.count}×)`).join(', ') + '.',
        why: 'Over the last 2 weeks of your journal.',
      })
  } else insufficient.push({ ruleId: 'variety', title: 'Variety in your journal', reason: variety.reason })

  const rec = recordingObservation(input.entries, input.today)
  all.push({
    id: `pattern-recording:${input.today}`,
    ...base('pattern-recording', audience),
    topic: 'balanced',
    title: 'How much is recorded',
    observation: `Recorded days: ${rec.thisWeek} of the last 7, ${rec.lastWeek} of the 7 before.`,
    why: 'Observations are only as complete as your journal. Recording less is not the same as eating less.',
  })

  const timing = timingObservation(input.entries, input.today)
  if (timing.status === 'ok') {
    const t = timing.value
    const hm = (m: number) => {
      const d = new Date(2000, 0, 1, Math.floor(m / 60), m % 60)
      return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    }
    const occ = (Object.entries(t.occasions) as [MealOccasion, number][]).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')
    const s: Suggestion = {
      id: `pattern-timing:${weekKey(input.today)}`,
      ...base('pattern-timing', audience),
      topic: 'timing',
      title: 'When you record meals',
      observation: `Typical first entry around ${hm(t.firstMedian)} and last around ${hm(t.lastMedian)} (${t.loggedDays} days).${occ ? ` Entries by meal: ${occ}.` : ''}`,
      why: 'Recorded times, which can differ from when you ate.',
    }
    s.calculations.push('Median of each day\'s first and last recorded time, days before today.')
    if (audience.population === 'adolescent') s.guidance = dailyGuidance(input.profile).items.filter((i) => i.rule.id === 'teen-day-spread')
    all.push(s)
  } else insufficient.push({ ruleId: 'pattern-timing', title: 'When you record meals', reason: timing.reason })

  if (athletic) {
    const tr = trainingRecording(input.occurrences, input.entries, input.associations, input.today, input.now)
    if (tr.status === 'ok')
      all.push({
        id: `pattern-training:${weekKey(input.today)}`,
        ...base('pattern-training', audience),
        topic: 'recovery',
        title: 'Food recorded after sessions',
        observation: `Food or drink was recorded within about 2 hours after ${tr.value.withFoodAfter} of ${plural(tr.value.sessions, 'recent session')}.`,
        why: 'Eating and drinking within about 2 hours after activity is a helpful habit (NATA). An empty window means nothing was recorded, not that nothing was eaten.',
      })
    else insufficient.push({ ruleId: 'pattern-training', title: 'Food recorded after sessions', reason: tr.reason })
  }

  // 5. General education.
  if (audience.population === 'unknown' && applies('education-age'))
    all.push({
      id: 'education-age',
      ...base('education-age', audience),
      topic: 'balanced',
      title: 'Add your age for more personal ideas',
      observation: 'Prosper doesn\'t assume you\'re an adult, so observations based on reference values and age-specific guidance stay off.',
      why: 'Your profile has no age.',
      action: 'Settings → Personal Profile.',
    })
  if (audience.unsupported.length)
    all.push({
      id: 'education-unsupported',
      ...base('education-unsupported', audience),
      topic: 'balanced',
      title: 'Guidance for your situation',
      observation: `Prosper's reference values and guidance are for healthy people and are not designed for ${audience.unsupported.join(', ')}. Observations based on reference values are turned off.`,
      why: 'Based on your profile.',
      action: 'A doctor or registered dietitian can advise on your needs.',
    })

  const applicable = all.filter((s) => applies(s.ruleId))
  const { shown, hidden } = prioritize(applicable, { prefs, history: input.history, interests, now: input.now, today: input.today, competitionKeys })
  const limit = heuristic<Record<string, number>>('prominent')[prefs.frequency]
  const today = paused || !prefs.showOnToday ? [] : shown.filter((s) => !s.insightsOnly).slice(0, limit)
  return { state: paused ? 'paused' : 'active', audience, interests, suggestions: shown, today, hidden, insufficient, restrictions }
}
