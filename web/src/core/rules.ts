import { addDays, addMonths, atTime, clockOf, makeDay, parseDay, daysBetween, type ISODay } from './dates'
import { fold, tokens, jaccard } from './text'
import { isOpenCase, type AnalysisItem, type AnalysisReminder, type CaseStatus } from './model'

// ---------------------------------------------------------------------------
// Rappels : calcul déterministe de l'instant de déclenchement.

export interface PlannerOptions { defaultHour: number; defaultMinute: number }

export function reminderTrigger(r: AnalysisReminder, opts: PlannerOptions, fallbackReference?: ISODay | null, eventTime?: string | null): Date | null {
  const clock = clockOf(r.time ?? null)
  if (r.type === 'ABSOLUTE' || r.type === 'FOLLOW_UP') {
    if (!r.date) return null
    return atTime(r.date, clock?.h ?? opts.defaultHour, clock?.m ?? opts.defaultMinute)
  }
  const ref = r.referenceDate ?? fallbackReference
  if (!ref) return null
  return relativeTrigger(ref, eventTime ?? null, r.offsetDays ?? null, r.offsetHours ?? null, r.time ?? null, opts)
}

export function relativeTrigger(ref: ISODay, refTime: string | null, offsetDays: number | null, offsetHours: number | null, time: string | null, opts: PlannerOptions): Date {
  if (offsetHours !== null && offsetHours !== undefined) {
    const ec = clockOf(refTime) ?? { h: opts.defaultHour, m: opts.defaultMinute }
    const ev = atTime(ref, ec.h, ec.m)
    return new Date(ev.getTime() + offsetHours * 3_600_000 + (offsetDays ?? 0) * 86_400_000)
  }
  const c = clockOf(time)
  return atTime(addDays(ref, offsetDays ?? 0), c?.h ?? opts.defaultHour, c?.m ?? opts.defaultMinute)
}

/** Décale un rappel relatif quand la date de référence change (séance déplacée). */
export function shiftTrigger(old: Date, oldRef: ISODay, newRef: ISODay): Date {
  const d = new Date(old)
  d.setDate(d.getDate() + daysBetween(oldRef, newRef))
  return d
}

export const REMINDER_PRESETS: { label: string; offsetDays: number | null; offsetHours: number | null }[] = [
  { label: 'J-30', offsetDays: -30, offsetHours: null }, { label: 'J-15', offsetDays: -15, offsetHours: null },
  { label: 'J-7', offsetDays: -7, offsetHours: null }, { label: 'J-3', offsetDays: -3, offsetHours: null },
  { label: 'J-2', offsetDays: -2, offsetHours: null }, { label: 'J-1', offsetDays: -1, offsetHours: null },
  { label: 'Jour même', offsetDays: 0, offsetHours: null }, { label: 'Une heure avant', offsetDays: null, offsetHours: -1 }
]

// ---------------------------------------------------------------------------
// Retard : CALCULÉ, il ne remplace jamais le statut métier.

export function isOverdue(due: Date | null | undefined, open: boolean, now = new Date()): boolean {
  return !!due && open && due.getTime() < now.getTime()
}

export function isDayOverdue(due: ISODay | null | undefined, open: boolean, today: ISODay): boolean {
  return !!due && open && due < today
}

export type Horizon = '24 heures' | '3 jours' | '7 jours' | '30 jours'
export function horizonOf(date: Date, now = new Date()): Horizon | null {
  const delta = date.getTime() - now.getTime()
  if (delta < 0) return null
  const h = 3_600_000
  if (delta <= 24 * h) return '24 heures'
  if (delta <= 72 * h) return '3 jours'
  if (delta <= 168 * h) return '7 jours'
  if (delta <= 720 * h) return '30 jours'
  return null
}

// ---------------------------------------------------------------------------
// Rapprochement avec les dossiers existants (proposition seulement, jamais de fusion automatique).

export interface CaseSnapshot { id: string; title: string; category: string; people: string[]; status: CaseStatus }
export interface CaseMatch { caseID: string; score: number; reasons: string[] }

const surname = (n: string) => fold(n.split(' ').pop() ?? n)

