import { fold, containsWord, escapeRegExp } from './text'
import { findDates, containsMonthName, frShort, NUMBER_PATTERN, parseNumber, clockString, type DateContext, type ISODay, type ResolvedDate } from './dates'
import { Cat, CATEGORY_CATALOG, type AnalysisFollowUp, type AnalysisItem, type AnalysisProgress, type AnalysisReminder, type AnalysisResult,
  type AnalysisTask, type CaseStatus, type CategoryDef, type ItemKind, type Priority } from './model'

/**
 * Analyse locale DÉTERMINISTE par règles (aucune IA).
 * Présentée dans l'interface comme « Analyse locale (règles) » : elle ne prétend jamais être une IA.
 * Rien n'est créé sans validation de l'utilisateur.
 */

const TOPIC_MARKERS = ['ensuite', 'concernant', 'pour le ', 'pour la ', 'pour les ', "pour l'", 'et pour', 'par ailleurs', 'autre chose', 'autre point',
  'deuxieme chose', 'troisieme chose', 'deuxieme point', 'enfin', 'egalement', 'au sujet', "s'agissant", 'cote ', 'dernier point', 'premier point',
  'et puis', 'puis,', 'aussi,', 'autre sujet', 'nouveau sujet', 'et concernant', 'quant a']

const ACTION_VERBS = ['verifier', 'contacter', 'appeler', 'rappeler', 'recuperer', 'confirmer', 'programmer', 'reprogrammer', 'envoyer', 'informer',
  'preparer', 'relancer', 'valider', 'demander', 'transmettre', 'organiser', 'planifier', 'rediger', 'reviser', 'mettre a jour', 'prevenir', 'annuler',
  'deplacer', 'convoquer', 'signer', 'imprimer', 'voir', 'regler', 'traiter', 'finaliser', 'terminer', 'reserver', 'completer', 'corriger', 'diffuser',
  'saisir', 'joindre', 'faire', 'remplir', 'obtenir', 'recevoir', 'prendre', 'reunir', 'presenter', 'analyser', 'lire', 'noter', 'affecter', 'designer',
  'trouver', 'chercher']

const TASK_TRIGGERS = ['il faut ', 'il faudra ', 'il faudrait ', 'je dois ', 'on doit ', 'je vais devoir ', 'il va falloir ', 'penser a ',
  'ne pas oublier de ', "n'oublie pas de ", 'a faire : ', 'je dois encore ', 'il reste a ', 'je voudrais ', 'il est necessaire de ', 'merci de ']

const REMINDER_MARKERS = ['rappelle-moi', 'rappelle moi', 'rappelez-moi', 'relance-moi', 'relance moi', 'fais-moi penser', 'fais moi penser',
  'pense a me rappeler', 'mets un rappel', 'mets-moi un rappel', 'programme un rappel', 'previens-moi', 'previens moi']

const ORDINALS: Record<string, number> = { premier: 1, '1er': 1, deuxieme: 2, second: 2, '2e': 2, '2eme': 2, troisieme: 3, '3e': 3, '3eme': 3,
  quatrieme: 4, '4e': 4, '4eme': 4, cinquieme: 5, '5e': 5, '5eme': 5, sixieme: 6, '6e': 6, '6eme': 6 }

const RANK_REGEX = /\b([Cc]ommandants?|[Cc]dt|CDT|[Cc]db|CDB|[Cc]aptain|[Cc]apitaine|[Cc]opilote|OPL|[Oo]pl|[Oo]fficier pilote|[Ii]nstructeur|[Ee]xaminateur|[Mm]onsieur|[Mm]adame|Mme|M\.)\s+([A-ZÀ-Ý][\p{L}'-]+)(?:\s+et\s+([A-ZÀ-Ý][\p{L}'-]+))?/gu
const NOT_NAMES = new Set(['Le', 'La', 'Les', 'De', 'Du', 'Des', 'Pour', 'Et', 'Qui', 'Est', 'Il', 'Elle', 'Ce', 'Cette', 'Un', 'Une', 'Concerné', 'Concernée'])

interface Segment { sentences: string[]; category: string | null; strength: number }

export interface AnalyzerOptions {
  categories?: CategoryDef[]
  evaluationFlightsTotal?: number
  knownPeople?: string[]
}

