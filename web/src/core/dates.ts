import { fold } from './text'

// Dates civiles « yyyy-MM-dd », sans fuseau, et interprétation déterministe des
// expressions de date en français (le modèle ne fait jamais foi seul).

export type ISODay = string // "2026-12-22"

export const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
export const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
export const MONTHS_DISPLAY = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

export function makeDay(y: number, m: number, d: number): ISODay | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function parseDay(iso: string): { y: number; m: number; d: number } | null {
  const r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!r) return null
  const day = makeDay(+r[1], +r[2], +r[3])
  return day ? { y: +r[1], m: +r[2], d: +r[3] } : null
}

export function isValidDay(iso: string): boolean { return parseDay(iso) !== null }

function toUTC(iso: ISODay): Date {
  const p = parseDay(iso)!
  return new Date(Date.UTC(p.y, p.m - 1, p.d, 12))
}

function fromUTC(d: Date): ISODay {
  return makeDay(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())!
}

export function addDays(iso: ISODay, n: number): ISODay {
  const d = toUTC(iso)
  d.setUTCDate(d.getUTCDate() + n)
  return fromUTC(d)
}

export function addMonths(iso: ISODay, n: number): ISODay {
  const p = parseDay(iso)!
  const target = new Date(Date.UTC(p.y, p.m - 1 + n, 1, 12))
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  return makeDay(target.getUTCFullYear(), target.getUTCMonth() + 1, Math.min(p.d, last))!
}

export function daysBetween(a: ISODay, b: ISODay): number {
  return Math.round((toUTC(b).getTime() - toUTC(a).getTime()) / 86_400_000)
}

/** 1 = dimanche … 7 = samedi. */
export function weekday(iso: ISODay): number { return toUTC(iso).getUTCDay() + 1 }

export function frShort(iso: ISODay): string {
  const p = parseDay(iso)!
  return `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}/${p.y}`
}

export function frLong(iso: ISODay): string {
  const p = parseDay(iso)!
  return `${WEEKDAYS[weekday(iso) - 1]} ${p.d} ${MONTHS_DISPLAY[p.m - 1]} ${p.y}`
}

/** Jour local (fuseau de l'appareil) d'un instant. */
export function dayOf(date: Date, timeZone?: string): ISODay {
  if (!timeZone) return makeDay(date.getFullYear(), date.getMonth() + 1, date.getDate())!
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
  return parts
}

/** Instant (local appareil) pour un jour + heure. */
export function atTime(iso: ISODay, hour = 12, minute = 0): Date {
  const p = parseDay(iso)!
  return new Date(p.y, p.m - 1, p.d, hour, minute, 0, 0)
}

export function clockOf(s?: string | null): { h: number; m: number } | null {
  if (!s) return null
  const r = /^(\d{1,2}):(\d{2})$/.exec(s)
  if (!r) return null
  const h = +r[1], m = +r[2]
  return h <= 23 && m <= 59 ? { h, m } : null
}

export const pad2 = (n: number) => String(n).padStart(2, '0')

// ---------------------------------------------------------------------------
// Interprétation des expressions de date

export type DateQualifier = 'event' | 'deadline' | 'past'

export interface ResolvedDate {
  day: ISODay
  hour?: number
  minute?: number
  matchedText: string
  location: number
  length: number
  qualifier: DateQualifier
  isAmbiguous: boolean
  note?: string
}

export interface DateContext {
  /** Jour de CRÉATION du mémo (pas du traitement). */
  today: ISODay
  /** Heure courante (pour « à 10 heures » sans jour). */
  currentHour: number
  /** Instant de référence (pour « dans une heure »). */
  now: Date
}

export function contextFor(now: Date): DateContext {
  return { today: dayOf(now), currentHour: now.getHours(), now }
}

const NUM_WORDS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12,
  treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30
}
export const NUMBER_PATTERN = '(\\d{1,3}|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente)'
const MONTH_PATTERN = '(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)'
const WEEKDAY_PATTERN = '(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)'