export function matchCases(item: Pick<AnalysisItem, 'people' | 'title' | 'subcategory' | 'category'>, cases: CaseSnapshot[], threshold = 0.45, limit = 3): CaseMatch[] {
  const iS = new Set(item.people.map(surname))
  const iT = tokens(item.title + ' ' + (item.subcategory ?? ''))
  const out: CaseMatch[] = []
  for (const c of cases) {
    if (!isOpenCase(c.status)) continue
    let score = 0
    const reasons: string[] = []
    const shared = [...new Set(c.people.map(surname))].filter((s) => iS.has(s))
    if (shared.length) { score += 0.45 * shared.length / Math.max(iS.size, 1); reasons.push(`Personne(s) en commun : ${shared.sort().join(', ')}`) }
    if (c.category === item.category) { score += 0.2; reasons.push('Même catégorie') }
    const sim = jaccard(iT, tokens(c.title))
    if (sim > 0) { score += 0.35 * sim; if (sim >= 0.3) reasons.push('Titre proche') }
    if (score >= threshold) out.push({ caseID: c.id, score, reasons })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit)
}

// ---------------------------------------------------------------------------
// Doublons de personnes (signalés, jamais fusionnés automatiquement).

export function similarPeople<T extends { id: string; firstName: string; lastName: string; employeeNumber?: string }>(people: T[]): [T, T][] {
  const pairs: [T, T][] = []
  for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
    const a = people[i], b = people[j]
    const la = fold(a.lastName).trim(), lb = fold(b.lastName).trim()
    if (!la || !lb) continue
    const close = la === lb || (la.length >= 4 && lb.length >= 4 && lev1(la, lb))
    // Homonymes distincts : prénoms d'initiales différentes, ou matricules différents → pas un doublon.
    const fa = fold(a.firstName).trim(), fb = fold(b.firstName).trim()
    const firstOk = !fa || !fb || fa[0] === fb[0]
    const ea = (a.employeeNumber ?? '').trim(), eb = (b.employeeNumber ?? '').trim()
    const empOk = !ea || !eb || ea === eb
    if (close && firstOk && empOk) pairs.push([a, b])
  }
  return pairs
}
function lev1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0, edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++edits > 1) return false
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else { i++; j++ }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

// ---------------------------------------------------------------------------
// Pseudonymisation (avant tout envoi externe éventuel — désactivé par défaut).

export function anonymize(text: string, knownNames: string[] = []): { text: string; mapping: Record<string, string> } {
  const mapping: Record<string, string> = {}
  const v2t = new Map<string, string>()
  let n = 0
  const tok = (v: string) => {
    let t = v2t.get(v)
    if (!t) { t = `[PERSONNE_${++n}]`; v2t.set(v, t); mapping[t] = v }
    return t
  }
  let out = text.replace(/\b([Cc]ommandant|[Cc]dt|CDT|[Cc]db|CDB|[Cc]aptain|[Cc]apitaine|[Cc]opilote|OPL|[Oo]pl|[Ii]nstructeur|[Ee]xaminateur|[Mm]onsieur|[Mm]adame|Mme|M\.)\s+([A-ZÀ-Ý][\p{L}'-]+(?:\s+[A-ZÀ-Ý][\p{L}'-]+)?)/gu,
    (_m, rank: string, name: string) => `${rank} ${tok(name)}`)
  for (const name of [...knownNames].sort((a, b) => b.length - a.length)) {
    if (name.length < 3) continue
    out = out.replace(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'giu'), () => tok(name))
  }
  let m = 0
  out = out.replace(/\b\d{4,}\b/g, (v) => {
    const k = parseInt(v, 10)
    if (k >= 1990 && k <= 2100) return v
    const t = `[MATRICULE_${++m}]`; mapping[t] = v; return t
  })
  return { text: out, mapping }
}

// ---------------------------------------------------------------------------
// Line Checks (codes du tableau de suivi ; règle OMD à VALIDER par l'utilisateur).

export type LineCheckStatus = 'OK' | 'PROG' | 'PP' | 'LC_PAS' | 'VERIF' | 'A_PROG'
export const LINE_CHECK_STATUS: Record<LineCheckStatus, { label: string; icon: string; tone: 'green' | 'blue' | 'orange' | 'red' | 'yellow' | 'grey' }> = {
  OK: { label: 'Effectué – OK', icon: '✓', tone: 'green' },
  PROG: { label: 'Programmé', icon: '◷', tone: 'blue' },
  PP: { label: 'À reprogrammer – PP', icon: '⇄', tone: 'orange' },
  LC_PAS: { label: 'LC non reçu', icon: '✉', tone: 'red' },
  VERIF: { label: 'À vérifier', icon: '?', tone: 'yellow' },
  A_PROG: { label: 'À programmer', icon: '○', tone: 'grey' }
}

