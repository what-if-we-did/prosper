/** Human-readable name for a Food-101 label such as "chicken_quesadilla". */
export function displayName(label: string): string {
  const special: Record<string, string> = {
    pho: 'Phở',
    bibimbap: 'Bibimbap',
    creme_brulee: 'Crème brûlée',
    huevos_rancheros: 'Huevos rancheros',
  }
  if (special[label]) return special[label]
  const text = label.replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export type ConfidenceBand = 'likely' | 'possible' | 'unsure'

/**
 * Wording bands for a calibrated probability. Provisional thresholds,
 * to be tuned once real-world photos have been evaluated. No band is ever
 * presented as verified.
 */
export function confidenceBand(prob: number): ConfidenceBand {
  if (prob >= 0.6) return 'likely'
  if (prob >= 0.3) return 'possible'
  return 'unsure'
}
