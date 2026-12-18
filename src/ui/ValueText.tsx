import type { Total, QuantifiedValue } from '../domain/values'

/** Optional display conversion (e.g. mL → fl oz); nutrient amounts are never converted. */
export type Convert = (amount: number) => { value: number; unit: string }

const fmt = (n: number) => (n >= 100 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString())

/** One value: "12 g", "~12 g" (estimated) or "—" (unknown). Never renders unknown as 0. */
export function ValueText({ value, unit, convert }: { value: QuantifiedValue | undefined; unit: string; convert?: Convert }) {
  if (!value || value.status === 'unknown') {
    return (
      <span className="value--unknown" title="Unknown">
        —<span className="visually-hidden"> unknown</span>
      </span>
    )
  }
  const est = value.status === 'estimated'
  const shown = convert ? convert(value.amount) : { value: value.amount, unit }
  return (
    <span className={est ? 'value--estimated' : undefined} title={est ? 'Estimated or converted' : 'As reported on a label or by product data (not independently verified)'}>
      {est ? '~' : ''}
      {fmt(shown.value)} {shown.unit}
    </span>
  )
}

/** A total: complete ("42 g"), partial ("≥ 42 g", with unknown count) or unknown ("—"). */
export function TotalText({ total, unit, convert }: { total: Total; unit: string; convert?: Convert }) {
  if (total.knownAmount === null) {
    return (
      <span className="value--unknown" title="Not recorded">
        —<span className="visually-hidden"> not recorded</span>
      </span>
    )
  }
  const est = total.certainty === 'estimated'
  const shown = convert ? convert(total.knownAmount) : { value: total.knownAmount, unit }
  return (
    <span
      className={est ? 'value--estimated' : undefined}
      title={total.complete ? undefined : `${total.unknownCount} item(s) without this value`}
    >
      {total.complete ? (est ? '~' : '') : '≥ '}
      {fmt(shown.value)} {shown.unit}
    </span>
  )
}