export interface LineCheckRule { validityMonths: number; renewalWindowMonths: number; source: string; validatedByUser: boolean }
export const DEFAULT_LC_RULE: LineCheckRule = { validityMonths: 12, renewalWindowMonths: 3, source: 'OMD Partie D, Éd. 04 Rév. 00, §3.4.5', validatedByUser: false }

const endOfMonth = (d: ISODay) => { const p = parseDay(d)!; return addDays(addMonths(makeDay(p.y, p.m, 1)!, 1), -1) }

export function lcExpiry(rule: LineCheckRule, check: ISODay, previousExpiry?: ISODay | null): ISODay {
  if (previousExpiry) {
    const p = parseDay(previousExpiry)!
    const windowStart = addMonths(makeDay(p.y, p.m, 1)!, -(rule.renewalWindowMonths - 1))
    if (check <= previousExpiry && check >= windowStart) return endOfMonth(addMonths(addDays(previousExpiry, 1), rule.validityMonths - 1))
  }
  return endOfMonth(addMonths(addDays(endOfMonth(check), 1), rule.validityMonths - 1))
}

export interface LineCheckImportRow {
  number: number; employeeNumber: string | null; name: string; base: string | null; population: 'CDB' | 'FO'
  lastCheck: ISODay | null; lastCheckUncertain: boolean; plannedDate: ISODay | null; plannedUncertain: boolean
  status: LineCheckStatus; observation: string; warnings: string[]
}

export function parseLcDate(raw: string, today: ISODay): { date: ISODay | null; uncertain: boolean; note: string | null } {
  let s = raw.trim()
  const uncertain = s.includes('?')
  s = s.replace(/\?/g, '').trim()
  if (!s || ['—', '-', '·'].includes(s)) return { date: null, uncertain: false, note: null }
  let note: string | null = null
  const dash = s.search(/[–-]/)
  if (dash > 0 && dash <= 2) { note = `Plage de dates « ${s} » : dernier jour retenu.`; s = s.slice(dash + 1) }
  const parts = s.split(/[./]/)
  const d = parseInt(parts[0], 10), m = parseInt(parts[1], 10)
  if (parts.length < 2 || isNaN(d) || isNaN(m)) return { date: null, uncertain, note: `Date illisible « ${raw} ».` }
  let y = parseDay(today)!.y
  if (parts.length >= 3 && parts[2]) { const yy = parseInt(parts[2], 10); y = yy < 100 ? 2000 + yy : yy }
  else note = (note ?? '') + `Année absente : ${y} supposée.`
  return { date: makeDay(y, m, d), uncertain: uncertain || parts.length < 3, note }
}

export function splitCSV(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = '', q = false
  for (const ch of line) {
    if (ch === '"') { q = !q; continue }
    if (ch === sep && !q) { out.push(cur); cur = ''; continue }
    cur += ch
  }
  out.push(cur)
  return out
}

export function lcStatusFrom(raw: string, observation: string, planned: ISODay | null): LineCheckStatus {
  const f = fold(raw + ' ' + observation)
  if (f.includes('lc pas') || f.includes('non recu') || f.includes('pas recu')) return 'LC_PAS'
  if (f.includes('verifier')) return 'VERIF'
  if (f.includes('reprogrammer') || /(?<![a-z])pp(?![a-z])/.test(f)) return 'PP'
  if (f.includes('a programmer')) return 'A_PROG'
  if (/(?<![a-z])ok(?![a-z])/.test(f) || f.includes('effectue')) return 'OK'
  if (f.includes('programme')) return 'PROG'
  return planned ? 'PROG' : 'A_PROG'
}

/** Repère les colonnes d'après l'en-tête (sinon ordre par défaut :
 *  N° ; Matricule ; Nom ; Base ; Dernier LC ; Date prévue ; Statut ; Observation ; Population). */
