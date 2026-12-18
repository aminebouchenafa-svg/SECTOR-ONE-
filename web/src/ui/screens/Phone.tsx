import { nextRosterDuty, algerTime, utcInstant } from './Roster'
import { DUTY_KIND } from '../../core/roster'
import { sessionColor } from '../colors'
import { useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Icon } from '../icons'
import { navigate, type Route } from '../router'
import { getData, list, useStore } from '../../store/store'
import { addDays, frLong, parseDay, weekday, MONTHS_DISPLAY, type ISODay } from '../../core/dates'
import { isOpenCase, isOpenTask, isWaitingCase } from '../../core/model'
import { dashboardStats, nextActivity, priorities, waitingFollowUps } from '../../services/insights'
import { today, Empty, category } from '../kit'
import { Epaulette } from '../Epaulette'
import { openSheet } from '../sheets'

// Écrans iPhone reprenant le modèle « mobile » fourni par l'utilisateur.

const CAT_ICON: Record<string, string> = { SIMULATEUR: 'plane', INSTRUCTION_LIGNE: 'cap', INSTRUCTION_PL: 'layers', VOLS_EVALUATION: 'check', LINE_CHECKS: 'shield', COURS_SOL: 'doc',
  INSTRUCTEURS: 'people', QUALIFICATIONS: 'rosette', SECURITE_VOLS: 'alert', DOCUMENTATION: 'doc', ADMINISTRATION: 'building', PROJETS: 'hammer', INFORMATIONS: 'info' }
export const catIcon = (code: string | null | undefined) => CAT_ICON[code ?? ''] ?? 'folder'

export function PhoneBar({ route }: { route: Route }) {
  const is = (p: string) => (p === '/' ? route.path === '/' : route.path.startsWith(p))
  return (
    <nav class="ph-bar" aria-label="Navigation principale">
      <button class={is('/') ? 'on' : ''} onClick={() => navigate('/')} aria-label="Accueil"><Icon name="home" /></button>
      <button class={is('/dossiers') ? 'on' : ''} onClick={() => navigate('/dossiers')} aria-label="Dossiers"><Icon name="folder" /></button>
      <button class="mic" onClick={() => navigate('/enregistrer')} aria-label="Nouveau mémo vocal"><Icon name="mic" /></button>
      <button class={is('/agenda') ? 'on' : ''} onClick={() => navigate('/agenda')} aria-label="Agenda"><Icon name="calendarDots" /></button>
      <button class={is('/modules') ? 'on' : ''} onClick={() => navigate('/modules')} aria-label="Tous les modules"><Icon name="grid" /></button>
    </nav>
  )
}

export function PhoneHome() {
  const d = useStore()
  const t = today()
  const st = dashboardStats(t)
  const next = nextActivity(t)
  const prios = priorities(t, 50)
  const myNext = nextRosterDuty()
  const deadlines = list('tasks').filter((x) => isOpenTask(x.status) && x.dueDate && x.dueDate >= t && x.dueDate <= addDays(t, 7)).length
    + list('cases').filter((c) => isOpenCase(c.status) && c.dueDate && c.dueDate >= t && c.dueDate <= addDays(t, 7)).length
  return (
    <div class="page">
      <div class="ph-head">
        <span class="av"><Epaulette size={46} round /></span>
        <div class="grow"><b>Bonjour {d.profile.fullName || 'Captain'}</b><span>{d.profile.jobTitle}</span></div>
        <button class="btn ghost icon" onClick={() => navigate('/recherche')} aria-label="Rechercher"><Icon name="search" /></button>
        <button class="btn ghost icon" onClick={() => navigate('/briefing')} aria-label="Morning Briefing"><Icon name="bell" /></button>
      </div>
      <div class="ph-prio" role="button" tabIndex={0} onClick={() => navigate('/briefing')} onKeyDown={(e) => { if (e.key === 'Enter') navigate('/briefing') }}>
        <span class="n">{prios.length}</span>
        <span style={{ minWidth: 0 }}><b>Priorités du jour</b><div class="xs ellipsis" style={{ color: '#CBD5E1' }}>{prios[0]?.title ?? 'Rien d’urgent'}</div></span>
        <Icon name="chevron" />
      </div>
      <div class="ph-tiles">
        <Tile icon="calendarCheck" l="Tâches" n={st.tasks} go="/taches" c="#22C55E" />
        <Tile icon="folder" l="Dossiers" n={st.cases} go="/dossiers" c="#22D3EE" />
        <Tile icon="calendarDots" l="Échéances" n={deadlines} go="/agenda" c="#FFC857" />
        <Tile icon="reply" l="Relances" n={waitingFollowUps().length} go="/relances" c="#E879F9" />
      </div>
      {!myNext && <button class="ph-act" onClick={() => navigate('/programme')}>
        <span class="ph-icon" style={{ '--c': '#3B9CFF' } as JSX.CSSProperties}><Icon name="calendar" /></span>
        <span style={{ minWidth: 0 }}><b style={{ display: 'block' }}>Mon programme (AIMS)</b><div class="s">Importer le PDF eCrew ou lire Google Agenda</div></span>
        <Icon name="chevron" />
      </button>}
      {myNext && <>
        <div class="ph-sec"><span>Ma prochaine activité</span><button class="btn ghost sm" onClick={() => navigate('/programme')}>Programme</button></div>
        <button class="ph-act" style={{ borderColor: DUTY_KIND[myNext.kind].color }} onClick={() => navigate(`/programme?d=${myNext.day}`)}>
          <span class="ph-icon" style={{ '--c': DUTY_KIND[myNext.kind].color } as JSX.CSSProperties}><Icon name={DUTY_KIND[myNext.kind].icon} /></span>
          <span style={{ minWidth: 0 }}><b class="ellipsis" style={{ display: 'block' }}>{myNext.kind === 'FLIGHT' ? `Vol ${myNext.label}` : `${myNext.code} — ${myNext.label}`}</b>
            <div class="s">{shortDay(myNext.day)}{!myNext.allDay && (myNext.report ?? myNext.start) ? ` · présentation ${myNext.report ?? myNext.start}Z · ${algerTime(utcInstant(myNext.day, (myNext.report ?? myNext.start)!))} Alger` : ''}</div></span>
          <Icon name="chevron" />
        </button>
      </>}
      <div class="ph-sec"><span>Prochaines activités</span><button class="btn ghost sm" onClick={() => navigate('/agenda')}>Tout voir</button></div>
      {next ? (
        <button class="ph-act" onClick={() => navigate(next.route)}>
          <span class="ph-icon"><Icon name={next.icon === 'plane' ? 'plane' : 'calendar'} /></span>
          <span style={{ minWidth: 0 }}><b class="ellipsis" style={{ display: 'block' }}>{next.title}</b>{next.sub && <span class="xs ellipsis" style={{ display: 'block', color: '#CBD5E1' }}>{next.sub}</span>}<div class="s">{shortDay(next.day)}{next.time ? ` – ${next.time}` : ''}</div></span>
          <Icon name="chevron" />
        </button>
      ) : <div class="card"><Empty icon="calendar" title="Aucune activité programmée" /></div>}
    </div>
  )
}

