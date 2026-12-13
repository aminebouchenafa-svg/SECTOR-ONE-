import { useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Badge, Btn, Card, CategoryChip, Empty, LOGO, Row, category, fmtDayNice, relTime, today, PriorityBadge, OverdueBadge, Notice, DemoBadge } from '../kit'
import { Icon } from '../icons'
import { navigate, type Route } from '../router'
import { getData, list, mutate, useStore } from '../../store/store'
import { frLong, frShort } from '../../core/dates'
import { briefingLines, dashboardStats, last7Days, memosToProcess, nextActivity, priorities, upcoming, waitingCases, waitingFollowUps, openCases } from '../../services/insights'
import { openSheet } from '../sheets'
import { CARD_IDS } from '../../store/defaults'
import { SECTIONS } from '../sections'
import { MEMO_STATUS } from '../../core/model'
import { BarChart } from './charts'
import { PHOTOS } from '../photos'

type CardId = (typeof CARD_IDS)[number]
type Span = 3 | 4 | 5 | 6 | 7 | 8 | 12

// Largeur par défaut de chaque carte (sur 12 colonnes), propre à chaque skin.
const BASE: Record<CardId, Span> = { activity: 4, deadlines: 4, agenda: 4, mic: 4, crews: 4, simulator: 4, week: 5, next: 3, alerts: 4, priorities: 6, waiting: 6, memos: 6, cases: 6 }
const PRESETS: Record<string, Partial<Record<CardId, Span>>> = { neon: {}, obsidian: { activity: 4, deadlines: 4, alerts: 4 }, hud: { mic: 4, week: 4, next: 4 }, titanium: { activity: 6, deadlines: 6, week: 6, next: 6 } }
const TITLES: Record<CardId, [string, string]> = {
  activity: ['Activité formation', 'chart'], deadlines: ['Échéances (30 jours)', 'calendar'], agenda: ['Agenda du jour', 'calendar'], mic: ['Nouveau mémo vocal', 'mic'],
  crews: ['Suivi des équipages', 'people'], simulator: ['Planning simulateur', 'gauge'], week: ['Activité des 7 derniers jours', 'chart'], next: ['Prochaine activité', 'plane'],
  alerts: ['Alertes et actions', 'alert'], priorities: ['Priorités du jour', 'flag'], waiting: ['En attente de réponse', 'reply'], memos: ['Mémos à traiter', 'inbox'], cases: ['Dossiers actifs', 'folder']
}
const WIDTHS: Span[] = [4, 6, 8, 12]

function loadSizes(skin: string): Partial<Record<CardId, Span>> {
  try { return { ...PRESETS[skin], ...JSON.parse(localStorage.getItem(`so-dash-${skin}`) ?? '{}') } } catch { return { ...PRESETS[skin] } }
}

