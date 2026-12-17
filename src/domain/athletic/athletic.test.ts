import { describe, expect, it } from 'vitest'
import fixtures from './source-fixtures.json'
import { athleticEnabled, athleticPopulation, dailyGuidance, evaluateGuidance, RULES, sessionContext, WINDOWS, type GuidanceRule } from './guidance'
import { addDays, buildOccurrence, expandOccurrences, occurrenceKey, planDates, upcoming, validatePlan, type ActivityPlan, type OccurrenceOverride } from './schedule'
import { associate, associationMap, buildTimeline, plannedTime, uniqueEntries, windowIntake, type PlannedItem } from './timeline'
import { getSource } from '../sources/registry'
import { EMPTY_PROFILE, parseProfile, type Profile } from '../profile'
import type { JournalEntry } from '../journal'
import { tally } from '../nutritionAnalysis'

const FX = fixtures.fixtures as Record<string, { source: string; location: string; excerpt: string }>
const rule = (id: string) => RULES.find((r) => r.id === id) as GuidanceRule
const profile = (p: Partial<Profile>): Profile => ({ ...EMPTY_PROFILE, athleteMode: true, ...p })
const adult70 = profile({ ageYears: 30, weightKg: 70 })
const teen = profile({ ageYears: 16, weightKg: 60 })

/** Numbers as printed in a verbatim excerpt (hyphen/en dash ranges kept as two numbers). */
const nums = (s: string) => [...s.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]))

describe('independent source verification (verbatim excerpts)', () => {
  // Each published range is read from the excerpt text, not typed from memory.
  const cases: [ruleId: string, fixtureId: string, pattern: RegExp][] = [
    ['adult-pre-carbohydrate', 'pre-cho', /(\d+)-(\d+) g\/kg consumed/],
    ['adult-pre-fluid', 'fluid-pre', /(\d+)-(\d+) ml\/kg BW/],
    ['adult-during-endurance', 'during-endurance', /(\d+)-(\d+) g\/h/],
    ['adult-during-ultra', 'during-ultra', /Up to (\d+) g\/h/],
    ['adult-during-fluid', 'fluid-during', /(\d+(?:\.\d+)?) to (\d+(?:\.\d+)?) L\/h/],
    ['adult-after-protein', 'protein-post', /(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)g\/kg BW/],
    ['adult-after-speedy-refuel', 'speedy-refuel', /(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?) g\/kg\/h for first 4 h/],
    ['adult-day-protein', 'protein-daily', /from (\d+(?:\.\d+)?) to (\d+(?:\.\d+)?) g\/kg\/d/],
  ]
  it.each(cases)('%s matches %s', (ruleId, fixtureId, pattern) => {
    const r = rule(ruleId)
    const m = FX[fixtureId].excerpt.match(pattern)
    expect(m, `pattern not in excerpt ${fixtureId}`).toBeTruthy()
    const published = m!.slice(1).map(Number)
    const dataset = r.amount!.low !== undefined ? [r.amount!.low, r.amount!.high] : [r.amount!.high]
    expect(dataset).toEqual(published)
    expect(r.evidence.map((e) => e.fixture)).toContain(fixtureId)
  })

  it('duration thresholds match the published table', () => {
    expect(nums(FX['pre-cho'].excerpt)).toContain(rule('adult-pre-carbohydrate').when.durationOverMin) // "> 60 min"
    expect(FX['during-brief'].excerpt).toMatch(/< 45 min Not needed/)
    expect(rule('adult-during-brief').when.durationUnderMin).toBe(45)
    const [lo, hi] = nums(FX['during-sustained'].excerpt)
    expect([rule('adult-during-sustained').when.durationMinMin, rule('adult-during-sustained').when.durationMaxMin]).toEqual([lo, hi])
    const [h1, h2] = FX['during-endurance'].excerpt.match(/(\d+)-(\d+(?:\.\d+)?) h/)!.slice(1).map(Number)
    expect([rule('adult-during-endurance').when.durationMinMin, rule('adult-during-endurance').when.durationMaxMin]).toEqual([h1 * 60, h2 * 60])
    expect(rule('adult-during-ultra').when.durationOverMin).toBe(Number(FX['during-ultra'].excerpt.match(/> (\d+(?:\.\d+)?)-/)![1]) * 60)
    expect(FX['sodium-during'].excerpt).toMatch(/exceeding 2 hours/)
    expect(rule('adult-during-sodium').when.durationOverMin).toBe(120)
    expect(FX['speedy-refuel'].excerpt).toMatch(/< 8 h recovery/)
    expect(rule('adult-after-speedy-refuel').when.nextSessionWithinHours).toBe(8)
  })

  it('timeline windows and populations come from the sources', () => {
    expect(FX['nata-refuel'].excerpt).toMatch(new RegExp(`within ${WINDOWS.afterHours} hours`))
    expect(FX['pre-cho'].excerpt).toMatch(new RegExp(`1-${WINDOWS.beforeHours} h before`))
    expect(FX['scope'].excerpt).toMatch(/active adults and competitive athletes/)
    expect(FX['desbrow-ages'].excerpt).toMatch(/ages 13.18/)
  })

  it('every rule cites a registered source and an existing verbatim excerpt', () => {
    for (const r of RULES) {
      expect(r.evidence.length).toBeGreaterThan(0)
      for (const e of r.evidence) {
        const s = getSource(e.source)
        expect(s.category).toBe('guidance')
        expect(s.verifiedOn).toBe('2026-12-17')
        expect(FX[e.fixture]?.source).toBe(e.source)
      }
    }
  })

  it('quantitative rules use only fully inspected sources; abstract-only sources are education', () => {
    for (const r of RULES.filter((x) => x.amount)) for (const e of r.evidence) expect(getSource(e.source).status).toBe('verified')
    for (const id of ['sda-2014-adolescent', 'ioc-reds-2023', 'aap-2011-sports-drinks']) expect(getSource(id).status).toBe('partial')
  })

  it('no quantitative rule applies to adolescents, children or unknown age', () => {
    for (const r of RULES.filter((x) => x.amount)) expect(r.populations).toEqual(['adult'])
  })
})