function Tile({ icon, l, n, go, c }: { icon: string; l: string; n: number; go: string; c?: string }) {
  return <button class="ph-tile" onClick={() => navigate(go)} aria-label={`${l} : ${n}`}><span class="ph-icon" style={c ? ({ '--c': c } as JSX.CSSProperties) : undefined}><Icon name={icon} /></span><span><span class="l">{l}</span><span class="n">{n}</span></span></button>
}

const ABBR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
export const shortDay = (d: ISODay) => { const p = parseDay(d)!; return `${p.d} ${ABBR[p.m - 1]}` }

// --- Dossiers par catégorie --------------------------------------------------------------------------

export function PhoneDossiers() {
  useStore()
  const [f, setF] = useState<'all' | 'open' | 'waiting'>('all')
  const cases = list('cases').filter((c) => c.status !== 'ARCHIVED' && (f === 'all' || (f === 'open' && isOpenCase(c.status)) || (f === 'waiting' && isWaitingCase(c.status))))
  const cats = getData().categories.filter((c) => c.active !== false)
  return (
    <div class="page">
      <div class="row between" style={{ marginBottom: '10px' }}><h1>Dossiers</h1><button class="btn ghost icon" aria-label="Nouveau dossier" onClick={() => openSheet({ type: 'case' })}><Icon name="plus" /></button></div>
      <div class="ph-mods">{([['Mon programme', 'calendar', '/programme', '#3B9CFF'], ['Simulateur', 'gauge', '/simulateur', '#A970FF'], ['Line Checks', 'seal', '/line-checks', '#22C55E'], ['Équipages', 'people', '/personnel', '#FF9A1F']] as const).map(([l, ic, r, c]) => (
        <button onClick={() => navigate(r)} style={{ '--c': c } as JSX.CSSProperties}><span class="ph-icon"><Icon name={ic} /></span><span>{l}</span></button>))}</div>
      <div class="seg" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: '14px' }} role="radiogroup">
        {([['all', 'Tous'], ['open', 'Actifs'], ['waiting', 'En attente']] as const).map(([k, l]) => <button class={f === k ? 'on' : ''} role="radio" aria-checked={f === k} onClick={() => setF(k)}>{l}</button>)}
      </div>
      {cats.map((c) => {
        const n = cases.filter((x) => x.category === c.code).length
        const urgent = cases.some((x) => x.category === c.code && (x.priority === 'HIGH' || x.priority === 'CRITICAL' || x.status === 'BLOCKED'))
        return (
          <button class="ph-row" onClick={() => navigate(`/dossiers?cat=${c.code}`)} aria-label={`${c.name} : ${n} dossier(s)`}>
            <span class="ph-icon" style={{ '--c': c.color } as JSX.CSSProperties}><Icon name={catIcon(c.code)} /></span>
            <span class="ellipsis">{c.name}</span><span class={`cnt ${urgent ? 'hot' : ''}`}>{n}</span><Icon name="chevron" size={16} />
          </button>
        )
      })}
    </div>
  )
}

