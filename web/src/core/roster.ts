// Programme personnel AIMS / eCrew : lecture du PDF officiel « Personal Crew Schedule Report » (eCrew),
// lecture des événements Google Agenda créés par l'app eCrew, table des codes et rapprochement.
// Code pur et déterministe : aucune donnée n'est devinée ; un code inconnu reste « À classer ».
// Toutes les heures sont en UTC (format « HH:MM ») ; l'affichage en heure d'Alger se fait dans l'interface.

import { addDays, makeDay, type ISODay } from './dates'

// ---------------------------------------------------------------------------
// Types

export type DutyKind = 'FLIGHT' | 'SIM_INSTR' | 'OFFICE' | 'GROUND_COURSE' | 'REST' | 'REST_POST' | 'NO_ACTIVITY' | 'UNKNOWN'

export const DUTY_KIND: Record<DutyKind, { label: string; color: string; icon: string }> = {
  FLIGHT: { label: 'Vol', color: '#3B9CFF', icon: 'plane' },
  SIM_INSTR: { label: 'Instruction simulateur', color: '#A970FF', icon: 'gauge' },
  OFFICE: { label: 'Bureau', color: '#FACC15', icon: 'doc' },
  GROUND_COURSE: { label: 'Stage / cours (stagiaire)', color: '#22D3EE', icon: 'layers' },
  REST: { label: 'Repos hebdomadaire', color: '#22C55E', icon: 'home' },
  REST_POST: { label: 'Repos post-courrier', color: '#2DD4BF', icon: 'home' },
  NO_ACTIVITY: { label: 'Sans activité programmée', color: '#94A3B8', icon: 'calendar' },
  UNKNOWN: { label: 'À classer', color: '#FF9A1F', icon: 'alert' }
}

/** Ligne de la table des codes (modifiable dans Paramètres). */
export interface RosterCode {
  code: string
  label: string
  kind: DutyKind
  /** Créneau simulateur de l'application (S1…S5), pour ING1/ING3/ING4. */
  slot?: number | null
  /** Heure de présentation (UTC) quand elle diffère du début : ex. présence 30 min avant au simulateur. */
  report?: string | null
}

export const DEFAULT_ROSTER_CODES: RosterCode[] = [
  { code: 'DEB', label: 'Bureau (base d’affectation)', kind: 'OFFICE' },
  { code: 'ING1', label: 'Instruction simulateur NG Kouba – S1', kind: 'SIM_INSTR', slot: 1, report: '04:30' },
  { code: 'ING3', label: 'Instruction simulateur NG Kouba – S3', kind: 'SIM_INSTR', slot: 3, report: '13:00' },
  { code: 'ING4', label: 'Instruction simulateur NG Kouba – S4', kind: 'SIM_INSTR', slot: 4, report: '17:15' },
  { code: 'SRT', label: 'Stage sûreté à Kouba (stagiaire)', kind: 'GROUND_COURSE' },
  { code: '/RH', label: 'Repos hebdomadaire', kind: 'REST' },
  { code: '//', label: 'Repos post-courrier', kind: 'REST_POST' },
  { code: '/', label: 'Sans activité programmée', kind: 'NO_ACTIVITY' }
]

export interface RosterLeg {
  flight: string
  dep: string | null
  depActual: boolean
  from: string
  to: string
  arr: string | null
  arrActual: boolean
  /** Nombre de jours après le jour de l'activité (0 = même jour UTC). */
  depDay: number
  arrDay: number
  /** « * » devant le terrain de départ : mise en place (passager), pas un vol aux commandes. */
  deadhead: boolean
  /** « (E) » : contrôle en ligne où l'utilisateur est l'instructeur. */
  check: boolean
  aircraft: string | null
  delay: string | null
}

/** Une activité du programme (un jour de départ, éventuellement sur deux jours). */
export interface RosterDuty {
  day: ISODay
  code: string
  kind: DutyKind
  label: string
  /** Heure de présentation UTC (vols : présentation ; simulateur : présence lue dans « Descriptions »). */
  report: string | null
  start: string | null
  end: string | null
  /** Jours entre le début et la fin (service qui passe minuit). */
  endDay: number
  allDay: boolean
  legs: RosterLeg[]
  flightTime: string | null
  dutyTime: string | null
  /** Contrôle en ligne (instructeur) indiqué sur la journée. */
  check: boolean
  /** Texte brut (pour « À classer »). */
  raw: string
}

