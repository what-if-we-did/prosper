/**
 * Measured values with explicit certainty.
 *
 * Product rule: missing nutritional information must never be represented
 * as zero. An `unknown` value carries no amount at all, so it cannot be
 * summed, charted or displayed as a number by accident.
 */

export type Certainty = 'verified' | 'estimated' | 'unknown'

export interface Range {
  low: number
  high: number
}

/** A value read from an authoritative source (label, lab database, user-weighed). */
export interface VerifiedValue {
  status: 'verified'
  amount: number
  /** Refers to a `Provenance.id` on the owning record. */
  provenanceId?: string
}

/** A value inferred (recognition, typical serving, recipe arithmetic). */
export interface EstimatedValue {
  status: 'estimated'
  amount: number
  /** Optional plausible range around `amount`. */
  range?: Range
  /** 0–1, where the producing method can express it. */
  confidence?: number
  provenanceId?: string
}

/** Not known. Deliberately has no `amount`. */
export interface UnknownValue {
  status: 'unknown'
  /** Why it is unknown, when that is useful to show ("not on label"). */
  reason?: string
}

export type QuantifiedValue = VerifiedValue | EstimatedValue | UnknownValue

export const unknown = (reason?: string): UnknownValue =>
  reason ? { status: 'unknown', reason } : { status: 'unknown' }

export const verified = (amount: number, provenanceId?: string): VerifiedValue => {
  assertAmount(amount)
  return provenanceId ? { status: 'verified', amount, provenanceId } : { status: 'verified', amount }
}

export const estimated = (
  amount: number,
  extra: Omit<EstimatedValue, 'status' | 'amount'> = {},
): EstimatedValue => {
  assertAmount(amount)
  return { status: 'estimated', amount, ...extra }
}

export const isKnown = (v: QuantifiedValue | undefined): v is VerifiedValue | EstimatedValue =>
  v !== undefined && v.status !== 'unknown'

function assertAmount(amount: number): void {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RangeError(`Nutritional amounts must be finite and non-negative, got ${amount}`)
  }
}

/**
 * Sum of several values. A total is only `complete` when every input is
 * known; otherwise the known part is a lower bound ("at least …") and
 * `unknownCount` says how many inputs were missing.
 */
export interface Total {
  /** Sum of the known amounts, or null when nothing is known. */
  knownAmount: number | null
  complete: boolean
  unknownCount: number
  /** Weakest certainty among the known inputs. */
  certainty: Certainty
}

export function sumValues(values: ReadonlyArray<QuantifiedValue | undefined>): Total {
  let knownAmount: number | null = null
  let unknownCount = 0
  let anyEstimated = false
  for (const v of values) {
    if (!isKnown(v)) {
      unknownCount++
      continue
    }
    knownAmount = (knownAmount ?? 0) + v.amount
    if (v.status === 'estimated') anyEstimated = true
  }
  return {
    knownAmount,
    complete: unknownCount === 0 && knownAmount !== null,
    unknownCount,
    certainty: knownAmount === null ? 'unknown' : anyEstimated ? 'estimated' : 'verified',
  }
}