export function Dashboard({ wide }: { wide: boolean }) {
  const d = useStore()
  const t = today()
  const [edit, setEdit] = useState(false)
  const [sizes, setSizes] = useState(() => loadSizes(d.settings.skin))
  const [dragId, setDragId] = useState<string | null>(null)
  const skin = d.settings.skin
  const st = dashboardStats(t)
  const order = (d.settings.dashboardCards.filter((x) => (CARD_IDS as readonly string[]).includes(x)) as CardId[]).concat(CARD_IDS.filter((x) => !d.settings.dashboardCards.includes(x)))
  const hidden = new Set(d.settings.hiddenCards)
  const saveSizes = (s: Partial<Record<CardId, Span>>) => { setSizes(s); try { localStorage.setItem(`so-dash-${skin}`, JSON.stringify(s)) } catch { /* ignore */ } }
  const move = (from: string, to: string) => mutate((x) => { const o = [...order]; o.splice(o.indexOf(from as CardId), 1); o.splice(o.indexOf(to as CardId), 0, from as CardId); x.settings.dashboardCards = o })
  const h = new Date().getHours()
  const greeting = h < 18 ? 'Bonjour' : 'Bonsoir'
  const alerts = briefingLines(t)
  const empty = !list('cases').length && !list('tasks').length && !list('memos').length && !list('lineChecks').length
  const kpis: [string, number | string, string, string, string][] = [
    ['Priorités', st.priorities, 'bell', '#FB923C', '/briefing'], ['Tâches', st.tasks, 'checkbox', '#38BDF8', '/taches?v=all'], ['Simulateur', st.simUpcoming, 'plane', '#FB923C', '/simulateur'],
    ['Dossiers', st.cases, 'folder', '#38BDF8', '/dossiers'], ['Vols éval.', st.evalActive, 'people', '#FB923C', '/suivi/eval'], ['Line Checks', st.lineChecks, 'shield', '#38BDF8', '/line-checks']
  ]

  const body = (id: CardId): JSX.Element => {
    switch (id) {
      case 'activity': {
        const total = st.activity.reduce((a, b) => a + b.value, 0)
        return (
          <div class="row" style={{ gap: '18px', alignItems: 'center' }}>
            <Ring parts={st.activity} center={st.completion === null ? '—' : `${st.completion} %`} sub="tâches faites (30 j)" />
            <div class="grow">{st.activity.map((a) => <div class="legend-row"><i style={{ background: a.color }} /><span>{a.label}</span><b>{a.value}</b></div>)}
              {!total && <p class="xs muted">Aucun dossier ouvert dans ces domaines.</p>}</div>
          </div>
        )
      }
      case 'deadlines': {
        const max = Math.max(1, ...st.deadlines.map((x) => x.value))
        return <div>{st.deadlines.map((x, i) => <div class="bar-row"><Icon name={x.icon} size={20} /><span>{x.label}</span><div class="track"><div style={{ width: `${(x.value / max) * 100}%`, '--c1': i % 2 ? 'var(--chart)' : 'var(--chart2)', '--c2': i % 2 ? 'var(--accent2)' : '#FDBA74' } as JSX.CSSProperties} /></div><b>{x.value}</b></div>)}</div>
      }
      case 'agenda': {
        const items = [...list('events').filter((e) => e.date === t).map((e) => ({ time: e.startTime ?? '—', title: e.title, c: category(e.category)?.color, route: `/agenda?d=${t}` })),
          ...list('simSessions').filter((s) => s.date === t && s.status !== 'CANCELLED').map((s) => ({ time: s.start ?? '—', title: `Simulateur – ${s.code}`, c: '#3B82F6', route: '/simulateur' }))].sort((a, b) => a.time.localeCompare(b.time))
        return items.length ? <div>{items.slice(0, 5).map((x) => <div class="time-row" onClick={() => navigate(x.route)}><strong class="mono small">{x.time}</strong><span class="bar" style={{ '--c': x.c } as JSX.CSSProperties} /><span class="ellipsis small">{x.title}</span><Icon name="chevron" size={16} /></div>)}</div> : <Empty icon="calendar" title="Rien à l'agenda aujourd'hui" />
      }
      case 'mic': return (
        <button class="mic-hero" onClick={() => navigate('/enregistrer')} aria-label="Nouveau mémo vocal">
          <div class="row" style={{ gap: '14px' }}><Waves /><span class="mic-ring"><Icon name="mic" /></span><Waves /></div>
          <strong>Nouveau mémo vocal</strong><span class="xs muted">Parlez librement, l'application organise.</span>
        </button>
      )
      case 'crews': return (
        <div>
          <div class="trio">
            <div onClick={() => navigate('/line-checks?f=OK')} style={{ cursor: 'pointer' }}><div style={{ color: '#22C55E', fontSize: '1.4rem' }}>✓</div><div class="small">À jour</div><div class="big">{st.crews.ok}</div></div>
            <div onClick={() => navigate('/line-checks?f=A_PROG')} style={{ cursor: 'pointer' }}><div style={{ color: '#FB923C', fontSize: '1.4rem' }}>↻</div><div class="small">À programmer</div><div class="big" style={{ color: '#FB923C' }}>{st.crews.toSchedule}</div></div>
            <div onClick={() => navigate('/line-checks?f=PP')} style={{ cursor: 'pointer' }}><div style={{ color: '#EF4444', fontSize: '1.4rem' }}>✕</div><div class="small">À reprogrammer</div><div class="big" style={{ color: '#EF4444' }}>{st.crews.toReschedule}</div></div>
          </div>
          <p class="xs muted" style={{ marginTop: '8px' }}>D'après le suivi Line Checks ({st.lineChecks} pilote(s)).</p>
        </div>
      )
      case 'simulator': return (
        <div class="row" style={{ gap: '12px', alignItems: 'stretch' }}>
          <div style={{ width: '34%', minHeight: '120px', borderRadius: '14px', backgroundImage: `url(${PHOTOS.simulator})`, backgroundSize: 'cover', backgroundPosition: 'center' }} role="img" aria-label="Simulateur" />
          <div class="grow col" style={{ justifyContent: 'center' }}>
            <button class="time-row" style={{ gridTemplateColumns: '1fr auto auto', all: 'unset', display: 'grid', gap: '8px', padding: '8px 0', cursor: 'pointer' }} onClick={() => navigate(`/simulateur?d=${t}`)}><span class="small">Séances aujourd'hui</span><b>{st.simToday}</b><Icon name="chevron" size={16} /></button>
            <button style={{ all: 'unset', display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '8px', padding: '8px 0', cursor: 'pointer' }} onClick={() => navigate('/simulateur?v=table')}><span class="small">Prochaines (7 j)</span><b>{st.simNext}</b><Icon name="chevron" size={16} /></button>
            <button style={{ all: 'unset', display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '8px', padding: '8px 0', cursor: 'pointer' }} onClick={() => navigate('/simulateur?v=swaps')}><span class="small">Permutations en attente</span><b style={{ color: st.swapsPending ? '#FB923C' : undefined }}>{st.swapsPending}</b><Icon name="chevron" size={16} /></button>
          </div>
        </div>
      )
      case 'week': { const w = last7Days(t); return <WeekBars data={w} /> }
      case 'next': {
        const n = nextActivity(t)
        return n ? (
          <button class="alert-row" style={{ '--tone': 'var(--hot)', flexDirection: 'column', alignItems: 'flex-start', gap: '6px' } as JSX.CSSProperties} onClick={() => navigate(n.route)}>
            <span class="row" style={{ gap: '8px' }}><Icon name={n.icon} size={22} /><strong>{n.title}</strong></span>
            {n.sub && <span class="small muted">{n.sub}</span>}
            <span class="small row" style={{ gap: '6px' }}><Icon name="calendar" size={16} />{frShort(n.day)}{n.time ? ` – ${n.time}` : ''}</span>
          </button>
        ) : <Empty icon="plane" title="Aucune activité programmée" />
      }
      case 'alerts': return alerts.length ? <div>{alerts.slice(0, 5).map((l) => <button class="alert-row" style={{ '--tone': `var(--${l.tone === 'yellow' ? 'yellow' : l.tone})` } as JSX.CSSProperties} onClick={() => navigate(l.route)}><Icon name={l.tone === 'red' || l.tone === 'orange' ? 'alert' : 'info'} size={18} /><span>{l.text}</span><span class="ch"><Icon name="chevron" size={16} /></span></button>)}</div> : <Empty icon="check" title="Rien à signaler" />
      case 'priorities': { const p = priorities(t); return p.length ? <div class="list">{p.map((x) => <Row icon={x.kind === 'task' ? 'checkbox' : 'folder'} color={category(x.category)?.color} title={x.title} subtitle={<>{x.overdue && <OverdueBadge />}<PriorityBadge p={x.priority} />{x.due && <span>{fmtDayNice(x.due)}</span>}</>} onClick={() => navigate(x.route)} />)}</div> : <Empty icon="flag" title="Aucune priorité">Rien d'urgent ni d'échéance proche.</Empty> }
      case 'waiting': { const f = waitingFollowUps(), w = waitingCases(); return f.length + w.length ? <div class="list">{f.slice(0, 4).map((x) => <Row icon="reply" title={x.subject} subtitle={<>{x.recipient && <span>{x.recipient}</span>}{x.nextDate && <Badge tone={x.nextDate <= t ? 'orange' : 'yellow'} icon="↻">Relance {fmtDayNice(x.nextDate)}</Badge>}</>} onClick={() => navigate('/relances')} />)}{w.slice(0, 4).map((c) => <Row icon="folder" color={category(c.category)?.color} title={c.title} subtitle={<Badge tone="yellow" icon="⧗">En attente</Badge>} onClick={() => navigate(`/dossiers/${c.id}`)} />)}</div> : <Empty icon="reply" title="Aucune demande en attente" /> }
      case 'memos': { const m = memosToProcess(); return m.length ? <div class="list">{m.slice(0, 5).map((x) => <Row icon="mic" title={x.title} subtitle={<><Badge tone={MEMO_STATUS[x.status].tone} icon={MEMO_STATUS[x.status].icon}>{MEMO_STATUS[x.status].label}</Badge><span>{relTime(x.recordedAt)}</span></>} onClick={() => navigate(`/memos/${x.id}`)} />)}</div> : <Empty icon="inbox" title="Boîte de réception vide" /> }
      case 'cases': { const c = openCases().slice(0, 6); return c.length ? <div class="list">{c.map((x) => <Row icon="folder" color={category(x.category)?.color} title={<>{x.title} <DemoBadge on={x.isDemo} /></>} subtitle={<CategoryChip code={x.category} />} onClick={() => navigate(`/dossiers/${x.id}`)} />)}</div> : <Empty icon="folder" title="Aucun dossier actif" /> }
    }
  }

  return (
    <div class={`page ${edit ? 'editing' : ''}`}>
      <div class="hero-over">
        <div class="in">
          <div class="epaulette" aria-hidden="true"><Epaulette /></div>
          <div class="col" style={{ gap: '2px', minWidth: 0 }}>
            <span class="small muted" style={{ textTransform: 'capitalize' }}>{frLong(t)}</span>
            <h1 style={{ fontSize: wide ? '2.2rem' : '1.6rem' }}>{greeting} {d.profile.fullName || 'Captain'}</h1>
            <span class="small" style={{ fontWeight: 600 }}>{d.profile.jobTitle}</span><span class="small muted">{d.profile.sector}</span>
          </div>
        </div>
        <button class="hero-bell" onClick={() => navigate('/briefing')} aria-label={`Briefing : ${alerts.length} alerte(s)`}><Icon name="bell" size={22} />{alerts.length > 0 && <span class="dot">{alerts.length}</span>}</button>
      </div>
      {empty && <div style={{ marginBottom: '14px' }}><Notice icon="sparkles">Bienvenue ! Touchez le <strong>micro</strong> et parlez librement : l'application propose dossiers, tâches et rappels que vous validez. Pour voir l'application remplie avec des exemples fictifs : <a href="#/parametres?s=data">Paramètres → Données de démonstration</a>.</Notice></div>}
      <div class="kpis" style={{ marginBottom: '16px' }}>
        {kpis.map(([l, n, ic, c, r]) => <button class="kpi" style={{ '--k': c } as JSX.CSSProperties} onClick={() => navigate(r)} aria-label={`${l} : ${n}`}><span class="ic"><Icon name={ic} /></span><span class="col" style={{ gap: '4px' }}><span class="n">{n}</span><span class="lbl">{l}</span></span></button>)}
      </div>
      {wide && (
        <div class="row" style={{ justifyContent: 'flex-end', marginBottom: '8px' }}>
          <Btn sm icon={edit ? 'check' : 'edit'} kind={edit ? 'primary' : 'ghost'} onClick={() => setEdit(!edit)}>{edit ? 'Terminer' : 'Personnaliser'}</Btn>
        </div>
      )}
      {edit && (
        <div class="card flat" style={{ marginBottom: '14px' }}>
          <div class="row wrap"><span class="small" style={{ fontWeight: 600 }}>Cartes masquées :</span>
            {CARD_IDS.filter((x) => hidden.has(x)).map((x) => <Btn sm icon="plus" onClick={() => mutate((dd) => { dd.settings.hiddenCards = dd.settings.hiddenCards.filter((y) => y !== x) })}>{TITLES[x][0]}</Btn>)}
            {!CARD_IDS.some((x) => hidden.has(x)) && <span class="small muted">aucune</span>}
            <span class="grow" />
            <Btn sm icon="refresh" onClick={() => { saveSizes({ ...PRESETS[skin] }); mutate((dd) => { dd.settings.dashboardCards = [...CARD_IDS]; dd.settings.hiddenCards = [] }) }}>Disposition par défaut</Btn>
          </div>
          <p class="xs muted" style={{ marginTop: '6px' }}>Faites glisser les cartes pour les réorganiser ; bouton ⇔ pour changer la largeur. Disposition mémorisée pour ce skin.</p>
        </div>
      )}
      <div class="dash">
        {order.filter((id) => !hidden.has(id)).map((id) => {
          const span = sizes[id] ?? BASE[id]
          return (
            <section class={`card s${span}`} key={id} draggable={edit} onDragStart={() => setDragId(id)} onDragOver={(e) => e.preventDefault()}
              onDrop={() => { if (dragId && dragId !== id) move(dragId, id); setDragId(null) }}>
              <div class="row between" style={{ alignItems: 'flex-start' }}>
                <h3 class="t"><Icon name={TITLES[id][1]} />{TITLES[id][0]}</h3>
                {edit && <div class="row" style={{ gap: '2px' }}>
                  <Btn sm kind="ghost" title="Largeur" onClick={() => saveSizes({ ...sizes, [id]: WIDTHS[(WIDTHS.indexOf(span as Span) + 1) % WIDTHS.length] ?? 4 })}>⇔</Btn>
                  <Btn sm kind="ghost" icon="eyeOff" title="Masquer" onClick={() => mutate((dd) => { dd.settings.hiddenCards = [...dd.settings.hiddenCards, id] })} />
                </div>}
              </div>
              {body(id)}
            </section>
          )
        })}
      </div>
      <p class="xs muted" style={{ marginTop: '14px' }}>Tous les chiffres sont calculés à partir de vos données enregistrées. Aucune météo ni NOTAM : l'application n'a pas de source officielle pour ces informations.</p>
    </div>
  )
}

