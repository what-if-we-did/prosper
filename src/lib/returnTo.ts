/**
 * Contextual return after logging: screens that send the user to Scan pass
 * `?from=<in-app path>` so Scan and Meal Review can bring them back. Only
 * in-app paths are accepted (never another origin).
 */
export function safeReturn(v: string | null | undefined): string | null {
  if (!v || !v.startsWith('/') || v.startsWith('//') || v.includes('\\') || /[\r\n]/.test(v)) return null
  if (v.startsWith('/scan')) return null
  return v
}

/** Append `from` to a path (used for Scan links). */
export const withReturn = (path: string, from: string | null | undefined) => {
  const r = safeReturn(from)
  return r ? `${path}${path.includes('?') ? '&' : '?'}from=${encodeURIComponent(r)}` : path
}
