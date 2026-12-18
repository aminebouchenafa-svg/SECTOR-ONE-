import type { RosterDuty, RosterSource, RosterCode, ExpiryItem, HoursSummary, TrainingItem } from '../core/roster'
import type { PlPipeline, PlThresholds } from '../core/pl'
import type { ISODay } from '../core/dates'
import type { AnalysisResult, CaseStatus, CategoryDef, EventKind, ItemOrigin, MemoStatus, Priority, TaskStatus } from '../core/model'
import type { LineCheckRule, LineCheckStatus, SimKind } from '../core/rules'

// Modèle de données (cahier des charges §35). Tout est stocké CHIFFRÉ sur l'appareil.

export interface Base { id: string; createdAt: string; updatedAt: string; isDemo?: boolean; deleted?: boolean }
export interface HistoryEntry { at: string; text: string }
export interface CheckItem { id: string; title: string; done: boolean }

export interface Profile { fullName: string; jobTitle: string; sector: string; aircraft: string; headerLine: string }

export type Skin = 'neon' | 'titanium' | 'hud' | 'obsidian' | 'glass' | 'champagne'
export type Appearance = 'auto' | 'light' | 'dark'

export interface Settings {
  skin: Skin
  appearance: Appearance
  effects: boolean
  defaultReminderHour: number
  briefingHour: number
  evaluationFlightsTotal: number
  lcRule: LineCheckRule
  speechConsent: boolean
  speechLang: string
  autoLockMinutes: number
  hiddenSections: string[]
  dashboardCards: string[]
  hiddenCards: string[]
  lastBackupAt: string | null
  groundChecklistTemplate: string[]
  onboarded: boolean
  designVersion: number
  opsAirport: string
  /** METAR en direct (aviationweather.gov) — activé par l'utilisateur ; seul le code OACI est envoyé. */
  metarOnline: boolean
  /** La question « transcription automatique ? » a déjà été posée. */
  speechAsked?: boolean
  /** Seuils de fin de PL (indiqués par l'utilisateur) : 25 leçons ou 100 heures ; 5 vols d'évaluation. */
  plThresholds?: PlThresholds
  /** Instructeurs évaluateurs désignés pour l'année. */
  plEvaluators?: { year: number; names: string[] }
  /** Table des codes du programme (modifiable). */
  rosterCodes?: RosterCode[]
  /** Google Agenda (lecture seule) : identifiant client OAuth (public) et agenda choisi. Le jeton n'est JAMAIS enregistré. */
  gcal?: { enabled: boolean; clientId: string; calendarId: string; calendarName: string }
  /** Dates de dernière mise à jour du programme, par source. */
  rosterUpdated?: { PDF?: string; GCAL?: string }
  /** Version des horaires de créneaux simulateur appliqués aux séances enregistrées. */
  slotsVersion?: number
  /** Aérodromes choisis récemment pour la carte Météo. */
  opsRecent?: string[]
  /** Dernier METAR reçu (donnée publique), affiché hors connexion. */
  lastMetar?: { icao: string; raw: string; at: string }
  opsNotes: string[]
}

export interface TrainingCase extends Base {
  title: string
  description: string
  summary: string
  category: string
  subcategory: string | null
  tags: string[]
  people: string[]
  eventDate: ISODay | null
  eventTime: string | null
  dueDate: ISODay | null
  priority: Priority
  status: CaseStatus
  closedAt: string | null
  memoIds: string[]
  history: HistoryEntry[]
  progress: { completed: number; total: number } | null
}

export interface Task extends Base {
  title: string
  description: string
  caseId: string | null
  category: string | null
  priority: Priority
  status: TaskStatus
  startDate: ISODay | null
  dueDate: ISODay | null
  dueTime: string | null
  completedAt: string | null
  recurrence: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'
  subtasks: CheckItem[]
  person: string | null
  origin: ItemOrigin
  listName: string | null
  order: number
  archived: boolean
}