function Ring({ parts, center, sub }: { parts: { value: number; color: string; label: string }[]; center: string; sub: string }) {
  const total = parts.reduce((a, b) => a + b.value, 0)
  const R = 52, C = 2 * Math.PI * R
  let off = 0
  return (
    <svg viewBox="0 0 140 140" width="112" height="112" role="img" aria-label={`${center} ${sub}. ${parts.map((p) => `${p.label} ${p.value}`).join(', ')}`} style={{ flex: 'none' }}>
      <circle cx="70" cy="70" r={R} fill="none" stroke="color-mix(in srgb, var(--text2) 18%, transparent)" stroke-width="12" />
      {total > 0 && parts.filter((p) => p.value > 0).map((p) => {
        const len = (p.value / total) * C
        const el = <circle cx="70" cy="70" r={R} fill="none" stroke={p.color} stroke-width="12" stroke-dasharray={`${Math.max(0, len - 3)} ${C}`} stroke-dashoffset={-off} transform="rotate(-90 70 70)" stroke-linecap="round" style={{ filter: `drop-shadow(0 0 6px ${p.color})` }} />
        off += len
        return el
      })}
      <text x="70" y="70" text-anchor="middle" font-size="24" font-weight="700" fill="var(--text)" font-family="var(--font-display)">{center}</text>
      <text x="70" y="90" text-anchor="middle" font-size="8.5" fill="var(--text2)">{sub}</text>
    </svg>
  )
}

