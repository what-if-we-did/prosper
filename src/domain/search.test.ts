import { describe, expect, it } from 'vitest'
import { editDistance, matchScore, normalise } from './search'

describe('food name matching', () => {
  it('normalises case, accents, punctuation and plurals', () => {
    expect(normalise('Crème Brûlée')).toEqual(['creme', 'brulee'])
    expect(normalise('Strawberries & Potatoes')).toEqual(['strawberry', 'and', 'potato'])
  })
  it('matches partial words, aliases and misspellings', () => {
    expect(matchScore('ban', 'Banana')).toBeGreaterThan(0)
    expect(matchScore('bananna', 'Banana')).toBeGreaterThan(0)
    expect(matchScore('yoghurt', 'Yogurt, plain')).toBeGreaterThan(0)
    expect(matchScore('chick pea', 'Chickpeas, cooked')).toBeGreaterThan(0)
    expect(matchScore('garbanzo', 'Chickpeas, cooked', ['garbanzo beans'])).toBeGreaterThan(0)
    expect(matchScore('chicken brest', 'Chicken breast, roasted')).toBeGreaterThan(0)
    expect(matchScore('pizza', 'Banana')).toBe(0)
  })
  it('ranks the plain food above dishes that contain it', () => {
    expect(matchScore('apple', 'Apple')).toBeGreaterThan(matchScore('apple', 'Apple pie'))
    expect(matchScore('apple', 'Apple')).toBeGreaterThan(matchScore('apple', 'Pineapple'))
  })
  it('computes edit distance with transpositions', () => {
    expect(editDistance('yogrut', 'yogurt')).toBe(1)
    expect(editDistance('abc', 'xyz', 1)).toBe(2)
  })
})