export const codeKey = (c: string) => c.replace(/\u200b/g, '').replace(/\s+/g, '').toUpperCase()
export const findCode = (codes: RosterCode[], c: string) => codes.find((x) => codeKey(x.code) === codeKey(c)) ?? null

const TIME = /^A?\d{2}:\d{2}$/
const isTime = (s: string) => TIME.test(s)
const hm = (s: string) => s.replace(/^A/, '')
const minutes = (s: string) => { const [h, m] = hm(s).split(':').map(Number); return h * 60 + m }

/** Durée « HH:MM » entre deux horaires UTC, en tenant compte des jours. */
export function durationBetween(start: string, startDay: number, end: string, endDay: number): string {
  const d = (endDay - startDay) * 1440 + minutes(end) - minutes(start)
  if (d < 0) return '—'
  return `${String(Math.floor(d / 60)).padStart(2, '0')}:${String(d % 60).padStart(2, '0')}`
}

// ---------------------------------------------------------------------------
// PDF eCrew : grille (page 1) lue par position du texte

export interface PosItem { str: string; x: number; top: number; w: number; page: number }

export type PdfKind = 'ECREW' | 'MYCREW' | 'UNKNOWN'

/** Reconnaît le PDF officiel eCrew et le PDF MyCrew (qui affiche le bureau en « OFF » : refusé). */
export function detectRosterPdf(text: string): PdfKind {
  const t = text.replace(/\u200b/g, '')
  if (/Period:\s*\d{2}\/\d{2}\/\d{4}\s*START/i.test(t) || /Please Cross-check the flights with the Briefing page/i.test(t) || (/^\s*NAME\s*:/m.test(t) && /QUALIFICATIONS\s*:/.test(t))) return 'MYCREW'
  if (/Personal Crew Schedule Report/i.test(t) && /\(All times in UTC\)/i.test(t)) return 'ECREW'
  return 'UNKNOWN'
}

const clean = (s: string) => s.replace(/\u200b/g, '').trim()

interface ColToken { s: string; top: number }

