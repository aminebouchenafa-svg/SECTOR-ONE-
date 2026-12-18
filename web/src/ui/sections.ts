import { Cat } from '../core/model'

// Sections de navigation (iPad / PC : menu latéral ; iPhone : grille « Tous les modules »).

export interface Section { id: string; label: string; icon: string; route: string; group: 'Pilotage' | 'Métier' | 'Analyse'; key?: string }

export const SECTIONS: Section[] = [
  { id: 'dashboard', label: 'Tableau de bord', icon: 'home', route: '/', group: 'Pilotage', key: '1' },
  { id: 'roster', label: 'Mon programme (AIMS)', icon: 'calendar', route: '/programme', group: 'Pilotage' },
  { id: 'inbox', label: 'Boîte de réception', icon: 'inbox', route: '/boite', group: 'Pilotage', key: '2' },
  { id: 'memos', label: 'Mémos vocaux', icon: 'mic', route: '/memos', group: 'Pilotage' },
  { id: 'notes', label: 'Notes', icon: 'note', route: '/notes', group: 'Pilotage' },
  { id: 'cases', label: 'Dossiers', icon: 'folder', route: '/dossiers', group: 'Pilotage', key: '3' },
  { id: 'tasks', label: 'Tâches', icon: 'checkbox', route: '/taches', group: 'Pilotage', key: '4' },
  { id: 'agenda', label: 'Agenda', icon: 'calendar', route: '/agenda', group: 'Pilotage', key: '5' },
  { id: 'reminders', label: 'Rappels', icon: 'bell', route: '/rappels', group: 'Pilotage' },
  { id: 'followups', label: 'Relances', icon: 'reply', route: '/relances', group: 'Pilotage', key: '6' },
  { id: 'briefing', label: 'Morning Briefing', icon: 'briefing', route: '/briefing', group: 'Pilotage' },
  { id: 'assistant', label: 'Assistant', icon: 'sparkles', route: '/assistant', group: 'Pilotage' },
  { id: 'simulator', label: 'Simulateur', icon: 'gauge', route: '/simulateur', group: 'Métier', key: '7' },
  { id: 'line', label: 'Instruction en ligne', icon: 'plane', route: '/suivi/line', group: 'Métier' },
  { id: 'pl', label: 'Instruction PL', icon: 'shield', route: '/suivi/pl', group: 'Métier' },
  { id: 'eval', label: "Vols d'évaluation", icon: 'checklist', route: '/suivi/eval', group: 'Métier' },
  { id: 'linechecks', label: 'Line Checks', icon: 'seal', route: '/line-checks', group: 'Métier', key: '8' },
  { id: 'courses', label: 'Cours au sol', icon: 'cap', route: '/cours-sol', group: 'Métier' },
  { id: 'instructors', label: 'Instructeurs', icon: 'people', route: `/dossiers?cat=${Cat.instructors}`, group: 'Métier' },
  { id: 'qualifications', label: 'Qualifications', icon: 'rosette', route: `/dossiers?cat=${Cat.qualifications}`, group: 'Métier' },
  { id: 'people', label: 'Personnel', icon: 'person', route: '/personnel', group: 'Métier' },
  { id: 'projects', label: 'Projets', icon: 'hammer', route: '/projets', group: 'Métier' },
  { id: 'docs', label: 'Documentation', icon: 'doc', route: '/documentation', group: 'Métier' },
  { id: 'reports', label: 'Rapports', icon: 'chart', route: '/rapports', group: 'Analyse', key: '9' },
  { id: 'search', label: 'Recherche', icon: 'search', route: '/recherche', group: 'Analyse' },
  { id: 'archives', label: 'Archives', icon: 'archive', route: '/archives', group: 'Analyse' },
  { id: 'settings', label: 'Paramètres', icon: 'gear', route: '/parametres', group: 'Analyse' }
]

export function sectionForPath(path: string): Section | undefined {
  const p = path === '' ? '/' : path
  const exact = SECTIONS.find((s) => s.route === p)
  if (exact) return exact
  return SECTIONS.filter((s) => s.route !== '/' && !s.route.includes('?') && p.startsWith(s.route)).sort((a, b) => b.route.length - a.route.length)[0]
}
