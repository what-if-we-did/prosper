import { describe, expect, it } from 'vitest'
import { competitionDay, competitionDays, competitionPhase, eventIntervals, eventsOnDay, groupCompetitions, plannedForDay } from './competition'
import { expandOccurrences, occurrenceKey, type ActivityPlan, type OccurrenceOverride } from './schedule'
import type { PlannedItem } from './timeline'

const comp = (id: string, startDate: string, endDate: string) => ({ id, startDate, endDate })
const plan = (id: string, date: string, time: string, extra: Partial<ActivityPlan> = {}): ActivityPlan => ({ id, sport: 'Wrestling', type: 'competition', date, time, durationMin: 10, competitionId: 'c', createdAt: '', updatedAt: '', ...extra }) as ActivityPlan
const planned = (id: string, extra: Partial<PlannedItem>): PlannedItem => ({ id, label: id, kind: 'snack', date: '2026-12-19', createdAt: '', updatedAt: '', ...extra })

describe('competition helpers', () => {
  it('classifies and orders upcoming, current and past competitions', () => {
    const today = '2026-12-18'
    expect(competitionPhase(comp('a', '2026-12-18', '2026-12-18'), today)).toBe('current')
    expect(competitionPhase(comp('a', '2026-12-17', '2026-12-19'), today)).toBe('current')
    expect(competitionPhase(comp('a', '2026-12-19', '2026-12-20'), today)).toBe('upcoming')
    expect(competitionPhase(comp('a', '2026-12-01', '2026-12-17'), today)).toBe('past')
    const g = groupCompetitions([comp('late', '2027-02-01', '2027-02-01'), comp('soon', '2026-12-20', '2026-12-20'), comp('old', '2026-01-01', '2026-01-02'), comp('recent', '2026-12-10', '2026-12-11'), comp('now', '2026-12-18', '2026-12-19')], today)
    expect(g.current.map((c) => c.id)).toEqual(['now'])
    expect(g.upcoming.map((c) => c.id)).toEqual(['soon', 'late'])
    expect(g.past.map((c) => c.id)).toEqual(['recent', 'old'])
  })

  it('keeps every day of a long competition reachable (no 14-day cap)', () => {
    const days = competitionDays(comp('a', '2026-12-25', '2027-01-15'))
    expect(days).toHaveLength(22)
    expect([days[0], days.at(-1)]).toEqual(['2026-12-25', '2027-01-15'])
    expect(competitionDay(comp('a', '2026-12-25', '2027-01-15'), '2027-01-12', '2026-12-18')).toBe('2027-01-12')
    expect(competitionDays(comp('a', '2026-12-20', '2026-12-19'))).toEqual(['2026-12-20'])
  })

  it('chooses the requested, then today, then the first day', () => {
    const c = comp('a', '2026-12-17', '2026-12-20')
    expect(competitionDay(c, '2026-12-19', '2026-12-18')).toBe('2026-12-19')
    expect(competitionDay(c, '2026-12-25', '2026-12-18')).toBe('2026-12-18')
    expect(competitionDay(c, null, '2026-12-01')).toBe('2026-12-17')
  })

  it('lists intervals between active events, skipping cancelled ones, flagging estimates and overlaps', () => {
    const plans = [plan('e1', '2026-12-19', '09:00', { durationMin: 60 }), plan('e2', '2026-12-19', '10:30', { timeUncertain: true }), plan('e3', '2026-12-19', '10:35'), plan('x', '2026-12-19', '12:00')]
    const overrides: OccurrenceOverride[] = [{ key: occurrenceKey('x', '2026-12-19'), planId: 'x', date: '2026-12-19', status: 'cancelled', updatedAt: '' }]
    const occ = expandOccurrences(plans, overrides, '2026-12-18', '2026-12-20')
    const events = eventsOnDay(occ, 'c', '2026-12-19')
    expect(events.map((o) => o.planId)).toEqual(['e1', 'e2', 'e3', 'x'])
    const gaps = eventIntervals(events)
    expect(gaps.map((g) => [g.minutes, g.estimated])).toEqual([
      [30, true],
      [-5, true],
    ])
  })

  it('places competition plans by their resolved time, so anchored plans follow a moved event', () => {
    const plans = [plan('e1', '2026-12-19', '23:30', { durationMin: 60 })]
    const overrides: OccurrenceOverride[] = []
    const occ = expandOccurrences(plans, overrides, '2026-12-18', '2026-12-21')
    const anchored = planned('after', { anchor: { occurrenceKey: occurrenceKey('e1', '2026-12-19'), relation: 'after', minutes: 30 } })
    const own = planned('own', { competitionId: 'c', time: '12:00' })
    const untimed = planned('untimed', { competitionId: 'c' })
    const other = planned('other', { time: '12:00' })
    const list = [anchored, own, untimed, other]
    expect(plannedForDay(list, occ, 'c', '2026-12-19').map((p) => p.id)).toEqual(['own', 'untimed'])
    // The event ends at 00:30, so a plan 30 min after it falls on the next day.
    expect(plannedForDay(list, occ, 'c', '2026-12-20').map((p) => p.id)).toEqual(['after'])
  })
})
