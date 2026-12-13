import { readPdfTable } from './pdftable'
// Lecture LOCALE des classeurs Excel (.xlsx) — sans bibliothèque ni envoi réseau.
// Un .xlsx est une archive ZIP de fichiers XML : on lit la table des matières de l'archive,
// on décompresse les feuilles (DecompressionStream « deflate-raw ») et on extrait les cellules.

export interface Sheet { name: string; rows: string[][] }

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8)
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0

interface Entry { name: string; method: number; compSize: number; offset: number }

function listZip(b: Uint8Array): Map<string, Entry> {
  let eocd = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error("Fichier Excel illisible (archive invalide).")
  const count = u16(b, eocd + 10)
  let p = u32(b, eocd + 16)
  const dec = new TextDecoder()
  const out = new Map<string, Entry>()
  for (let k = 0; k < count; k++) {
    if (u32(b, p) !== 0x02014b50) break
    const method = u16(b, p + 10), compSize = u32(b, p + 20), nameLen = u16(b, p + 28), extraLen = u16(b, p + 30), commentLen = u16(b, p + 32), offset = u32(b, p + 42)
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen))
    out.set(name, { name, method, compSize, offset })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

async function readEntry(b: Uint8Array, e: Entry): Promise<string> {
  const start = e.offset + 30 + u16(b, e.offset + 26) + u16(b, e.offset + 28)
  const data = b.slice(start, start + e.compSize)
  if (e.method === 0) return new TextDecoder().decode(data)
  if (e.method !== 8) throw new Error('Compression non prise en charge dans ce fichier Excel.')
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Response(stream).text()
}

const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&')
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescape(m[1])).join('')

function colIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? 'A'
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

/** Numéro de série Excel → « JJ/MM/AAAA ». */
export function excelSerialToDate(serial: number): string {
  const ms = Math.round((serial - 25569) * 86_400_000)
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`
}

function dateStyles(stylesXml: string | null): Set<number> {
  const out = new Set<number>()
  if (!stylesXml) return out
  const custom = new Map<number, string>()
  for (const m of stylesXml.matchAll(/<numFmt\s[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)) custom.set(+m[1], unescape(m[2]).toLowerCase())
  const xfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)?.[1] ?? ''
  let i = 0
  for (const m of xfs.matchAll(/<xf\s([^>]*?)\/?>/g)) {
    const id = Number(/numFmtId="(\d+)"/.exec(m[1])?.[1] ?? 0)
    const code = custom.get(id) ?? ''
    const isDate = (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (/[dy]/.test(code.replace(/"[^"]*"|\[[^\]]*\]/g, '')) && /m/.test(code))
    if (isDate) out.add(i)
    i++
  }
  return out
}

export async function readXlsx(buf: ArrayBuffer): Promise<Sheet[]> {
  const b = new Uint8Array(buf)
  const zip = listZip(b)
  const get = async (n: string) => { const e = zip.get(n); return e ? readEntry(b, e) : null }
  const shared = await get('xl/sharedStrings.xml')
  const strings = shared ? [...shared.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1])) : []
  const dates = dateStyles(await get('xl/styles.xml'))
  const wb = (await get('xl/workbook.xml')) ?? ''
  const rels = (await get('xl/_rels/workbook.xml.rels')) ?? ''
  const relTarget = new Map([...rels.matchAll(/<Relationship\s[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map((m) => [m[1], m[2].replace(/^\/?(xl\/)?/, 'xl/')]))
  const sheetsMeta = [...wb.matchAll(/<sheet\s[^>]*name="([^"]*)"[^>]*r:id="([^"]+)"/g)].map((m) => ({ name: unescape(m[1]), path: relTarget.get(m[2]) }))
  const paths = sheetsMeta.length ? sheetsMeta : [...zip.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort().map((p, i) => ({ name: `Feuille ${i + 1}`, path: p }))
  const out: Sheet[] = []
  for (const s of paths) {
    const xml = s.path ? await get(s.path) : null
    if (!xml) continue
    const rows: string[][] = []
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row: string[] = []
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1], body = c[2] ?? ''
        const ref = /r="([A-Z]+\d+)"/.exec(attrs)?.[1]
        const idx = ref ? colIndex(ref) : row.length
        const t = /t="(\w+)"/.exec(attrs)?.[1]
        const style = Number(/s="(\d+)"/.exec(attrs)?.[1] ?? -1)
        const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
        let val = ''
        if (t === 's') val = strings[Number(v)] ?? ''
        else if (t === 'inlineStr') val = texts(body)
        else if (t === 'b') val = v === '1' ? 'VRAI' : 'FAUX'
        else if (v !== undefined) {
          const num = Number(v)
          val = t !== 'str' && t !== 'e' && dates.has(style) && !isNaN(num) && num > 1000 ? excelSerialToDate(num) : unescape(v)
        }
        while (row.length < idx) row.push('')
        row[idx] = val.trim()
      }
      rows.push(row)
    }
    out.push({ name: s.name, rows })
  }
  return out
}

// --- Lecture générique d'un tableau (CSV ou Excel) ----------------------------------------

export function csvToRows(text: string): string[][] {
  const lines = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n')
  const first = lines.find((l) => l.trim()) ?? ''
  const sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  return lines.map((line) => {
    const out: string[] = []
    let cur = '', q = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++ } else q = !q; continue }
      if (ch === sep && !q) { out.push(cur.trim()); cur = ''; continue }
      cur += ch
    }
    out.push(cur.trim())
    return out
  })
}

export class UnsupportedFileError extends Error {}

/** Lecture par la bibliothèque SheetJS (chargée seulement à la demande) : Numbers, ancien Excel, OpenDocument. */
async function readWithSheetJS(buf: ArrayBuffer): Promise<Sheet[]> {
  const X = await import('xlsx')
  const wb = X.read(new Uint8Array(buf), { type: 'array', cellDates: true })
  const pad = (n: number) => String(n).padStart(2, '0')
  return wb.SheetNames.map((name) => {
    const raw = X.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: '' })
    const rows = raw.map((r) => r.map((v) => v instanceof Date ? `${pad(v.getDate())}/${pad(v.getMonth() + 1)}/${v.getFullYear()}` : String(v ?? '').trim()))
    return { name, rows }
  })
}

/** Lit un fichier tableau choisi par l'utilisateur. Rien ne quitte l'appareil. */
export async function readTableFile(file: File): Promise<Sheet[]> {
  const n = file.name.toLowerCase()
  if (n.endsWith('.xlsx') || n.endsWith('.xlsm')) {
    const buf = await file.arrayBuffer()
    try { return await readXlsx(buf) } catch { return readWithSheetJS(buf) }
  }
  if (n.endsWith('.csv') || n.endsWith('.txt') || n.endsWith('.tsv') || file.type.startsWith('text/')) return [{ name: file.name, rows: csvToRows(await file.text()) }]
  if (n.endsWith('.numbers') || n.endsWith('.xls') || n.endsWith('.ods')) {
    try { return await readWithSheetJS(await file.arrayBuffer()) } catch {
      throw new UnsupportedFileError("Ce fichier n'a pas pu être lu. Dans Numbers : ⋯ → Exporter → Excel, puis choisissez le fichier .xlsx obtenu.")
    }
  }
  if (n.endsWith('.pdf')) return readPdfTable(file)
  throw new UnsupportedFileError('Format non reconnu. Formats acceptés : Numbers, Excel, CSV ou PDF (tableau).')
}

export { readPdfTable }
