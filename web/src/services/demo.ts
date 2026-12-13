import { addDays, dayOf } from '../core/dates'
import { Cat } from '../core/model'
import { parseSimCode } from '../core/rules'
import { uid } from '../core/text'
import { mutate } from '../store/store'
import type { AppData } from '../store/types'

// Données de DÉMONSTRATION entièrement FICTIVES (isDemo = true, badge DÉMO). Aucun pilote réel.

export function loadDemo() {
  const t = dayOf(new Date())
  const now = new Date().toISOString()
  const b = { createdAt: now, updatedAt: now, isDemo: true }
  const h = (text: string) => [{ at: now, text }]
  mutate((d: AppData) => {
    const c1 = uid(), c2 = uid(), c3 = uid(), c4 = uid(), c5 = uid()
    d.cases.unshift(
      { id: c1, ...b, title: 'Permutation Benali / Amrani', description: 'Le Cdt Benali souhaite permuter sa séance avec le Cdt Amrani.', summary: '', category: Cat.simulator, subcategory: 'Permutation', tags: [], people: ['Cdt Benali', 'Cdt Amrani'], eventDate: addDays(t, 8), eventTime: '13:40', dueDate: addDays(t, 5), priority: 'NORMAL', status: 'WAITING_CONFIRMATION', closedAt: null, memoIds: [], history: h('Créé (démo)'), progress: null },
      { id: c2, ...b, title: 'Récupération du Line Check du Cdt Karim', description: 'Document à récupérer.', summary: '', category: Cat.lineChecks, subcategory: 'Document à récupérer', tags: [], people: ['Cdt Karim'], eventDate: null, eventTime: null, dueDate: addDays(t, -1), priority: 'HIGH', status: 'TODO', closedAt: null, memoIds: [], history: h('Créé (démo)'), progress: null },
      { id: c3, ...b, title: 'Confirmation instructeur CRM', description: '', summary: '', category: Cat.groundCourses, subcategory: 'CRM', tags: [], people: [], eventDate: addDays(t, 3), eventTime: '08:30', dueDate: null, priority: 'NORMAL', status: 'WAITING_CONFIRMATION', closedAt: null, memoIds: [], history: h('Créé (démo)'), progress: null },
      { id: c4, ...b, title: "Vols d'évaluation – Cdt Ali", description: '', summary: '', category: Cat.evaluationFlights, subcategory: null, tags: [], people: ['Cdt Ali'], eventDate: null, eventTime: null, dueDate: null, priority: 'NORMAL', status: 'IN_PROGRESS', closedAt: null, memoIds: [], history: h('Créé (démo)'), progress: { completed: 3, total: 5 } },
      { id: c5, ...b, title: 'Requalification OPL Haddad', description: 'Programme adapté à valider.', summary: '', category: Cat.qualifications, subcategory: 'Requalification', tags: [], people: ['OPL Haddad'], eventDate: null, eventTime: null, dueDate: addDays(t, 12), priority: 'HIGH', status: 'BLOCKED', closedAt: null, memoIds: [], history: h('Créé (démo)'), progress: null }
    )
    const task = (title: string, caseId: string | null, cat: string | null, due: string | null, status: 'TODO' | 'IN_PROGRESS' | 'WAITING' | 'DONE' = 'TODO', origin: 'EXPLICIT' | 'SUGGESTED' = 'EXPLICIT') => ({
      id: uid(), ...b, title, description: '', caseId, category: cat, priority: 'NORMAL' as const, status, startDate: null, dueDate: due, dueTime: null,
      completedAt: status === 'DONE' ? now : null, recurrence: 'NONE' as const, subtasks: [], person: null, origin, listName: null, order: Date.now(), archived: false })
    d.tasks.unshift(
      task("Vérifier la disponibilité de l'instructeur", c1, Cat.simulator, t), task('Contacter la programmation', c1, Cat.simulator, addDays(t, 1)),
      task('Récupérer le Line Check du commandant Karim', c2, Cat.lineChecks, addDays(t, -1)), task("Confirmer l'instructeur", c3, Cat.groundCourses, addDays(t, 1), 'IN_PROGRESS'),
      task('Programmer les 2 vols restants', c4, Cat.evaluationFlights, null, 'WAITING'), task('Préparer la note de service SOP', null, Cat.documentation, addDays(t, 6)),
      task('Mettre à jour le tableau de suivi', null, Cat.administration, addDays(t, -3), 'DONE')
    )
    const at = (day: string, hh: number) => { const x = new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), hh); return x.toISOString() }
    d.reminders.unshift({ id: uid(), ...b, title: 'Permutation Benali / Amrani', entityType: 'CASE', entityId: c1, trigger: at(addDays(t, 5), 8), referenceDate: addDays(t, 8), offsetDays: -3, offsetHours: null, status: 'ACTIVE' })
    d.events.unshift(
      { id: uid(), ...b, title: 'Séance FFS – Benali', kind: 'SIMULATOR', category: Cat.simulator, date: addDays(t, 8), startTime: '13:40', endTime: '17:40', location: 'FFS B737', status: 'PLANNED', caseId: c1, person: 'Cdt Benali', notes: '', recurrence: 'NONE' },
      { id: uid(), ...b, title: 'Cours CRM', kind: 'GROUND_COURSE', category: Cat.groundCourses, date: addDays(t, 3), startTime: '08:30', endTime: '16:00', location: 'Salle B', status: 'PLANNED', caseId: c3, person: null, notes: '', recurrence: 'NONE' },
      { id: uid(), ...b, title: 'Réunion standardisation instructeurs', kind: 'MEETING', category: Cat.instructors, date: t, startTime: '14:00', endTime: '15:30', location: '', status: 'PLANNED', caseId: null, person: null, notes: '', recurrence: 'NONE' }
    )
    d.followUps.unshift({ id: uid(), ...b, subject: 'Confirmation de la permutation Benali', recipient: 'Programmation', service: 'Programmation PNT', requestDate: addDays(t, -2), nextDate: t, status: 'WAITING', caseId: c1, history: h('Demande envoyée (démo)') })
    for (const [first, last, rank] of [['Karim', 'Benali', 'CDB'], ['Yacine', 'Amrani', 'CDB'], ['Nadir', 'Karim', 'CDB'], ['Samir', 'Ali', 'CDB'], ['Lina', 'Haddad', 'OPL'], ['Rachid', 'Benalli', 'CDB']] as const)
      d.people.unshift({ id: uid(), ...b, firstName: first, lastName: last, employeeNumber: '', rank, role: 'Pilote', aircraftType: 'B737', contact: '', notes: '', tags: last === 'Amrani' ? ['Candidat TRI'] : [] })
    const lc = (name: string, last: string | null, planned: string | null, status: 'OK' | 'PROG' | 'PP' | 'LC_PAS' | 'A_PROG', obs = '') => ({ id: uid(), ...b, name, employeeNumber: '', base: 'ALG', population: 'CDB' as const, lastCheck: last, plannedDate: planned, status, observation: obs, checker: '', documentReceived: status === 'OK', history: [] })
    d.lineChecks.unshift(lc('PILOTE ALPHA', addDays(t, -300), addDays(t, -10), 'OK'), lc('PILOTE BRAVO', addDays(t, -330), addDays(t, 6), 'PROG'), lc('PILOTE CHARLIE', addDays(t, -340), null, 'PP', 'Report météo'),
      lc('PILOTE DELTA', addDays(t, -320), addDays(t, -20), 'LC_PAS', 'LC pas'), lc('PILOTE ECHO', addDays(t, -200), null, 'A_PROG'))
    const sim = (day: string, slot: number, code: string, instr: string, start: string, end: string) => {
      const c = parseSimCode(code)!
      return { id: uid(), ...b, date: day, slot, start, end, instructor: instr, code, kind: c.kind, crewNumber: c.crewNumber, lesson: c.lesson, participants: c.participants, simulator: 'FFS B737NG', site: 'ALG', status: 'SCHEDULED' as const, reason: '', history: [] }
    }
    const s1 = sim(addDays(t, -2), 1, 'PEQ 7 FBS 1', 'INSTR A', '05:20', '09:20'), s2 = sim(addDays(t, 1), 2, 'PEQ 7 FBS 2', 'INSTR B', '09:30', '13:30')
    const s3 = sim(addDays(t, 8), 3, 'CDB:BENALI+FO:ALPHA', 'INSTR C', '13:40', '17:40'), s4 = sim(addDays(t, 10), 3, 'CDB:AMRANI+FO:BRAVO', 'INSTR A', '13:40', '17:40')
    const s5 = sim(addDays(t, 2), 1, 'PEQ 8 FBS 1', 'INSTR B', '05:20', '09:20'), s6 = sim(addDays(t, 3), 4, 'PEQ 8 FBS 2', 'INSTR C', '18:00', '22:00')
    d.simSessions.unshift(s1, s2, s3, s4, s5, s6)
    d.peqs.unshift({ id: uid(), ...b, crew: 7, members: ['CDB STAGIAIRE UN', 'OPL STAGIAIRE DEUX'], notes: 'Composition fictive (démo).' },
      { id: uid(), ...b, crew: 8, members: ['CDB STAGIAIRE TROIS', 'OPL STAGIAIRE QUATRE'], notes: '' })
    d.simSwaps.unshift({ id: uid(), ...b, sessionAId: s3.id, sessionBId: s4.id, proposedDate: null, requestDate: addDays(t, -1), people: ['Cdt Benali', 'Cdt Amrani'], instructorOk: true, programmingOk: false, peopleOk: false, status: 'PENDING', notes: '', history: h('Demande de permutation (démo)') })
    const steps = (n: number, done: number) => Array.from({ length: n }, (_, k) => ({ n: k + 1, date: k < done ? addDays(t, -30 + k * 6) : null, instructor: k < done ? 'INSTR A' : '', status: (k < done ? 'DONE' : k === done ? 'PLANNED' : 'TODO') as 'DONE' | 'PLANNED' | 'TODO', comment: '' }))
    d.tracks.unshift(
      { id: uid(), ...b, type: 'EVAL', person: 'Cdt Ali', program: 'Programme fictif', startDate: addDays(t, -30), instructor: 'INSTR A', total: 5, steps: steps(5, 3), difficulties: '', bilan: '', status: 'ACTIVE' },
      { id: uid(), ...b, type: 'LINE', person: 'OPL Delta', program: 'LIFUS (démo)', startDate: addDays(t, -20), instructor: 'INSTR B', total: 8, steps: steps(8, 5), difficulties: '', bilan: '', status: 'ACTIVE' },
      { id: uid(), ...b, type: 'PL', person: 'Cdt Echo', program: 'Programme PL (démo)', startDate: addDays(t, -10), instructor: 'INSTR C', total: 6, steps: steps(6, 2), difficulties: '', bilan: '', status: 'ACTIVE' }
    )
    d.courses.unshift({ id: uid(), ...b, title: 'CRM récurrent', type: 'CRM', date: addDays(t, 3), time: '08:30', durationH: 7, instructor: '', participants: '12 PNT (démo)', location: 'Salle B', status: 'PREPARING',
      checklist: d.settings.groundChecklistTemplate.map((x, i) => ({ id: uid(), title: x, done: i < 2 })), notes: '' })
    d.projects.unshift({ id: uid(), ...b, title: 'Banque de questionnaires SOP', objective: 'Constituer une banque de questions SOP B737.', description: '', startDate: addDays(t, -40), dueDate: addDays(t, 45), priority: 'NORMAL', status: 'IN_PROGRESS',
      milestones: [{ id: uid(), title: 'Recenser les thèmes', date: addDays(t, -20), done: true }, { id: uid(), title: 'Rédiger 50 questions', date: addDays(t, 15), done: false }, { id: uid(), title: 'Relecture TRI', date: addDays(t, 40), done: false }], people: '', validations: 'Sous-direction formation', history: [] })
    d.notes.unshift({ id: uid(), ...b, title: 'Réunion standardisation (démo)', content: '# Points abordés\n- Rappel des SOP de briefing\n- [ ] Diffuser le compte rendu\n- [x] Réserver la salle', kind: 'MEETING', category: Cat.instructors, caseId: null, person: null, pinned: true, attachmentIds: [] })
    d.memos.unshift({ id: uid(), ...b, title: 'Mémo de démonstration', source: 'TEXT', audioId: null, audioMime: null, durationSec: 0, recordedAt: now,
      rawTranscript: "Simulateur, appeler la programmation demain à 10 heures. Il faut aussi confirmer la salle pour le cours CRM.", correctedTranscript: '', summary: '', status: 'TRANSCRIBED', analysis: null, caseIds: [], error: null, history: h('Créé (démo)') })
  }, { entityType: 'demo', action: 'Démo', detail: 'Données de démonstration chargées' })
}

export function clearDemo() {
  mutate((d: AppData) => {
    for (const k of Object.keys(d) as (keyof AppData)[]) {
      const v = d[k]
      if (Array.isArray(v)) (d as unknown as Record<string, unknown>)[k] = (v as { isDemo?: boolean }[]).filter((x) => !x.isDemo)
    }
  }, { entityType: 'demo', action: 'Démo', detail: 'Données de démonstration supprimées' })
}
