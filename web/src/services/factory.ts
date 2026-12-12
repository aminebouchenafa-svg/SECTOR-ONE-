import type { AnalysisItem, EventKind } from '../core/model'
import { Cat } from '../core/model'
import { reminderTrigger } from '../core/rules'
import { byId, create, getData, mutate, update } from '../store/store'
import type { Memo, TrainingCase } from '../store/types'

// Création des éléments VALIDÉS par l'utilisateur à partir d'une analyse.
// Rien n'est créé sans cet appel explicite depuis l'écran de validation.

export interface ItemDecision {
  accept: boolean
  /** Dossier existant à mettre à jour (au lieu d'en créer un nouveau). */
  targetCaseId: string | null
  taskIdx: Set<number>
  reminderIdx: Set<number>
  createEvents: boolean
  createTrack: boolean
  applyStatus: boolean
}

export function defaultDecision(item: AnalysisItem): ItemDecision {
  return {
    accept: true,
    targetCaseId: null,
    // Actions dictées cochées, suggestions DÉCOCHÉES par défaut.
    taskIdx: new Set(item.tasks.map((t, i) => (t.origin === 'EXPLICIT' ? i : -1)).filter((i) => i >= 0)),
    reminderIdx: new Set(item.reminders.map((_, i) => i)),
    createEvents: item.eventDates.length > 0 && item.kind !== 'INFORMATION',
    createTrack: item.category === Cat.evaluationFlights && !!item.progress && item.people.length > 0,
    applyStatus: true
  }
}

export function eventKindFor(category: string): EventKind {
  switch (category) {
    case Cat.simulator: return 'SIMULATOR'
    case Cat.groundCourses: return 'GROUND_COURSE'
    case Cat.evaluationFlights: return 'EVALUATION_FLIGHT'
    case Cat.lineChecks: return 'LINE_CHECK'
    case Cat.lineTraining: case Cat.plTraining: return 'INSTRUCTION_FLIGHT'
    case Cat.qualifications: return 'QUALIFICATION'
    case Cat.administration: return 'MEETING'
    default: return 'OTHER'
  }
}