const isLetterAt = (s: string, i: number) => i >= 0 && i < s.length && /\p{L}/u.test(s[i])
const wordPrefix = (text: string, prefix: string) => new RegExp(`(?<![a-z0-9])${escapeRegExp(prefix)}`).test(text)

export function splitSentences(text: string): string[] {
  const out: string[] = []
  let cur = ''
  const abbr = new Set(['cdt', 'm', 'mme', 'cdb', 'st', 'dr', 'n', 'no'])
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\n') { if (cur.trim()) out.push(cur); cur = ''; continue }
    cur += ch
    if ('.!?;'.includes(ch)) {
      if (ch === '.') {
        const words = cur.slice(0, -1).split(' ')
        const last = fold(words[words.length - 1] ?? '')
        const nextDigit = i + 1 < text.length && /\d/.test(text[i + 1])
        if (abbr.has(last) || nextDigit) continue
      }
      out.push(cur); cur = ''
    }
  }
  if (cur.trim()) out.push(cur)
  return out.map((s) => s.trim()).filter(Boolean)
}

export function cleanTitle(raw: string): string {
  let t = raw.replace(/^[\s.,;:!?]+|[\s.,;:!?]+$/g, '')
  t = t.replace(/\s{2,}/g, ' ')
  for (const suf of [' et', ' puis', ' aussi', ' ensuite']) if (fold(t).endsWith(suf)) t = t.slice(0, -suf.length)
  t = t.replace(/^[\s.,;:]+|[\s.,;:]+$/g, '')
  return t ? t[0].toUpperCase() + t.slice(1) : t
}

export function shortTitle(text: string): string {
  const t = cleanTitle(text)
  return t.length > 60 ? t.slice(0, 59) + '…' : t
}

const isReminderSentence = (f: string) => REMINDER_MARKERS.some((m) => f.includes(m)) || f.includes('annule le rappel') || f.includes('supprime le rappel')

export class RuleBasedAnalyzer {
  readonly engine = 'Analyse locale (règles)'
  categories: CategoryDef[]
  evalTotal: number
  knownPeople: string[]

  constructor(public ctx: DateContext, opts: AnalyzerOptions = {}) {
    this.categories = (opts.categories ?? CATEGORY_CATALOG).filter((c) => c.active !== false || c.code === Cat.general)
    this.evalTotal = opts.evaluationFlightsTotal ?? 5
    this.knownPeople = opts.knownPeople ?? []
  }

  analyze(transcript: string): AnalysisResult {
    const clean = transcript.trim()
    if (!clean) return { memoTitle: 'Mémo vide', summary: 'Aucun contenu à analyser.', items: [], informationDate: null, engine: this.engine }
    const fa = fold(clean)
    const noReminder = ['pas de rappel', 'ne cree pas de rappel', 'sans rappel', 'aucun rappel', 'ne mets pas de rappel'].some((m) => fa.includes(m))
    const noteOnly = ['note simplement', 'simplement noter', 'juste noter', 'note juste', 'pour information', "a titre d'information", 'pour info'].some((m) => fa.includes(m))
    const informationDate = findDates(clean, this.ctx).find((d) => d.qualifier === 'past')?.day ?? null

    const segments = this.segment(splitSentences(clean))
    let items = segments.map((s) => this.buildItem(s, noReminder, noteOnly)).filter((x): x is AnalysisItem => !!x)
    if (!items.length) {
      items = [this.emptyItem({ kind: 'INFORMATION', title: shortTitle(clean), category: Cat.general, people: this.extractPeople(clean),
        status: 'TO_PROCESS', sourceExcerpt: clean })]
    }
    let title: string
    if (items.length === 1) title = items[0].title
    else {
      const joined = items.map((i) => i.title).join(' · ')
      title = `${items.length} sujets : ` + (joined.length > 80 ? joined.slice(0, 79) + '…' : joined)
    }
    const summary = items.map((i) => `• [${this.categories.find((c) => c.code === i.category)?.name ?? i.category}] ${i.title}`).join('\n')
    return { memoTitle: title, summary, items, informationDate, engine: this.engine }
  }

  emptyItem(p: Partial<AnalysisItem> & { title: string; category: string }): AnalysisItem {
    return { kind: 'ACTIONABLE', subcategory: null, people: [], eventDates: [], eventTime: null, deadline: null, priority: 'NORMAL', status: 'TODO',
      tasks: [], reminders: [], progress: null, followUp: null, possibleExistingCaseIDs: [], requiresConfirmation: true, ambiguities: [], sourceExcerpt: '', ...p }
  }

