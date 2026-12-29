import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDatabase, ProsperDatabase, setDatabase } from './db'
import { checkHealth, dbGeneration, dbStatus, probe, readDiagnostics, recoverQuery, resetDbRecovery, retryDatabase } from './dbRecovery'

let n = 0
beforeEach(() => {
  setDatabase(new ProsperDatabase(`prosper-recovery-${n++}`))
  resetDbRecovery()
})
const lost = () => Object.assign(new Error('Connection to Indexed Database server lost'), { name: 'UnknownError' })
const settle = () => new Promise((r) => setTimeout(r, 20))

describe('live query recovery', () => {
  it('reconnects once and resubscribes, then shows the retry message instead of looping', async () => {
    await getDatabase().open()
    const g = dbGeneration()
    recoverQuery('journal', lost())
    await settle()
    expect(dbStatus()).toBe('ok')
    expect(dbGeneration()).toBe(g + 1) // every live query resubscribes
    recoverQuery('journal', lost()) // fails again straight away
    await settle()
    expect(dbStatus()).toBe('failed')
    expect(await retryDatabase()).toBe(true) // the Retry button
    expect(dbStatus()).toBe('ok')
  })

  it('waits for a slow database instead of reconnecting', async () => {
    await getDatabase().open()
    const g = dbGeneration()
    const slow = new Promise((r) => setTimeout(r, 4100))
    vi.spyOn(getDatabase().settings, 'get').mockReturnValueOnce(new Promise(() => {}) as never).mockReturnValueOnce(slow as never)
    await checkHealth('stalled query')
    expect(dbStatus()).toBe('ok')
    expect(dbGeneration()).toBe(g)
    expect(readDiagnostics().map((d) => d.event)).not.toContain('reconnected')
  }, 15_000)

  it('detects a stuck connection with a timed probe', async () => {
    expect(await probe(50)).toBe(true)
    vi.spyOn(getDatabase().settings, 'get').mockReturnValueOnce(new Promise(() => {}) as never)
    expect(await probe(50)).toBe(false)
  })
})
