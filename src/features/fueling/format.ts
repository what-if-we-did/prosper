import { formatVolume, type MeasurementSystem } from '../../domain/measurement'
import type { ComputedAmount } from '../../domain/athletic/guidance'

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function volume(ml: number, system: MeasurementSystem) {
  return formatVolume(ml, system).text
}

/** "70–280 g", "≈ 12–24 fl oz", "up to 90 g per hour". */
export function amountText(a: ComputedAmount, system: MeasurementSystem): string {
  const range = (lo: string | undefined, hi: string) => (a.upTo || lo === undefined ? `up to ${hi}` : `${lo}–${hi}`)
  switch (a.unit) {
    case 'mL':
      return range(a.low !== undefined ? volume(a.low, system) : undefined, volume(a.high, system))
    case 'L/h':
      return `${range(a.low !== undefined ? volume(a.low * 1000, system) : undefined, volume(a.high * 1000, system))} per hour`
    case 'g/h':
      return `${range(a.low?.toString(), `${a.high} g`)} per hour`
    case 'g/day':
      return `${range(a.low?.toString(), `${a.high} g`)} per day`
    default:
      return range(a.low?.toString(), `${a.high} g`)
  }
}