export function parseNumber(s: string): number | null {
  if (/^\d+$/.test(s)) return parseInt(s, 10)
  if (s === '1er' || s === 'premier') return 1
  return NUM_WORDS[s] ?? null
}

/** Nom de mois en mot entier (« demain » contient « mai » : ne pas le confondre). */
export function containsMonthName(text: string): boolean {
  const words = new Set(fold(text).split(/[^\p{L}]+/u))
  return MONTHS.some((m) => words.has(m))
}

interface Range { start: number; end: number }
const overlaps = (a: Range, b: Range) => a.start < b.end && b.start < a.end

export function findDates(text: string, ctx: DateContext): ResolvedDate[] {
  const f = fold(text)
  const consumed: Range[] = []
  const out: ResolvedDate[] = []
  const today = ctx.today

  const qualifierBefore = (loc: number, def: DateQualifier): DateQualifier => {
    const w = f.slice(Math.max(0, loc - 24), loc)
    return ['avant ', "d'ici ", 'd ici ', 'au plus tard', "jusqu'a", 'dernier delai', 'echeance'].some((m) => w.includes(m)) ? 'deadline' : def
  }

  const each = (pattern: string, handler: (m: RegExpExecArray) => Omit<ResolvedDate, 'matchedText' | 'location' | 'length'> | null) => {
    const re = new RegExp(pattern, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(f))) {
      const r = { start: m.index, end: m.index + m[0].length }
      if (m[0].length === 0) { re.lastIndex++; continue }
      if (consumed.some((c) => overlaps(c, r))) continue
      const res = handler(m)
      if (!res) continue
      const q = res.qualifier === 'past' ? 'past' : qualifierBefore(m.index, res.qualifier)
      out.push({ ...res, qualifier: q, matchedText: m[0], location: m.index, length: m[0].length })
      consumed.push(r)
    }
  }

  // 1. Jour + mois
  each(`\\b(?:${WEEKDAY_PATTERN}\\s+)?(1er|premier|\\d{1,2})\\s+${MONTH_PATTERN}(?:\\s+(\\d{4}))?\\b`, (m) => {
    const dayNum = parseNumber(m[2]); const month = MONTHS.indexOf(m[3]) + 1
    if (!dayNum || month < 1) return null
    let resolved: ISODay | null
    const t = parseDay(today)!
    if (m[4]) resolved = makeDay(+m[4], month, dayNum)
    else {
      const cand = makeDay(t.y, month, dayNum)
      resolved = cand && daysBetween(cand, today) > 60 ? makeDay(t.y + 1, month, dayNum) : cand
    }
    if (!resolved) return null
    let ambiguous = false, note: string | undefined
    if (m[1]) {
      const idx = WEEKDAYS.indexOf(m[1])
      if (idx + 1 !== weekday(resolved)) { ambiguous = true; note = `Le ${frShort(resolved)} est un ${WEEKDAYS[weekday(resolved) - 1]}, pas un ${m[1]} : date à confirmer.` }
    }
    return { day: resolved, qualifier: resolved < today ? 'past' : 'event', isAmbiguous: ambiguous, note }
  })

  // 2. Numérique 22/12 ou 22/12/2026
  each('\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b', (m) => {
    const t = parseDay(today)!
    let y = t.y
    if (m[3]) { const yy = +m[3]; y = yy < 100 ? 2000 + yy : yy }
    let day = makeDay(y, +m[2], +m[1])
    if (!day) return null
    if (!m[3] && daysBetween(day, today) > 60) day = makeDay(y + 1, +m[2], +m[1]) ?? day
    return { day, qualifier: day < today ? 'past' : 'event', isAmbiguous: false }
  })

  // 3. « dans trois jours », « dans 2 semaines », « dans une heure »
  each(`\\bdans\\s+(?:les\\s+)?${NUMBER_PATTERN}\\s+(jours?|semaines?|mois|heures?)\\b`, (m) => {
    const n = parseNumber(m[1]); if (n === null) return null
    const unit = m[2]
    if (unit.startsWith('heure')) {
      const target = new Date(ctx.now.getTime() + n * 3_600_000)
      return { day: dayOf(target), hour: target.getHours(), minute: target.getMinutes(), qualifier: 'event', isAmbiguous: false }
    }
    const day = unit.startsWith('semaine') ? addDays(today, 7 * n) : unit === 'mois' ? addMonths(today, n) : addDays(today, n)
    return { day, qualifier: 'event', isAmbiguous: false }
  })

  // 4. Mots relatifs
  const simple: [string, number, DateQualifier][] = [
    ['\\bapres[- ]demain\\b', 2, 'event'], ['\\bavant[- ]hier\\b', -2, 'past'], ['\\bdemain\\b', 1, 'event'], ['\\bhier\\b', -1, 'past'],
    ["\\b(?:aujourd'hui|aujourd hui|ce matin|ce soir|cet apres-midi|cet apres midi|en fin de journee)\\b", 0, 'event']
  ]
  for (const [p, off, q] of simple) each(p, () => ({ day: addDays(today, off), qualifier: q, isAmbiguous: false }))

  // 5. Semaine prochaine, fin du mois
  each('\\bla semaine prochaine\\b', () => {
    const w = weekday(today)
    let toMonday = (9 - w) % 7
    if (toMonday === 0) toMonday = 7
    const monday = addDays(today, toMonday)
    return { day: monday, qualifier: 'event', isAmbiguous: true, note: `« La semaine prochaine » : jour exact non précisé (lundi ${frShort(monday)} proposé).` }
  })
  each("\\b(?:a la |en |d'ici la )?fin du mois\\b", () => {
    const t = parseDay(today)!
    const last = addDays(addMonths(makeDay(t.y, t.m, 1)!, 1), -1)
    return { day: last, qualifier: 'deadline', isAmbiguous: true, note: `« Fin du mois » interprété comme le ${frShort(last)} : à confirmer.` }
  })

  // 6. Jours de la semaine
  each(`\\b(?:ce\\s+)?${WEEKDAY_PATTERN}(?:\\s+(prochain|prochaine|suivant|d'apres|dernier|passe))?\\b`, (m) => {
    const name = m[1]; const target = WEEKDAYS.indexOf(name) + 1; const mod = m[2]
    const tw = weekday(today)
    if (mod === 'dernier' || mod === 'passe') {
      let back = (tw - target + 7) % 7
      if (back === 0) back = 7
      return { day: addDays(today, -back), qualifier: 'past', isAmbiguous: false }
    }
    let ahead = (target - tw + 7) % 7
    let ambiguous = false, note: string | undefined
    if (ahead === 0) {
      ahead = 7; ambiguous = true
      note = `« ${name} » prononcé un ${name} : aujourd'hui ou dans une semaine ? Le ${frShort(addDays(today, 7))} est proposé.`
    }
    if (mod === "d'apres" || mod === 'suivant') ahead += 7
    const day = addDays(today, ahead)
    if (mod === 'prochain' || mod === 'prochaine') {
      ambiguous = true
      note = `« ${name} prochain » peut désigner le ${frShort(day)} ou le ${frShort(addDays(day, 7))} : date à confirmer.`
    } else if (!note) note = `« ${name[0].toUpperCase() + name.slice(1)} » interprété comme le ${frShort(day)}.`
    return { day, qualifier: 'event', isAmbiguous: ambiguous, note }
  })

  // 7. Jour seul (« déplacée au 24 »)
  each("\\b(?:le|du|au|pour le)\\s+(1er|\\d{1,2})\\b(?!\\s*(?:h\\b|heures?|jours?|semaines?|mois|ans?|vols?|minutes?|%|/|:|e\\b|eme))", (m) => {
    const d = parseNumber(m[1]); if (!d || d > 31) return null
    const t = parseDay(today)!
    let cand = makeDay(t.y, t.m, d)
    let ambiguous = false, note: string | undefined
    if (!cand || cand < today) {
      const nm = addMonths(makeDay(t.y, t.m, 1)!, 1); const p = parseDay(nm)!
      cand = makeDay(p.y, p.m, d)
      ambiguous = true
      note = `Mois non précisé : le ${cand ? frShort(cand) : '?'} est proposé.`
    }
    if (!cand) return null
    return { day: cand, qualifier: 'event', isAmbiguous: ambiguous, note }
  })

  out.sort((a, b) => a.location - b.location)
  attachTimes(f, consumed, out, ctx, qualifierBefore)
  return out
}

