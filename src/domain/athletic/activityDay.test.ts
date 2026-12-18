import { describe, expect, it } from 'vitest'
import { dayActivity, filterOccurrences, monthDates, shiftMonth, weekOf } from './activityDay'
import { expandOccurrences, type ActivityPlan } from './schedule'

const plan = (p: Partial<ActivityPlan>): ActivityPlan => ({ id: 'p', sport: 'Soccer', type: 'practice', date: '2026-12-14', time: '17:00', durationMin: 90, createdAt: '', updatedAt: '', ...p })

describe('activity day, week and month', () => {
  it('reports rest only when a rest day is scheduled; otherwise no activity', () => {
    const occ = expandOccurrences([plan({ id: 'r', type: 'rest', date: '2026-12-15', durationMin: 0 })], [], '2026-12-13', '2026-12-20')
    expect(dayActivity(occ, '2026-12-15').kind).toBe('rest')
    expect(dayActivity(occ, '2026-12-16').kind).toBe('none')
  })

  it('competition outranks training; cancelled sessions do not count but stay listed', () => {
    const occ = expandOccurrences(
      [plan({ id: 'a', recurrence: { weekdays: [1, 3] } }), plan({ id: 'c', type: 'competition', date: '2026-12-16', time: '09:00' })],
      [{ key: 'a|2026-12-14', planId: 'a', date: '2026-12-14', status: 'cancelled', updatedAt: '' }],
      '2026-12-13',
      '2026-12-20',
    )
    const mon = dayActivity(occ, '2026-12-14')
    expect([mon.kind, mon.active.length, mon.cancelled.length, mon.all.length]).toEqual(['none', 0, 1, 1])
    const wed = dayActivity(occ, '2026-12-16')
    expect(wed.kind).toBe('competition')
    expect(wed.active.map((o) => o.planId)).toEqual(['c', 'a'])
  })

  it('uses local date boundaries: a late session belongs to the day it starts', () => {
    const occ = expandOccurrences([plan({ id: 'n', date: '2026-12-16', time: '23:30', durationMin: 90 })], [], '2026-12-15', '2026-12-18')
    expect(dayActivity(occ, '2026-12-16').active).toHaveLength(1)
    expect(dayActivity(occ, '2026-12-17').all).toHaveLength(0)
  })

  it('weeks start on Sunday and cross month and year boundaries', () => {
    expect(weekOf('2026-12-31')).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(monthDates('2028-02')).toHaveLength(29)
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })

  it('filters by sport, type and status', () => {
    const occ = expandOccurrences([plan({ id: 'a', recurrence: { weekdays: [1, 3, 5] } }), plan({ id: 'b', sport: 'Running', type: 'conditioning', date: '2026-12-15' })], [{ key: 'a|2026-12-16', planId: 'a', date: '2026-12-16', status: 'cancelled', updatedAt: '' }], '2026-12-13', '2026-12-19')
    expect(filterOccurrences(occ, { sport: 'Running' }).map((o) => o.planId)).toEqual(['b'])
    expect(filterOccurrences(occ, { type: 'practice', status: 'scheduled' })).toHaveLength(2)
    expect(filterOccurrences(occ, { status: 'cancelled' }).map((o) => o.date)).toEqual(['2026-12-16'])
  })
})