export type NoteKind = 'SIMPLE' | 'CHECKLIST' | 'MEETING' | 'REPORT' | 'IDEAS'
export interface Note extends Base {
  title: string
  content: string
  kind: NoteKind
  category: string | null
  caseId: string | null
  person: string | null
  pinned: boolean
  attachmentIds: string[]
}

export interface Memo extends Base {
  title: string
  source: 'VOICE' | 'TEXT' | 'NOTE'
  audioId: string | null
  audioMime: string | null
  durationSec: number
  /** Date de CRÉATION du mémo : sert de référence aux dates relatives. */
  recordedAt: string
  rawTranscript: string
  correctedTranscript: string
  summary: string
  status: MemoStatus
  analysis: AnalysisResult | null
  caseIds: string[]
  error: string | null
  history: HistoryEntry[]
}

export interface CalEvent extends Base {
  title: string
  kind: EventKind
  category: string | null
  date: ISODay
  startTime: string | null
  endTime: string | null
  location: string
  status: 'PLANNED' | 'CANCELLED' | 'DONE'
  caseId: string | null
  person: string | null
  notes: string
  recurrence: 'NONE' | 'WEEKLY' | 'MONTHLY'
}

export type ReminderStatus = 'PROPOSED' | 'ACTIVE' | 'FIRED' | 'DONE' | 'DISABLED'
export interface Reminder extends Base {
  title: string
  entityType: 'CASE' | 'TASK' | 'EVENT' | 'FOLLOWUP' | 'NONE'
  entityId: string | null
  trigger: string // ISO datetime
  referenceDate: ISODay | null
  offsetDays: number | null
  offsetHours: number | null
  status: ReminderStatus
}

export type FollowUpStatus = 'WAITING' | 'ANSWERED' | 'CLOSED' | 'CANCELLED'
export interface FollowUp extends Base {
  subject: string
  recipient: string
  service: string
  requestDate: ISODay
  nextDate: ISODay | null
  status: FollowUpStatus
  caseId: string | null
  history: HistoryEntry[]
}

export interface Person extends Base {
  firstName: string
  lastName: string
  employeeNumber: string
  rank: string
  role: string
  aircraftType: string
  contact: string
  notes: string
  tags: string[]
  base?: string
  /** Qualifications d'instructeur (TRI, TRE, SFI, SFE, Instructeur PL…) — saisies par l'utilisateur. */
  instructor?: string[]
  /** Formé / habilité CBTA — saisi par l'utilisateur. */
  cbta?: boolean
}

export interface LineCheck extends Base {
  name: string
  employeeNumber: string
  base: string
  population: 'CDB' | 'FO'
  lastCheck: ISODay | null
  plannedDate: ISODay | null
  status: LineCheckStatus
  observation: string
  checker: string
  documentReceived: boolean
  history: HistoryEntry[]
}

export type SimStatus = 'SCHEDULED' | 'SWAP_REQUESTED' | 'SWAP_PENDING' | 'SWAP_CONFIRMED' | 'CANCELLED' | 'POSTPONED' | 'TO_RESCHEDULE' | 'DONE'
export interface SimSession extends Base {
  date: ISODay
  slot: number | null
  start: string | null
  end: string | null
  instructor: string
  code: string
  kind: SimKind
  crewNumber: number | null
  lesson: number | null
  participants: string[]
  simulator: string
  site: string
  status: SimStatus
  reason: string
  history: HistoryEntry[]
  /** 'import' : séance issue d'un planning importé (remplaçable par l'import suivant). */
  source?: 'import' | 'manual'
}

/** Composition d'un équipage en QT (PEQ) — saisie par l'utilisateur. */
export interface Peq extends Base { crew: number; members: string[]; notes: string }

export type SwapStatus = 'REQUESTED' | 'PENDING' | 'CONFIRMED' | 'APPLIED' | 'REFUSED' | 'CANCELLED'
export interface SimSwap extends Base {
  sessionAId: string
  sessionBId: string | null
  /** Nouvelle date proposée si ce n'est pas un échange entre deux séances. */
  proposedDate: ISODay | null
  requestDate: ISODay
  people: string[]
  instructorOk: boolean
  programmingOk: boolean
  peopleOk: boolean
  status: SwapStatus
  notes: string
  history: HistoryEntry[]
}

