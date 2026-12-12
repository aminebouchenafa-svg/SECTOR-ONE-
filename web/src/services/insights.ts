import { addDays, daysBetween, type ISODay } from '../core/dates'
import { Cat, isOpenCase, isOpenTask, isWaitingCase, memoNeedsAttention, PRIORITY } from '../core/model'
import { fold, fuzzyContains } from '../core/text'
import { getData, list } from '../store/store'
import type { TrainingCase, Task } from '../store/types'

// Requêtes calculées sur les données RÉELLEMENT enregistrées (tableau de bord, briefing, assistant).

export interface Upcoming { kind: 'task' | 'case' | 'event' | 'followup' | 'reminder'; id: string; title: string; day: ISODay; time?: string | null; category?: string | null; route: string }

export function openTasks(): Task[] { return list('tasks').filter((t) => isOpenTask(t.status) && !t.archived) }
export function overdueTasks(today: ISODay) { return openTasks().filter((t) => t.dueDate && t.dueDate < today) }
export function todayTasks(today: ISODay) { return openTasks().filter((t) => t.dueDate === today) }
export function openCases(): TrainingCase[] { return list('cases').filter((c) => isOpenCase(c.status)) }
export function overdueCases(today: ISODay) { return openCases().filter((c) => c.dueDate && c.dueDate < today) }
export function waitingCases() { return openCases().filter((c) => isWaitingCase(c.status)) }
export function blockedCases() { return openCases().filter((c) => c.status === 'BLOCKED') }
export function waitingFollowUps() { return list('followUps').filter((f) => f.status === 'WAITING') }
export function dueFollowUps(today: ISODay) { return waitingFollowUps().filter((f) => f.nextDate && f.nextDate <= today) }
export function memosToProcess() { return list('memos').filter((m) => memoNeedsAttention(m.status)) }

const rankOf = (p: keyof typeof PRIORITY) => PRIORITY[p].rank

/** Priorités du jour : retard d'abord, puis priorité, puis échéance. */
export function priorities(today: ISODay, limit = 8): { id: string; title: string; kind: 'task' | 'case'; due: ISODay | null; overdue: boolean; priority: keyof typeof PRIORITY; category: string | null; route: string }[] {
  const items = [
    ...openTasks().filter((t) => t.dueDate && t.dueDate <= addDays(today, 2) || rankOf(t.priority) <= 1)
      .map((t) => ({ id: t.id, title: t.title, kind: 'task' as const, due: t.dueDate, overdue: !!t.dueDate && t.dueDate < today, priority: t.priority, category: t.category, route: t.caseId ? `/dossiers/${t.caseId}` : `/taches?t=${t.id}` })),
    ...openCases().filter((c) => (c.dueDate && c.dueDate <= addDays(today, 2)) || rankOf(c.priority) <= 1 || c.status === 'BLOCKED')
      .map((c) => ({ id: c.id, title: c.title, kind: 'case' as const, due: c.dueDate, overdue: !!c.dueDate && c.dueDate < today, priority: c.priority, category: c.category, route: `/dossiers/${c.id}` }))
  ]
  return items.sort((a, b) => Number(b.overdue) - Number(a.overdue) || rankOf(a.priority) - rankOf(b.priority) || (a.due ?? '9999').localeCompare(b.due ?? '9999')).slice(0, limit)
}

export function upcoming(today: ISODay, days: number): Upcoming[] {
  const end = addDays(today, days)
  const inRange = (d: ISODay | null) => !!d && d >= today && d <= end
  const out: Upcoming[] = []
  for (const t of openTasks()) if (inRange(t.dueDate)) out.push({ kind: 'task', id: t.id, title: t.title, day: t.dueDate!, time: t.dueTime, category: t.category, route: t.caseId ? `/dossiers/${t.caseId}` : '/taches' })
  for (const c of openCases()) {
    if (inRange(c.dueDate)) out.push({ kind: 'case', id: c.id, title: `Échéance : ${c.title}`, day: c.dueDate!, category: c.category, route: `/dossiers/${c.id}` })
  }
  for (const e of list('events')) if (e.status === 'PLANNED' && inRange(e.date)) out.push({ kind: 'event', id: e.id, title: e.title, day: e.date, time: e.startTime, category: e.category, route: `/agenda?d=${e.date}` })
  for (const f of waitingFollowUps()) if (inRange(f.nextDate)) out.push({ kind: 'followup', id: f.id, title: `Relance : ${f.subject}`, day: f.nextDate!, category: Cat.administration, route: '/relances' })
  return out.sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? ''))
}

