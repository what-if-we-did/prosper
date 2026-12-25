/**
 * Which portion to start on. USDA lists household measures in no useful order
 * ("1 fl oz" first for coffee, "1 cup, mashed" for banana), so pick the one a
 * person is likeliest to mean. Only the preselection changes; every measure
 * stays available and no value is altered. A label's own serving is kept.
 */
import type { PortionOption } from './foodReference'

const PREFERENCE: RegExp[] = [
  /^1 large$/i, // eggs, where the plain "1 large" is the usual one
  /^1 medium\b/i,
  /^1 cup( \(8 fl oz\))?$/i,
  /^1 (large$|fruit|slice|bagel|egg|container|sandwich|piece|bar|muffin|roll|taco|burrito|patty|link)\b/i,
  /^1 cup\b(?!.*(mashed|pureed|crumbs|melted|ground))/i,
]

export function defaultPortionIndex(servings: readonly Pick<PortionOption, 'label' | 'grams' | 'kind'>[]): number {
  if (!servings.length || servings[0].kind === 'label') return 0
  for (const re of PREFERENCE) {
    const i = servings.findIndex((p) => re.test(p.label))
    if (i >= 0) return i
  }
  return Math.max(0, servings.findIndex((p) => p.grams >= 20))
}