  // --- Découpage -----------------------------------------------------------

  segment(sentences: string[]): Segment[] {
    const segs: Segment[] = []
    for (const s of sentences) {
      const f = fold(s)
      if (isPreamble(f)) continue
      const [cat, score] = this.bestCategory(f)
      const startsTopic = TOPIC_MARKERS.some((m) => f.startsWith(m)) || this.leadsWithCategory(f)
      const last = segs[segs.length - 1]
      if (last) {
        // « Rappelle-moi trois jours avant » complète le sujet précédent ; « Rappelle-moi DE récupérer le Line Check… » porte son propre sujet.
        const ownAction = /\b(rappelle[- ]moi|pense a|n'oublie pas)\s+(de|d')\s*\w/.test(f)
        const strongShift = score >= 3 && last.strength >= 3 && cat !== last.category && (!isReminderSentence(f) || ownAction)
        if (startsTopic || strongShift) segs.push({ sentences: [s], category: cat, strength: score })
        else {
          last.sentences.push(s)
          if (last.category === null || score > last.strength) { last.category = cat; last.strength = Math.max(score, last.strength) }
        }
      } else segs.push({ sentences: [s], category: cat, strength: score })
    }
    return segs
  }

  leadsWithCategory(f: string): boolean {
    const comma = f.indexOf(',')
    if (comma < 0) return false
    const head = f.slice(0, comma)
    if (head.split(' ').filter(Boolean).length > 4) return false
    return this.bestCategory(head)[1] >= 3
  }