/** Lit la grille de la page 1 : une colonne par jour, texte attribué à la colonne la plus proche. */
export function parseEcrewGrid(items: PosItem[], codes: RosterCode[] = DEFAULT_ROSTER_CODES): { period: { from: ISODay; to: ISODay } | null; days: { day: ISODay; duties: RosterDuty[]; tokens: string[] }[]; warnings: string[] } {
  const warnings: string[] = []
  const p1 = items.filter((i) => i.page === 1).map((i) => ({ ...i, str: clean(i.str) })).filter((i) => i.str)
  const period = readPeriod(p1.map((i) => i.str).join(' '))
  // En-tête : « 01/12 02/12 … » sur une même ligne.
  const heads = p1.filter((i) => /^\d{2}\/\d{2}$/.test(i.str))
  const byRow = new Map<number, typeof heads>()
  for (const h of heads) { const k = Math.round(h.top); byRow.set(k, [...(byRow.get(k) ?? []), h]) }
  const headerRow = [...byRow.values()].sort((a, b) => b.length - a.length)[0] ?? []
  if (!headerRow.length || !period) return { period, days: [], warnings: ['Grille introuvable dans ce PDF.'] }
  const cols = headerRow.map((h) => ({ c: h.x + h.w / 2, label: h.str })).sort((a, b) => a.c - b.c)
  const half = cols.length > 1 ? (cols[1].c - cols[0].c) / 2 : 13
  const headTop = headerRow[0].top
  const year = +period.from.slice(0, 4)
  // Lignes F (temps de vol) et D (temps de service) : libellés à gauche de la grille.
  const fLabel = p1.find((i) => i.str === 'F' && i.x < cols[0].c - half)
  const dLabel = p1.find((i) => i.str === 'D' && i.x < cols[0].c - half)
  const totals = p1.find((i) => i.str === 'Total' && i.top > headTop)
  const gridBottom = Math.min(fLabel?.top ?? Infinity, dLabel?.top ?? Infinity, totals?.top ?? Infinity) - 4
  const colOf = (i: PosItem) => { const c = i.x + i.w / 2; let best = -1, d = Infinity; cols.forEach((k, n) => { const e = Math.abs(k.c - c); if (e < d) { d = e; best = n } }); return d <= half + 1 ? best : -1 }
  const days = cols.map((k) => {
    const [dd, mm] = k.label.split('/').map(Number)
    const y = mm < +period.from.slice(5, 7) ? year + 1 : year
    return { day: makeDay(y, mm, dd)!, tokens: [] as ColToken[], f: null as string | null, d: null as string | null, ind: [] as string[] }
  })
  const dayNameRow = p1.filter((i) => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(i.str) && i.top > headTop).map((i) => i.top)
  const gridTop = (dayNameRow.length ? Math.min(...dayNameRow) : headTop) + 3
  for (const it of p1) {
    const n = colOf(it)
    if (n < 0) continue
    if (fLabel && Math.abs(it.top - fLabel.top) < 3) { days[n].f = it.str; continue }
    if (dLabel && Math.abs(it.top - dLabel.top) < 3) { days[n].d = it.str; continue }
    if (it.top <= gridTop || it.top >= gridBottom) continue
    days[n].tokens.push({ s: it.str, top: it.top })
  }
  // Ligne d'indicateurs (ex. « E ») juste au-dessus de F : lettre seule, isolée en bas de colonne.
  for (const d of days) {
    d.tokens.sort((a, b) => a.top - b.top)
    const last = d.tokens[d.tokens.length - 1]
    if (last && /^[A-Z]$/.test(last.s) && d.tokens.length > 1 && last.top - d.tokens[d.tokens.length - 2].top > 40) { d.ind.push(last.s); d.tokens.pop() }
  }
  const out: { day: ISODay; duties: RosterDuty[]; tokens: string[] }[] = []
  let pending: { duty: RosterDuty; leg: RosterLeg | null } | null = null
  for (const d of days) {
    const toks = d.tokens.map((t) => t.s)
    const res = parseColumn(d.day, toks, codes, pending, warnings)
    pending = res.pending
    // Les lignes F et D donnent les temps PAR JOUR : un service qui passe minuit additionne ses deux colonnes.
    const target = res.continued ?? res.duties.find((x) => x.kind === 'FLIGHT') ?? res.duties[0]
    if (target) {
      if (d.f) target.flightTime = addHM(target.flightTime, d.f)
      if (d.d) target.dutyTime = addHM(target.dutyTime, d.d)
      if (d.ind.includes('E')) target.check = true
    }
    out.push({ day: d.day, duties: res.duties, tokens: toks })
  }
  if (pending) warnings.push(`Service du ${pending.duty.day} non terminé dans le mois : fin dans le mois suivant.`)
  return { period, days: out, warnings }
}

