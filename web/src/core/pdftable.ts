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
  lines.forEach((l) => l.sort((a, b) => a.x - b.x))
  // 2. Colonnes : on part de la ligne d'en-tête (celle qui contient « nom »), sinon de la ligne la plus fournie.
  const header = lines.find((l) => l.some((i) => /\bnom\b/i.test(i.str))) ?? [...lines].sort((a, b) => b.length - a.length)[0]
  const starts: number[] = []
  for (const it of mergeClose(header)) if (!starts.some((s) => Math.abs(s - it.x) < 6)) starts.push(it.x)
  starts.sort((a, b) => a - b)
  const colOf = (x: number) => { let c = 0; for (let k = 0; k < starts.length; k++) if (x >= starts[k] - 8) c = k; return c }
  return lines.map((l) => {
    const row: string[] = Array(starts.length).fill('')
    for (const it of mergeClose(l)) { const c = colOf(it.x); row[c] = row[c] ? `${row[c]} ${it.str.trim()}` : it.str.trim() }
    return row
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
