import { useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Badge, Btn, Card, CategoryChip, Empty, LOGO, Row, category, fmtDayNice, relTime, today, PriorityBadge, OverdueBadge, Notice, DemoBadge } from '../kit'
import { Icon } from '../icons'
import { navigate, type Route } from '../router'
import { getData, list, mutate, useStore } from '../../store/store'
import { frLong } from '../../core/dates'
import { briefingLines, categoryStats, memosToProcess, openCases, overdueTasks, priorities, todayTasks, upcoming, waitingCases, waitingFollowUps } from '../../services/insights'
import { openSheet } from '../sheets'
import { CARD_IDS } from '../../store/defaults'
import { SECTIONS } from '../sections'
import { MEMO_STATUS } from '../../core/model'
import { BarChart } from './charts'

type CardId = (typeof CARD_IDS)[number]
type Size = { w: 1 | 2 | 3 | 4; h: 'S' | 'M' | 'L' }

// Disposition par défaut propre à chaque skin (iPad / PC).
const PRESETS: Record<string, Partial<Record<CardId, Size>>> = {
  neon: { summary: { w: 4, h: 'S' }, priorities: { w: 2, h: 'L' }, cases: { w: 2, h: 'L' }, overdue: { w: 1, h: 'M' }, today: { w: 1, h: 'M' }, waiting: { w: 2, h: 'M' }, upcoming: { w: 2, h: 'M' }, memos: { w: 2, h: 'M' }, categories: { w: 4, h: 'S' }, agenda: { w: 2, h: 'M' }, recent: { w: 2, h: 'M' }, chart: { w: 2, h: 'M' } },
  obsidian: { summary: { w: 4, h: 'M' }, priorities: { w: 4, h: 'L' }, overdue: { w: 2, h: 'M' }, today: { w: 2, h: 'M' }, waiting: { w: 2, h: 'M' }, upcoming: { w: 2, h: 'M' }, cases: { w: 2, h: 'L' }, memos: { w: 2, h: 'L' }, categories: { w: 4, h: 'S' }, agenda: { w: 2, h: 'M' }, recent: { w: 2, h: 'M' }, chart: { w: 4, h: 'M' } },
  hud: { summary: { w: 4, h: 'S' }, overdue: { w: 1, h: 'S' }, today: { w: 1, h: 'S' }, waiting: { w: 1, h: 'S' }, memos: { w: 1, h: 'S' }, priorities: { w: 2, h: 'M' }, upcoming: { w: 2, h: 'M' }, cases: { w: 2, h: 'M' }, agenda: { w: 2, h: 'M' }, categories: { w: 4, h: 'S' }, recent: { w: 2, h: 'S' }, chart: { w: 2, h: 'S' } },
  titanium: { summary: { w: 4, h: 'S' }, chart: { w: 2, h: 'L' }, priorities: { w: 2, h: 'L' }, overdue: { w: 1, h: 'M' }, today: { w: 1, h: 'M' }, waiting: { w: 2, h: 'M' }, upcoming: { w: 2, h: 'M' }, cases: { w: 2, h: 'M' }, memos: { w: 2, h: 'M' }, categories: { w: 4, h: 'S' }, agenda: { w: 2, h: 'M' }, recent: { w: 2, h: 'M' } }
}
const TITLES: Record<CardId, [string, string]> = {
  summary: ['Résumé', 'briefing'], priorities: ['Priorités du jour', 'flag'], overdue: ['En retard', 'clock'], today: ["Aujourd'hui", 'checkbox'],
  waiting: ['En attente de réponse', 'reply'], upcoming: ['Prochaines échéances', 'calendar'], memos: ['Mémos à traiter', 'mic'], cases: ['Dossiers actifs', 'folder'],
  categories: ['Catégories', 'grid'], agenda: ["Agenda du jour", 'calendar'], recent: ['Activité récente', 'clock'], chart: ['Dossiers ouverts par catégorie', 'chart']
}

function loadSizes(skin: string): Record<string, Size> {
  try { return { ...PRESETS[skin], ...JSON.parse(localStorage.getItem(`so-cards-${skin}`) ?? '{}') } } catch { return { ...PRESETS[skin] } }
}

