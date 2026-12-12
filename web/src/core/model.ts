import type { ISODay } from './dates'

// Énumérations métier et catalogue des catégories (cahier des charges §11–§13).

export type CaseStatus = 'DRAFT' | 'TO_PROCESS' | 'TODO' | 'SCHEDULED' | 'IN_PROGRESS' | 'WAITING_RESPONSE' | 'WAITING_CONFIRMATION'
  | 'WAITING_VALIDATION' | 'TO_FOLLOW_UP' | 'TO_RESCHEDULE' | 'BLOCKED' | 'DONE' | 'CANCELLED' | 'ARCHIVED'

export const CASE_STATUS: Record<CaseStatus, { label: string; icon: string; tone: Tone }> = {
  DRAFT: { label: 'Brouillon', icon: '✎', tone: 'grey' },
  TO_PROCESS: { label: 'À traiter', icon: '◌', tone: 'blue' },
  TODO: { label: 'À faire', icon: '○', tone: 'blue' },
  SCHEDULED: { label: 'Programmé', icon: '◷', tone: 'blue' },
  IN_PROGRESS: { label: 'En cours', icon: '◐', tone: 'violet' },
  WAITING_RESPONSE: { label: 'En attente de réponse', icon: '⧗', tone: 'yellow' },
  WAITING_CONFIRMATION: { label: 'En attente de confirmation', icon: '⧗', tone: 'yellow' },
  WAITING_VALIDATION: { label: 'En attente de validation', icon: '⧗', tone: 'yellow' },
  TO_FOLLOW_UP: { label: 'À relancer', icon: '↻', tone: 'orange' },
  TO_RESCHEDULE: { label: 'À reprogrammer', icon: '⇄', tone: 'orange' },
  BLOCKED: { label: 'Bloqué', icon: '⛔', tone: 'red' },
  DONE: { label: 'Terminé', icon: '✓', tone: 'green' },
  CANCELLED: { label: 'Annulé', icon: '✕', tone: 'grey' },
  ARCHIVED: { label: 'Archivé', icon: '▣', tone: 'grey' }
}
export const isOpenCase = (s: CaseStatus) => s !== 'DONE' && s !== 'CANCELLED' && s !== 'ARCHIVED'
export const isWaitingCase = (s: CaseStatus) => ['WAITING_RESPONSE', 'WAITING_CONFIRMATION', 'WAITING_VALIDATION', 'TO_FOLLOW_UP'].includes(s)

export type Tone = 'red' | 'orange' | 'yellow' | 'blue' | 'green' | 'violet' | 'grey'

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'WAITING' | 'DONE' | 'CANCELLED'
export const TASK_STATUS: Record<TaskStatus, { label: string; icon: string; tone: Tone }> = {
  TODO: { label: 'À faire', icon: '○', tone: 'blue' },
  IN_PROGRESS: { label: 'En cours', icon: '◐', tone: 'violet' },
  WAITING: { label: 'En attente', icon: '⧗', tone: 'yellow' },
  DONE: { label: 'Terminé', icon: '✓', tone: 'green' },
  CANCELLED: { label: 'Annulé', icon: '✕', tone: 'grey' }
}
export const isOpenTask = (s: TaskStatus) => s !== 'DONE' && s !== 'CANCELLED'

export type Priority = 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW'
export const PRIORITY: Record<Priority, { label: string; rank: number; icon: string; tone: Tone }> = {
  CRITICAL: { label: 'Critique', rank: 0, icon: '‼', tone: 'red' },
  HIGH: { label: 'Haute', rank: 1, icon: '!', tone: 'orange' },
  NORMAL: { label: 'Normale', rank: 2, icon: '·', tone: 'blue' },
  LOW: { label: 'Faible', rank: 3, icon: '↓', tone: 'grey' }
}

export type ItemOrigin = 'EXPLICIT' | 'SUGGESTED'
export type ReminderKind = 'ABSOLUTE' | 'RELATIVE' | 'FOLLOW_UP'

export type MemoStatus = 'RECORDED' | 'TRANSCRIBED' | 'AWAITING_VALIDATION' | 'VALIDATED' | 'KEPT_WITHOUT_ANALYSIS' | 'ANALYSIS_FAILED'
export const MEMO_STATUS: Record<MemoStatus, { label: string; icon: string; tone: Tone }> = {
  RECORDED: { label: 'Enregistré – à transcrire', icon: '●', tone: 'orange' },
  TRANSCRIBED: { label: 'Texte prêt – à analyser', icon: '◌', tone: 'blue' },
  AWAITING_VALIDATION: { label: 'À valider', icon: '⧗', tone: 'yellow' },
  VALIDATED: { label: 'Traité', icon: '✓', tone: 'green' },
  KEPT_WITHOUT_ANALYSIS: { label: 'Conservé sans analyse', icon: '▣', tone: 'grey' },
  ANALYSIS_FAILED: { label: 'Échec analyse', icon: '!', tone: 'red' }
}
export const memoNeedsAttention = (s: MemoStatus) => s !== 'VALIDATED' && s !== 'KEPT_WITHOUT_ANALYSIS'