describe('population and applicability', () => {
  it('maps ages without assuming adulthood', () => {
    expect(athleticPopulation(null)).toBe('unknown')
    expect(athleticPopulation(profile({}))).toBe('unknown')
    expect(athleticPopulation(profile({ ageYears: 12 }))).toBe('child')
    expect(athleticPopulation(profile({ ageYears: 13 }))).toBe('adolescent')
    expect(athleticPopulation(profile({ ageYears: 18 }))).toBe('adolescent')
    expect(athleticPopulation(profile({ ageYears: 19 }))).toBe('adult')
  })

  it('athletic features are optional and off by default', () => {
    expect(athleticEnabled(null)).toBe(false)
    expect(athleticEnabled(EMPTY_PROFILE)).toBe(false)
    expect(athleticEnabled({ ...EMPTY_PROFILE, exerciseContext: true })).toBe(true)
    expect(athleticEnabled({ ...EMPTY_PROFILE, athleteMode: true })).toBe(true)
    const p = parseProfile({ sex: 'female', exerciseContext: true, athleticLevel: 'recreational', activityKinds: ['strength', 'bogus'], sports: ['Running'] })!
    expect(p).toMatchObject({ exerciseContext: true, athleticLevel: 'recreational', activityKinds: ['strength'], sports: ['Running'] })
  })

  it('adult 90-min session: per-kg amounts are multiplied by weight', () => {
    const before = evaluateGuidance(adult70, { durationMin: 90, intensity: 'moderate', heat: false }, 'before')
    const cho = before.items.find((i) => i.rule.id === 'adult-pre-carbohydrate')!
    expect(cho.amount).toMatchObject({ low: 70, high: 280, unit: 'g' })
    const fluid = before.items.find((i) => i.rule.id === 'adult-pre-fluid')!
    expect(fluid.amount).toMatchObject({ low: 350, high: 700, unit: 'mL' })
    const after = evaluateGuidance(adult70, { durationMin: 90, intensity: 'moderate', heat: false }, 'after')
    expect(after.items.find((i) => i.rule.id === 'adult-after-protein')!.amount).toMatchObject({ low: 18, high: 21 })
  })

  it('adult without weight sees per-kg wording, never an assumed weight', () => {
    const r = evaluateGuidance(profile({ ageYears: 40 }), { durationMin: 90, heat: false }, 'before')
    const cho = r.items.find((i) => i.rule.id === 'adult-pre-carbohydrate')!
    expect(cho.amount).toBeUndefined()
    expect(cho.perKgText).toBe('1–4 g per kg')
  })

  it('adolescents get food-based guidance only, even with a weight', () => {
    for (const phase of ['before', 'during', 'after'] as const) {
      const r = evaluateGuidance(teen, { durationMin: 150, intensity: 'hard', heat: true, hoursToNextSession: 2 }, phase)
      expect(r.items.every((i) => !i.amount && !i.perKgText)).toBe(true)
      expect(r.items.some((i) => i.rule.populations.includes('adult') && !i.rule.populations.includes('adolescent'))).toBe(false)
      expect(r.suppressed.filter((s) => s.rule.amount).every((s) => s.reason === 'population')).toBe(true)
    }
    const day = dailyGuidance(teen)
    expect(day.items.map((i) => i.rule.id)).toEqual(expect.arrayContaining(['teen-day-spread', 'teen-day-nutrients', 'young-energy-drinks', 'young-supplements', 'all-energy-availability']))
    expect(day.items.some((i) => i.amount)).toBe(false)
  })

  it('missing age suppresses age-specific guidance with a reason', () => {
    const r = evaluateGuidance(profile({ weightKg: 70 }), { durationMin: 90, heat: false }, 'before')
    expect(r.population).toBe('unknown')
    expect(r.items.map((i) => i.rule.id)).toEqual(['all-fluid-access'])
    expect(r.suppressed.find((s) => s.rule.id === 'adult-pre-carbohydrate')!.reason).toBe('age-missing')
  })

  it('duration and intensity decide during-session guidance', () => {
    const ids = (d: number, intensity?: 'light' | 'moderate' | 'hard') => evaluateGuidance(adult70, { durationMin: d, intensity, heat: false }, 'during').items.map((i) => i.rule.id)
    expect(ids(30)).toContain('adult-during-brief')
    expect(ids(30)).not.toContain('adult-during-endurance')
    expect(ids(60, 'hard')).toEqual(expect.arrayContaining(['adult-during-sustained', 'adult-during-endurance']))
    expect(ids(60, 'moderate')).not.toContain('adult-during-sustained')
    expect(ids(90, 'light')).not.toContain('adult-during-endurance') // no endurance fueling for light sessions
    expect(ids(90, 'moderate')).toContain('adult-during-endurance')
    expect(ids(90)).not.toContain('adult-during-ultra')
    expect(ids(180, 'hard')).toEqual(expect.arrayContaining(['adult-during-ultra', 'adult-during-sodium']))
    expect(ids(180, 'hard')).not.toContain('adult-during-endurance')
  })

  it('heat context adds heat education only when marked', () => {
    const ids = (heat: boolean) => evaluateGuidance(teen, { durationMin: 60, heat }, 'during').items.map((i) => i.rule.id)
    expect(ids(true)).toEqual(expect.arrayContaining(['all-heat', 'teen-heat']))
    expect(ids(false)).not.toContain('all-heat')
  })

  it('rest days and recovery sessions get no session guidance', () => {
    expect(evaluateGuidance(adult70, { type: 'rest', durationMin: 0, heat: false }, 'after').items).toEqual([])
    expect(evaluateGuidance(adult70, { type: 'recovery', durationMin: 45, heat: false }, 'during').items).toEqual([])
  })
})