  bestCategory(f: string): [string | null, number] {
    let best: [string | null, number] = [null, 0]
    for (const def of this.categories) {
      let score = 0
      for (const [kw, w] of Object.entries(def.keywords)) if (containsWord(f, kw)) score += w
      if (score > best[1]) best = [def.code, score]
    }
    const m = /\b(?:mets?|range|classe)[- ](?:ca|le|la|les|moi ca)?\s*(?:dans|en|avec) (?:les |le |la |l')?([a-z' ]+)/.exec(f)
    if (m) {
      const target = m[1]
      for (const def of this.categories) {
        if (Object.keys(def.keywords).some((k) => target.startsWith(k)) || fold(def.name).startsWith(target.trim())) return [def.code, 100]
      }
    }
    return best
  }

  subcategory(code: string, f: string): string | null {
    const rules: Record<string, [string, string][]> = {
      [Cat.simulator]: [['permut', 'Permutation'], ['annul', 'Annulation'], ['reprogramm', 'Reprogrammation'], ['report', 'Report'], ['opc', 'OPC'],
        ['lpc', 'LPC'], ['zftt', 'ZFTT'], ['panne', 'Panne FSTD'], ['maintenance', 'Maintenance FSTD'], ['remediation', 'Remédiation'],
        ['recurrent', 'Recurrent Training'], ['requalification', 'Requalification'], ['qt', 'QT'], ['programm', 'Programmation']],
      [Cat.groundCourses]: [['crm', 'CRM'], ['ssp', 'SSP'], ['sop', 'SOP'], ['marchandises dangereuses', 'Marchandises dangereuses'], ['surete', 'Sûreté'],
        ['rnp', 'RNP'], ['lvp', 'LVP'], ['cold weather', 'Cold Weather'], ['grf', 'GRF'], ['brnav', 'BRNAV']],
      [Cat.lineChecks]: [['pas ete recu', 'Contrôle non reçu'], ['non recu', 'Contrôle non reçu'], ['recuperer', 'Document à récupérer'],
        ['reprogramm', 'Contrôle à reprogrammer'], ['reporte', 'Contrôle reporté'], ['annul', 'Contrôle annulé'], ['effectue', 'Contrôle effectué'], ['programme', 'Contrôle programmé']],
      [Cat.lineTraining]: [['lifus', 'LIFUS'], ['ael', 'AEL'], ['mise en ligne', 'Mise en ligne'], ['prolong', 'Prolongation'], ['difficult', 'Difficultés'],
        ['bilan', 'Bilan'], ['reprogramm', 'Reprogrammation']],
      [Cat.qualifications]: [['requalification', 'Requalification'], ['longue absence', 'Reprise après longue absence'],
        ['qualification de type', 'Qualification de type'], ['remediation', 'Remédiation']],
      [Cat.flightSafety]: [['fdm', 'FDM'], ['hard landing', 'Hard Landing'], ['long touchdown', 'Long Touchdown'], ['windshear', 'Windshear'],
        ['non stabilisee', 'Approche non stabilisée'], ['excursion', 'Excursion de piste']],
      [Cat.documentation]: [['manex d', 'MANEX D'], ['manex a', 'MANEX A'], ['fcom', 'FCOM'], ['fctm', 'FCTM'], ['amendement', 'Amendement'],
        ['note de service', 'Note de service'], ['syllabus', 'Syllabus'], ['formulaire', 'Formulaire']],
      [Cat.instructors]: [['standardisation', 'Standardisation'], ['disponibilite', 'Disponibilité'], ['tre', 'TRE'], ['tri', 'TRI'], ['sfe', 'SFE'], ['sfi', 'SFI']],
      [Cat.administration]: [['reunion', 'Réunion'], ['compte rendu', 'Compte rendu'], ['relance', 'Relance'], ['direct', 'Direction des opérations'], ['demande', 'Demande']]
    }
    if (code === Cat.evaluationFlights) {
      for (const [w, n] of Object.entries(ORDINALS)) if (f.includes(`${w} vol`)) return `Vol d'évaluation ${n}`
      return null
    }
    return rules[code]?.find(([p]) => wordPrefix(f, p))?.[1] ?? null
  }

  // --- Personnes -------------------------------------------------------------

  extractPeople(text: string): string[] {
    const people: string[] = []
    const surname = (n: string) => fold(n.split(' ').pop() ?? n)
    const add = (n: string) => { if (!people.some((p) => surname(p) === surname(n))) people.push(n) }
    for (const m of text.matchAll(RANK_REGEX)) {
      const rank = fold(m[1])
      const prefix = rank.startsWith('commandant') || ['cdt', 'cdb', 'captain', 'capitaine'].includes(rank) ? 'Cdt'
        : ['copilote', 'opl', 'officier pilote'].includes(rank) ? 'OPL' : rank === 'instructeur' ? 'Instr.' : rank === 'examinateur' ? 'Exam.'
          : rank === 'madame' || rank === 'mme' ? 'Mme' : 'M.'
      for (const g of [m[2], m[3]]) if (g && !NOT_NAMES.has(g)) add(`${prefix} ${g}`)
    }
    const f = fold(text)
    for (const n of this.knownPeople) if (n.trim().length >= 3 && containsWord(f, fold(n.split(' ').pop() ?? n))) add(n)
    return people
  }

  // --- Élément -----------------------------------------------------------------

  buildItem(seg: Segment, noReminder: boolean, noteOnly: boolean): AnalysisItem | null {
    const text = seg.sentences.join(' ')
    const f = fold(text)
    const reminderSentences = seg.sentences.filter((s) => isReminderSentence(fold(s)))
    const contentSentences = seg.sentences.filter((s) => !isReminderSentence(fold(s)))
    const contentText = contentSentences.join(' ')
    const cf = fold(contentText)
    const dates = findDates(contentText, this.ctx)
    const people = this.extractPeople(text)
    const amb: string[] = []

    let category = seg.category ?? Cat.general
    if (seg.sentences[0]) {
      const [c1, s1] = this.bestCategory(fold(seg.sentences[0]))
      const [c2, s2] = this.bestCategory(cf)
      if (c1 && s1 * 2 >= s2) category = c1
      else if (c2) category = c2
    }
    if (seg.strength === 0 && this.bestCategory(cf)[0] === null) category = Cat.general

    const clauseTasks = noteOnly ? [] : this.extractClauseTasks(contentSentences)
    const tasks: AnalysisTask[] = clauseTasks.map((c) => c.task)

    let progress: AnalysisProgress | null = null
    if (category === Cat.evaluationFlights || cf.includes('vol')) {
      const [p, note, remainingTask] = this.detectProgress(cf)
      progress = p
      if (note) amb.push(note)
      if (remainingTask && !noteOnly && !tasks.some((t) => fold(t.title).includes('programmer'))) tasks.push({ title: remainingTask, origin: 'EXPLICIT', dueDate: null })
      if (progress && category !== Cat.evaluationFlights && cf.includes('evaluation')) category = Cat.evaluationFlights
    }

    const isTaskDue = (d: ResolvedDate) => !(containsMonthName(d.matchedText) || d.matchedText.includes('/')) && tasks.some((t) => t.dueDate === d.day)
    const eventDates = dates.filter((d) => d.qualifier === 'event' && !isTaskDue(d))
    const deadlines = dates.filter((d) => d.qualifier === 'deadline')
    for (const d of dates) if (d.note) amb.push(d.note)

    let followUp = this.detectFollowUp(contentText)
    let kind: ItemKind = followUp ? 'FOLLOW_UP' : 'ACTIONABLE'

    const reminders: AnalysisReminder[] = []
    if (!noReminder) {
      const eventDays = eventDates.map((d) => d.day)
      for (const s of reminderSentences) {
        const sf = fold(s)
        if (sf.includes('annule le rappel') || sf.includes('supprime le rappel')) {
          amb.push("Demande d'annulation d'un rappel existant : à effectuer depuis la vue Rappels.")
          continue
        }
        const parsed = this.parseReminder(s, eventDays)
        reminders.push(...parsed.reminders)
        amb.push(...parsed.ambiguities)
        const fu = parsed.reminders.find((r) => r.type === 'FOLLOW_UP')
        if (fu?.date) {
          if (followUp) followUp.followUpDate = fu.date
          else { followUp = { recipient: null, subject: shortTitle(contentText), requestDate: this.ctx.today, followUpDate: fu.date }; kind = 'FOLLOW_UP' }
        }
      }
      for (const c of clauseTasks) if (c.task.dueDate && c.dueClock) reminders.push({ type: 'ABSOLUTE', date: c.task.dueDate, time: c.dueClock, requiresConfirmation: true })
    }

    if (noteOnly && !tasks.length && !reminders.length) kind = 'INFORMATION'
    const hasSubstance = tasks.length > 0 || reminders.length > 0 || dates.length > 0 || people.length > 0 || category !== Cat.general || !!progress || !!followUp || noteOnly
    if (!hasSubstance && contentText.length <= 40) return null
    if (!hasSubstance) kind = 'INFORMATION'

    const sub = this.subcategory(category, cf)
    const status = inferStatus(cf, tasks, progress, kind)
    const priority = inferPriority(f)

    if (!noteOnly) {
      for (const s of suggestions(category, sub)) {
        if (!tasks.some((t) => fold(t.title).includes(fold(s)))) tasks.push({ title: s, origin: 'SUGGESTED', dueDate: null })
      }
    }
    if (cf.includes('dossier du') || cf.includes('au dossier')) amb.push('Rattachement à un dossier existant demandé : à choisir lors de la validation.')

    const withTime = eventDates.find((d) => d.hour !== undefined)
    const title = this.makeTitle(category, sub, people, cf, tasks, followUp, contentText)
    const dueDays = tasks.map((t) => t.dueDate).filter((d): d is ISODay => !!d).sort()
    return {
      kind, title, category, subcategory: sub, people,
      eventDates: [...new Set(eventDates.map((d) => d.day))].sort(),
      eventTime: withTime ? clockString(withTime) : null,
      deadline: deadlines[0]?.day ?? dueDays[0] ?? null,
      priority, status, tasks, reminders, progress, followUp,
      possibleExistingCaseIDs: [], requiresConfirmation: true,
      ambiguities: [...new Set(amb)], sourceExcerpt: text
    }
  }

  // --- Tâches ------------------------------------------------------------------

  extractClauseTasks(sentences: string[]): { task: AnalysisTask; dueClock: string | null }[] {
    const out: { task: AnalysisTask; dueClock: string | null }[] = []
    for (const sentence of sentences) {
      const sf = fold(sentence)
      if (sf.includes('il reste') && sf.includes('vol')) continue
      if (sf.length !== sentence.length) continue
      const hasTrigger = TASK_TRIGGERS.some((t) => sf.includes(t))
      const cuts = new Set([0])
      for (const verb of ACTION_VERBS) {
        let from = 0
        for (;;) {
          const loc = sf.indexOf(verb, from)
          if (loc < 0) break
          const end = loc + verb.length
          const before = sf.slice(Math.max(0, loc - 4), loc)
          const wordEnds = end >= sf.length || !isLetterAt(sf, end)
          const wordStarts = loc === 0 || !isLetterAt(sf, loc - 1)
          if (wordStarts && wordEnds && (before.endsWith('et ') || before.endsWith(', ') || before.endsWith(','))) cuts.add(loc)
          from = end
        }
      }
      const sorted = [...cuts].sort((a, b) => a - b)
      const categoryLead = this.leadsWithCategory(sf)
      sorted.forEach((start, i) => {
        const end = i + 1 < sorted.length ? sorted[i + 1] : sentence.length
        const clause = sentence.slice(start, end)
        const vs = verbStart(fold(clause), !(hasTrigger || categoryLead || i > 0))
        if (vs === null) return
        let title = clause.slice(vs)
        let due: ISODay | null = null
        let dueClock: string | null = null
        for (const d of findDates(title, this.ctx)) {
          const relative = !/\d/.test(d.matchedText) || d.hour !== undefined || d.qualifier === 'deadline'
          if (d.qualifier === 'deadline' || (relative && !containsMonthName(d.matchedText))) {
            due = d.day
            if (d.hour !== undefined) dueClock = clockString(d)
            title = removeDateExpression(d, title)
          }
        }
        title = cleanTitle(title)
        if (title.length < 4) return
        out.push({ task: { title, origin: 'EXPLICIT', dueDate: due }, dueClock })
      })
    }
    return out
  }

  // --- Rappels -----------------------------------------------------------------

  parseReminder(sentence: string, eventDays: ISODay[]): { reminders: AnalysisReminder[]; ambiguities: string[] } {
    const sf = fold(sentence)
    const isFollowUp = sf.includes('relance') || sf.includes("si je n'ai pas") || sf.includes('sans reponse')
    const amb: string[] = []
    const reference = eventDays[0] ?? null
    if (eventDays.length > 1) amb.push(`Confirmer la date de référence du rappel (le ${frShort(eventDays[0])} ou le ${frShort(eventDays[1])}).`)
    const reminders: AnalysisReminder[] = []
    const rel = (offsetDays: number | null, offsetHours: number | null): AnalysisReminder =>
      ({ type: 'RELATIVE', offsetDays, offsetHours, referenceDate: reference, requiresConfirmation: true })
    const patterns: [RegExp, (m: RegExpExecArray) => AnalysisReminder | null][] = [
      [new RegExp(`\\b${NUMBER_PATTERN}\\s+jours?\\s+avant\\b`, 'g'), (m) => { const n = parseNumber(m[1]); return n === null ? null : rel(-n, null) }],
      [new RegExp(`\\b${NUMBER_PATTERN}\\s+semaines?\\s+avant\\b`, 'g'), (m) => { const n = parseNumber(m[1]); return n === null ? null : rel(-7 * n, null) }],
      [new RegExp(`\\b${NUMBER_PATTERN}\\s+heures?\\s+avant\\b`, 'g'), (m) => { const n = parseNumber(m[1]); return n === null ? null : rel(null, -n) }],
      [/\bla veille\b/g, () => rel(-1, null)],
      [/\ble jour meme\b|\ble jour j\b/g, () => rel(0, null)]
    ]
    for (const [re, make] of patterns) {
      let m: RegExpExecArray | null
      while ((m = re.exec(sf))) { const r = make(m); if (r) reminders.push(r) }
    }
    if (reminders.length) {
      if (!reference) amb.push("Rappel relatif sans date d'événement identifiée : à préciser.")
      return { reminders, ambiguities: amb }
    }
    for (const d of findDates(sentence, this.ctx)) {
      reminders.push({ type: isFollowUp ? 'FOLLOW_UP' : 'ABSOLUTE', date: d.day, time: d.hour !== undefined ? clockString(d) : null, requiresConfirmation: true })
      if (d.note) amb.push(d.note)
    }
    if (!reminders.length) amb.push('Rappel demandé sans date exploitable : à préciser.')
    return { reminders, ambiguities: amb }
  }

  detectFollowUp(text: string): AnalysisFollowUp | null {
    const f = fold(text)
    const m = /\bj'ai (?:demande|ecrit|envoye un mail|envoye un message|sollicite|interroge|saisi|relance)\s+(?:a\s+)?((?:la |le |les |l')?[a-z' -]{2,40}?)\s+(?:de |d'|pour |si |concernant |au sujet )/.exec(f)
    if (!m || f.length !== text.length) return null
    const recStart = m.index + m[0].indexOf(m[1])
    const recipient = cleanTitle(text.slice(recStart, recStart + m[1].length))
    let subject = text.slice(m.index + m[0].length)
    const dot = subject.search(/[.;!?]/)
    if (dot >= 0) subject = subject.slice(0, dot)
    return { recipient, subject: cleanTitle(subject), requestDate: this.ctx.today, followUpDate: null }
  }

  detectProgress(f: string): [AnalysisProgress | null, string | null, string | null] {
    let completed: number | null = null
    let remaining: number | null = null
    const ord = Object.keys(ORDINALS).sort((a, b) => b.length - a.length).join('|')
    const pats = [
      `\\b(?:termine|fait|effectue|realise|passe|valide)\\s+(?:son|le|sa)\\s+(${ord})\\s+vol`,
      `\\b(${ord})\\s+vol(?:\\s+d'evaluation)?\\s+(?:est|a ete)\\s+(?:effectue|termine|fait|realise)`,
      `\\b(?:a fait|a effectue|a termine|a realise)\\s+${NUMBER_PATTERN}\\s+vols?`,
      `\\b${NUMBER_PATTERN}\\s+vols?\\s+(?:d'evaluation\\s+)?(?:effectues|faits|realises|termines)`
    ]
    for (const p of pats) {
      const m = new RegExp(p).exec(f)
      if (!m) continue
      completed = ORDINALS[m[1]] ?? parseNumber(m[1])
      if (completed !== null) break
    }
    const r = new RegExp(`\\breste\\s+(?:encore\\s+)?${NUMBER_PATTERN}\\s+vols?`).exec(f)
    if (r) remaining = parseNumber(r[1])
    if (completed === null && remaining === null) return [null, null, null]
    let total = this.evalTotal
    let note: string | null = null
    if (completed !== null && remaining !== null && completed + remaining !== total) {
      note = `Total de vols déduit du mémo : ${completed + remaining} (programme configuré : ${total}). À vérifier.`
      total = completed + remaining
    }
    const done = completed ?? Math.max(0, total - (remaining ?? 0))
    const left = remaining ?? Math.max(0, total - done)
    const task = left > 0 && remaining !== null ? `Programmer ${left === 1 ? 'le vol restant' : `les ${left} vols restants`}` : null
    return [{ completed: Math.min(done, total), total }, note, task]
  }

  makeTitle(category: string, sub: string | null, people: string[], f: string, tasks: AnalysisTask[], fu: AnalysisFollowUp | null, fallback: string): string {
    const surnames = people.map((p) => p.split(' ').pop() ?? p)
    const withPeople = (b: string) => (people.length ? `${b} – ${people.join(', ')}` : b)
    if (fu) return `Relance ${fu.recipient ?? ''} – ${fu.subject}`.replace(/\s{2,}/g, ' ').slice(0, 80)
    switch (category) {
      case Cat.simulator:
        if (sub === 'Permutation' && surnames.length >= 2) return `Permutation ${surnames[0]} / ${surnames[1]}`
        return withPeople(sub ? `Simulateur – ${sub}` : 'Simulateur')
      case Cat.lineChecks:
        if (f.includes('recuperer') && people[0]) return `Récupération du Line Check du ${people[0]}`
        return withPeople(sub ?? 'Line Check')
      case Cat.groundCourses: {
        const course = sub ?? 'Cours au sol'
        if (f.includes('confirmer') && f.includes('instructeur')) return `Confirmation instructeur ${course}`
        return withPeople(`Cours ${course}`)
      }
      case Cat.evaluationFlights: return withPeople("Vols d'évaluation")
      default: {
        const first = tasks.find((t) => t.origin === 'EXPLICIT')
        return first ? first.title : shortTitle(fallback)
      }
    }
  }
}