export function Dashboard({ wide }: { wide: boolean }) {
  const d = useStore()
  const t = today()
  const [edit, setEdit] = useState(false)
  const [sizes, setSizes] = useState(() => loadSizes(d.settings.skin))
  const [dragId, setDragId] = useState<string | null>(null)
  const skin = d.settings.skin
  const order = (d.settings.dashboardCards.filter((x) => (CARD_IDS as readonly string[]).includes(x)) as CardId[]).concat(CARD_IDS.filter((x) => !d.settings.dashboardCards.includes(x)))
  const hidden = new Set(d.settings.hiddenCards)
  const saveSizes = (s: Record<string, Size>) => { setSizes(s); try { localStorage.setItem(`so-cards-${skin}`, JSON.stringify(s)) } catch { /* ignore */ } }
  const move = (from: string, to: string) => mutate((x) => {
    const o = [...order]; const i = o.indexOf(from as CardId), j = o.indexOf(to as CardId)
    o.splice(i, 1); o.splice(j, 0, from as CardId); x.settings.dashboardCards = o
  })
  const greeting = new Date().getHours() < 12 ? 'Bonjour' : new Date().getHours() < 18 ? 'Bon après-midi' : 'Bonsoir'
  const name = d.profile.fullName ? `, ${d.profile.fullName}` : ''
  const empty = !list('cases').length && !list('tasks').length && !list('memos').length

  const body = (id: CardId): JSX.Element => {
    switch (id) {
      case 'summary': return <SummaryCard />
      case 'priorities': { const p = priorities(t); return p.length ? <div class="list">{p.map((x) => <Row icon={x.kind === 'task' ? 'checkbox' : 'folder'} color={category(x.category)?.color} title={x.title} subtitle={<>{x.overdue && <OverdueBadge />}<PriorityBadge p={x.priority} />{x.due && <span>{fmtDayNice(x.due)}</span>}</>} onClick={() => navigate(x.route)} />)}</div> : <Empty icon="flag" title="Aucune priorité">Rien d'urgent ni d'échéance proche.</Empty> }
      case 'overdue': { const o = overdueTasks(t); return <BigNum n={o.length} label="tâche(s) en retard" tone="red" onClick={() => navigate('/taches?v=overdue')} /> }
      case 'today': { const o = todayTasks(t); return <BigNum n={o.length} label="tâche(s) aujourd'hui" tone="blue" onClick={() => navigate('/taches?v=today')} /> }
      case 'waiting': { const f = waitingFollowUps(), w = waitingCases(); return f.length + w.length ? <div class="list">{f.slice(0, 4).map((x) => <Row icon="reply" title={x.subject} subtitle={<>{x.recipient && <span>{x.recipient}</span>}{x.nextDate && <Badge tone={x.nextDate <= t ? 'orange' : 'yellow'} icon="↻">Relance {fmtDayNice(x.nextDate)}</Badge>}</>} onClick={() => navigate('/relances')} />)}{w.slice(0, 4).map((c) => <Row icon="folder" color={category(c.category)?.color} title={c.title} subtitle={<Badge tone="yellow" icon="⧗">En attente</Badge>} onClick={() => navigate(`/dossiers/${c.id}`)} />)}</div> : <Empty icon="reply" title="Aucune demande en attente" /> }
      case 'upcoming': return <UpcomingCard />
      case 'memos': { const m = memosToProcess(); return m.length ? <div class="list">{m.slice(0, 5).map((x) => <Row icon="mic" title={x.title} subtitle={<><Badge tone={MEMO_STATUS[x.status].tone} icon={MEMO_STATUS[x.status].icon}>{MEMO_STATUS[x.status].label}</Badge><span>{relTime(x.recordedAt)}</span></>} onClick={() => navigate(`/memos/${x.id}`)} />)}</div> : <Empty icon="mic" title="Boîte de réception vide" /> }
      case 'cases': { const c = openCases().slice(0, 6); return c.length ? <div class="list">{c.map((x) => <Row icon="folder" color={category(x.category)?.color} title={<>{x.title} <DemoBadge on={x.isDemo} /></>} subtitle={<CategoryChip code={x.category} />} onClick={() => navigate(`/dossiers/${x.id}`)} />)}</div> : <Empty icon="folder" title="Aucun dossier actif" /> }
      case 'categories': return <CategoryTiles />
      case 'agenda': { const ev = list('events').filter((e) => e.date === t).sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? '')); return ev.length ? <div class="list">{ev.map((e) => <Row icon="calendar" color={category(e.category)?.color} title={e.title} subtitle={<><span>{e.startTime ?? 'Journée'}</span>{e.status === 'CANCELLED' && <Badge tone="grey" icon="✕">Annulé</Badge>}</>} onClick={() => navigate(`/agenda?d=${t}`)} />)}</div> : <Empty icon="calendar" title="Rien à l'agenda aujourd'hui" /> }
      case 'recent': return <div class="list">{d.activity.slice(0, 6).map((a) => <div class="li" style={{ cursor: 'default' }}><div class="grow"><div class="small">{a.detail || a.action}</div><div class="xs muted">{relTime(a.at)}</div></div></div>)}{!d.activity.length && <Empty icon="clock" title="Aucune activité" />}</div>
      case 'chart': { const s = categoryStats().filter((x) => x.cases > 0); return s.length ? <BarChart data={s.map((x) => ({ label: x.def.name, value: x.cases }))} unit="dossier(s)" /> : <Empty icon="chart" title="Pas encore de dossier" /> }
    }
  }

  return (
    <div class={`page ${edit ? 'editing' : ''}`}>
      <div class="hero" style={{ marginBottom: '18px' }}>
        <svg class="runway" viewBox="0 0 200 200" aria-hidden="true"><path d="M70 200 L95 40 L105 40 L130 200 Z" fill="currentColor" /><path d="M100 60v12M100 90v14M100 125v16M100 160v20" stroke="var(--bg)" stroke-width="3" /></svg>
        <div class="row between wrap" style={{ position: 'relative' }}>
          <div class="col" style={{ gap: '4px' }}>
            <span class="small muted" style={{ textTransform: 'capitalize' }}>{frLong(t)}</span>
            <h1>{greeting}{name}</h1>
            <span class="small muted">{d.profile.jobTitle} · {d.profile.sector}</span>
          </div>
          <div class="row wrap no-print">
            <Btn kind="mic" icon="mic" onClick={() => navigate('/enregistrer')}>Nouveau mémo</Btn>
            <Btn icon="note" onClick={() => navigate('/notes/nouvelle')}>Note</Btn>
            <Btn icon="checkbox" onClick={() => openSheet({ type: 'task' })}>Tâche</Btn>
            {wide && <Btn icon={edit ? 'check' : 'edit'} kind={edit ? 'primary' : 'ghost'} onClick={() => setEdit(!edit)}>{edit ? 'Terminer' : 'Personnaliser'}</Btn>}
          </div>
        </div>
      </div>
      {empty && (
        <Notice icon="sparkles">Bienvenue ! Appuyez sur <strong>Nouveau mémo</strong> et parlez librement : l'application propose des dossiers, tâches et rappels que vous validez. Pour découvrir l'application avec des exemples fictifs : <a href="#/parametres?s=data">Paramètres → Données de démonstration</a>.</Notice>
      )}
      {edit && (
        <div class="card flat" style={{ marginBottom: '14px' }}>
          <div class="row wrap"><span class="small" style={{ fontWeight: 600 }}>Cartes masquées :</span>
            {CARD_IDS.filter((x) => hidden.has(x)).map((x) => <Btn sm icon="plus" onClick={() => mutate((dd) => { dd.settings.hiddenCards = dd.settings.hiddenCards.filter((y) => y !== x) })}>{TITLES[x][0]}</Btn>)}
            {!CARD_IDS.some((x) => hidden.has(x)) && <span class="small muted">aucune</span>}
            <span class="grow" />
            <Btn sm icon="refresh" onClick={() => { saveSizes({ ...PRESETS[skin] }); mutate((dd) => { dd.settings.dashboardCards = [...CARD_IDS]; dd.settings.hiddenCards = [] }) }}>Disposition par défaut</Btn>
          </div>
          <p class="xs muted" style={{ marginTop: '6px' }}>Faites glisser les cartes pour les réorganiser. La disposition est mémorisée pour le skin « {skin} ».</p>
        </div>
      )}
      <div class={wide ? 'bento' : 'col gap4'} style={{ marginTop: empty ? '14px' : 0 }}>
        {order.filter((id) => !hidden.has(id)).map((id) => {
          const sz = sizes[id] ?? { w: 2, h: 'M' }
          return (
            <section class={`card w${sz.w} h${sz.h}`} key={id} draggable={edit} onDragStart={() => setDragId(id)} onDragOver={(e) => e.preventDefault()}
              onDrop={() => { if (dragId && dragId !== id) move(dragId, id); setDragId(null) }}>
              {id !== 'summary' && (
                <div class="card-head">
                  <h3><Icon name={TITLES[id][1]} />{TITLES[id][0]}</h3>
                  {wide && (
                    <div class="card-tools">
                      <Btn sm kind="ghost" icon="grid" title="Largeur" onClick={() => saveSizes({ ...sizes, [id]: { ...sz, w: ((sz.w % 4) + 1) as Size['w'] } })} />
                      <Btn sm kind="ghost" icon="menu" title="Hauteur" onClick={() => saveSizes({ ...sizes, [id]: { ...sz, h: sz.h === 'S' ? 'M' : sz.h === 'M' ? 'L' : 'S' } })} />
                      <Btn sm kind="ghost" icon="eyeOff" title="Masquer" onClick={() => mutate((dd) => { dd.settings.hiddenCards = [...dd.settings.hiddenCards, id] })} />
                    </div>
                  )}
                </div>
              )}
              {body(id)}
            </section>
          )
        })}
      </div>
    </div>
  )
}