function lcColumns(header: string[]): Record<string, number> | null {
  const h = header.map((x) => fold(x))
  if (!h.some((x) => x.includes('nom'))) return null
  const find = (...keys: string[]) => h.findIndex((x) => keys.some((k) => x.includes(k)))
  return {
    number: h.findIndex((x) => /^(n°|n °|no\b|num|#)/.test(x)), emp: find('matric'),
    // « Nom », « Nom et prénom », « Nom Prénom » : colonne du nom ; « Prénom » seul : colonne complémentaire.
    name: (() => { const i = h.findIndex((x) => /\bnom\b/.test(x) && !x.startsWith('prenom')); return i >= 0 ? i : find('pilote', 'pnt', 'equipage') })(),
    first: h.findIndex((x) => x.startsWith('prenom')),
    base: find('base', 'escale'),
    last: find('dernier', 'precedent', 'effectue le'), planned: find('prevu', 'prevue', 'programm', 'date lc', 'date du lc', 'prochain'),
    status: find('statut', 'etat', 'resultat'), obs: find('observ', 'remarque', 'commentaire'), pop: find('pop', 'fonction', 'qualif', 'grade')
  }
}

export function parseLineCheckRows(rows: string[][], today: ISODay, defaultPop: 'CDB' | 'FO' = 'CDB'): LineCheckImportRow[] {
  const out: LineCheckImportRow[] = []
  const headerIdx = rows.findIndex((r) => r.some((c) => fold(c).includes('nom')))
  const map = headerIdx >= 0 ? lcColumns(rows[headerIdx]) : null
  const pos = map ?? { number: 0, emp: 1, name: 2, base: 3, last: 4, planned: 5, status: 6, obs: 7, pop: 8 }
  rows.forEach((cols, idx) => {
    if (idx <= headerIdx) return
    const col = (i: number) => (i >= 0 ? (cols[i] ?? '').trim() : '')
    const first = 'first' in pos ? col((pos as Record<string, number>).first) : ''
    const name = [col(pos.name), first].filter(Boolean).join(' ')
    if (!name || /^(nom|nom et prenom|nom prenom)$/.test(fold(name))) return
    const w: string[] = []
    const last = parseLcDate(col(pos.last), today), planned = parseLcDate(col(pos.planned), today)
    if (last.note) w.push(`Dernier LC : ${last.note}`)
    if (planned.note) w.push(`Date prévue : ${planned.note}`)
    if (last.uncertain) w.push('Dernier LC : lecture incertaine.')
    if (planned.uncertain) w.push('Date prévue : lecture incertaine.')
    const status = lcStatusFrom(col(pos.status), col(pos.obs), planned.date)
    if (status === 'OK' && planned.date && planned.date > today) w.push('« OK » indiqué pour une date future : à vérifier.')
    const pr = fold(col(pos.pop))
    const population = pr.startsWith('fo') || pr.includes('copilote') || pr.startsWith('opl') ? 'FO' : pr.startsWith('cdb') || pr.includes('commandant') ? 'CDB' : defaultPop
    const emp = col(pos.emp), base = col(pos.base)
    out.push({ number: parseInt(col(pos.number), 10) || out.length + 1, employeeNumber: emp && emp !== '·' ? emp : null, name,
      base: base && base !== '·' ? base : null, population, lastCheck: last.date, lastCheckUncertain: last.uncertain,
      plannedDate: planned.date, plannedUncertain: planned.uncertain, status, observation: col(pos.obs), warnings: w })
  })
  return out
}

export function parseLineCheckCSV(text: string, today: ISODay, defaultPop: 'CDB' | 'FO' = 'CDB'): LineCheckImportRow[] {
  return parseLineCheckRows(csvRows(text), today, defaultPop)
}

function csvRows(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n')
  const first = lines.find((l) => l.trim()) ?? ''
  const sep = first.split(';').length >= first.split(',').length ? ';' : ','
  return lines.map((l) => splitCSV(l, sep))
}

// ---------------------------------------------------------------------------
// Planning simulateur (créneaux, codes de séance, syllabus QT).

export type SimKind = 'FBS' | 'FFS' | 'SKT' | 'ZFTT' | 'LVO_RNAV' | 'CBTA' | 'UPRT' | 'RECURRENT' | 'OTHER'
export const SIM_KIND_LABEL: Record<SimKind, string> = { FBS: 'FBS', FFS: 'FFS', SKT: 'Skill Test', ZFTT: 'ZFTT', LVO_RNAV: 'LVO / RNAV', CBTA: 'CBTA', UPRT: 'UPRT', RECURRENT: 'Équipage (périodique)', OTHER: 'Autre' }

export interface SimCode { kind: SimKind; crewNumber: number | null; lesson: number | null; participants: string[]; raw: string }

export function parseSimCode(raw: string): SimCode | null {
  const t = raw.trim()
  if (!t || t.toLowerCase() === 'none') return null
  const f = fold(t)
  const num = (key: string) => { const m = new RegExp(`${key}\\s*(\\d+)`).exec(f); return m ? parseInt(m[1], 10) : null }
  const crew = num('peq')
  let kind: SimKind = 'OTHER', lesson: number | null = null
  if (f.includes('skt') || f.includes('skill test')) kind = 'SKT'
  else if (f.includes('zftt')) kind = 'ZFTT'
  else if (f.includes('lvo') || f.includes('rnav')) kind = 'LVO_RNAV'
  else if (f.includes('ffs')) { kind = 'FFS'; lesson = num('ffs') }
  else if (f.includes('fbs')) { kind = 'FBS'; lesson = num('fbs') }
  else if (f.includes('uprt')) kind = 'UPRT'
  else if (f.includes('cbta')) kind = 'CBTA'
  else if (f.includes('cdb') || f.includes('fo:') || f.includes('+')) kind = 'RECURRENT'
  const participants: string[] = []
  if (kind === 'RECURRENT' || kind === 'CBTA') {
    for (const part of t.replace(/cbta/gi, '').split('+')) {
      let p = part
      const c = p.indexOf(':')
      if (c >= 0) p = p.slice(c + 1)
      p = p.replace(/^\s*(cdb|cdt|fo|opl)\s*[:;.,-]?\s+/i, '').replace(/^\s*(cdb|cdt|fo|opl)\s*[:;.,-]\s*/i, '').trim()
      if (p) participants.push(p)
    }
  }
  return { kind, crewNumber: crew, lesson, participants, raw: t }
}

export interface SimSlot { id: number; start: string; end: string }
export const DEFAULT_SLOTS: SimSlot[] = [
  { id: 1, start: '06:00', end: '10:00' }, { id: 2, start: '10:15', end: '14:15' }, { id: 3, start: '14:30', end: '18:30' },
  { id: 4, start: '18:45', end: '22:45' }, { id: 5, start: '23:00', end: '03:00' }
]
/** Horaires utilisés avant la version 1.10 (pour la mise à jour des séances déjà enregistrées). */
export const OLD_SLOTS: SimSlot[] = [
  { id: 1, start: '05:20', end: '09:20' }, { id: 2, start: '09:30', end: '13:30' }, { id: 3, start: '13:40', end: '17:40' },
  { id: 4, start: '20:00', end: '00:00' }, { id: 5, start: '00:10', end: '04:10' }
]

export interface QTStep { id: string; title: string; kind: SimKind; lesson: number | null }
export const QT_SOURCE = 'OMD Partie D, Éd. 04 Rév. 00, chapitre 17'
export const QT_STEPS: QTStep[] = [
  ...[1, 2, 3, 4, 5].map((n) => ({ id: `FBS${n}`, title: `FBS ${n}`, kind: 'FBS' as SimKind, lesson: n })),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ id: `FFS${n}`, title: `FFS ${n}`, kind: 'FFS' as SimKind, lesson: n })),
  { id: 'SKT', title: 'Skill Test simulateur', kind: 'SKT', lesson: null },
  { id: 'ZFTT', title: 'ZFTT', kind: 'ZFTT', lesson: null },
  { id: 'LVO', title: 'LVO / RNAV', kind: 'LVO_RNAV', lesson: null }
]
export const qtStepFor = (c: SimCode) => QT_STEPS.find((s) => s.kind === c.kind && (s.lesson === null || s.lesson === c.lesson)) ?? null