function addHM(a: string | null, b: string): string {
  const t = (a ? minutes(a) : 0) + minutes(b)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

function readPeriod(text: string): { from: ISODay; to: ISODay } | null {
  const m = /(\d{2})\/(\d{2})\/(\d{4})\s*-\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(text)
  if (!m) return null
  const from = makeDay(+m[3], +m[2], +m[1]), to = makeDay(+m[6], +m[5], +m[4])
  return from && to ? { from, to } : null
}

const STATION = /^\*?[A-Z]{3}$/

/** Lit une colonne : activité au sol (code, début, fin), repos (code seul) ou service de vol (présentation, étapes, fin). */
function parseColumn(day: ISODay, toks: string[], codes: RosterCode[], pending: { duty: RosterDuty; leg: RosterLeg | null } | null, warnings: string[]):
  { duties: RosterDuty[]; pending: { duty: RosterDuty; leg: RosterLeg | null } | null; continued: RosterDuty | null } {
  const duties: RosterDuty[] = []
  let i = 0
  let continued: RosterDuty | null = null
  let cur: RosterDuty | null = null
  let curDay = 0 // décalage de jour pour le service en cours
  let open: RosterLeg | null = null
  if (toks[0] === '↓' && pending) {
    i = 1; cur = pending.duty; continued = cur; open = pending.leg
    curDay = dayDiff(cur.day, day)
  }
  const finishLeg = (leg: RosterLeg) => {
    // Arrivée avant le départ (même colonne) : lendemain.
    if (leg.arr && leg.dep && leg.arrDay === leg.depDay && minutes(leg.arr) < minutes(leg.dep)) leg.arrDay = leg.depDay + 1
  }
  while (i < toks.length) {
    const t = toks[i]
    if (open) {
      // Fin d'une étape commencée dans la colonne précédente : terrain d'arrivée, heure d'arrivée, (E), [type].
      if (STATION.test(t) && !open.to) { open.to = t.replace('*', ''); i++; continue }
      if (isTime(t) && open.arr == null) { open.arr = hm(t); open.arrActual = t.startsWith('A'); open.arrDay = curDay; finishLeg(open); i++; continue }
      if (t === '(E)') { open.check = true; i++; continue }
      if (/^\[.+\]$/.test(t)) { open.aircraft = t.slice(1, -1); i++; continue }
      if (t === 'Delay' && isTime(toks[i + 1] ?? '')) { open.delay = hm(toks[i + 1]); i += 2; continue }
      open = null
      continue
    }
    if (!cur) {
      // Début d'une activité.
      const known = findCode(codes, t)
      if (isTime(t)) {
        cur = { day, code: '', kind: 'FLIGHT', label: DUTY_KIND.FLIGHT.label, report: hm(t), start: hm(t), end: null, endDay: 0, allDay: false, legs: [], flightTime: null, dutyTime: null, check: false, raw: toks.join(' ') }
        curDay = 0; i++; continue
      }
      if (t === '↓') { warnings.push(`${day} : suite d'un service du mois précédent (début non visible dans ce PDF).`); i++; continue }
      const start = isTime(toks[i + 1] ?? '') ? hm(toks[i + 1]) : null
      const end = start && isTime(toks[i + 2] ?? '') ? hm(toks[i + 2]) : null
      const kind: DutyKind = known?.kind ?? 'UNKNOWN'
      const endDay = start && end && minutes(end) < minutes(start) ? 1 : 0
      duties.push({ day, code: codeKey(t), kind, label: known?.label ?? 'À classer', report: known?.report ?? start, start, end, endDay, allDay: !start,
        legs: [], flightTime: null, dutyTime: null, check: false, raw: toks.slice(i, i + (end ? 3 : start ? 2 : 1)).join(' ') })
      i += end ? 3 : start ? 2 : 1
      continue
    }
    // Dans un service de vol : étape = numéro, départ, terrain, terrain (ou →), arrivée…
    if (/^\d{3,5}[A-Z]?$/.test(t) && toks[i + 1] && (isTime(toks[i + 1]) || STATION.test(toks[i + 1]))) {
      const leg: RosterLeg = { flight: t, dep: null, depActual: false, from: '', to: '', arr: null, arrActual: false, depDay: curDay, arrDay: curDay, deadhead: false, check: false, aircraft: null, delay: null }
      i++
      if (isTime(toks[i] ?? '')) { leg.dep = hm(toks[i]); leg.depActual = toks[i].startsWith('A'); i++ }
      if (STATION.test(toks[i] ?? '')) { leg.deadhead = toks[i].startsWith('*'); leg.from = toks[i].replace('*', ''); i++ }
      cur.legs.push(leg)
      if (toks[i] === '→') { i++; open = leg; continue } // arrivée dans la colonne suivante
      if (STATION.test(toks[i] ?? '')) { leg.to = toks[i].replace('*', ''); i++ }
      if (isTime(toks[i] ?? '') && (STATION.test(toks[i + 1] ?? '') ? false : true)) { leg.arr = hm(toks[i]); leg.arrActual = toks[i].startsWith('A'); i++ }
      finishLeg(leg)
      open = leg
      continue
    }
    if (isTime(t)) {
      // Heure seule : fin de service.
      cur.end = hm(t); cur.endDay = curDay
      if (curDay === 0 && cur.start && minutes(cur.end) < minutes(cur.start)) cur.endDay = 1
      finalizeFlight(cur)
      if (cur !== continued) duties.push(cur)
      cur = null; i++; continue
    }
    if (t === '→') { i++; continue }
    if (/^[A-Z]{3}$/.test(t) && cur.legs.length === 0) { i++; continue } // terrain isolé (rare)
    warnings.push(`${day} : élément non reconnu « ${t} ».`)
    i++
  }
  if (cur) {
    // Service qui continue dans la colonne suivante.
    if (cur !== continued && !duties.includes(cur)) duties.push(cur)
    return { duties, pending: { duty: cur, leg: open && open.arr == null ? open : null }, continued }
  }
  return { duties, pending: null, continued }
}

function finalizeFlight(d: RosterDuty) {
  if (d.kind !== 'FLIGHT') return
  d.code = d.legs.map((l) => l.flight).join('-')
  d.check = d.check || d.legs.some((l) => l.check)
  const route = d.legs.length ? [d.legs[0].from, ...d.legs.map((l) => l.to)].filter(Boolean).join('-') : ''
  d.label = route || 'Vol'
}

function dayDiff(a: ISODay, b: ISODay): number {
  let n = 0, x = a
  while (x < b && n < 10) { x = addDays(x, 1); n++ }
  return n
}

// ---------------------------------------------------------------------------
// Autres sections du PDF (pages suivantes) : regroupement en lignes puis lecture.

export interface PdfLine { page: number; top: number; items: PosItem[]; text: string }

export function toLines(items: PosItem[], tol = 2.5): PdfLine[] {
  const sorted = items.filter((i) => clean(i.str)).sort((a, b) => a.page - b.page || a.top - b.top || a.x - b.x)
  const lines: PdfLine[] = []
  for (const it of sorted) {
    const l = lines.length ? lines[lines.length - 1] : null
    if (l && l.page === it.page && Math.abs(l.top - it.top) <= tol) l.items.push(it)
    else lines.push({ page: it.page, top: it.top, items: [it], text: '' })
  }
  for (const l of lines) { l.items.sort((a, b) => a.x - b.x); l.text = l.items.map((i) => clean(i.str)).join(' ') }
  return lines
}

const SECTIONS = ['Total Hours and Statistics', 'Other Crew', 'Expiry Dates', 'Training Details', 'Hotel Information', 'Pax Transfer Information', 'Descriptions']
function section(lines: PdfLine[], name: string): PdfLine[] {
  const start = lines.findIndex((l) => l.text.startsWith(name) && l.items[0].x < 120)
  if (start < 0) return []
  const out: PdfLine[] = []
  for (let k = start + 1; k < lines.length; k++) {
    const t = lines[k].text
    if (SECTIONS.some((s) => s !== name && t.startsWith(s) && lines[k].items[0].x < 120)) break
    if (/^Generated on/.test(t) || /Personal Crew Schedule Report/.test(t) || /All times in UTC/.test(t)) continue
    out.push(lines[k])
  }
  return out
}

export interface ExpiryItem { code: string; description: string; date: ISODay }
export function parseExpiries(lines: PdfLine[]): ExpiryItem[] {
  const out: ExpiryItem[] = []
  for (const l of section(lines, 'Expiry Dates')) {
    const m = /^(\S+)\s+(.+?)\s+(\d{2})\/(\d{2})\/(\d{4})$/.exec(l.text)
    if (!m || m[1] === 'Code') continue
    const d = makeDay(+m[5], +m[4], +m[3])
    if (d) out.push({ code: m[1], description: m[2], date: d })
  }
  return out
}

export interface TrainingItem { day: ISODay; start: string | null; end: string | null; duty: string; crew: { id: string; name: string; role: string }[] }
/** « Training Details » : colonnes Date / Time / Duty / Crew (positions de l'en-tête), une entrée par ligne datée ;
 *  les lignes voisines non datées (suite du libellé, autres membres) sont rattachées à l'entrée la plus proche. */
export function parseTrainingDetails(lines: PdfLine[]): TrainingItem[] {
  const sec = section(lines, 'Training Details')
  const head = sec.find((l) => /^Date\b/.test(l.text) && /\bCrew\b/.test(l.text))
  const hx = (w: string) => head?.items.find((i) => clean(i.str).startsWith(w))?.x
  const xTime = hx('Time') ?? 110, xDuty = hx('Duty') ?? 210, xCrew = hx('Crew') ?? 340
  const items = sec.filter((l) => l !== head).flatMap((l) => l.items)
  const dates = items.filter((i) => i.x < xTime - 5 && /^\d{2}\/\d{2}\/\d{4}$/.test(clean(i.str))).sort((a, b) => a.page - b.page || a.top - b.top)
  const groups = dates.map((d) => ({ d, items: [] as PosItem[] }))
  for (const it of items) {
    if (dates.includes(it)) continue
    let best = -1, dist = Infinity
    groups.forEach((g, k) => { if (g.d.page !== it.page) return; const e = Math.abs(g.d.top - it.top); if (e < dist) { dist = e; best = k } })
    if (best >= 0 && dist < 14) groups[best].items.push(it)
  }
  return groups.map(({ d, items: its }) => {
    const [dd, mm, yy] = clean(d.str).split('/').map(Number)
    const col = (lo: number, hi: number) => its.filter((i) => i.x >= lo - 5 && i.x < hi - 5).sort((a, b) => a.top - b.top || a.x - b.x).map((i) => clean(i.str))
    const tm = /(\d{4})\s*-\s*(\d{4})/.exec(col(xTime, xDuty).join(' '))
    const crew: TrainingItem['crew'] = []
    for (const c of col(xCrew, Infinity)) { const x = /^(\d{3,6})\s*--\s*(.+?)\s*--\s*(\w+)$/.exec(c); if (x) crew.push({ id: x[1], name: x[2].replace(/\s+/g, ' '), role: x[3] }) }
    return { day: makeDay(yy, mm, dd)!, start: tm ? `${tm[1].slice(0, 2)}:${tm[1].slice(2)}` : null, end: tm ? `${tm[2].slice(0, 2)}:${tm[2].slice(2)}` : null,
      duty: col(xDuty, xCrew).join(' ').replace(/\s+/g, ' ').trim(), crew }
  })
}

export interface DescriptionItem { code: string; text: string; report: string | null }
/** « Descriptions » : libellé de chaque code, et heure de présence (« PRESENCE 04:30 UTC »). */
export function parseDescriptions(lines: PdfLine[]): { codes: DescriptionItem[]; indicators: { code: string; text: string }[] } {
  const codes: DescriptionItem[] = [], indicators: { code: string; text: string }[] = []
  for (const l of section(lines, 'Descriptions')) {
    // Deux colonnes possibles sur une même ligne : codes à gauche, indicateurs à droite.
    const parts: string[] = []
    let buf: PosItem[] = []
    for (const it of l.items) { if (buf.length && it.x - (buf[buf.length - 1].x + buf[buf.length - 1].w) > 60) { parts.push(buf.map((b) => clean(b.str)).join(' ')); buf = [] } buf.push(it) }
    if (buf.length) parts.push(buf.map((b) => clean(b.str)).join(' '))
    for (const p of parts) {
      const m = /^(\S+)\s+-\s+(.+)$/.exec(p)
      if (!m || /^Duty Codes|^Indicators/.test(p)) continue
      if (/^[A-Z]$/.test(m[1]) && /\(Instructor\)|CONTROLE/i.test(m[2])) indicators.push({ code: m[1], text: m[2] })
      else { const r = /PRESENCE\s+(\d{2}:\d{2})\s*UTC/i.exec(m[2]); codes.push({ code: m[1], text: m[2], report: r ? r[1] : null }) }
    }
  }
  return { codes, indicators }
}

export interface HoursSummary { [label: string]: string }
const HOUR_LABELS: [string, string][] = [['Block', 'Heures bloc'], ['Duty', 'Heures de service'], ['Night', 'Heures de nuit'], ['Dead', 'Heures de mise en place'], ['Time', 'Temps hors base'], ['Out', 'Heures hors base'], ['International', 'Escales internationales'], ['Off', 'Jours de repos'], ['Flight', 'Jours de vol'], ['Training', 'Jours d’instruction'], ['Landings', 'Atterrissages']]
export function parseTotals(lines: PdfLine[]): HoursSummary {
  const sec = section(lines, 'Total Hours and Statistics')
  const first = (i: PosItem) => clean(i.str).split(/\s+/)[0]
  const labelItems = sec.flatMap((l) => l.items).filter((i) => HOUR_LABELS.some(([k]) => first(i) === k))
  const valueLine = sec.find((l) => l.items.every((i) => /^\d+(:\d{2})?$/.test(clean(i.str))) && l.items.length >= 2)
  const out: HoursSummary = {}
  if (!valueLine) return out
  const labels = HOUR_LABELS.map(([k, fr]) => ({ fr, x: labelItems.filter((i) => first(i) === k).sort((a, b) => b.top - a.top)[0]?.x })).filter((l): l is { fr: string; x: number } => l.x !== undefined)
  for (const v of valueLine.items) {
    const near = labels.reduce((b, l) => (Math.abs(l.x - v.x) < Math.abs(b.x - v.x) ? l : b), labels[0])
    if (near && Math.abs(near.x - v.x) < 40) out[near.fr] = clean(v.str)
  }
  return out
}

export interface EcrewReport {
  period: { from: ISODay; to: ISODay } | null
  owner: string | null
  duties: RosterDuty[]
  days: { day: ISODay; duties: RosterDuty[]; tokens: string[] }[]
  expiries: ExpiryItem[]
  training: TrainingItem[]
  descriptions: DescriptionItem[]
  totals: HoursSummary
  warnings: string[]
}

/** Lecture complète du PDF eCrew à partir des positions de texte. « Other Crew » et « Hotel Information » ne sont pas lus. */
export function parseEcrewReport(items: PosItem[], codes: RosterCode[] = DEFAULT_ROSTER_CODES): EcrewReport {
  const lines = toLines(items)
  const desc = parseDescriptions(lines)
  // Les heures de présence lues dans « Descriptions » complètent la table des codes.
  const codes2 = codes.map((c) => { const d = desc.codes.find((x) => codeKey(x.code) === codeKey(c.code)); return d?.report ? { ...c, report: d.report } : c })
  for (const d of desc.codes) if (!findCode(codes2, d.code)) codes2.push({ code: d.code, label: d.text, kind: 'UNKNOWN', report: d.report })
  const grid = parseEcrewGrid(items, codes2)
  const ownerLine = lines.find((l) => l.page === 1 && /^\d{4,6}\s+[A-Z]/.test(l.text) && l.top < 100)
  return {
    period: grid.period, owner: ownerLine?.text ?? null, days: grid.days, duties: grid.days.flatMap((d) => d.duties),
    expiries: parseExpiries(lines), training: parseTrainingDetails(lines), descriptions: desc.codes, totals: parseTotals(lines), warnings: grid.warnings
  }
}

// ---------------------------------------------------------------------------
// Google Agenda : événements créés par l'app eCrew

export const ECREW_SIGNATURE = /Created by the AIMS eCrew app/i

export interface GcalEvent {
  id: string
  summary?: string
  location?: string
  description?: string
  start: { date?: string; dateTime?: string }
  end: { date?: string; dateTime?: string }
}

export interface GcalRead { duty: RosterDuty | null; ignored: 'PERSONAL' | null; suspicious: boolean; id: string }

const pad = (s: string) => `${s.slice(0, 2)}:${s.slice(2)}`

/** Lit un événement de l'agenda. Sans la signature eCrew : événement personnel ignoré
 *  (signalé s'il ressemble pourtant à une activité du programme). */
export function readGcalEvent(ev: GcalEvent, codes: RosterCode[] = DEFAULT_ROSTER_CODES): GcalRead {
  const title = (ev.summary ?? '').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim()
  const desc = (ev.description ?? '').replace(/\r/g, '')
  const first = title.split(' ')[0] ?? ''
  if (!ECREW_SIGNATURE.test(desc)) {
    const looks = !!findCode(codes, first) || /^\d{3,5}\b/.test(title) || /\(\d{4}Z-\d{4}Z\)/.test(ev.location ?? '')
    return { duty: null, ignored: 'PERSONAL', suspicious: looks, id: ev.id }
  }
  const allDay = !!ev.start.date && !ev.start.dateTime
  const day: ISODay = (ev.start.date ?? ev.start.dateTime ?? '').slice(0, 10)
  const known = findCode(codes, first)
  const loc = /\((\d{4})Z\s*-\s*(\d{4})Z\)\s*(.*)$/.exec((ev.location ?? '').replace(/\s+/g, ' ').trim())
  let start = loc ? pad(loc[1]) : null, end = loc ? pad(loc[2]) : null
  if (!loc && ev.start.dateTime && !allDay) {
    const s = new Date(ev.start.dateTime), e = new Date(ev.end.dateTime ?? ev.start.dateTime)
    start = `${String(s.getUTCHours()).padStart(2, '0')}:${String(s.getUTCMinutes()).padStart(2, '0')}`
    end = `${String(e.getUTCHours()).padStart(2, '0')}:${String(e.getUTCMinutes()).padStart(2, '0')}`
  }
  const rep = /Reporting time\s*:\s*(\d{2}):?(\d{2})/i.exec(desc)
  const dayUtc = ev.start.dateTime && !allDay ? new Date(ev.start.dateTime).toISOString().slice(0, 10) : day
  const route = /([A-Z]{3})\s*-\s*([A-Z]{3})/.exec(title)
  const duty: RosterDuty = {
    day: dayUtc, code: known ? codeKey(known.code) : codeKey(first), kind: known?.kind ?? 'UNKNOWN', label: known?.label ?? 'À classer',
    report: known?.report ?? (rep ? `${rep[1]}:${rep[2]}` : start), start, end, endDay: start && end && minutes(end) < minutes(start) ? 1 : 0, allDay,
    legs: [], flightTime: null, dutyTime: null, check: false, raw: [title, ev.location ?? ''].filter(Boolean).join(' · ')
  }
  if (route && known && known.kind !== 'FLIGHT') duty.raw = `${title} · ${ev.location ?? ''}`.trim()
  return { duty, ignored: null, suspicious: false, id: ev.id }
}

// ---------------------------------------------------------------------------
// Rapprochement : aperçu des ajouts, changements et suppressions (jamais appliqués sans validation)

export type RosterSource = 'PDF' | 'GCAL'
export interface StoredDuty extends RosterDuty { id: string; sources: RosterSource[]; notes?: string; docs?: string[] }

export interface RosterChange {
  kind: 'ADD' | 'CHANGE' | 'REMOVE' | 'SAME'
  incoming: RosterDuty | null
  existing: StoredDuty | null
  /** Champs différents (pour CHANGE). */
  diff: string[]
}

/** Signature d'horaires d'une activité (pour comparer sans se fier aux identifiants). */
export const dutySig = (d: RosterDuty) => [d.start ?? '', d.end ?? '', d.endDay, d.legs.map((l) => `${l.flight}:${l.from}-${l.to}`).join(',')].join('|')

function diffOf(a: RosterDuty, b: RosterDuty): string[] {
  const out: string[] = []
  if ((a.start ?? '') !== (b.start ?? '') || (a.end ?? '') !== (b.end ?? '')) out.push('horaires')
  if (a.report !== b.report) out.push('présentation')
  if (a.legs.map((l) => l.flight).join() !== b.legs.map((l) => l.flight).join() || a.legs.map((l) => `${l.from}-${l.to}`).join() !== b.legs.map((l) => `${l.from}-${l.to}`).join()) out.push('étapes')
  if (a.kind !== b.kind) out.push('type')
  return out
}

/**
 * Compare un import au programme enregistré.
 * - Rapprochement par jour + code (+ horaires si plusieurs activités identiques le même jour) ; jamais par identifiant.
 * - Une activité enregistrée absente de l'import n'est proposée à la suppression QUE dans la période couverte
 *   par l'import ; pour l'agenda (qui n'exporte jamais le passé), seulement à partir d'aujourd'hui.
 * - Le PDF et l'agenda se complètent : une activité vue par les deux sources n'est pas dupliquée.
 */
export function planRosterImport(existing: StoredDuty[], incoming: RosterDuty[], source: RosterSource, coverage: { from: ISODay; to: ISODay }, today: ISODay): RosterChange[] {
  const out: RosterChange[] = []
  const used = new Set<string>()
  for (const inc of incoming) {
    const same = existing.filter((e) => !used.has(e.id) && e.day === inc.day && codeKey(e.code) === codeKey(inc.code))
    const exact = same.find((e) => dutySig(e) === dutySig(inc))
    const match = exact ?? (same.length === 1 ? same[0] : same.find((e) => (e.start ?? '') === (inc.start ?? '')) ?? null)
    // Vol vu par l'agenda sans code lisible : rapprocher par jour + horaires.
    const byTime = !match ? existing.find((e) => !used.has(e.id) && e.day === inc.day && e.start && e.start === inc.start && e.end === inc.end) ?? null : null
    const m = match ?? byTime
    if (m) {
      used.add(m.id)
      const diff = diffOf(m, inc)
      out.push({ kind: diff.length ? 'CHANGE' : 'SAME', incoming: inc, existing: m, diff })
    } else out.push({ kind: 'ADD', incoming: inc, existing: null, diff: [] })
  }
  const from = source === 'GCAL' && today > coverage.from ? today : coverage.from
  for (const e of existing) {
    if (used.has(e.id) || e.day < from || e.day > coverage.to) continue
    if (source === 'GCAL' && e.day < today) continue
    out.push({ kind: 'REMOVE', incoming: null, existing: e, diff: [] })
  }
  return out.sort((a, b) => ((a.incoming ?? a.existing)!.day.localeCompare((b.incoming ?? b.existing)!.day)))
}

/** Période couverte par un import agenda : du premier au dernier jour reçus (jamais le passé). */
export function gcalCoverage(duties: RosterDuty[], today: ISODay): { from: ISODay; to: ISODay } | null {
  const days = duties.map((d) => d.day).sort()
  if (!days.length) return null
  return { from: days[0] < today ? today : days[0], to: days[days.length - 1] }
}