function BigNum({ n, label, tone, onClick }: { n: number; label: string; tone: string; onClick: () => void }) {
  return (
    <button class="col" style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '4px' }} onClick={onClick} aria-label={`${n} ${label}`}>
      <span style={{ fontSize: '2.6rem', fontWeight: 700, fontFamily: 'var(--font-display)', color: n ? `var(--${tone})` : 'var(--text2)', lineHeight: 1 }}>{n}</span>
      <span class="small muted">{label}</span>
    </button>
  )
}

function SummaryCard() {
  const lines = briefingLines(today())
  return (
    <div class="col">
      <div class="row between"><h3 class="row"><Icon name="briefing" size={18} />Résumé</h3><Btn sm kind="ghost" onClick={() => navigate('/briefing')}>Briefing complet</Btn></div>
      {lines.length ? <div class="row wrap">{lines.slice(0, 8).map((l) => <button class={`badge tone-${l.tone}`} style={{ cursor: 'pointer', fontSize: '.82rem', padding: '5px 10px' }} onClick={() => navigate(l.route)}>{l.text}</button>)}</div>
        : <span class="small muted">Rien à signaler : aucune tâche en retard, aucune relance due.</span>}
      <span class="xs muted">Calculé uniquement à partir de vos données enregistrées.</span>
    </div>
  )
}