export function qtProgress(sessions: { day: ISODay; code: SimCode }[], crew: number, today: ISODay) {
  const planned: Record<string, ISODay> = {}
  for (const s of sessions) {
    if (s.code.crewNumber !== crew) continue
    const st = qtStepFor(s.code)
    if (st) planned[st.id] = planned[st.id] && planned[st.id] > s.day ? planned[st.id] : s.day
  }
  const completedCount = QT_STEPS.filter((s) => planned[s.id] && planned[s.id] < today).length
  const next = QT_STEPS.find((s) => !planned[s.id] || planned[s.id] >= today) ?? null
  return { planned, completedCount, next }
}

export interface SimImportEntry { day: ISODay; slot: number; instructor: string | null; code: SimCode }

/** Planning à deux lignes par jour : (jour ; date ; instructeur S1 ; S2…) puis ( ; ; séance S1 ; séance S2…).
 *  Tolérant : la date peut être dans l'une des 4 premières colonnes ; les créneaux sont les colonnes suivantes. */
export function parseSimPlanningRows(rows: string[][], today: ISODay): SimImportEntry[] {
  const out: SimImportEntry[] = []
  let i = 0
  while (i < rows.length) {
    const cols = rows[i]
    let dateCol = -1, day: ISODay | null = null
    for (let c = 0; c < Math.min(4, cols.length); c++) { const d = parsePlanningDay(cols[c] ?? '', today); if (d) { dateCol = c; day = d; break } }
    if (day) {
      const sess = rows[i + 1] ?? []
      const nextHasDate = sess.slice(0, 4).some((c) => !!parsePlanningDay(c ?? '', today))
      if (nextHasDate) { i++; continue }
      for (let s = dateCol + 1; s < Math.max(cols.length, sess.length); s++) {
        const code = parseSimCode(sess[s] ?? '')
        if (code) out.push({ day, slot: s - dateCol, instructor: (cols[s] ?? '').trim() || null, code })
      }
      i += 2
    } else i++
  }
  return out
}