function WeekBars({ data }: { data: { day: string; value: number }[] }) {
  const max = Math.max(4, ...data.map((d) => d.value))
  const days = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
  return (
    <figure style={{ margin: 0 }} aria-label={`Actions enregistrées par jour : ${data.map((d) => d.value).join(', ')}`}>
      <svg viewBox="0 0 320 150" width="100%" role="img">
        {[0, 0.5, 1].map((f) => <line x1="0" x2="320" y1={120 - f * 105} y2={120 - f * 105} stroke="var(--border)" stroke-dasharray="3 4" />)}
        {data.map((d, i) => {
          const h = (d.value / max) * 105, x = 14 + i * 44
          const c = i === data.length - 1 ? 'var(--chart2)' : 'var(--chart)'
          return <g><rect x={x} y={120 - h} width="26" height={Math.max(2, h)} rx="5" fill={c} style={{ filter: `drop-shadow(0 0 6px ${c})` }} />
            {d.value > 0 && <text x={x + 13} y={114 - h} text-anchor="middle" font-size="10" font-weight="600" fill="var(--text)">{d.value}</text>}
            <text x={x + 13} y="138" text-anchor="middle" font-size="10" fill="var(--text2)">{days[new Date(d.day + 'T12:00').getDay()]}</text></g>
        })}
      </svg>
      <figcaption class="xs muted">Actions enregistrées par jour (création, modification, validation). Aujourd'hui en orange.</figcaption>
    </figure>
  )
}

