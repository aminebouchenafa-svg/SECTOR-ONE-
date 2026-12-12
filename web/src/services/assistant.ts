import { addDays, frShort, type ISODay } from '../core/dates'
import { Cat, CASE_STATUS, isOpenCase } from '../core/model'
import { fold } from '../core/text'
import { list } from '../store/store'
import { blockedCases, briefingLines, dueFollowUps, openCases, overdueTasks, priorities, searchAll, todayTasks, upcoming, waitingFollowUps } from './insights'

// Assistant LOCAL par règles : il répond UNIQUEMENT à partir des données enregistrées,
// avec des liens vers les éléments sources. Ce n'est PAS une intelligence artificielle.

export interface Answer { text: string; links: { label: string; route: string }[] }

const L = (label: string, route: string) => ({ label, route })

export function ask(question: string, today: ISODay): Answer {
  const q = fold(question)
  const has = (...w: string[]) => w.some((x) => q.includes(x))

  if (has('aujourd', 'faire aujourd', 'ma journee')) {
    const t = todayTasks(today), o = overdueTasks(today), ev = list('events').filter((e) => e.date === today && e.status === 'PLANNED')
    if (!t.length && !o.length && !ev.length) return { text: "Rien n'est enregistré pour aujourd'hui (ni tâche, ni événement, ni retard).", links: [] }
    return { text: `Aujourd'hui : ${t.length} tâche(s) prévue(s), ${o.length} en retard, ${ev.length} événement(s).`,
      links: [...o.map((x) => L(`⏰ ${x.title}`, '/taches?v=overdue')), ...t.map((x) => L(x.title, '/taches?v=today')), ...ev.map((e) => L(`📅 ${e.title}`, `/agenda?d=${today}`))] }
  }
  if (has('priorit', 'urgent')) {
    const p = priorities(today, 10)
    return { text: p.length ? `${p.length} priorité(s), retards en premier :` : 'Aucune priorité enregistrée.', links: p.map((x) => L(`${x.overdue ? '⏰ ' : ''}${x.title}`, x.route)) }
  }
  if (has('permutation')) {
    const sw = list('simSwaps').filter((s) => ['REQUESTED', 'PENDING', 'CONFIRMED'].includes(s.status))
    const cs = openCases().filter((c) => c.subcategory === 'Permutation')
    return { text: sw.length + cs.length ? `${sw.length} permutation(s) dans le module Simulateur et ${cs.length} dossier(s) de permutation ouverts.` : 'Aucune permutation en attente enregistrée.',
      links: [...sw.map((s) => L(`Permutation du ${frShort(s.requestDate)} – ${s.people.join(', ') || 'sans nom'}`, '/simulateur?v=swaps')), ...cs.map((c) => L(c.title, `/dossiers/${c.id}`))] }
  }
  if (has('line check', 'lc ') && has('recu', 'manqu', 'pas')) {
    const lc = list('lineChecks').filter((l) => l.status === 'LC_PAS')
    return { text: lc.length ? `${lc.length} Line Check(s) marqué(s) « LC non reçu ».` : 'Aucun Line Check marqué « non reçu ».', links: lc.map((l) => L(l.name, `/line-checks?q=${encodeURIComponent(l.name)}`)) }
  }
  if (has('vols d\'evaluation', 'vol d\'evaluation', 'vols d evaluation', 'evaluation')) {
    const t = list('tracks').filter((x) => x.type === 'EVAL' && x.status === 'ACTIVE')
    const rem = t.map((x) => ({ x, left: x.steps.filter((s) => s.status !== 'DONE' && s.status !== 'CANCELLED').length })).filter((y) => y.left > 0)
    return { text: rem.length ? `${rem.length} pilote(s) ont encore des vols d'évaluation enregistrés comme non effectués.` : "Aucun vol d'évaluation restant enregistré.",
      links: rem.map(({ x, left }) => L(`${x.person} : ${left} vol(s) restant(s)`, `/suivi/eval/${x.id}`)) }
  }
  if (has('relance', 'demande', 'programmation') && !has('activite')) {
    const target = has('programmation') ? 'programmation' : null
    const f = waitingFollowUps().filter((x) => !target || fold(x.recipient + ' ' + x.service + ' ' + x.subject).includes(target))
    const due = dueFollowUps(today).length
    return { text: f.length ? `${f.length} demande(s) en attente de réponse${target ? ` (programmation)` : ''}, dont ${due} à relancer.` : 'Aucune demande en attente enregistrée.',
      links: f.map((x) => L(`${x.subject} – ${x.recipient || 'destinataire non précisé'}${x.nextDate ? ` (relance ${frShort(x.nextDate)})` : ''}`, '/relances')) }
  }
  if (has('bloque')) {
    const b = blockedCases()
    return { text: b.length ? `${b.length} dossier(s) bloqué(s).` : 'Aucun dossier bloqué.', links: b.map((c) => L(c.title, `/dossiers/${c.id}`)) }
  }
  if (has('cours au sol', 'cours') && has('mois', 'prevu', 'semaine')) {
    const end = addDays(today, has('semaine') ? 7 : 31)
    const c = list('courses').filter((x) => x.date && x.date >= today && x.date <= end && x.status !== 'CANCELLED')
    return { text: c.length ? `${c.length} cours au sol prévu(s) d'ici le ${frShort(end)}.` : 'Aucun cours au sol enregistré sur cette période.', links: c.map((x) => L(`${x.title} – ${frShort(x.date!)}`, '/cours-sol')) }
  }
  if (has('projet')) {
    const p = list('projects').filter((x) => x.status !== 'DONE')
    return { text: p.length ? `${p.length} projet(s) non terminé(s).` : 'Aucun projet en cours.', links: p.map((x) => L(`${x.title}${x.dueDate ? ` (échéance ${frShort(x.dueDate)})` : ''}`, '/projets')) }
  }
  if (has('resume', 'activite', 'semaine') && !has('oublier')) {
    const from = addDays(today, -7)
    const acts = list('cases').filter((c) => c.createdAt.slice(0, 10) >= from).length
    const done = list('tasks').filter((t) => t.completedAt && t.completedAt.slice(0, 10) >= from).length
    const memos = list('memos').filter((m) => m.recordedAt.slice(0, 10) >= from).length
    return { text: `Sur les 7 derniers jours : ${acts} dossier(s) créé(s), ${done} tâche(s) terminée(s), ${memos} mémo(s) enregistré(s). Dossiers ouverts : ${openCases().length}.`, links: [L('Voir les rapports', '/rapports')] }
  }
  if (has('oublier', 'risque')) {
    const u = upcoming(today, 7)
    const lines = briefingLines(today)
    return { text: `Cette semaine : ${u.length} échéance(s) ou événement(s). Points d'attention : ${lines.map((l) => l.text).join(' ; ') || 'aucun'}.`, links: u.map((x) => L(`${frShort(x.day)} – ${x.title}`, x.route)) }
  }
  // « Qu'est-ce que j'ai noté concernant X ? » / « Retrouve mes mémos concernant Y »
  const m = /(?:concernant|sur|au sujet de|a propos de|pour)\s+(?:le |la |les |l')?(?:commandant |cdt |copilote |opl )?(.+?)\s*\??$/.exec(q)
  const term = m?.[1]?.trim() ?? question.trim()
  const hits = searchAll(term).slice(0, 20)
  if (hits.length) return { text: `${hits.length} élément(s) enregistré(s) correspondent à « ${term} ».`, links: hits.map((h) => L(`${h.type} · ${h.title}`, h.route)) }
  const statusHint = Object.values(CASE_STATUS).map((s) => s.label).join(', ')
  return { text: `Je n'ai trouvé aucune information enregistrée pour cette question. Je réponds uniquement à partir de vos données (dossiers, tâches, mémos, relances…). Statuts possibles : ${statusHint}.`, links: [] }
}

export const SAMPLE_QUESTIONS = [
  "Qu'est-ce que je dois faire aujourd'hui ?", 'Quelles sont mes priorités ?', 'Quelles permutations sont en attente ?', "Quels Line Checks n'ai-je pas reçus ?",
  "Quels pilotes ont encore des vols d'évaluation à effectuer ?", "Quelles demandes ai-je envoyées à la programmation ?", 'Quels dossiers sont bloqués ?',
  'Fais-moi un résumé de mon activité cette semaine.', 'Quels cours au sol sont prévus ce mois-ci ?', 'Quels projets dois-je terminer ?', "Qu'est-ce que je risque d'oublier cette semaine ?"
]

export const isCaseOpen = isOpenCase
export { Cat }
