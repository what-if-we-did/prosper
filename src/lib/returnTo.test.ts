import { describe, expect, it } from 'vitest'
import { safeReturn, withReturn } from './returnTo'

describe('contextual return', () => {
  it('accepts in-app paths only', () => {
    expect(safeReturn('/activity/competition/abc?day=2026-12-19')).toBe('/activity/competition/abc?day=2026-12-19')
    for (const bad of [null, '', 'https://example.com', '//example.com', '/\\evil', 'journal', '/scan/review']) expect(safeReturn(bad)).toBeNull()
  })
  it('appends an encoded return path', () => {
    expect(withReturn('/scan', '/activity?date=2026-12-19')).toBe('/scan?from=%2Factivity%3Fdate%3D2026-12-19')
    expect(withReturn('/scan', 'https://x')).toBe('/scan')
  })
})