export type EventKind = 'SIMULATOR' | 'GROUND_COURSE' | 'INSTRUCTION_FLIGHT' | 'EVALUATION_FLIGHT' | 'LINE_CHECK' | 'MEETING'
  | 'DEADLINE' | 'FOLLOW_UP' | 'QUALIFICATION' | 'REMINDER' | 'OTHER'
export const EVENT_KIND: Record<EventKind, string> = {
  SIMULATOR: 'Séance simulateur', GROUND_COURSE: 'Cours au sol', INSTRUCTION_FLIGHT: "Vol d'instruction",
  EVALUATION_FLIGHT: "Vol d'évaluation", LINE_CHECK: 'Line Check', MEETING: 'Réunion', DEADLINE: 'Échéance',
  FOLLOW_UP: 'Relance', QUALIFICATION: 'Qualification', REMINDER: 'Rappel', OTHER: 'Autre'
}

// ---------------------------------------------------------------------------
// Catégories

export const Cat = {
  simulator: 'SIMULATEUR', lineTraining: 'INSTRUCTION_LIGNE', plTraining: 'INSTRUCTION_PL', evaluationFlights: 'VOLS_EVALUATION',
  lineChecks: 'LINE_CHECKS', groundCourses: 'COURS_SOL', instructors: 'INSTRUCTEURS', qualifications: 'QUALIFICATIONS',
  flightSafety: 'SECURITE_VOLS', documentation: 'DOCUMENTATION', administration: 'ADMINISTRATION', projects: 'PROJETS', general: 'INFORMATIONS'
} as const

export interface CategoryDef {
  code: string
  name: string
  color: string
  icon: string
  subcategories: string[]
  keywords: Record<string, number>
  active?: boolean
  sortOrder?: number
}