export function categoryStats() {
  const cases = openCases(), tasks = openTasks()
  return getData().categories.filter((c) => c.active !== false).map((c) => ({
    def: c,
    cases: cases.filter((x) => x.category === c.code).length,
    tasks: tasks.filter((t) => t.category === c.code).length,
    urgent: cases.filter((x) => x.category === c.code && (rankOf(x.priority) <= 1 || x.status === 'BLOCKED')).length
  }))
}

// --- Morning Briefing ----------------------------------------------------------------------

export interface BriefingLine { count: number; text: string; route: string; tone: 'red' | 'orange' | 'yellow' | 'blue' | 'violet' }

export function briefingLines(today: ISODay): BriefingLine[] {
  const L: BriefingLine[] = []
  const add = (count: number, one: string, many: string, route: string, tone: BriefingLine['tone']) => { if (count > 0) L.push({ count, text: count === 1 ? one : many.replace('#', String(count)), route, tone }) }
  const swaps = list('simSwaps').filter((s) => ['REQUESTED', 'PENDING', 'CONFIRMED'].includes(s.status)).length
    + openCases().filter((c) => c.category === Cat.simulator && c.subcategory === 'Permutation' && isWaitingCase(c.status)).length
  add(overdueTasks(today).length, '1 tâche en retard', '# tâches en retard', '/taches?v=overdue', 'red')
  add(swaps, '1 permutation simulateur à confirmer', '# permutations simulateur à confirmer', '/simulateur?v=swaps', 'yellow')
  const lcMissing = list('lineChecks').filter((l) => l.status === 'LC_PAS').length + openCases().filter((c) => c.category === Cat.lineChecks && fold(c.title).includes('recuperation')).length
  add(lcMissing, '1 Line Check à récupérer', '# Line Checks à récupérer', '/line-checks?f=LC_PAS', 'orange')
  add(openCases().filter((c) => c.category === Cat.qualifications && isWaitingCase(c.status)).length, '1 dossier de qualification en attente', '# dossiers de qualification en attente', `/dossiers?cat=${Cat.qualifications}`, 'violet')
  add(dueFollowUps(today).length, '1 demande nécessitant une relance', '# demandes nécessitant une relance', '/relances', 'orange')
  add(blockedCases().length, '1 dossier bloqué', '# dossiers bloqués', '/dossiers?s=BLOCKED', 'red')
  add(todayTasks(today).length, "1 tâche prévue aujourd'hui", "# tâches prévues aujourd'hui", '/taches?v=today', 'blue')
  const evToday = list('events').filter((e) => e.status === 'PLANNED' && e.date === today).length
  add(evToday, "1 événement aujourd'hui", "# événements aujourd'hui", `/agenda?d=${today}`, 'blue')
  for (const c of list('courses')) {
    if (c.date && !['DONE', 'CANCELLED'].includes(c.status)) {
      const n = daysBetween(today, c.date)
      if (n >= 0 && n <= 3) L.push({ count: 1, text: `Cours « ${c.title} » ${n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : `dans ${n} jours`}`, route: '/cours-sol', tone: 'blue' })
    }
  }
  add(memosToProcess().length, '1 mémo à traiter', '# mémos à traiter', '/boite', 'violet')
  return L
}

// --- Recherche globale ------------------------------------------------------------------------

export interface SearchHit { type: string; icon: string; id: string; title: string; snippet: string; route: string; date?: string | null }

