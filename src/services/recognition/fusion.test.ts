import { describe, expect, it } from 'vitest'
import { fuse, seesDish, zeroShotProbs, type VocabEntry } from './fusion'

const vocab: VocabEntry[] = [
  { id: 'pizza', name: 'Pizza', f101: 'pizza' },
  { id: 'apple-pie', name: 'Apple pie', f101: 'apple_pie' },
  { id: 'banana', name: 'Banana' },
  { id: 'nf-person', name: 'a person', nonFood: true },
]

describe('recognition fusion', () => {
  it('maps the dishes head onto vocabulary ids', () => {
    const r = fuse(vocab, { labels: ['apple_pie', 'pizza'], probs: [0.2, 0.8] }, null)
    expect(r.top[0]).toEqual({ id: 'pizza', prob: 0.8 })
    expect(r.nonFood).toBe(0)
  })
  it('lets the everyday head name foods outside Food-101 when both run', () => {
    const r = fuse(vocab, { labels: ['apple_pie', 'pizza'], probs: [0.6, 0.4] }, { labels: ['pizza', 'apple-pie', 'banana', 'nf-person'], probs: [0.01, 0.01, 0.97, 0.01] })
    expect(r.top[0].id).toBe('banana')
    expect(r.top[0].prob).toBeCloseTo(0.485)
  })
  it('reports non-food probability', () => {
    const r = fuse(vocab, null, { labels: ['pizza', 'apple-pie', 'banana', 'nf-person'], probs: [0.05, 0.05, 0.1, 0.8] })
    expect(r.nonFood).toBeCloseTo(0.8)
    expect(r.top.some((t) => t.id === 'nf-person')).toBe(false)
  })
  it('scores zero-shot similarity with softmax over labels', () => {
    const emb = new Float32Array([1, 0, 0, 1]) // two labels, dim 2
    const p = zeroShotProbs([2, 0], emb, 2, 10)
    expect(p[0]).toBeGreaterThan(0.99)
  })
  it('runs the dishes model only when the everyday head sees a dish', () => {
    const labels = ['pizza', 'apple-pie', 'banana', 'nf-person']
    expect(seesDish(vocab, { labels, probs: [0.3, 0.1, 0.55, 0.05] }, 2)).toBe(true)
    expect(seesDish(vocab, { labels, probs: [0.02, 0.03, 0.9, 0.05] }, 1)).toBe(false)
    expect(seesDish(vocab, { labels, probs: [0.2, 0.05, 0.05, 0.7] }, 3)).toBe(false)
  })
})