function UpcomingCard() {
  const t = today()
  const [h, setH] = useState<1 | 3 | 7 | 30>(7)
  const items = upcoming(t, h)
  return (
    <div class="col">
      <div class="seg" role="radiogroup" aria-label="Horizon">{([1, 3, 7, 30] as const).map((x) => <button class={h === x ? 'on' : ''} role="radio" aria-checked={h === x} onClick={() => setH(x)}>{x === 1 ? '24 h' : `${x} j`}</button>)}</div>
      {items.length ? <div class="list">{items.slice(0, 8).map((x) => <Row icon={x.kind === 'event' ? 'calendar' : x.kind === 'followup' ? 'reply' : x.kind === 'case' ? 'folder' : 'checkbox'} color={category(x.category)?.color} title={x.title} subtitle={<span>{fmtDayNice(x.day)}{x.time ? ` · ${x.time}` : ''}</span>} onClick={() => navigate(x.route)} />)}</div>
        : <Empty icon="calendar" title="Rien sur cette période" />}
    </div>
  )
}

function CategoryTiles() {
  const s = categoryStats().filter((x) => x.def.code !== 'INFORMATIONS')
  return (
    <div class="grid tight">
      {s.map((x) => (
        <button class="card flat clickable" style={{ textAlign: 'left', padding: '12px', '--c': x.def.color } as JSX.CSSProperties} onClick={() => navigate(`/dossiers?cat=${x.def.code}`)}
          aria-label={`${x.def.name} : ${x.cases} dossiers actifs, ${x.tasks} actions restantes${x.urgent ? `, ${x.urgent} urgents` : ''}`}>
          <div class="row between"><span class="chip" style={{ '--c': x.def.color } as JSX.CSSProperties}><i /><span class="ellipsis" style={{ maxWidth: '110px' }}>{x.def.name}</span></span>{x.urgent > 0 && <Badge tone="red" icon="!">{x.urgent}</Badge>}</div>
          <div class="row" style={{ marginTop: '8px', gap: '14px' }}><span><strong>{x.cases}</strong> <span class="xs muted">dossiers</span></span><span><strong>{x.tasks}</strong> <span class="xs muted">actions</span></span></div>
        </button>
      ))}
    </div>
  )
}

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
      <h1 style={{ marginBottom: '14px' }}>Tous les modules</h1>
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
      <div class="hero">
        <img src={LOGO} width={48} height={48} style={{ borderRadius: '12px', marginBottom: '10px' }} alt="" />
        <h2 style={{ marginBottom: '8px' }}>{title}</h2>
        <p class="muted" style={{ textTransform: 'capitalize' }}>{frLong(t)}</p>
        <p style={{ marginTop: '12px' }}>{lines.length ? 'Voici vos priorités :' : "Aucune priorité particulière n'est enregistrée."}</p>
        <ul style={{ margin: '8px 0 0', paddingLeft: '20px' }}>{lines.map((l) => <li><a href={`#${l.route}`}>{l.text}</a></li>)}</ul>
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