function Waves() {
  const hs = [10, 22, 14, 32, 18, 26, 12]
  return <span class="waves" aria-hidden="true">{hs.map((h) => <span style={{ height: `${h}px` }} />)}</span>
}

function Epaulette() {
  return (
    <svg viewBox="0 0 60 60" width="52" height="52" aria-hidden="true">
      <defs><linearGradient id="gold" x1="0" x2="1"><stop offset="0" stop-color="#8A5A14" /><stop offset=".5" stop-color="#F6C453" /><stop offset="1" stop-color="#A86F1A" /></linearGradient></defs>
      <g transform="rotate(-35 30 30)">{[0, 1, 2, 3].map((i) => <rect x="8" y={14 + i * 9} width="44" height="5.5" rx="1.5" fill="url(#gold)" />)}</g>
    </svg>
  )
}

export { Card, LOGO, upcoming }
// --- Panneau contextuel (iPad / PC) -------------------------------------------------------------------

export function ContextPanel({ route, onSplit }: { route: Route; onSplit: (r: string) => void }) {
  useStore()
  const t = today()
  const ev = list('events').filter((e) => e.date === t && e.status === 'PLANNED').sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''))
  const caseId = route.parts[0] === 'dossiers' ? route.parts[1] : null
  const c = caseId ? getData().cases.find((x) => x.id === caseId) : null
  const lines = briefingLines(t)
  return (
    <div class="col gap4">
      {c && (
        <Card title="Dossier sélectionné" icon="folder">
          <strong>{c.title}</strong>
          <div class="row wrap" style={{ marginTop: '6px' }}><CategoryChip code={c.category} /></div>
          <div class="small muted" style={{ marginTop: '6px' }}>{c.people.join(', ')}</div>
          <Btn sm icon="focus" onClick={() => navigate(`/dossiers/${c.id}?focus=1`)} class="block">Mode Focus</Btn>
        </Card>
      )}
      <Card title="Aujourd'hui" icon="calendar">
        {ev.length ? <div class="list">{ev.map((e) => <Row title={e.title} subtitle={e.startTime ?? 'Journée'} onClick={() => navigate(`/agenda?d=${t}`)} />)}</div> : <span class="small muted">Aucun événement.</span>}
      </Card>
      <Card title="Alertes" icon="alert">
        {lines.length ? <div class="col">{lines.map((l) => <button class={`badge tone-${l.tone}`} style={{ cursor: 'pointer', justifyContent: 'flex-start' }} onClick={() => navigate(l.route)}>{l.text}</button>)}</div> : <span class="small muted">Rien à signaler.</span>}
      </Card>
      <Card title="Échéances (7 j)" icon="clock">
        {upcoming(t, 7).slice(0, 6).map((x) => <Row title={x.title} subtitle={fmtDayNice(x.day)} onClick={() => navigate(x.route)} />)}
        {!upcoming(t, 7).length && <span class="small muted">Rien sur 7 jours.</span>}
      </Card>
      <Card title="Écran partagé" icon="split">
        <div class="row wrap">{['/agenda', '/taches', '/relances', '/notes'].map((r) => <Btn sm onClick={() => onSplit(r)}>{SECTIONS.find((s) => s.route === r)?.label}</Btn>)}</div>
        <span class="xs muted">Astuce : clic droit sur un module du menu pour l'ouvrir à côté.</span>
      </Card>
    </div>
  )
}

