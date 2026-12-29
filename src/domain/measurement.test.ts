import { describe, expect, it } from 'vitest'
import { draftFromReference, draftGrams, draftServing } from './entryDraft'
import type { FoodReference } from './foodReference'
import {
  defaultWaterMl,
  fluidInputToMl,
  formatMass,
  formatServing,
  formatVolume,
  mlToFluidInput,
  waterPresetsMl,
} from './measurement'
import { estimated } from './values'

describe('measurement preferences', () => {
  it('formats weights and volumes in each system', () => {
    expect(formatMass(100, 'metric').text).toBe('100 g')
    expect(formatMass(1500, 'metric').text).toBe('1.5 kg')
    expect(formatMass(100, 'us').text).toBe('3.5 oz')
    expect(formatMass(453.59237, 'us').text).toBe('1 lb')
    expect(formatVolume(250, 'metric').text).toBe('250 mL')
    expect(formatVolume(1500, 'metric').text).toBe('1.5 L')
    expect(formatVolume(236.6, 'us').text).toBe('8 fl oz')
  })

  it('round-trips typed fluid amounts without drift', () => {
    for (const oz of [1, 4, 6.5, 8, 12, 16.9, 20, 33.8]) expect(Number(mlToFluidInput(fluidInputToMl(oz, 'us'), 'us'))).toBe(oz)
    for (const ml of [5, 150, 250, 330, 500, 1000]) expect(Number(mlToFluidInput(fluidInputToMl(ml, 'metric'), 'metric'))).toBe(ml)
    for (const ml of waterPresetsMl('us')) expect(Number.isInteger(Number(mlToFluidInput(ml, 'us')))).toBe(true)
    expect(defaultWaterMl('us')).toBe(236.6)
    expect(defaultWaterMl('metric')).toBe(250)
  })

  it('shows stored servings in the preferred units without changing them', () => {
    const grams = { quantity: 100, unit: 'g' as const }
    expect(formatServing(grams, 'us')).toBe('3.5 oz')
    expect(formatServing(grams, 'metric')).toBe('100 g')
    expect(formatServing({ quantity: 250, unit: 'ml' }, 'us')).toBe('8.5 fl oz')
    expect(formatServing({ quantity: 1, unit: 'cup' }, 'us')).toBe('1 cup')
    expect(formatServing({ quantity: 1, unit: 'cup' }, 'metric')).toBe('240 mL')
    expect(formatServing({ quantity: 2, unit: 'serving', description: '1 medium' }, 'us')).toBe('2 × 1 medium')
    expect(formatServing({ quantity: 1, unit: 'serving', description: '1 medium' }, 'us')).toBe('1 medium')
    expect(formatServing({ quantity: 1, unit: 'serving', description: 'bowl' }, 'us')).toBe('1 × bowl')
  })

  it('stores canonical grams/millilitres for US inputs', () => {
    const ref: FoodReference = {
      source: 't', id: 't', basis: 'per-100g', specificity: 'generic', servings: [],
      nutrients: { energy: estimated(200) }, provenance: { id: 'usda', method: 'database', source: 'usda-fdc', retrievedAt: '' },
    }
    const d = draftFromReference('Chicken', ref, { system: 'us' })
    expect(d.portion).toEqual({ type: 'unit', unit: 'oz' })
    expect(d.quantity).toBe(3)
    expect(draftGrams(d)?.grams).toBeCloseTo(85.05, 2)
    expect(draftServing(d).grams).toMatchObject({ status: 'verified', amount: 85 })
    const drink = draftFromReference('Milk', { ...ref, basis: 'per-100ml' }, { system: 'us' })
    expect(drink.portion).toEqual({ type: 'unit', unit: 'fl-oz' })
    expect(draftServing(drink).millilitres).toMatchObject({ amount: 237 })
    expect(draftFromReference('Rice', ref, { system: 'metric' }).portion).toEqual({ type: 'g' })
  })
})
