import { isValidDay } from './dates'
import { CASE_STATUS, PRIORITY, type AnalysisResult, type CategoryDef } from './model'

// Validation stricte d'un résultat d'analyse AVANT affichage (quel que soit le moteur).
// Une valeur invalide est neutralisée (null) et signalée ; jamais inventée.

export class AnalysisValidationError extends Error {}

export function validateAnalysis(r: unknown, categories: CategoryDef[]): AnalysisResult {
  const res = r as AnalysisResult
  if (!res || typeof res !== 'object' || !Array.isArray(res.items)) throw new AnalysisValidationError('Réponse d’analyse invalide : liste des éléments absente.')
  const codes = new Set(categories.map((c) => c.code))
  for (const it of res.items) {
    if (typeof it.title !== 'string' || !it.title.trim()) throw new AnalysisValidationError('Élément sans titre.')
    const warn = (m: string) => { it.ambiguities = [...(it.ambiguities ?? []), m] }
    if (!codes.has(it.category)) { warn(`Catégorie inconnue « ${it.category} » : classée en Informations générales.`); it.category = 'INFORMATIONS' }
    if (!(it.status in CASE_STATUS)) { warn('Statut inconnu : « À traiter » retenu.'); it.status = 'TO_PROCESS' }
    if (!(it.priority in PRIORITY)) it.priority = 'NORMAL'
    it.people = Array.isArray(it.people) ? it.people.filter((p) => typeof p === 'string' && p.trim()) : []
    it.eventDates = (Array.isArray(it.eventDates) ? it.eventDates : []).filter((d) => { const ok = isValidDay(d); if (!ok) warn(`Date invalide ignorée : ${d}`); return ok })
    if (it.deadline && !isValidDay(it.deadline)) { warn(`Échéance invalide ignorée : ${it.deadline}`); it.deadline = null }
    it.tasks = (Array.isArray(it.tasks) ? it.tasks : []).filter((t) => typeof t.title === 'string' && t.title.trim()).map((t) => ({
      title: t.title.trim(), origin: t.origin === 'SUGGESTED' ? 'SUGGESTED' : 'EXPLICIT', dueDate: t.dueDate && isValidDay(t.dueDate) ? t.dueDate : null }))
    it.reminders = (Array.isArray(it.reminders) ? it.reminders : []).filter((rm) => {
      if (rm.type === 'RELATIVE') return (rm.offsetDays != null || rm.offsetHours != null)
      return !!rm.date && isValidDay(rm.date)
    })
    it.requiresConfirmation = true
  }
  return res
}