function isPreamble(f: string): boolean {
  return ['plusieurs choses', 'quelques choses', 'plusieurs points', 'quelques points', 'plusieurs informations', 'voici mes notes', 'petit memo', 'memo du jour']
    .some((p) => f.includes(p)) && f.length < 90
}

function verbStart(cf: string, requireTrigger: boolean): number | null {
  let best: number | null = null
  for (const trig of TASK_TRIGGERS) {
    const loc = cf.indexOf(trig)
    if (loc < 0) continue
    const after = loc + trig.length
    const rest = cf.slice(after)
    const skip = ['le ', 'la ', 'les ', 'lui ', 'leur ', 'encore ', 'absolument ', 'bien '].find((p) => rest.startsWith(p))?.length ?? 0
    const cand = after + skip
    if (ACTION_VERBS.some((v) => cf.slice(cand).startsWith(v)) || trig.includes('penser') || trig.includes('oublier')) best = Math.min(best ?? Infinity, cand)
    else if (rest) best = Math.min(best ?? Infinity, after)
  }
  if (best !== null) return best
  if (requireTrigger) return null
  const trimmed = cf.replace(/^[ ,]+|[ ,]+$/g, '')
  const offset = cf.indexOf(trimmed)
  if (ACTION_VERBS.some((v) => trimmed.startsWith(v + ' ') || trimmed === v)) return Math.max(0, offset)
  const comma = cf.indexOf(',')
  if (comma >= 0) {
    const after = cf.slice(comma + 1).trim()
    if (ACTION_VERBS.some((v) => after.startsWith(v + ' '))) return cf.indexOf(after, comma)
  }
  return null
}