// ---------- schedule ----------

const plan = (p: Partial<ActivityPlan>): ActivityPlan => ({ id: 'p1', sport: 'Wrestling', type: 'practice', date: '2026-12-14', time: '15:30', durationMin: 120, intensity: 'hard', createdAt: '', updatedAt: '', ...p })

describe('schedule', () => {
  it('weekly rules generate only the requested range and respect the end date', () => {
    const p = plan({ recurrence: { weekdays: [1, 3, 5] } }) // Mon/Wed/Fri from Mon 14 Dec 2026
    expect(planDates(p, '2026-12-14', '2026-12-20')).toEqual(['2026-12-14', '2026-12-16', '2026-12-18'])
    expect(planDates({ ...p, recurrence: { weekdays: [1, 3, 5], until: '2026-12-16' } }, '2026-12-01', '2027-12-31')).toEqual(['2026-12-14', '2026-12-16'])
    // 2027 has 52 Mondays, 52 Wednesdays and 53 Fridays; bounded by the range, nothing stored
    expect(planDates(p, '2027-01-01', '2027-12-31').length).toBe(157)
  })

  it('multiple activities per day are ordered by start', () => {
    const occ = expandOccurrences([plan({ id: 'b', time: '17:00', sport: 'Track' }), plan({ id: 'a', time: '06:30', type: 'strength' })], [], '2026-12-14', '2026-12-14')
    expect(occ.map((o) => o.planId)).toEqual(['a', 'b'])
  })

  it('exceptions: cancel one occurrence, reschedule another, keep keys stable', () => {
    const p = plan({ recurrence: { weekdays: [1, 3] } })
    const ov: OccurrenceOverride[] = [
      { key: occurrenceKey('p1', '2026-12-14'), planId: 'p1', date: '2026-12-14', status: 'cancelled', updatedAt: '' },
      { key: occurrenceKey('p1', '2026-12-16'), planId: 'p1', date: '2026-12-16', newDate: '2026-12-17', newTime: '07:00', updatedAt: '' },
    ]
    const occ = expandOccurrences([p], ov, '2026-12-14', '2026-12-17')
    expect(occ.map((o) => [o.key, o.status, o.date, o.time])).toEqual([
      ['p1|2026-12-14', 'cancelled', '2026-12-14', '15:30'],
      ['p1|2026-12-16', 'scheduled', '2026-12-17', '07:00'],
    ])
    expect(occ[1].rescheduled).toBe(true)
    // Viewing only the new day still finds the moved occurrence.
    expect(expandOccurrences([p], ov, '2026-12-17', '2026-12-17').map((o) => o.key)).toEqual(['p1|2026-12-16'])
    expect(expandOccurrences([p], ov, '2026-12-16', '2026-12-16')).toEqual([])
  })

  it('cross-midnight sessions appear on both days', () => {
    const p = plan({ time: '22:30', durationMin: 120 })
    expect(expandOccurrences([p], [], '2026-12-14', '2026-12-14')).toHaveLength(1)
    expect(expandOccurrences([p], [], '2026-12-15', '2026-12-15')).toHaveLength(1)
    expect(expandOccurrences([p], [], '2026-12-16', '2026-12-16')).toHaveLength(0)
  })

  it('completed sessions use the actual duration; scheduled ones are never auto-completed', () => {
    const o = buildOccurrence(plan({}), '2026-12-14', { key: 'p1|2026-12-14', planId: 'p1', date: '2026-12-14', status: 'completed', actualDurationMin: 75, updatedAt: '' })
    expect([o.status, o.durationMin, o.plannedDurationMin]).toEqual(['completed', 75, 120])
    expect(buildOccurrence(plan({}), '2026-12-14').status).toBe('scheduled')
  })

  it('upcoming skips cancelled and finished sessions', () => {
    const occ = expandOccurrences([plan({ id: 'x', time: '08:00', durationMin: 60 }), plan({ id: 'y', time: '15:30' })], [{ key: 'y|2026-12-14', planId: 'y', date: '2026-12-14', status: 'cancelled', updatedAt: '' }], '2026-12-14', '2026-12-15')
    expect(upcoming(occ, new Date(2026, 11, 14, 7).getTime())?.planId).toBe('x')
    expect(upcoming(occ, new Date(2026, 11, 14, 10).getTime())).toBeUndefined()
  })

  it('validates input', () => {
    expect(validatePlan({ sport: '', date: '2026-02-30', time: '25:00', durationMin: 0, type: 'practice' })).toMatchObject({ sport: expect.any(String), date: expect.any(String), time: expect.any(String), duration: expect.any(String) })
    expect(validatePlan({ sport: 'Rest', date: '2026-02-03', time: '00:00', durationMin: 0, type: 'rest' })).toEqual({})
    expect(validatePlan({ sport: 'X', date: '2026-02-03', time: '10:00', durationMin: 30, type: 'practice', recurrence: { weekdays: [] } }).recurrence).toBeTruthy()
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('closely spaced sessions trigger speedy refuelling for adults only', () => {
    const occ = expandOccurrences([plan({ id: 'am', time: '08:00', durationMin: 90 }), plan({ id: 'pm', time: '14:00', durationMin: 90 })], [], '2026-12-14', '2026-12-14')
    const ctx = sessionContext(occ[0], occ)
    expect(ctx.hoursToNextSession).toBeCloseTo(4.5)
    expect(evaluateGuidance(adult70, ctx, 'after').items.find((i) => i.rule.id === 'adult-after-speedy-refuel')!.amount).toMatchObject({ low: 70, high: 84, unit: 'g/h' })
    expect(evaluateGuidance(teen, ctx, 'after').items.find((i) => i.rule.id === 'adult-after-speedy-refuel')).toBeUndefined()
    expect(evaluateGuidance(adult70, sessionContext(occ[1], occ), 'after').items.find((i) => i.rule.id === 'adult-after-speedy-refuel')).toBeUndefined()
  })
})

// ---------- timeline ----------

let n = 0
function entry(at: Date, p: Partial<JournalEntry> = {}): JournalEntry {
  n++
  return {
    id: `e${n}`,
    schemaVersion: 3,
    kind: 'food',
    food: { name: `Food ${n}` },
    consumedAt: at.toISOString(),
    localDate: '2026-12-14',
    serving: { quantity: 1, unit: 'serving' },
    nutrients: {},
    provenance: [],
    createdAt: '',
    updatedAt: '',
    ...p,
  } as JournalEntry
}
const at = (h: number, m = 0) => new Date(2026, 11, 14, h, m)
const g = (amount: number) => ({ status: 'estimated' as const, amount })

describe('timeline and associations', () => {
  const occ = expandOccurrences([plan({ id: 'am', time: '08:00', durationMin: 90 }), plan({ id: 'pm', time: '13:00', durationMin: 90 })], [], '2026-12-14', '2026-12-14')
  // am 08:00–09:30, pm 13:00–14:30

  it('associates by time, including overlapping contexts', () => {
    expect(associate(entry(at(7)), occ).map((a) => [a.occurrenceKey, a.relation])).toEqual([['am|2026-12-14', 'before']])
    expect(associate(entry(at(8, 30)), occ).map((a) => a.relation)).toEqual(['during'])
    // 10:00 is after am (within 2 h) and before pm (within 4 h): both contexts.
    expect(associate(entry(at(10)), occ).map((a) => [a.occurrenceKey, a.relation])).toEqual([
      ['am|2026-12-14', 'after'],
      ['pm|2026-12-14', 'before'],
    ])
    expect(associate(entry(at(20)), occ)).toEqual([])
  })

  it('manual correction overrides the automatic association, including "none"', () => {
    const e = entry(at(10))
    expect(associate(e, occ, { entryId: e.id, occurrenceKey: 'pm|2026-12-14', updatedAt: '' })).toEqual([{ occurrenceKey: 'pm|2026-12-14', relation: 'before', manual: true }])
    expect(associate(e, occ, { entryId: e.id, occurrenceKey: null, updatedAt: '' })).toEqual([])
  })

  it('cancelled sessions attract no automatic associations', () => {
    const cancelled = expandOccurrences([plan({ id: 'am', time: '08:00', durationMin: 90 })], [{ key: 'am|2026-12-14', planId: 'am', date: '2026-12-14', status: 'cancelled', updatedAt: '' }], '2026-12-14', '2026-12-14')
    expect(associate(entry(at(7)), cancelled)).toEqual([])
  })

  it('a moved session keeps its key, so manual links survive the change', () => {
    const moved = expandOccurrences([plan({ id: 'pm', time: '13:00', durationMin: 90 })], [{ key: 'pm|2026-12-14', planId: 'pm', date: '2026-12-14', newTime: '16:00', updatedAt: '' }], '2026-12-14', '2026-12-14')
    const e = entry(at(14))
    expect(associate(e, moved, { entryId: e.id, occurrenceKey: 'pm|2026-12-14', updatedAt: '' })[0]).toMatchObject({ relation: 'before', manual: true })
  })

  it('window totals do not double count, and day totals count each entry once', () => {
    const shared = entry(at(10), { nutrients: { carbohydrate: g(50), protein: g(20) } })
    const early = entry(at(7), { nutrients: { carbohydrate: g(30) } })
    const drink = entry(at(10, 15), { kind: 'drink', nutrients: {}, hydration: { fluidMl: g(500) } })
    const entries = [shared, early, drink]
    const map = associationMap(entries, occ, [])
    const afterAm = windowIntake(occ[0], 'after', entries, map)
    const beforePm = windowIntake(occ[1], 'before', entries, map)
    expect(afterAm.carbohydrate.amount).toBe(50)
    expect(beforePm.carbohydrate.amount).toBe(50)
    expect(afterAm.fluids.amount).toBe(500)
    const unique = uniqueEntries([afterAm.entries, beforePm.entries, windowIntake(occ[0], 'before', entries, map).entries])
    expect(tally(unique, 'carbohydrate').amount).toBe(80) // not 130
  })

  it('incomplete data stays incomplete; empty windows say nothing was recorded', () => {
    const known = entry(at(10), { nutrients: { carbohydrate: g(40) } })
    const unknown = entry(at(10, 30), { nutrients: {} })
    const map = associationMap([known, unknown], occ, [])
    const w = windowIntake(occ[0], 'after', [known, unknown], map)
    expect(w.carbohydrate).toMatchObject({ amount: 40, withData: 1, relevant: 2, missing: 1 })
    const during = windowIntake(occ[0], 'during', [known, unknown], map)
    expect(during.nothingRecorded).toBe(true)
    expect(during.carbohydrate.amount).toBeNull() // unknown, never zero
  })

  it('hydration counts drinks only, once, and never infers dehydration', () => {
    const soup = entry(at(10), { kind: 'food', hydration: { fluidMl: g(250) } })
    const water = entry(at(10, 5), { kind: 'drink', hydration: { fluidMl: g(500) } })
    const unknownDrink = entry(at(10, 10), { kind: 'drink' })
    const map = associationMap([soup, water, unknownDrink], occ, [])
    const w = windowIntake(occ[0], 'after', [soup, water, unknownDrink], map)
    expect(w.fluids).toMatchObject({ amount: 500, relevant: 2, missing: 1 })
  })

  it('planned items move with their session and never count as intake', () => {
    const planned: PlannedItem = { id: 'pl', label: 'Banana and water', kind: 'snack', date: '2026-12-14', anchor: { occurrenceKey: 'pm|2026-12-14', relation: 'before', minutes: 60 }, createdAt: '', updatedAt: '' }
    expect(plannedTime(planned, occ)).toBe(at(12).getTime())
    const moved = expandOccurrences([plan({ id: 'pm', time: '13:00', durationMin: 90 })], [{ key: 'pm|2026-12-14', planId: 'pm', date: '2026-12-14', newTime: '15:00', updatedAt: '' }], '2026-12-14', '2026-12-14')
    expect(plannedTime(planned, moved)).toBe(at(14).getTime())
    const untimed: PlannedItem = { ...planned, id: 'u', anchor: undefined }
    const e = entry(at(12, 5), { nutrients: { carbohydrate: g(25) } })
    const t = buildTimeline({ from: at(0).getTime(), to: at(24).getTime() }, [e], occ, associationMap([e], occ, []), [planned, untimed])
    expect(t.untimed.map((p) => p.id)).toEqual(['u'])
    expect(t.items.map((i) => i.kind)).toEqual(['session-start', 'session-end', 'planned', 'entry', 'session-start', 'session-end'])
    const entriesInTimeline = t.items.flatMap((i) => (i.kind === 'entry' ? [i.entry] : []))
    expect(tally(entriesInTimeline, 'carbohydrate').amount).toBe(25)
  })
})
