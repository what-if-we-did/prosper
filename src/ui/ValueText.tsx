import type { Total, QuantifiedValue } from '../domain/values'

const fmt = (n: number) => (n >= 100 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString())

/** One value: "12 g", "~12 g" (estimated) or "—" (unknown). Never renders unknown as 0. */
export function ValueText({ value, unit }: { value: QuantifiedValue | undefined; unit: string }) {
  if (!value || value.status === 'unknown') {
    return (
      <span className="value--unknown" title="Unknown">
        —<span className="visually-hidden"> unknown</span>
      </span>
    )
  }
  const est = value.status === 'estimated'
  return (
    <span className={est ? 'value--estimated' : undefined} title={est ? 'Estimated' : 'Verified'}>
      {est ? '~' : ''}
      {fmt(value.amount)} {unit}
    </span>
  )
}

/** A total: complete ("42 g"), partial ("≥ 42 g", with unknown count) or unknown ("—"). */
export function TotalText({ total, unit }: { total: Total; unit: string }) {
  if (total.knownAmount === null) {
    return (
      <span className="value--unknown" title="Not recorded">
        —<span className="visually-hidden"> not recorded</span>
      </span>
    )
  }
  const est = total.certainty === 'estimated'
  return (
    <span
      className={est ? 'value--estimated' : undefined}
      title={total.complete ? undefined : `${total.unknownCount} item(s) without this value`}
    >
      {total.complete ? (est ? '~' : '') : '≥ '}
      {fmt(total.knownAmount)} {unit}
    </span>
  )
}
