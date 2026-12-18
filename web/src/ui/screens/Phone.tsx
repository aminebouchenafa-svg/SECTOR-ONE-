import heroImg from '../../assets/ph/hero.jpg'
import simImg from '../../assets/ph/sim.jpg'
import consoleImg from '../../assets/ph/console.jpg'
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
import { briefingLines, dashboardStats, nextActivity, priorities, waitingFollowUps } from '../../services/insights'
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

/** Accueil iPhone : reproduction du modèle fourni (bandeau cockpit, compteurs, grille de modules, micro).
 *  Tous les chiffres sont calculés à partir des données enregistrées. */
export function PhoneHome() {
  useStore()
  const t = today()
  const prios = priorities(t, 50)
  const waiting = waitingFollowUps().length + list('cases').filter((c) => isWaitingCase(c.status)).length
  const alerts = briefingLines(t).filter((a) => a.tone === 'red' || a.tone === 'orange').length
  const myNext = nextRosterDuty()
  const st = dashboardStats(t)
  const counters: [JSX.Element, number, string, string, string][] = [
    [<Icon name="calendarDots" />, prios.length, '#FF9A1F', '/briefing', 'Priorités du jour'],
    [<Icon name="check" />, st.tasks, '#3B9CFF', '/taches', 'Tâches ouvertes'],
    [<Hourglass />, waiting, '#FFB020', '/relances', 'En attente de réponse'],
    [<Icon name="bell" />, alerts, '#FF4D5E', '/briefing', 'Alertes']
  ]
  const tiles: [JSX.Element, string, string][] = [
    [<span class="phx-img" style={{ backgroundImage: `url(${simImg})` }} />, 'Simulateur', '/simulateur'],
    [<SwapPlane />, 'Permutations', '/simulateur?v=swaps'],
    [<PilotCap />, 'Équipages', '/personnel'],
    [<Icon name="checklist" />, 'Tâches', '/taches'],
    [<Book />, 'Documentation', '/documentation'],
    [<Icon name="people" />, 'Suivi & évaluations', '/suivi-evaluations'],
    [<Bars />, 'Rapports', '/rapports'],
    [<Icon name="calendar" />, 'Mon programme', '/programme'],
    [<Icon name="gear" />, 'Paramètres', '/parametres']
  ]
  return (
    <div class="phx">
      <div class="phx-hero" style={{ backgroundImage: `url(${heroImg})` }} role="img" aria-label="SECTOR ONE">
        <div class="phx-top">
          <button aria-label="Rechercher" onClick={() => navigate('/recherche')}><Icon name="search" /></button>
          <button aria-label="Tous les modules" onClick={() => navigate('/modules')}><Icon name="grid" /></button>
        </div>
      </div>
      <div class="phx-counters">
        {counters.map(([ic, n, c, r, l]) => <button style={{ '--c': c } as JSX.CSSProperties} onClick={() => navigate(r)} aria-label={`${l} : ${n}`} title={l}><span class="ic">{ic}</span><b>{n}</b></button>)}
      </div>
      {myNext && (
        <button class="phx-next" style={{ '--c': DUTY_KIND[myNext.kind].color } as JSX.CSSProperties} onClick={() => navigate(`/programme?d=${myNext.day}`)}>
          <Icon name={DUTY_KIND[myNext.kind].icon} />
          <span class="ellipsis"><b>{myNext.kind === 'FLIGHT' ? `Vol ${myNext.label}` : myNext.code}</b> · {shortDay(myNext.day)}{!myNext.allDay && (myNext.report ?? myNext.start) ? ` · prés. ${myNext.report ?? myNext.start}Z (${algerTime(utcInstant(myNext.day, (myNext.report ?? myNext.start)!))} Alger)` : ''}</span>
          <Icon name="chevron" />
        </button>
      )}
      <div class="phx-grid">
        {tiles.map(([ic, l, r]) => <button class="phx-tile" onClick={() => navigate(r)} aria-label={l}><span class="ic">{ic}</span><span class="lb">{l}</span></button>)}
      </div>
      <div class="phx-console" style={{ backgroundImage: `url(${consoleImg})` }}>
        <button class="phx-mic" aria-label="Nouveau mémo vocal" onClick={() => navigate('/enregistrer')} />
      </div>
    </div>
  )
}

function Hourglass() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="24" height="24"><path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9" /><path d="M9.5 18.5h5l-2.5-2.5z" fill="currentColor" /></svg>
}
function SwapPlane() {
  return <svg viewBox="0 0 48 32" width="56" height="38" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M8 17a16 11 0 0 1 28-9" stroke="#3B9CFF" stroke-width="2.6" /><path d="M33 3l4 5-6 2" stroke="#3B9CFF" stroke-width="2.6" /><path d="M14 24l20-7c2-.7 4 .3 3.5 1.6-.4 1-2 1.6-3.3 2.1l-6 2.2 1 5-2 .8-3-4.2-6 2.2-1.2 2.2-1.5.5.5-3-3-2z" fill="#DCEBFF" stroke="#9CCBFF" stroke-width="1" /></svg>
}
function PilotCap() {
  return <svg viewBox="0 0 48 32" width="56" height="38"><path d="M6 15c4-9 32-11 36-1-6 3-30 3-36 1z" fill="#16233A" stroke="#7FB4FF" stroke-width="1.4" /><path d="M8 18c6 2 26 2 32 0l-2 5c-6 2-22 2-28 0z" fill="#0D1626" stroke="#7FB4FF" stroke-width="1.2" /><path d="M10 23c6 3 22 3 28 0" stroke="#FFB347" stroke-width="2" fill="none" /><path d="M19 11l5-2 5 2-5 1z" fill="#FFC14D" /><circle cx="24" cy="10.5" r="1.4" fill="#FFE29A" /></svg>
}
function Book() {
  return <svg viewBox="0 0 48 32" width="56" height="38" fill="none" stroke="#9CCBFF" stroke-width="1.8" stroke-linejoin="round"><path d="M24 7c-5-3-13-3-18-1v21c5-2 13-2 18 1 5-3 13-3 18-1V6c-5-2-13-2-18 1z" /><path d="M24 7v21" /><path d="M10 11c3-1 7-1 10 0M10 15c3-1 7-1 10 0M28 11c3-1 7-1 10 0M28 15c3-1 7-1 10 0" stroke-width="1.2" /></svg>
}
function Bars() {
  return <svg viewBox="0 0 48 32" width="56" height="38"><rect x="8" y="20" width="5" height="8" rx="1" fill="#3B9CFF" /><rect x="16" y="15" width="5" height="13" rx="1" fill="#3B9CFF" /><rect x="24" y="10" width="5" height="18" rx="1" fill="#22A6FF" /><rect x="32" y="5" width="5" height="23" rx="1" fill="#22C7F5" /><path d="M6 29h36" stroke="#9CCBFF" stroke-width="1.4" /></svg>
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
