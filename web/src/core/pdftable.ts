import type { Sheet } from './xlsx'

// Lecture LOCALE d'un tableau dans un PDF (pdf.js, chargé à la demande, aucun envoi réseau).
// Les mots sont regroupés en lignes (même hauteur) puis en colonnes (positions de l'en-tête).

export interface TextItem { str: string; x: number; y: number; w: number }

export function itemsToRows(items: TextItem[], tolY = 3): string[][] {
  const clean = items.filter((i) => i.str.trim())
  if (!clean.length) return []
  // 1. Lignes : regroupement par ordonnée (du haut vers le bas).
  const sorted = [...clean].sort((a, b) => b.y - a.y || a.x - b.x)
  const lines: TextItem[][] = []
  for (const it of sorted) {
    const line = lines.find((l) => Math.abs(l[0].y - it.y) <= tolY)
    if (line) line.push(it); else lines.push([it])
  }
  const merged = lines.map((l) => mergeClose(l.sort((a, b) => a.x - b.x)))
  // 2. En-tête : la ligne qui contient « nom » (sinon la plus fournie), complétée par une éventuelle
  //    seconde ligne d'en-tête juste au-dessus ou en dessous (titres sur deux lignes, sans chiffres).
  let hi = merged.findIndex((l) => l.some((i) => /\bnom\b/i.test(i.str)))
  if (hi < 0) hi = merged.reduce((best, l, i) => (l.length > merged[best].length ? i : best), 0)
  const head: TextItem[] = merged[hi].map((i) => ({ ...i, str: i.str.trim() }))
  const used = new Set([hi])
  for (const j of [hi - 1, hi + 1]) {
    const l = merged[j]
    if (!l || Math.abs(l[0].y - merged[hi][0].y) > 12 || l.some((i) => /\d/.test(i.str)) || l.length > head.length) continue
    used.add(j)
    for (const it of l) {
      const h = head.find((h) => it.x < h.x + h.w && h.x < it.x + it.w)
      if (h) {
        h.str = j < hi ? `${it.str.trim()} ${h.str}` : `${h.str} ${it.str.trim()}`
        const r = Math.max(h.x + h.w, it.x + it.w); h.x = Math.min(h.x, it.x); h.w = r - h.x
      } else head.push({ ...it, str: it.str.trim() })
    }
  }
  head.sort((a, b) => a.x - b.x)
  // 3. Frontières de colonnes : dans l'intervalle entre deux titres, là où le texte des données est le plus
  //    rare (gère les titres centrés au-dessus de données alignées à gauche, et inversement).
  const data = merged.filter((_, i) => i > hi && !used.has(i)).flat()
  const cover = (x: number) => data.reduce((n, it) => n + (x >= it.x && x <= it.x + it.w ? 1 : 0), 0)
  const bounds: number[] = []
  for (let k = 0; k < head.length - 1; k++) {
    const lo = head[k].x + head[k].w, up = head[k + 1].x
    if (up - lo < 2) { bounds.push((lo + up) / 2); continue }
    const xs: number[] = []
    for (let x = lo; x <= up; x += 1) xs.push(x)
    const cs = xs.map(cover), min = Math.min(...cs)
    let bestA = 0, bestLen = -1
    for (let k2 = 0; k2 < xs.length; ) {
      if (cs[k2] !== min) { k2++; continue }
      let e = k2; while (e + 1 < xs.length && cs[e + 1] === min) e++
      if (e - k2 > bestLen) { bestLen = e - k2; bestA = k2 }
      k2 = e + 1
    }
    bounds.push((xs[bestA] + xs[bestA + bestLen]) / 2)
  }
  const colOf = (it: TextItem) => { const c = it.x + it.w / 2; let k = 0; while (k < bounds.length && c > bounds[k]) k++; return k }
  return merged.flatMap((l, i) => {
    if (i === hi) return [head.map((h) => h.str)]
    if (used.has(i)) return []
    const row: string[] = Array(head.length).fill('')
    for (const it of l) { const c = colOf(it); const t = it.str.trim(); row[c] = row[c] ? `${row[c]} ${t}` : t }
    return [row]
  })
}

/** Fusionne les morceaux de texte très proches (un même mot coupé en plusieurs objets). */
function mergeClose(line: TextItem[]): TextItem[] {
  const out: TextItem[] = []
  for (const it of line) {
    const last = out[out.length - 1]
    if (last && it.x - (last.x + last.w) < 2.5) { last.str += it.str; last.w = it.x + it.w - last.x }
    else out.push({ ...it })
  }
  return out
}

export async function readPdfTable(file: File): Promise<Sheet[]> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise
  const sheets: Sheet[] = []
  let header: string[] | null = null
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const tc = await page.getTextContent()
    const items: TextItem[] = []
    for (const raw of tc.items) {
      if (!('str' in raw)) continue
      items.push({ str: raw.str, x: raw.transform[4], y: raw.transform[5], w: raw.width })
    }
    let rows = itemsToRows(items)
    const hasHeader = rows.some((r) => r.some((c) => /\bnom\b/i.test(c)))
    if (!hasHeader && header) rows = [header, ...rows]
    if (hasHeader) header = rows.find((r) => r.some((c) => /\bnom\b/i.test(c))) ?? header
    sheets.push({ name: `Page ${p}`, rows })
  }
  if (!sheets.some((s) => s.rows.length > 1)) throw new Error("Aucun tableau lisible dans ce PDF (document scanné ?). Utilisez le fichier Excel ou Numbers d'origine.")
  return sheets
}

/** Positions de tout le texte d'un PDF (lecture locale), pour les documents mis en page (programme eCrew). */
export async function readPdfItems(file: File): Promise<{ items: { str: string; x: number; top: number; w: number; page: number }[]; text: string }> {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise
  const items: { str: string; x: number; top: number; w: number; page: number }[] = []
  let text = ''
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    for (const r of tc.items) {
      if (!('str' in r) || !r.str.trim()) continue
      items.push({ str: r.str, x: r.transform[4], top: vp.height - r.transform[5] - (r.height || 0), w: r.width, page: p })
      text += r.str + '\n'
    }
  }
  return { items, text }
}