export function parseSimPlanningCSV(text: string, today: ISODay): SimImportEntry[] { return parseSimPlanningRows(csvRows(text), today) }

function parsePlanningDay(raw: string, today: ISODay): ISODay | null {
  const s = raw.trim().replace(/^[a-zéû]+\.?\s+/i, '')
  if (!/^\d/.test(s)) return null
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) { const p = s.slice(0, 10).split('-').map(Number); return makeDay(p[0], p[1], p[2]) }
  const parts = s.split(/[/.]/)
  if (parts.length < 2) return null
  const d = parseInt(parts[0], 10), m = parseInt(parts[1], 10)
  if (isNaN(d) || isNaN(m)) return null
  let y = parseDay(today)!.y
  if (parts[2]) { const yy = parseInt(parts[2], 10); y = yy < 100 ? 2000 + yy : yy }
  return makeDay(y, m, d)
}

// ---------------------------------------------------------------------------
// Effectif des pilotes (liste du personnel) — colonnes reconnues par leur titre.

export interface RosterRow { lastName: string; firstName: string; employeeNumber: string; rank: string; role: string; base: string; aircraftType: string; warnings: string[] }

/** « BENALI Karim » → nom BENALI, prénom Karim (le nom est en majuscules). */
export function splitFullName(full: string): { lastName: string; firstName: string } {
  const parts = full.trim().split(/\s+/)
  const upper = parts.filter((p) => p.length > 1 && p === p.toUpperCase() && /\p{L}/u.test(p))
  if (upper.length && upper.length < parts.length) return { lastName: upper.join(' '), firstName: parts.filter((p) => !upper.includes(p)).join(' ') }
  if (parts.length === 1) return { lastName: parts[0], firstName: '' }
  return { lastName: parts[0], firstName: parts.slice(1).join(' ') }
}

const RANKS: [RegExp, string][] = [[/\b(cdb|cdt|commandants?|captains?|cpt|capt|commandants? de bord)\b/, 'CDB'], [/\b(opl|fo|f\/o|copilotes?|first officers?|officiers? pilotes?|pilotes? de ligne)\b/, 'OPL']]

/** Fonction normalisée d'un pilote : « CDB », « OPL » (FO, copilote, pilote de ligne) ou '' si inconnue. */
export function normalizeRank(text: string | null | undefined): 'CDB' | 'OPL' | '' {
  const f = fold(text ?? '').replace(/[_\-.]/g, ' ')
  return (RANKS.find(([re]) => re.test(f))?.[1] as 'CDB' | 'OPL' | undefined) ?? ''
}

/** Devine la population d'une liste (CDB ou OPL) d'après le nom du fichier, de la feuille et le titre (premières lignes). */
export function guessPopulation(fileName: string, sheetName: string, rows: string[][]): 'CDB' | 'OPL' | '' {
  const head = rows.slice(0, 6).flat().filter((c) => c && !/^\d/.test(c) && c.length < 120).join(' ')
  for (const src of [head, sheetName, fileName]) { const r = normalizeRank(src); if (r) return r }
  return ''
}
const ROLES = /\b(tri|tre|sfi|sfe|instructeur|examinateur)\b/g