// --- Agenda avec bandeau de la semaine -----------------------------------------------------------------

export function PhoneAgenda({ route, full }: { route: Route; full: () => JSX.Element }) {
  useStore()
  const t = today()
  const [mode, setMode] = useState<'day' | 'week' | 'month'>('day')
  const [cur, setCur] = useState<ISODay>(route.query.get('d') ?? t)
  if (mode === 'month') return <div><div class="page" style={{ paddingBottom: 0 }}><AgendaHead mode={mode} setMode={setMode} /></div>{full()}</div>
  const start = addDays(cur, -((weekday(cur) + 5) % 7))
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const evs = list('events')
  const range = mode === 'day' ? [cur] : days
  const p = parseDay(cur)!
  return (
    <div class="page">
      <AgendaHead mode={mode} setMode={setMode} />
      <div class="row between" style={{ margin: '12px 0 0' }}>
        <button class="btn ghost icon" aria-label="Semaine précédente" onClick={() => setCur(addDays(cur, -7))}><Icon name="back" /></button>
        <strong style={{ textTransform: 'capitalize' }}>{MONTHS_DISPLAY[p.m - 1]} {p.y}</strong>
        <button class="btn ghost icon" aria-label="Semaine suivante" onClick={() => setCur(addDays(cur, 7))}><Icon name="chevron" /></button>
      </div>
      <div class="ph-strip">
        {days.map((d) => (
          <button class={`${d === cur ? 'on' : ''} ${evs.some((e) => e.date === d && e.status === 'PLANNED') ? 'dot' : ''}`} onClick={() => { setCur(d); setMode('day') }} aria-label={frLong(d)}>
            <span>{['D', 'L', 'M', 'M', 'J', 'V', 'S'][weekday(d) - 1]}</span><b>{+d.slice(8)}</b>
          </button>
        ))}
      </div>
      {range.map((day) => {
        const items = [
          ...evs.filter((e) => e.date === day).map((e) => ({ id: e.id, time: e.startTime ?? '—', title: e.title, sub: e.location, c: category(e.category)?.color ?? '#3B82F6', cancelled: e.status === 'CANCELLED', open: () => openSheet({ type: 'event', id: e.id }) })),
          ...list('simSessions').filter((s) => s.date === day && s.status !== 'CANCELLED').map((s) => ({ id: s.id, time: s.start ?? '—', title: `Simulateur – ${s.code}`, sub: s.participants.join(' / '), c: sessionColor(s), cancelled: false, open: () => navigate(`/simulateur?d=${day}`) })),
          ...list('tasks').filter((x) => isOpenTask(x.status) && x.dueDate === day).map((x) => ({ id: x.id, time: x.dueTime ?? '☐', title: x.title, sub: 'Échéance de tâche', c: '#22D3EE', cancelled: false, open: () => openSheet({ type: 'task', id: x.id }) }))
        ].sort((a, b) => a.time.localeCompare(b.time))
        if (mode === 'week' && !items.length) return null
        return (
          <div>
            {mode === 'week' && <div class="small" style={{ fontWeight: 700, margin: '10px 0 6px', textTransform: 'capitalize', color: day === t ? '#3B82F6' : undefined }}>{frLong(day)}</div>}
            {items.length ? items.map((x) => (
              <div class="ph-tl"><span class="h">{x.time}</span>
                <button class="ev" style={{ '--c': x.c } as JSX.CSSProperties} onClick={x.open}><b style={{ textDecoration: x.cancelled ? 'line-through' : undefined }}>{x.title}</b>{x.sub && <div class="xs" style={{ color: '#94A3B8' }}>{x.sub}</div>}</button></div>
            )) : mode === 'day' ? <div class="card"><Empty icon="calendar" title="Rien de prévu ce jour" /></div> : null}
          </div>
        )
      })}
    </div>
  )
}

function AgendaHead({ mode, setMode }: { mode: string; setMode: (m: 'day' | 'week' | 'month') => void }) {
  return (
    <>
      <div class="row between" style={{ marginBottom: '12px' }}><h1>Agenda</h1><button class="btn primary icon" style={{ borderRadius: '50%' }} aria-label="Nouvel événement" onClick={() => openSheet({ type: 'event' })}><Icon name="plus" /></button></div>
      <div class="seg orange" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }} role="radiogroup">
        {([['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois']] as const).map(([k, l]) => <button class={mode === k ? 'on' : ''} role="radio" aria-checked={mode === k} onClick={() => setMode(k)}>{l}</button>)}
      </div>
    </>
  )
}
