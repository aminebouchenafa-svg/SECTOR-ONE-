// Normalisation du texte : minuscules, sans accents, apostrophes unifiées.
// La longueur est préservée pour un texte précomposé (NFC), afin que les positions restent valables.

export function fold(text: string): string {
  return text
    .normalize('NFC')
    .split('')
    .map((ch) => {
      const base = ch.normalize('NFD').replace(/\p{M}/gu, '')
      return base.length === 1 ? base : ch
    })
    .join('')
    .replace(/[‘’]/g, "'")
    .replace(/ /g, ' ')
    .toLowerCase()
}

const STOP = new Set(['les', 'des', 'une', 'pour', 'avec', 'dans', 'sur', 'par', 'que', 'qui', 'est', 'son', 'ses', 'sont', 'aux', 'pas',
  'mais', 'plus', 'cette', 'ces', 'faut', 'dois', 'doit', 'the', 'and', 'lui', 'leur', 'elle', 'nous', 'vous', 'ils', 'etre', 'avoir',
  'fait', 'faire', 'tout', 'tous', 'aussi', 'comme'])

export function tokens(text: string): string[] {
  return fold(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOP.has(w))
}

export function levenshtein(a: string, b: string): number {
  if (!a) return b.length
  if (!b) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

/** Recherche tolérante : accents ignorés, petites fautes acceptées. */
export function fuzzyContains(text: string, query: string): boolean {
  const t = fold(text)
  const q = fold(query).trim()
  if (!q) return true
  if (t.includes(q)) return true
  const words = new Set(t.split(/[^\p{L}\p{N}]+/u).filter(Boolean))
  const qw = q.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  if (!qw.length) return false
  return qw.every((w) => {
    if (w.length < 4) return [...words].some((x) => x.startsWith(w))
    const tol = w.length <= 6 ? 1 : 2
    return [...words].some((x) => x.startsWith(w) || (Math.abs(x.length - w.length) <= tol && levenshtein(x, w) <= tol))
  })
}

export function jaccard(a: string[], b: string[]): number {
  const sa = new Set(a), sb = new Set(b)
  if (!sa.size && !sb.size) return 0
  let inter = 0
  sa.forEach((x) => { if (sb.has(x)) inter++ })
  return inter / new Set([...sa, ...sb]).size
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Mot entier (pluriel en « s » toléré), sur texte normalisé. */
export function containsWord(folded: string, word: string): boolean {
  return new RegExp(`(?<![a-z0-9])${escapeRegExp(word)}s?(?![a-z0-9])`).test(folded)
}

export function uid(): string {
  return crypto.randomUUID()
}