export function parseRosterRows(rows: string[][]): RosterRow[] {
  const headerIdx = rows.findIndex((r) => r.some((c) => fold(c).includes('nom')))
  const h = headerIdx >= 0 ? rows[headerIdx].map((x) => fold(x)) : []
  const find = (...keys: string[]) => h.findIndex((x) => keys.some((k) => x.includes(k)))
  const col = {
    first: h.findIndex((x) => x.trim().startsWith('prenom')),
    name: h.findIndex((x) => x.includes('nom') && !x.trim().startsWith('prenom')), emp: find('matric', 'n° emp', 'id'),
    rank: find('grade', 'fonction', 'qualif', 'poste', 'pop'), base: find('base', 'escale'), type: find('type', 'avion', 'flotte')
  }
  if (headerIdx < 0) Object.assign(col, { emp: 0, name: 1, first: 2, rank: 3, base: 4, type: -1 })
  const out: RosterRow[] = []
  rows.forEach((r, i) => {
    if (i <= headerIdx) return
    const c = (k: number) => (k >= 0 ? (r[k] ?? '').trim() : '')
    let lastName = c(col.name), firstName = c(col.first)
    if (!lastName || fold(lastName) === 'nom') return
    if (!firstName && /\s/.test(lastName)) ({ lastName, firstName } = splitFullName(lastName))
    const rk = fold(c(col.rank))
    const rank = RANKS.find(([re]) => re.test(rk))?.[1] ?? ''
    const role = [...new Set((rk.match(ROLES) ?? []).map((x) => x.toUpperCase()))].join(', ')
    const warnings: string[] = []
    if (!rank) warnings.push('Fonction (CDB / OPL) non reconnue.')
    out.push({ lastName, firstName, employeeNumber: c(col.emp), rank, role, base: c(col.base), aircraftType: c(col.type) || 'B737', warnings })
  })
  return out
}

// ---------------------------------------------------------------------------
// Planning simulateur : fenêtre d'affichage et import mensuel.

/** Fenêtre affichée : du 1er jour du mois (M − 2) au dernier jour du mois (M + 1). */
export function simWindow(t: ISODay): { from: ISODay; to: ISODay } {
  const first = t.slice(0, 8) + '01'
  const from = addMonths(first, -2)
  const to = addDays(addMonths(first, 2), -1)
  return { from, to }
}

export interface SimLike { id: string; date: ISODay; slot: number | null; code: string; status: string; source?: 'import' | 'manual'; history: { text: string }[]; deleted?: boolean }

/** Une séance issue d'un import précédent (champ source, ou historique « Importée… » des versions antérieures). */
export const isImportedSession = (s: SimLike) => s.source === 'import' || (s.source === undefined && /^import/i.test(s.history[0]?.text ?? ''))

/** Import mensuel : pour chaque jour présent dans le nouveau fichier, les séances importées précédemment et non modifiées
 *  (statut « Programmé », sans permutation en cours) sont remplacées. Les séances saisies à la main ou modifiées sont conservées.
 *  Les jours antérieurs à la fenêtre d'affichage sont ignorés. */
export function planSimImport(existing: SimLike[], entries: SimImportEntry[], t: ISODay, lockedIds: Set<string> = new Set()) {
  const { from } = simWindow(t)
  const fresh = entries.filter((e) => e.day >= from)
  const days = new Set(fresh.map((e) => e.day))
  const key = (d: string, slot: number | null, code: string) => `${d}|${slot ?? ''}|${fold(code)}`
  const live = existing.filter((s) => !s.deleted && days.has(s.date))
  const replaceable = (s: SimLike) => isImportedSession(s) && s.status === 'SCHEDULED' && !lockedIds.has(s.id)
  const wanted = new Set(fresh.map((e) => key(e.day, e.slot, e.code.raw)))
  const remove = live.filter((s) => replaceable(s) && !wanted.has(key(s.date, s.slot, s.code))).map((s) => s.id)
  const present = new Set(live.filter((s) => !remove.includes(s.id)).map((s) => key(s.date, s.slot, s.code)))
  const seen = new Set<string>()
  const add = fresh.filter((e) => { const k = key(e.day, e.slot, e.code.raw); if (present.has(k) || seen.has(k)) return false; seen.add(k); return true })
  return { add, remove, skippedOld: entries.length - fresh.length, days: days.size }
}

