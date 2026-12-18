import { useEffect, useState } from 'preact/hooks'
import type { Route } from '../router'
import { Dashboard, ModuleGrid, Briefing } from './Dashboard'
import { RecordScreen, MemoList, MemoDetail } from './Capture'
import { CaseList, CaseDetail, Tasks, NotesList, NoteEditor, Agenda, Reminders, FollowUps, Search, Assistant, Archives } from './Work'
import { Simulator, LineChecks, Tracks, TrackDetail, Courses, People, PersonDetail, Projects } from './Business'
import { Reports, Documentation } from './Reports'
import { Settings } from './Settings'
import { Hub } from './Cockpit'
import { Roster } from './Roster'
import { PhoneHome, PhoneDossiers, PhoneAgenda } from './Phone'
import { Empty, Btn } from '../kit'
import { navigate } from '../router'
import type { TrackType } from '../../store/types'

function useWide() {
  const [w, set] = useState(() => innerWidth >= 700)
  useEffect(() => { const on = () => set(innerWidth >= 700); addEventListener('resize', on); return () => removeEventListener('resize', on) }, [])
  return w
}

export function Screen({ route }: { route: Route }) {
  const wide = useWide()
  const [a, b, c] = route.parts
  useEffect(() => { window.scrollTo(0, 0) }, [route.path])
  switch (a) {
    case undefined: return wide ? <Dashboard wide={wide} /> : <PhoneHome />
    case 'modules': return <ModuleGrid />
    case 'formation': return <Hub kind="formation" />
    case 'planification': return <Hub kind="planification" />
    case 'programme': return <Roster key={route.query.get('d') ?? ''} route={route} />
    case 'suivi-evaluations': return <Hub kind="suivi" />
    case 'enregistrer': return <RecordScreen route={route} />
    case 'boite': return <MemoList inbox />
    case 'memos': return b ? <MemoDetail key={b} id={b} route={route} /> : <MemoList inbox={false} />
    case 'notes': return b ? <NoteEditor key={b} id={b} /> : <NotesList />
    case 'dossiers': return b ? <CaseDetail key={b} id={b} route={route} /> : !wide && !route.query.get('cat') && !route.query.get('s') ? <PhoneDossiers /> : <CaseList key={route.query.toString()} route={route} />
    case 'taches': return <Tasks route={route} />
    case 'agenda': return wide ? <Agenda route={route} /> : <PhoneAgenda key={route.query.get('d') ?? ''} route={route} full={() => <Agenda route={route} />} />
    case 'rappels': return <Reminders />
    case 'relances': return <FollowUps />
    case 'briefing': return <Briefing />
    case 'assistant': return <Assistant />
    case 'recherche': return <Search />
    case 'simulateur': return <Simulator route={route} />
    case 'suivi': {
      const type = (b ?? 'eval').toUpperCase() as TrackType
      if (!['LINE', 'PL', 'EVAL'].includes(type)) break
      return c ? <TrackDetail key={c} id={c} /> : <Tracks key={type} type={type} />
    }
    case 'line-checks': return <LineChecks route={route} />
    case 'cours-sol': return <Courses />
    case 'personnel': return b ? <PersonDetail key={b} id={b} /> : <People />
    case 'projets': return <Projects />
    case 'documentation': return <Documentation />
    case 'rapports': return <Reports />
    case 'archives': return <Archives />
    case 'parametres': return <Settings route={route} />
  }
  return <div class="page"><Empty title="Page introuvable"><Btn onClick={() => navigate('/')}>Retour à l'accueil</Btn></Empty></div>
}
