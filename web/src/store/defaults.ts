import { DEFAULT_SLOTS, OLD_SLOTS } from '../core/rules'
import { CATEGORY_CATALOG } from '../core/model'
import { DEFAULT_LC_RULE } from '../core/rules'
import type { AppData, DictionaryEntry, Settings } from './types'

export const CARD_IDS = ['activity', 'deadlines', 'agenda', 'mic', 'crews', 'simulator', 'week', 'next', 'alerts', 'priorities', 'waiting', 'memos', 'cases'] as const

export const DEFAULT_SETTINGS: Settings = {
  skin: 'neon',
  appearance: 'dark',
  effects: true,
  defaultReminderHour: 8,
  briefingHour: 7,
  evaluationFlightsTotal: 5,
  lcRule: { ...DEFAULT_LC_RULE },
  speechConsent: false,
  speechLang: 'fr-FR',
  autoLockMinutes: 10,
  hiddenSections: [],
  dashboardCards: [...CARD_IDS],
  hiddenCards: [],
  lastBackupAt: null,
  groundChecklistTemplate: ["Confirmer l'instructeur", 'Confirmer la salle', 'Vérifier les supports', 'Valider les participants', 'Envoyer les informations', 'Récupérer les documents'],
  onboarded: false,
  designVersion: 4,
  opsAirport: 'DAAT',
  metarOnline: false,
  opsNotes: []
}

// Dictionnaire métier initial (§29). Termes conservés tels quels, sans définition inventée.
const TERMS = ['Boeing 737', 'B737', 'NG', 'MAX', 'FSTD', 'FFS', 'FBS', 'QT', 'ZFTT', 'OPC', 'LPC', 'TRI', 'TRE', 'SFI', 'SFE', 'CRM', 'SSP', 'AEL', 'LIFUS',
  'PL', 'PNT', 'Line Check', 'FDM', 'SOP', 'FCOM', 'FCTM', 'OMD', 'MANEX', 'RNP', 'LVP', 'LVO', 'GRF', 'BRNAV', 'RNAV', 'Cold Weather', 'Hard Landing', 'Long Touchdown',
  'Windshear', 'Recurrent Training', 'Remédiation', 'Requalification', 'Permutation', 'Reprogrammation', 'PEQ', 'SKT', 'CBTA', 'UPRT']

export function seedDictionary(now: string): DictionaryEntry[] {
  return TERMS.map((term, i) => ({ id: `dict-${i}`, createdAt: now, updatedAt: now, term, kind: 'ABBR', variants: [], note: '' }))
}

/** Données vides : AUCUNE information personnelle n'est pré-remplie (dépôt public). */
export function emptyData(): AppData {
  const now = new Date().toISOString()
  return {
    schema: 1,
    profile: { fullName: '', jobTitle: 'Chef de secteur formation', sector: 'Boeing 737 NG & MAX', aircraft: 'B737 NG / MAX', headerLine: '' },
    settings: structuredClone(DEFAULT_SETTINGS),
    categories: structuredClone(CATEGORY_CATALOG).map((c, i) => ({ ...c, active: true, sortOrder: i })),
    cases: [], tasks: [], notes: [], memos: [], events: [], reminders: [], followUps: [], people: [], lineChecks: [],
    simSessions: [], simSwaps: [], peqs: [], roster: [], rosterReports: [], tracks: [], courses: [], projects: [], documents: [],
    dictionary: seedDictionary(now),
    templates: [{ id: 'tpl-ground', createdAt: now, updatedAt: now, name: 'Organisation d’un cours au sol', items: [...DEFAULT_SETTINGS.groundChecklistTemplate] }],
    activity: []
  }
}

/** Complète des données anciennes avec les champs ajoutés depuis (migration douce). */
export function upgrade(d: Partial<AppData>): AppData {
  const base = emptyData()
  const out = { ...base, ...d } as AppData
  out.settings = { ...base.settings, ...(d.settings ?? {}), lcRule: { ...base.settings.lcRule, ...(d.settings?.lcRule ?? {}) } }
  out.profile = { ...base.profile, ...(d.profile ?? {}) }
  // Nouveau design (v2) : mode nuit par défaut, comme les maquettes ; l'utilisateur peut revenir au mode jour.
  if ((d.settings?.designVersion ?? 1) < 2) { out.settings.appearance = 'dark'; out.settings.dashboardCards = [...CARD_IDS]; out.settings.hiddenCards = []; out.settings.designVersion = 2 }
  // Design v3 : 6 skins, chacun avec son mode (jour ou nuit) fixé par la maquette correspondante.
  if (out.settings.designVersion < 3) {
    if (out.settings.appearance === 'light') out.settings.skin = out.settings.skin === 'obsidian' ? 'champagne' : 'glass'
    out.settings.designVersion = 3
  }
  // Design v4 : modèle « Cockpit » fourni par l'utilisateur (nuit bleue).
  if (out.settings.designVersion < 4) { out.settings.skin = 'neon'; out.settings.designVersion = 4 }
  // Créneaux simulateur v2 (S1 06:00 … S5 23:00) : mise à jour des séances qui avaient les anciens horaires par défaut.
  if ((out.settings.slotsVersion ?? 1) < 2) {
    for (const x of out.simSessions ?? []) {
      const old = OLD_SLOTS.find((o) => o.id === x.slot), neu = DEFAULT_SLOTS.find((o) => o.id === x.slot)
      if (old && neu && x.start === old.start) { x.start = neu.start; x.end = neu.end }
    }
    out.settings.slotsVersion = 2
  }
  for (const k of Object.keys(base) as (keyof AppData)[]) {
    if (Array.isArray(base[k]) && !Array.isArray(out[k])) (out as unknown as Record<string, unknown>)[k] = []
  }
  return out
}