export function searchAll(q: string, filter: string | null = null): SearchHit[] {
  const query = q.trim()
  if (query.length < 2) return []
  const hits: SearchHit[] = []
  const snip = (text: string) => {
    const f = fold(text), i = f.indexOf(fold(query).split(' ')[0])
    return i < 0 ? text.slice(0, 110) : (i > 40 ? '…' : '') + text.slice(Math.max(0, i - 40), i + 90)
  }
  const test = (...fields: (string | null | undefined)[]) => fuzzyContains(fields.filter(Boolean).join(' \n '), query)
  const push = (type: string, icon: string, id: string, title: string, body: string, route: string, date?: string | null) => {
    if (!filter || filter === type) hits.push({ type, icon, id, title, snippet: snip(body || title), route, date })
  }
  for (const c of list('cases')) if (test(c.title, c.description, c.people.join(' '), c.tags.join(' '), c.subcategory, c.history.map((h) => h.text).join(' ')))
    push('Dossiers', 'folder', c.id, c.title, `${c.people.join(', ')} ${c.description}`, `/dossiers/${c.id}`, c.eventDate ?? c.dueDate)
  for (const t of list('tasks')) if (test(t.title, t.description, t.person)) push('Tâches', 'checkbox', t.id, t.title, t.description, t.caseId ? `/dossiers/${t.caseId}` : '/taches', t.dueDate)
  for (const n of list('notes')) if (test(n.title, n.content, n.person)) push('Notes', 'note', n.id, n.title || 'Note', n.content, `/notes/${n.id}`, n.updatedAt.slice(0, 10))
  for (const m of list('memos')) if (test(m.title, m.correctedTranscript, m.rawTranscript, m.summary)) push('Mémos', 'mic', m.id, m.title, m.correctedTranscript || m.rawTranscript, `/memos/${m.id}`, m.recordedAt.slice(0, 10))
  for (const p of list('people')) if (test(p.firstName, p.lastName, p.employeeNumber, p.notes, p.tags.join(' '), p.role)) push('Personnel', 'person', p.id, `${p.rank} ${p.firstName} ${p.lastName}`.trim(), p.notes, `/personnel/${p.id}`)
  for (const e of list('events')) if (test(e.title, e.notes, e.location)) push('Agenda', 'calendar', e.id, e.title, e.notes, `/agenda?d=${e.date}`, e.date)
  for (const f of list('followUps')) if (test(f.subject, f.recipient, f.service)) push('Relances', 'reply', f.id, f.subject, f.recipient, '/relances', f.nextDate)
  for (const l of list('lineChecks')) if (test(l.name, l.observation, l.employeeNumber)) push('Line Checks', 'seal', l.id, l.name, l.observation, `/line-checks?q=${encodeURIComponent(l.name)}`, l.plannedDate)
  for (const s of list('simSessions')) if (test(s.code, s.instructor, s.participants.join(' '))) push('Simulateur', 'gauge', s.id, s.code, s.instructor, `/simulateur?d=${s.date}`, s.date)
  for (const t of list('tracks')) if (test(t.person, t.program, t.bilan, t.difficulties)) push('Suivis', 'route', t.id, `${t.person} (${t.type === 'EVAL' ? "vols d'évaluation" : t.type === 'PL' ? 'instruction PL' : 'instruction en ligne'})`, t.bilan, `/suivi/${t.type.toLowerCase()}/${t.id}`)
  for (const c of list('courses')) if (test(c.title, c.type, c.instructor, c.participants)) push('Cours au sol', 'cap', c.id, c.title, c.participants, '/cours-sol', c.date)
  for (const p of list('projects')) if (test(p.title, p.objective, p.description)) push('Projets', 'hammer', p.id, p.title, p.objective, '/projets', p.dueDate)
  for (const d of list('documents')) if (test(d.title, d.type, d.notes, d.source)) push('Documentation', 'doc', d.id, d.title, `${d.type} ${d.edition} ${d.revision}`, '/documentation')
  return hits
}

// --- Indicateurs du tableau de bord (toujours calculés sur les données enregistrées) -----------

