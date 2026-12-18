import { NUTRIENTS, type NutrientKey } from '../../domain/nutrients'
import type { DaySummary } from '../../domain/summary'
import { TotalText } from '../../ui/ValueText'

/**
 * Every nutrient with a recorded value in `summary`, its total and how many of
 * the `count` entries carry it (Data view of Meal Review and Journal).
 */
export function NutrientCoverage({ summary, count, label = 'All recorded nutrients', totalLabel = 'Total' }: { summary: DaySummary; count: number; label?: string; totalLabel?: string }) {
  const rows = (Object.keys(NUTRIENTS) as NutrientKey[]).filter((k) => summary.nutrients[k] && summary.nutrients[k].knownAmount !== null)
  return (
    <details className="disclose">
      <summary>{label} ({rows.length})</summary>
      <table className="mr__table">
        <thead>
          <tr><th scope="col">Nutrient</th><th scope="col">{totalLabel}</th><th scope="col">Entries with a value</th></tr>
        </thead>
        <tbody>
          {rows.map((k) => {
            const t = summary.nutrients[k]
            return (
              <tr key={k}>
                <th scope="row">{NUTRIENTS[k].label}</th>
                <td><TotalText total={t} unit={NUTRIENTS[k].unit} /></td>
                <td>{count - t.unknownCount} of {count}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="note">No nutrient values recorded.</p>}
    </details>
  )
}