// --- Tous les modules (iPhone) --------------------------------------------------------------------------

export function ModuleGrid() {
  const hidden = new Set(getData().settings.hiddenSections)
  return (
    <div class="page">
      <div class="row between" style={{ marginBottom: '14px' }}><h1>Tous les modules</h1><Btn icon="lock" onClick={() => dispatchEvent(new Event('so-lock'))}>Verrouiller</Btn></div>
      <div class="grid tight">
        {SECTIONS.filter((s) => !hidden.has(s.id)).map((s) => (
          <button class="card clickable col" style={{ alignItems: 'flex-start', textAlign: 'left' }} onClick={() => navigate(s.route)}>
            <span class="icon-dot" style={{ width: '38px', height: '38px', borderRadius: '10px', display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--accent) 15%, transparent)', color: 'var(--accent)' }}><Icon name={s.icon} size={20} /></span>
            <strong class="small">{s.label}</strong>
          </button>
        ))}
      </div>
    </div>
  )
}

// --- Morning Briefing ----------------------------------------------------------------------------------

export function Briefing() {
  const d = useStore()
  const t = today()
  const [mode, setMode] = useState<'day' | 'week' | 'month'>('day')
  const lines = briefingLines(t)
  const horizon = mode === 'day' ? 1 : mode === 'week' ? 7 : 30
  const up = upcoming(t, horizon)
  const from = new Date(); from.setDate(from.getDate() - horizon)
  const fromIso = from.toISOString()
  const created = list('cases').filter((c) => c.createdAt >= fromIso).length
  const closed = list('cases').filter((c) => c.closedAt && c.closedAt >= fromIso).length
  const doneTasks = list('tasks').filter((x) => x.completedAt && x.completedAt >= fromIso).length
  const title = d.profile.fullName ? `Bonjour ${d.profile.fullName}.` : 'Bonjour Captain.'
  return (
    <div class="page" style={{ maxWidth: '900px' }}>
      <div class="page-head"><h1>Morning Briefing</h1><div class="seg">{(['day', 'week', 'month'] as const).map((m) => <button class={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m === 'day' ? 'Quotidien' : m === 'week' ? 'Hebdomadaire' : 'Mensuel'}</button>)}</div></div>
      <div class="col" style={{ alignItems: 'center', textAlign: 'center', gap: '4px', margin: '6px 0 16px' }}>
        <span style={{ color: '#FFC857', filter: 'drop-shadow(0 0 10px #FF8A00)' }}><Icon name="sun" size={46} /></span>
        <h2 style={{ fontSize: '1.5rem' }}>Morning Briefing</h2>
        <span class="small muted" style={{ textTransform: 'capitalize' }}>{frLong(t)}</span>
        <span class="small">{title}</span>
      </div>
      <div class="ph-brief">
        <strong style={{ display: 'block', marginBottom: '6px' }}>Vos priorités aujourd'hui</strong>
        {lines.length ? lines.map((l) => (
          <button onClick={() => navigate(l.route)}>
            <span style={{ color: l.tone === 'red' || l.tone === 'orange' ? '#FF8A00' : '#FFC857' }}><Icon name={/simulateur/i.test(l.text) ? 'plane' : /line check/i.test(l.text) ? 'shield' : /qualification|cours/i.test(l.text) ? 'cap' : /relance|demande/i.test(l.text) ? 'bell' : /mémo/i.test(l.text) ? 'mic' : /bloqu/i.test(l.text) ? 'alert' : 'checkbox'} size={22} /></span>
            <span><b>{l.count}</b>{l.text.replace(/^\d+\s*/, '')}</span>
          </button>
        )) : <p class="small" style={{ padding: '8px 0' }}>Aucune priorité particulière n'est enregistrée.</p>}
      </div>
      <div class="section"><h2><Icon name="calendar" size={18} />{mode === 'day' ? "Aujourd'hui et demain" : mode === 'week' ? '7 prochains jours' : '30 prochains jours'}</h2>
        <Card>{up.length ? <div class="list">{up.map((x) => <Row title={x.title} subtitle={`${fmtDayNice(x.day)}${x.time ? ' · ' + x.time : ''}`} onClick={() => navigate(x.route)} />)}</div> : <Empty icon="calendar" title="Rien de prévu" />}</Card>
      </div>
      {mode !== 'day' && (
        <div class="section"><h2><Icon name="chart" size={18} />Synthèse de la période écoulée</h2>
          <div class="grid tight"><div class="card stat"><span class="v">{created}</span><span class="l">dossiers créés</span></div><div class="card stat"><span class="v">{closed}</span><span class="l">dossiers clôturés</span></div><div class="card stat"><span class="v">{doneTasks}</span><span class="l">tâches terminées</span></div></div>
        </div>
      )}
      <p class="xs muted" style={{ marginTop: '18px' }}>Le briefing s'appuie exclusivement sur les informations enregistrées dans l'application. Heure du briefing : {d.settings.briefingHour} h (modifiable dans Paramètres).</p>
    </div>
  )
}

export { BarChart }