function removeDateExpression(d: ResolvedDate, title: string): string {
  const f = fold(title)
  const loc = f.indexOf(d.matchedText)
  if (loc < 0) return title
  let start = loc, length = d.matchedText.length
  const before = f.slice(0, start)
  for (const prep of ['avant ', "d'ici ", 'pour ', 'au plus tard ', 'des ', 'a partir de ']) {
    if (before.endsWith(prep)) { start -= prep.length; length += prep.length; break }
  }
  const after = f.slice(start + length)
  const m = /^\s*a\s+(\d{1,2}\s?(heures?|h)(\s?\d{2})?\b|midi\b)/.exec(after)
  if (m) length += m[0].length
  return title.slice(0, start) + ' ' + title.slice(start + length)
}

function inferStatus(f: string, tasks: AnalysisTask[], progress: AnalysisProgress | null, kind: ItemKind): CaseStatus {
  if (kind === 'INFORMATION') return 'TO_PROCESS'
  if ((f.includes('annule') || f.includes('annulee')) && !f.includes('annule le rappel')) return 'CANCELLED'
  if (f.includes('reporte') || f.includes('deplace') || f.includes('a reprogrammer') || f.includes('reprogrammer ce')) return 'TO_RESCHEDULE'
  if (f.includes('bloque')) return 'BLOCKED'
  if (f.includes('en attente de confirmation') || f.includes('souhaite permuter') || f.includes('demande de permutation')) return 'WAITING_CONFIRMATION'
  if (kind === 'FOLLOW_UP' || f.includes('en attente de reponse') || f.includes('pas encore de reponse')) return 'WAITING_RESPONSE'
  if (f.includes('a confirme') || f.includes('est confirme') || f.includes('a ete confirme')) return 'SCHEDULED'
  if (f.includes('en attente')) return 'WAITING_CONFIRMATION'
  if (progress && progress.completed > 0 && progress.completed < progress.total) return 'IN_PROGRESS'
  if (tasks.some((t) => t.origin === 'EXPLICIT' && fold(t.title).startsWith('confirmer'))) return 'WAITING_CONFIRMATION'
  if (tasks.length) return 'TODO'
  return 'TO_PROCESS'
}

function inferPriority(f: string): Priority {
  if (['tres urgent', 'critique', 'extremement urgent', 'immediatement'].some((w) => f.includes(w))) return 'CRITICAL'
  if (['pas urgent', "quand j'aurai le temps", "a l'occasion"].some((w) => f.includes(w))) return 'LOW'
  if (['urgent', 'urgence', 'au plus vite', 'asap', 'prioritaire', 'rapidement'].some((w) => f.includes(w))) return 'HIGH'
  return 'NORMAL'
}

function suggestions(category: string, sub: string | null): string[] {
  if (category === Cat.simulator && sub === 'Permutation') return ['Confirmer la permutation', 'Informer les pilotes']
  if (category === Cat.simulator && sub === 'Annulation') return ['Informer les personnes concernées']
  if (category === Cat.simulator && (sub === 'Report' || sub === 'Reprogrammation')) return ['Proposer une nouvelle date']
  if (category === Cat.lineChecks && sub === 'Contrôle non reçu') return ['Relancer pour obtenir le document']
  return []
}