export function applyItem(item: AnalysisItem, dec: ItemDecision, memo: Memo | null): string | null {
  if (!dec.accept) return null
  const d = getData()
  const stamp = new Date().toISOString()
  const source = memo ? `Mémo « ${memo.title} »` : 'Saisie'
  let caseId: string

  if (dec.targetCaseId && byId('cases', dec.targetCaseId)) {
    const c = byId('cases', dec.targetCaseId)!
    caseId = c.id
    const patch: Partial<TrainingCase> = {
      people: [...new Set([...c.people, ...item.people])],
      memoIds: memo ? [...new Set([...c.memoIds, memo.id])] : c.memoIds,
      history: [...c.history, { at: stamp, text: `${source} : ${item.sourceExcerpt || item.title}` }],
      description: c.description ? c.description : item.sourceExcerpt
    }
    if (dec.applyStatus && item.status !== c.status) {
      patch.status = item.status
      patch.history!.push({ at: stamp, text: `Statut : ${c.status} → ${item.status}` })
      if (['DONE', 'CANCELLED'].includes(item.status)) patch.closedAt = stamp
    }
    if (item.eventDates[0] && item.eventDates[0] !== c.eventDate) {
      patch.history!.push({ at: stamp, text: `Date de l'événement : ${c.eventDate ?? '—'} → ${item.eventDates[0]}` })
      patch.eventDate = item.eventDates[0]
    }
    if (item.deadline && !c.dueDate) patch.dueDate = item.deadline
    if (item.progress) patch.progress = item.progress
    update('cases', c.id, patch, `Mise à jour depuis ${source}`)
  } else {
    const c = create('cases', {
      title: item.title, description: item.sourceExcerpt, summary: '', category: item.category, subcategory: item.subcategory,
      tags: [], people: item.people, eventDate: item.eventDates[0] ?? null, eventTime: item.eventTime, dueDate: item.deadline,
      priority: item.priority, status: item.status, closedAt: null, memoIds: memo ? [memo.id] : [],
      history: [{ at: stamp, text: `Créé depuis ${source}` }, ...item.ambiguities.map((a) => ({ at: stamp, text: `À vérifier : ${a}` }))],
      progress: item.progress
    })
    caseId = c.id
  }

  item.tasks.forEach((t, i) => {
    if (!dec.taskIdx.has(i)) return
    create('tasks', { title: t.title, description: '', caseId, category: item.category, priority: item.priority, status: 'TODO', startDate: null,
      dueDate: t.dueDate, dueTime: null, completedAt: null, recurrence: 'NONE', subtasks: [], person: item.people[0] ?? null, origin: t.origin,
      listName: null, order: Date.now(), archived: false })
  })

  const opts = { defaultHour: d.settings.defaultReminderHour, defaultMinute: 0 }
  item.reminders.forEach((r, i) => {
    if (!dec.reminderIdx.has(i)) return
    const trig = reminderTrigger(r, opts, item.eventDates[0] ?? null, item.eventTime)
    if (!trig) return
    create('reminders', { title: item.title, entityType: 'CASE', entityId: caseId, trigger: trig.toISOString(),
      referenceDate: r.type === 'RELATIVE' ? (r.referenceDate ?? item.eventDates[0] ?? null) : null,
      offsetDays: r.offsetDays ?? null, offsetHours: r.offsetHours ?? null, status: 'ACTIVE' })
  })

  if (dec.createEvents) {
    for (const day of item.eventDates) {
      create('events', { title: item.title, kind: eventKindFor(item.category), category: item.category, date: day, startTime: item.eventTime, endTime: null,
        location: '', status: item.status === 'CANCELLED' ? 'CANCELLED' : 'PLANNED', caseId, person: item.people[0] ?? null, notes: '', recurrence: 'NONE' })
    }
  }

  if (item.followUp) {
    create('followUps', { subject: item.followUp.subject || item.title, recipient: item.followUp.recipient ?? '', service: '',
      requestDate: item.followUp.requestDate ?? stamp.slice(0, 10), nextDate: item.followUp.followUpDate, status: 'WAITING', caseId,
      history: [{ at: stamp, text: `Demande enregistrée (${source})` }] })
  }

  if (dec.createTrack && item.progress && item.people[0]) {
    const total = item.progress.total
    const existing = d.tracks.find((t) => !t.deleted && t.type === 'EVAL' && t.person === item.people[0])
    const steps = Array.from({ length: total }, (_, k) => ({ n: k + 1, date: null, instructor: '', status: k < item.progress!.completed ? 'DONE' as const : 'TODO' as const, comment: '' }))
    if (existing) update('tracks', existing.id, { steps: existing.steps.map((s, k) => (k < item.progress!.completed && s.status !== 'DONE' ? { ...s, status: 'DONE' as const } : s)) }, 'Progression déclarée mise à jour')
    else create('tracks', { type: 'EVAL', person: item.people[0], program: '', startDate: null, instructor: '', total, steps, difficulties: '', bilan: '', status: 'ACTIVE' })
  }

  // Personnes : ajout à la liste du personnel seulement si inconnues (jamais de fusion automatique).
  for (const name of item.people) {
    const last = name.split(' ').pop() ?? name
    const known = d.people.some((p) => !p.deleted && p.lastName.toLowerCase() === last.toLowerCase())
    if (!known) {
      const rank = name.includes(' ') ? name.split(' ')[0] : ''
      create('people', { firstName: '', lastName: last, employeeNumber: '', rank, role: '', aircraftType: 'B737', contact: '', notes: '', tags: [] }, { log: false })
    }
  }
  return caseId
}

export function markMemo(memoId: string, caseIds: string[]) {
  const m = byId('memos', memoId)
  if (!m) return
  update('memos', memoId, { status: 'VALIDATED', caseIds: [...new Set([...m.caseIds, ...caseIds])], history: [...m.history, { at: new Date().toISOString(), text: `Validé : ${caseIds.length} dossier(s)` }] }, 'Mémo validé')
}

/** Désactive les rappels d'un dossier (après confirmation, ex. séance annulée). */
export function disableRemindersFor(entityId: string) {
  mutate((d) => { for (const r of d.reminders) if (r.entityId === entityId && r.status === 'ACTIVE') { r.status = 'DISABLED'; r.updatedAt = new Date().toISOString() } })
}

/** Recalcule les rappels relatifs quand la date de référence change (après confirmation). */
export function shiftRelativeReminders(entityId: string, oldRef: string, newRef: string) {
  mutate((d) => {
    for (const r of d.reminders) {
      if (r.entityId !== entityId || !r.referenceDate || r.status !== 'ACTIVE') continue
      if (r.referenceDate !== oldRef) continue
      const t = new Date(r.trigger)
      const diff = Math.round((Date.UTC(+newRef.slice(0, 4), +newRef.slice(5, 7) - 1, +newRef.slice(8, 10)) - Date.UTC(+oldRef.slice(0, 4), +oldRef.slice(5, 7) - 1, +oldRef.slice(8, 10))) / 86_400_000)
      t.setDate(t.getDate() + diff)
      r.trigger = t.toISOString(); r.referenceDate = newRef; r.updatedAt = new Date().toISOString()
    }
  }, { entityType: 'reminders', entityId, action: 'Recalcul', detail: `Rappels recalculés (${oldRef} → ${newRef})` })
}
