import { Fold } from '../../ui/Fold'
import { Link } from 'react-router'
import { useSettings } from '../../data/useSettings'
import { referenceFor } from '../../domain/dri/references'
import type { JournalEntry } from '../../domain/journal'
import { entryValue, type PeriodNutrition, type TrackedKey } from '../../domain/nutritionAnalysis'
import { nutrientLabel } from '../../domain/nutritionReport'
import { fmt, percentText, valueFor } from './period'
import { TallyAmount } from './shared'

export function NutritionTable({ period, keys, isDay, query }: {
  period: PeriodNutrition
  keys: TrackedKey[]
  isDay: boolean
  query: string
}) {
  const { profile, measurement } = useSettings()
  const references = keys.map(k => referenceFor(k, profile))
  const hasReference = references.some(r => r.status === 'available')
  return (
    <table className="nutrition-table">
      <thead><tr><th scope="col">Nutrient</th><th scope="col">{isDay ? 'Total' : 'Daily avg'}</th><th scope="col">{hasReference ? 'Daily reference' : 'Items with data'}</th></tr></thead>
      <tbody>
        {keys.map((k, index) => {
          const { shown, amount, partial } = valueFor(period, k, isDay)
          const r = references[index]
          return (
            <tr key={k}>
              <th scope="row"><Link to={`/nutrition/n/${k}${query ? '?' + query : ''}`}>{k === 'carbohydrate' ? 'Carbs' : nutrientLabel(k)}</Link></th>
              <td><TallyAmount t={shown} system={measurement} /></td>
              <td>{r.status === 'available' ? <>
                {fmt(k, r.reference.value, measurement)}
                {amount !== null && <small>{percentText(amount, partial, r.reference)}</small>}
              </> : !hasReference && shown.relevant ? `${shown.withData} of ${shown.relevant}` : '—'}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

export function FoodBreakdown({ entries }: { entries: JournalEntry[] }) {
  const { measurement } = useSettings()
  const keys: TrackedKey[] = ['protein', 'carbohydrate', 'fat']
  return (
    <Fold label={`Show macros by item (${entries.length})`}>
    <table className="nutrition-table">
      <caption>Macros by item</caption>
      <thead><tr><th scope="col">Item</th><th scope="col">Protein</th><th scope="col">Carbs</th><th scope="col">Fat</th></tr></thead>
      <tbody>
        {entries.map(entry => (
          <tr key={entry.id}>
            <th scope="row">{entry.food.name}</th>
            {keys.map(k => {
              const v = entryValue(entry, k)
              return <td key={k}>{v.status === 'known'
                ? (v.incomplete ? '≥ ' : v.certainty === 'estimated' ? '~' : '') + fmt(k, v.amount, measurement)
                : '—'}</td>
            })}
          </tr>
        ))}
      </tbody>
    </table>
    </Fold>
  )
}