function attachTimes(f: string, consumed: Range[], results: ResolvedDate[], ctx: DateContext,
  qualifierBefore: (loc: number, def: DateQualifier) => DateQualifier) {
  const used = [...consumed]
  const times: { h: number; m: number; loc: number; len: number }[] = []
  const scan = (pattern: string, make: (m: RegExpExecArray) => [number, number] | null) => {
    const re = new RegExp(pattern, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(f))) {
      const r = { start: m.index, end: m.index + m[0].length }
      if (used.some((c) => overlaps(c, r))) continue
      const after = f.slice(r.end, r.end + 16).trim()
      if (after.startsWith('avant') || after.startsWith('apres')) continue
      const hm = make(m)
      if (!hm || hm[0] > 23 || hm[1] > 59) continue
      times.push({ h: hm[0], m: hm[1], loc: m.index, len: m[0].length })
      used.push(r)
    }
  }
  scan('\\b(\\d{1,2}):(\\d{2})\\b', (m) => [+m[1], +m[2]])
  scan('\\b(\\d{1,2})\\s?(?:heures?|h)(?:\\s?(\\d{2}))?\\b', (m) => [+m[1], m[2] ? +m[2] : 0])
  scan(`\\ba\\s+${NUMBER_PATTERN}\\s+heures?(?:\\s+(et demie|et quart|trente|quinze))?\\b`, (m) => {
    const h = parseNumber(m[1]); if (h === null) return null
    return [h, m[2] === 'et demie' || m[2] === 'trente' ? 30 : m[2] === 'et quart' || m[2] === 'quinze' ? 15 : 0]
  })
  scan('\\bmidi\\b', () => [12, 0])
  scan('\\bminuit\\b', () => [0, 0])

  const sentence = (loc: number) => {
    let s = loc, e = loc
    while (s > 0 && !'.!?;\n'.includes(f[s - 1])) s--
    while (e < f.length && !'.!?;\n'.includes(f[e])) e++
    return { start: s, end: e }
  }
  for (const t of times.sort((a, b) => a.loc - b.loc)) {
    const sr = sentence(t.loc)
    const cands = results.filter((r) => r.hour === undefined && r.location >= sr.start && r.location < sr.end)
    if (cands.length) {
      const best = cands.reduce((a, b) => (Math.abs(a.location - t.loc) <= Math.abs(b.location - t.loc) ? a : b))
      best.hour = t.h; best.minute = t.m
    } else {
      const day = t.h > ctx.currentHour ? ctx.today : addDays(ctx.today, 1)
      results.push({ day, hour: t.h, minute: t.m, matchedText: f.slice(t.loc, t.loc + t.len), location: t.loc, length: t.len,
        qualifier: qualifierBefore(t.loc, 'event'), isAmbiguous: true, note: `Heure sans jour : le ${frShort(day)} est proposé.` })
    }
  }
  results.sort((a, b) => a.location - b.location)
}

export const clockString = (d: ResolvedDate) => `${pad2(d.hour ?? 0)}:${pad2(d.minute ?? 0)}`