export const CATEGORY_CATALOG: CategoryDef[] = [
  { code: Cat.simulator, name: 'Simulateur / FSTD', color: '#3B82F6', icon: 'gauge',
    subcategories: ['Programmation', 'Permutation', 'Annulation', 'Report', 'Reprogrammation', 'OPC', 'LPC', 'QT', 'ZFTT', 'Recurrent Training', 'Recyclage',
      'Maintien de compétences', 'Remédiation', 'Entraînement ciblé', 'Requalification', 'Disponibilité instructeur', 'Disponibilité simulateur', 'Panne FSTD', 'Maintenance FSTD', 'Autres'],
    keywords: { simulateur: 3, simu: 3, fstd: 3, ffs: 3, seance: 2, permutation: 3, permuter: 3, opc: 3, lpc: 3, zftt: 3, recurrent: 2, slot: 1.5 } },
  { code: Cat.lineTraining, name: 'Instruction en ligne', color: '#14B8A6', icon: 'plane',
    subcategories: ['AEL', 'LIFUS', 'Mise en ligne', 'Suivi des stagiaires', 'Affectation instructeur', 'Progression', 'Difficultés', 'Vol supplémentaire', 'Prolongation', "Fin d'instruction", 'Bilan', 'Reprogrammation'],
    keywords: { 'instruction en ligne': 4, lifus: 4, ael: 3, 'mise en ligne': 4, stagiaire: 2 } },
  { code: Cat.plTraining, name: 'Instruction PL', color: '#8B5CF6', icon: 'shield',
    subcategories: ['Programmation', 'Suivi individuel', 'Affectation instructeur', 'Progression', 'Évaluation', 'Difficultés', 'Bilan', 'Validation'],
    keywords: { 'instruction pl': 5, pl: 1.5 } },
  { code: Cat.evaluationFlights, name: "Vols d'évaluation", color: '#F59E0B', icon: 'checklist',
    subcategories: ["Vol d'évaluation 1", "Vol d'évaluation 2", "Vol d'évaluation 3", "Vol d'évaluation 4", "Vol d'évaluation 5", 'Vol supplémentaire', 'Bilan final', 'Validation', 'Reprogrammation'],
    keywords: { "vol d'evaluation": 5, "vols d'evaluation": 5, 'vol d evaluation': 5, 'vols d evaluation': 5, evaluation: 1.5 } },
  { code: Cat.lineChecks, name: 'Line Checks', color: '#6366F1', icon: 'seal',
    subcategories: ['Contrôle effectué', 'Contrôle programmé', 'Contrôle à programmer', 'Contrôle à reprogrammer', 'Contrôle non reçu', 'Contrôle reporté', 'Contrôle annulé', 'Document à récupérer', 'Échéance à surveiller'],
    keywords: { 'line check': 5, 'line checks': 5, 'controle en ligne': 5, lc: 2 } },
  { code: Cat.groundCourses, name: 'Cours au sol', color: '#06B6D4', icon: 'cap',
    subcategories: ['CRM', 'SSP', 'SOP', 'Marchandises dangereuses', 'Sûreté', 'RNP', 'LVP', 'Cold Weather', 'GRF', 'BRNAV', 'Formation technique', 'Formation périodique', 'Formation réglementaire', 'Formation instructeurs', 'Autres'],
    keywords: { 'cours au sol': 5, cours: 2, crm: 4, ssp: 4, 'marchandises dangereuses': 4, surete: 3, 'cold weather': 4, grf: 3, rnp: 2, lvp: 2, brnav: 3, salle: 1 } },
  { code: Cat.instructors, name: 'Instructeurs et examinateurs', color: '#EC4899', icon: 'people',
    subcategories: ['TRI', 'TRE', 'SFI', 'SFE', 'Instructeurs sol', 'Disponibilité', 'Affectation', 'Réunion', 'Standardisation', 'Maintien de compétences', 'Qualification', 'Renouvellement', 'Suivi individuel'],
    keywords: { tri: 2, tre: 2, sfi: 2, sfe: 2, examinateur: 2, standardisation: 3, instructeur: 0.8 } },
  { code: Cat.qualifications, name: 'Qualifications', color: '#F97316', icon: 'rosette',
    subcategories: ['Qualification de type', 'Requalification', 'Reprise après longue absence', 'Programme adapté', 'Maintien de compétences', 'Remédiation', 'Programme complémentaire', 'Évaluation', 'Suivi administratif', 'Validation'],
    keywords: { qualification: 3, requalification: 4, qt: 2.5, 'longue absence': 4, remediation: 2 } },
  { code: Cat.flightSafety, name: 'Sécurité des vols', color: '#EF4444', icon: 'alert',
    subcategories: ['FDM', 'Événement opérationnel', 'Hard Landing', 'Long Touchdown', 'Approche non stabilisée', 'Windshear', 'Excursion de piste', 'Sortie grande vitesse', 'Entraînement ciblé', 'Sensibilisation équipages', "Retour d'expérience", 'Note de sécurité', 'Action corrective'],
    keywords: { fdm: 4, 'hard landing': 5, 'long touchdown': 5, windshear: 4, 'approche non stabilisee': 5, excursion: 4, 'securite des vols': 5, evenement: 1.5, rex: 2 } },
  { code: Cat.documentation, name: 'Documentation', color: '#64748B', icon: 'doc',
    subcategories: ['MANEX D', 'MANEX A', 'SOP', 'FCOM', 'FCTM', 'Syllabus', 'Amendement', 'Révision', 'Note de service', 'Formulaire', 'Questionnaire', 'Banque de questions', 'Support de cours'],
    keywords: { manex: 4, fcom: 4, fctm: 4, amendement: 4, revision: 2, 'note de service': 4, formulaire: 3, questionnaire: 3, omd: 3 } },
  { code: Cat.administration, name: 'Administration et coordination', color: '#94A3B8', icon: 'building',
    subcategories: ['Direction des opérations', 'Sous-direction formation', 'Sous-direction PNT', 'Programmation', 'Réunion', 'Mail', 'Demande', 'Validation', 'Relance', 'Projet', 'Compte rendu'],
    keywords: { direction: 2, directeur: 2, 'sous-direction': 3, reunion: 2.5, 'compte rendu': 3, mail: 1, programmation: 0.8 } },
  { code: Cat.projects, name: 'Projets du secteur', color: '#0EA5E9', icon: 'hammer',
    subcategories: ['Nouveau syllabus', "Création d'un programme", 'Amélioration des formulaires', "Développement d'applications", 'Standardisation', 'Banque de questionnaires', 'Projet documentaire', 'Amélioration des processus', 'Autres initiatives'],
    keywords: { projet: 3, syllabus: 3, application: 1.5 } },
  { code: Cat.general, name: 'Informations générales', color: '#A1A1AA', icon: 'info', subcategories: [], keywords: {} }
]

// ---------------------------------------------------------------------------
// Résultat d'analyse (§28) — même format pour l'analyse locale et une IA éventuelle.

export type ItemKind = 'ACTIONABLE' | 'FOLLOW_UP' | 'INFORMATION'

export interface AnalysisTask { title: string; origin: ItemOrigin; dueDate: ISODay | null }
export interface AnalysisReminder {
  type: ReminderKind
  date?: ISODay | null
  time?: string | null
  offsetDays?: number | null
  offsetHours?: number | null
  referenceDate?: ISODay | null
  requiresConfirmation: boolean
}
export interface AnalysisFollowUp { recipient: string | null; subject: string; requestDate: ISODay | null; followUpDate: ISODay | null }
export interface AnalysisProgress { completed: number; total: number }

export interface AnalysisItem {
  kind: ItemKind
  title: string
  category: string
  subcategory: string | null
  people: string[]
  eventDates: ISODay[]
  eventTime: string | null
  deadline: ISODay | null
  priority: Priority
  status: CaseStatus
  tasks: AnalysisTask[]
  reminders: AnalysisReminder[]
  progress: AnalysisProgress | null
  followUp: AnalysisFollowUp | null
  possibleExistingCaseIDs: string[]
  requiresConfirmation: boolean
  ambiguities: string[]
  sourceExcerpt: string
}

export interface AnalysisResult {
  memoTitle: string
  summary: string
  items: AnalysisItem[]
  informationDate: ISODay | null
  engine: string
}
