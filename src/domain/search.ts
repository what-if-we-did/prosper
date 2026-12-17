/**
 * Offline food-name matching: common names, aliases, plurals, partial words
 * and small spelling mistakes ("bananna", "yoghurt", "chick pea"). Pure and
 * synchronous so it can run on every keystroke over a few thousand names.
 */

const normalised = new Map<string, string[]>()

/** Lower-case, strip accents and punctuation, singularise simple plurals (memoised: names repeat on every keystroke). */
export function normalise(text: string): string[] {
  let words = normalised.get(text)
  if (!words) {
    if (normalised.size > 50_000) normalised.clear()
    normalised.set(text, (words = normaliseText(text)))
  }
  return words
}

function normaliseText(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map(singular)
}

function singular(t: string): string {
  if (t.length <= 3) return t
  if (t.endsWith('ies')) return t.slice(0, -3) + 'y' // berries → berry
  if (t.endsWith('oes')) return t.slice(0, -2) // potatoes → potato
  if (t.endsWith('ches') || t.endsWith('shes') || t.endsWith('xes')) return t.slice(0, -2) // sandwiches → sandwich
  if (t.endsWith('s') && !t.endsWith('ss') && !t.endsWith('us')) return t.slice(0, -1)
  return t
}

/** Damerau–Levenshtein distance with an early exit above `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      rowMin = Math.min(rowMin, d[i][j])
    }
    if (rowMin > max) return max + 1
  }
  return d[a.length][b.length]
}

/** How well one query word matches one candidate word (0 = not at all). */
function wordScore(q: string, w: string, isLast: boolean): number {
  if (q === w) return 1
  // Partial words: the word being typed matches any prefix; earlier words need 3+ letters.
  if (w.startsWith(q) && (isLast || q.length >= 3)) return 0.85
  if (q.length >= 4 && w.includes(q)) return 0.6
  const allowed = q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0
  if (allowed && editDistance(q, w, allowed) <= allowed) return 0.7
  // Typo inside a partial word: compare with the same-length prefix.
  if (isLast && allowed && w.length > q.length && editDistance(q, w.slice(0, q.length), 1) <= 1) return 0.55
  return 0
}

/**
 * Score a candidate (its name and aliases) against a query: 0 when any query
 * word is unmatched, otherwise up to ~1.2, higher for name over alias matches
 * for names that start with the query and for exact names.
 */
export function matchScore(query: string, name: string, aliases: readonly string[] = []): number {
  const qWords = normalise(query)
  if (!qWords.length) return 0
  const joined = qWords.join('')
  let best = 0
  const nameLength = normalise(name).length || 1
  const texts: Array<[string, number]> = [[name, 1], ...aliases.map((a): [string, number] => [a, 0.92])]
  for (const [text, weight] of texts) {
    const words = normalise(text)
    if (!words.length) continue
    let total = 0
    let ok = true
    qWords.forEach((q, i) => {
      let s = 0
      for (const w of words) s = Math.max(s, wordScore(q, w, i === qWords.length - 1))
      // "chick pea" vs "chickpea": compare the query without spaces.
      if (!s && qWords.length > 1) for (const w of words) if (w.startsWith(joined)) s = 0.8
      if (!s) ok = false
      total += s
    })
    if (!ok) continue
    let score = (total / qWords.length) * weight
    // Prefer names that start with the query and short names (the plain food over dishes containing it).
    if (words[0].startsWith(qWords[0])) score += 0.1
    score += 0.1 / nameLength
    // Exact name or alias ("half and half", "olive oil") beats longer names that contain it.
    if (words.join(' ') === qWords.join(' ')) score += 0.2
    best = Math.max(best, score)
  }
  return best
}