export function dashboardStats(today: ISODay) {
  const cases = openCases(), tasks = list('tasks')
  const sims = list('simSessions').filter((s) => s.status !== 'CANCELLED')
  const in30 = addDays(today, 30), in7 = addDays(today, 7)
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const done30 = tasks.filter((t) => t.completedAt && t.completedAt >= since30).length
  const open = openTasks().length
  const lcs = list('lineChecks')
  const tracks = list('tracks').filter((t) => t.type === 'EVAL' && t.status === 'ACTIVE')
  const byCat = (code: string) => cases.filter((c) => c.category === code).length
  return {
    priorities: priorities(today, 50).length,
    tasks: open,
    simUpcoming: sims.filter((s) => s.date >= today && s.date <= in7).length,
    cases: cases.length,
    evalActive: tracks.length,
    lineChecks: lcs.length,
    completion: done30 + open > 0 ? Math.round((done30 / (done30 + open)) * 100) : null,
    activity: [
      { label: 'QT / Requalif.', value: byCat(Cat.qualifications), color: 'var(--chart)' },
      { label: 'Line Checks', value: byCat(Cat.lineChecks) + lcs.filter((l) => l.status !== 'OK').length, color: 'var(--chart2)' },
      { label: 'Simulateur', value: byCat(Cat.simulator), color: '#22D3EE' },
      { label: 'Cours au sol', value: byCat(Cat.groundCourses) + list('courses').filter((c) => !['DONE', 'CANCELLED'].includes(c.status)).length, color: '#A78BFA' }
    ],
    deadlines: [
      { label: 'QT / Simulateur', icon: 'plane', value: sims.filter((s) => s.date >= today && s.date <= in30).length + cases.filter((c) => c.category === Cat.simulator && c.eventDate && c.eventDate >= today && c.eventDate <= in30).length },
      { label: 'Line Check', icon: 'shield', value: lcs.filter((l) => l.plannedDate && l.plannedDate >= today && l.plannedDate <= in30).length + cases.filter((c) => c.category === Cat.lineChecks && c.dueDate && c.dueDate <= in30).length },
      { label: 'Requalification', icon: 'rosette', value: cases.filter((c) => c.category === Cat.qualifications && ((c.dueDate && c.dueDate <= in30) || (c.eventDate && c.eventDate <= in30))).length },
      { label: 'Cours au sol', icon: 'cap', value: list('courses').filter((c) => c.date && c.date >= today && c.date <= in30 && c.status !== 'CANCELLED').length }
    ],
    crews: { ok: lcs.filter((l) => l.status === 'OK').length, toSchedule: lcs.filter((l) => l.status === 'A_PROG' || l.status === 'PROG').length, toReschedule: lcs.filter((l) => l.status === 'PP' || l.status === 'LC_PAS').length },
    simToday: sims.filter((s) => s.date === today).length,
    simNext: sims.filter((s) => s.date > today && s.date <= in7).length,
    swapsPending: list('simSwaps').filter((s) => ['REQUESTED', 'PENDING', 'CONFIRMED'].includes(s.status)).length
  }
}

/** Activité des 7 derniers jours : éléments créés ou terminés par jour (journal d'activité). */
export function last7Days(today: ISODay) {
  const acts = getData().activity
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6)
    return { day, value: acts.filter((a) => a.at.slice(0, 10) === day).length }
  })
}

/** Prochaine activité datée (événement ou séance simulateur). */
export function nextActivity(today: ISODay) {
  const now = new Date()
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  const later = (d: ISODay, t: string | null) => d > today || (d === today && (!t || t >= hhmm))
  const ev = list('events').filter((e) => e.status === 'PLANNED' && later(e.date, e.startTime)).map((e) => ({ title: e.title, sub: e.person ?? e.location ?? '', day: e.date, time: e.startTime, route: `/agenda?d=${e.date}`, icon: 'calendar' }))
  const sm = list('simSessions').filter((s) => s.status !== 'CANCELLED' && later(s.date, s.start)).map((s) => ({ title: `Simulateur – ${s.code}`, sub: s.participants.join(' / ') || s.instructor, day: s.date, time: s.start, route: `/simulateur?d=${s.date}`, icon: 'plane' }))
  return [...ev, ...sm].sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? ''))[0] ?? null
}