// ---------------------------------------------------------------------------
// Doublons dans les listes importées (effectif, classement, Line Checks).

/** Supprime les doublons d'un import d'effectif : même matricule, ou même nom + prénom (sans accents ni casse). */
export function dedupeRoster(rows: RosterRow[]): { rows: RosterRow[]; removed: number } {
  const seen = new Set<string>()
  const out: RosterRow[] = []
  for (const r of rows) {
    const keys = [r.employeeNumber.trim() ? `m:${fold(r.employeeNumber)}` : '', `n:${fold(r.lastName)}|${fold(r.firstName)}`].filter(Boolean)
    if (keys.some((k) => seen.has(k))) continue
    keys.forEach((k) => seen.add(k)); out.push(r)
  }
  return { rows: out, removed: rows.length - out.length }
}

/** Doublons d'un import Line Checks : même pilote (nom + population) — la dernière ligne du fichier l'emporte. */
export function dedupeLineChecks(rows: LineCheckImportRow[]): { rows: LineCheckImportRow[]; removed: number } {
  const map = new Map<string, LineCheckImportRow>()
  for (const r of rows) { const k = `${fold(r.employeeNumber || r.name)}|${r.population}`; map.delete(k); map.set(k, r) }
  const out = [...map.values()]
  return { rows: out, removed: rows.length - out.length }
}

// ---------------------------------------------------------------------------
// Légende des PEQ en tête du planning simulateur (« PEQ 34 : CDB X / OPL Y », ou noms dans les cellules voisines).

const isSessionCode = (rest: string) => /^\s*[:\-–]?\s*(fbs|ffs|fffs|skt|skill|zftt|lvo|rnav|uprt|cbta|lpc|opc)\b/i.test(rest)
const looksLikeDate = (c: string) => /\d{1,2}[\/.\-]\d{1,2}([\/.\-]\d{2,4})?/.test(c) || /^\d{5}$/.test(c.trim())

function splitNames(t: string): string[] {
  return t.split(/\s*(?:\/|\+|;|,|\n|\s-\s|\bet\b)\s*/i).map((x) => x.replace(/^[:\-–\s]+|[:\-–\s]+$/g, '').trim()).filter((x) => x.length > 1 && !/^peq\b/i.test(x))
}

/** Lit la composition des PEQ dans la légende du fichier (avant la première ligne de planning datée).
 *  Retourne { crew → noms } ; rien n'est inventé : sans nom lisible, le PEQ n'est pas retenu. */
export function parsePeqLegend(rows: string[][], today: ISODay): Map<number, string[]> {
  const out = new Map<number, string[]>()
  let end = rows.findIndex((r) => r.slice(0, 4).some((c) => !!parsePlanningDay(c ?? '', today)))
  if (end < 0) end = rows.length
  const head = rows.slice(0, end)
  head.forEach((row, ri) => row.forEach((cell, ci) => {
    const m = /^\s*p\.?\s*e\.?\s*q\.?\s*n?°?\s*(\d{1,3})\b([\s\S]*)$/i.exec(cell ?? '')
    if (!m || isSessionCode(m[2])) return
    const crew = +m[1]
    let names = splitNames(m[2])
    if (!names.length) { // noms dans les cellules à droite, jusqu'au PEQ suivant
      for (let k = ci + 1; k < row.length && names.length < 4; k++) {
        const v = (row[k] ?? '').trim()
        if (/^\s*p\.?\s*e\.?\s*q/i.test(v)) break
        if (v && !looksLikeDate(v)) names.push(...splitNames(v))
        else if (!v && names.length) break
      }
    }
    if (!names.length) { // ou en dessous, dans la même colonne
      for (let k = ri + 1; k < head.length && names.length < 4; k++) {
        const v = (head[k][ci] ?? '').trim()
        if (!v || /^\s*p\.?\s*e\.?\s*q/i.test(v) || looksLikeDate(v)) break
        names.push(...splitNames(v))
      }
    }
    if (names.length && !out.has(crew)) out.set(crew, [...new Set(names)])
  }))
  return out
}