export type TrackType = 'LINE' | 'PL' | 'EVAL'
export interface TrackStep { n: number; date: ISODay | null; instructor: string; status: 'TODO' | 'PLANNED' | 'DONE' | 'CANCELLED'; comment: string; hours?: number | null }
export interface Track extends Base {
  type: TrackType
  person: string
  program: string
  startDate: ISODay | null
  instructor: string
  total: number
  steps: TrackStep[]
  difficulties: string
  bilan: string
  status: 'ACTIVE' | 'PAUSED' | 'FINISHED' | 'CANCELLED'
  /** Suivi simplifié : nombre de séances / étapes effectuées et heures (saisis directement). */
  doneCount?: number | null
  hoursDone?: number | null
  /** Parcours PL (check-nav, vols d'évaluation, collège, sortie) — instruction PL uniquement. */
  pl?: PlPipeline
}

export type CourseStatus = 'TO_SCHEDULE' | 'SCHEDULED' | 'PREPARING' | 'CONFIRMED' | 'DONE' | 'CANCELLED' | 'POSTPONED'
export interface GroundCourse extends Base {
  title: string
  type: string
  date: ISODay | null
  time: string | null
  durationH: number | null
  instructor: string
  participants: string
  location: string
  status: CourseStatus
  checklist: CheckItem[]
  notes: string
}

export type ProjectStatus = 'IDEA' | 'TODO' | 'IN_PROGRESS' | 'WAITING' | 'DONE'
export interface Project extends Base {
  title: string
  objective: string
  description: string
  startDate: ISODay | null
  dueDate: ISODay | null
  priority: Priority
  status: ProjectStatus
  milestones: { id: string; title: string; date: ISODay | null; done: boolean }[]
  people: string
  validations: string
  history: HistoryEntry[]
}

export interface DocumentRef extends Base {
  title: string
  type: string
  edition: string
  revision: string
  date: ISODay | null
  category: string | null
  source: string
  status: 'IN_FORCE' | 'DRAFT' | 'SUPERSEDED'
  notes: string
  attachmentId: string | null
  attachmentName: string | null
}

export interface DictionaryEntry extends Base { term: string; kind: 'ABBR' | 'PERSON' | 'SERVICE' | 'EXPRESSION'; variants: string[]; note: string }

export interface ChecklistTemplate extends Base { name: string; items: string[] }

export interface Activity { id: string; at: string; entityType: string; entityId: string | null; action: string; detail: string }

/** Activité du programme enregistrée (les notes et documents de l'utilisateur sont conservés à chaque import). */
export interface RosterItem extends Base, RosterDuty {
  sources: RosterSource[]
  notes: string
  docIds: string[]
}
export interface RosterReport extends Base {
  period: { from: ISODay; to: ISODay }
  importedAt: string
  expiries: ExpiryItem[]
  totals: HoursSummary
  training: (TrainingItem & { links?: Record<string, string> })[]
}

export interface AppData {
  schema: 1
  profile: Profile
  settings: Settings
  categories: CategoryDef[]
  cases: TrainingCase[]
  tasks: Task[]
  notes: Note[]
  memos: Memo[]
  events: CalEvent[]
  reminders: Reminder[]
  followUps: FollowUp[]
  people: Person[]
  lineChecks: LineCheck[]
  simSessions: SimSession[]
  simSwaps: SimSwap[]
  peqs: Peq[]
  /** Programme personnel AIMS / eCrew (PDF officiel et Google Agenda). */
  roster: RosterItem[]
  /** Imports du PDF eCrew : échéances, heures, instruction (sans « Other Crew »). */
  rosterReports: RosterReport[]
  tracks: Track[]
  courses: GroundCourse[]
  projects: Project[]
  documents: DocumentRef[]
  dictionary: DictionaryEntry[]
  templates: ChecklistTemplate[]
  activity: Activity[]
}

export type CollectionKey = { [K in keyof AppData]: AppData[K] extends (infer U)[] ? (U extends Base ? K : never) : never }[keyof AppData]
