import { nextRosterDuty, algerTime, utcInstant } from './Roster'
import { DUTY_KIND } from '../../core/roster'
import type { RosterItem } from '../../store/types'
import type { ComponentChildren, JSX } from 'preact'
import { Icon } from '../icons'
import { navigate, type Route } from '../router'
import { getData, list, useStore } from '../../store/store'
import { frShort, parseDay } from '../../core/dates'
import { briefingLines, dashboardStats, last7Days, nextActivity } from '../../services/insights'
import { today, Empty, Sheet, TextInput, Btn } from '../kit'
import { useState } from 'preact/hooks'
import { createPortal } from 'preact/compat'
import logo from '../../assets/ck/logo.jpg'
import { Epaulette } from '../Epaulette'
import { pal } from '../colors'
import { useMetar } from '../../services/metar'
import { windText } from '../../core/metar'
import { WeatherIcon } from '../WeatherIcon'
import { mutate } from '../../store/store'
import plane from '../../assets/ck/plane.jpg'
import tower from '../../assets/ck/tower.jpg'
import cockpit from '../../assets/ck/cockpit.jpg'
import simulator from '../../assets/ck/simulator.jpg'

// Reproduction du modèle de référence fourni par l'utilisateur (iPad / PC).
// Tous les chiffres sont calculés à partir des données enregistrées ; rien n'est inventé.

export const CK_NAV: { label: string; icon: string; route: string; color?: string; match: (p: string) => boolean }[] = [
  { label: 'Accueil', color: '#FF9A1F', icon: 'home', route: '/', match: (p) => p === '/' },
  { label: 'Formation', color: '#3B9CFF', icon: 'plane', route: '/formation', match: (p) => /^\/(formation|simulateur|suivi\/(line|pl)|line-checks|projets|documentation)/.test(p) },
  { label: 'Équipages', color: '#22C55E', icon: 'headset', route: '/personnel', match: (p) => p.startsWith('/personnel') },
  { label: 'Planification', color: '#A970FF', icon: 'calendarDots', route: '/planification', match: (p) => /^\/(planification|programme|agenda|taches|rappels|relances|briefing|notes|memos|boite|enregistrer|assistant|recherche)/.test(p) },
  { label: 'Suivi & Évaluations', color: '#F472B6', icon: 'statsUp', route: '/suivi-evaluations', match: (p) => /^\/(suivi-evaluations|suivi\/eval)/.test(p) },
  { label: 'Dossiers', color: '#FACC15', icon: 'doc', route: '/dossiers', match: (p) => p.startsWith('/dossiers') || p.startsWith('/archives') },
  { label: 'Cours au sol', color: '#22D3EE', icon: 'layers', route: '/cours-sol', match: (p) => p.startsWith('/cours-sol') },
  { label: 'Rapports', color: '#2DD4BF', icon: 'chart', route: '/rapports', match: (p) => p.startsWith('/rapports') },
  { label: 'Paramètres', color: '#94A3B8', icon: 'gear', route: '/parametres', match: (p) => p.startsWith('/parametres') }
]

export function CockpitShell({ route, children, onLock }: { route: Route; children: ComponentChildren; onLock: () => void }) {
  return (
    <div class="ck" style={{ '--ck-plane': `url(${plane})` } as JSX.CSSProperties}>
      <nav class="ck-side" aria-label="Navigation principale">
        <button class="ck-logo" style={{ backgroundImage: `url(${logo})`, border: 0, cursor: 'pointer' }} onClick={() => navigate('/')} aria-label="SECTOR ONE – Accueil" />
        <div class="ck-nav">
          {CK_NAV.map((n) => {
            const on = n.match(route.path)
            return <button class={`ck-item ${on ? 'on' : ''}`} style={{ '--c': n.color } as JSX.CSSProperties} aria-current={on ? 'page' : undefined} onClick={() => navigate(n.route)}><Icon name={n.icon} /><span>{n.label}</span></button>
          })}
          <button class="ck-item" onClick={onLock} style={{ borderBottom: 0, opacity: .75 }}><Icon name="lock" /><span>Verrouiller</span></button>
        </div>
        <div class="ck-tower" style={{ backgroundImage: `url(${tower})` }} aria-hidden="true" />
      </nav>
      {route.path === '/' ? <CockpitHome /> : <div class="ck-content">{children}</div>}
    </div>
  )
}

function CockpitHome() {
  const d = useStore()
  const t = today()
  const st = dashboardStats(t)
  const alerts = briefingLines(t)
  const name = d.profile.fullName || 'Captain'
  const total = st.activity.reduce((a, b) => a + b.value, 0)
  const ACT_COLORS = ['#3B9CFF', '#FF9A1F', '#22C55E', '#A970FF']
  const DL_COLORS = ['#FF9A1F', '#3B9CFF', '#A970FF', '#22C55E']
  const maxDl = Math.max(1, ...st.deadlines.map((x) => x.value))
  const next = nextActivity(t)
  const myNext = nextRosterDuty()
  const ops = d.settings.opsNotes ?? []
  return (
    <main class="ck-main">
      <div class="ck-card ck-head">
        <div class="ck-epa" style={{ display: 'grid', placeItems: 'center', background: 'radial-gradient(circle at 30% 30%, #1d2638, #06090f)' }}><Epaulette size="88%" /></div>
        <div class="tx"><b>Bonjour {name}</b><span>{d.profile.jobTitle}</span><span>{d.profile.sector.replace('&', '/')}</span></div>
        <div class="ck-icons">
          <button class="mic" onClick={() => navigate('/enregistrer')} aria-label="Nouveau mémo vocal" title="Nouveau mémo vocal"><Icon name="mic" /></button>
          <button onClick={() => navigate('/recherche')} aria-label="Rechercher" title="Rechercher"><Icon name="search" /></button>
          <button onClick={() => navigate('/briefing')} aria-label={`Briefing : ${alerts.length} alerte(s)`} title="Briefing"><Icon name="bell" />{alerts.length > 0 && <span class="dot" />}</button>
        </div>
      </div>

      <div class="ck-kpis">
        <Kpi c="#FF9A1F" icon="calendarDots" label="Priorités" n={st.priorities} go="/briefing" />
        <Kpi c="#3B9CFF" icon="calendarCheck" label="Tâches" n={st.tasks} go="/taches?v=all" />
        <Kpi c="#22C55E" icon="plane" label="Simulateur" n={st.simUpcoming} go="/simulateur" />
        <Kpi c="#A970FF" icon="folder" label="Dossiers" n={st.cases} go="/dossiers" />
      </div>

      <div class="ck-row ck-r1">
        <section class="ck-card">
          <h3>Activité Formation</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '18px', alignItems: 'center', height: 'calc(100% - 40px)' }}>
            <Donut parts={st.activity.map((a, i) => ({ v: a.value, c: ACT_COLORS[i] }))} label={st.completion === null ? '—' : `${st.completion} %`} />
            <div>{st.activity.map((a, i) => <div class="ck-legend"><i style={{ background: ACT_COLORS[i], color: ACT_COLORS[i] }} /><span>{a.label}</span><b>{a.value}</b></div>)}
              {!total && <span class="xs" style={{ color: '#9FB2CC' }}>Aucun dossier ouvert dans ces domaines.</span>}</div>
          </div>
        </section>
        <section class="ck-card">
          <h3>Échéances <small>(30 jours)</small></h3>
          {st.deadlines.map((x, i) => (
            <div class="ck-bar" style={{ '--k': DL_COLORS[i % 4] } as JSX.CSSProperties}><Icon name={i === 0 ? 'plane' : i === 1 ? 'shield' : i === 2 ? 'layers' : 'cap'} /><span class="ellipsis">{i === 0 ? 'QT' : i === 3 ? 'Cours au sol' : x.label}</span>
              <div class="tr"><div style={{ width: `${(x.value / maxDl) * 100}%` }} /></div><b>{x.value}</b></div>
          ))}
        </section>
        <div class="ck-stack">
          <MeteoCard />
          <section class="ck-card">
            <h3 style={{ marginBottom: '4px' }}>Infos Ops</h3>
            {ops.length ? ops.slice(0, 2).map((o, i) => <button class="ck-ops" onClick={() => navigate('/parametres?s=ops')}><Icon name={i === 0 ? 'alert' : 'doc'} /><span class="ellipsis">{o}</span><Icon name="chevron" /></button>)
              : <button class="ck-ops" onClick={() => navigate('/parametres?s=ops')}><Icon name="doc" /><span style={{ color: '#C9D6EA' }}>Ajouter mes infos Ops (NOTAM…)</span><Icon name="chevron" /></button>}
          </section>
        </div>
      </div>

      <div class="ck-row ck-r2">
        <button class="ck-card ck-photo" style={{ backgroundImage: `url(${cockpit})`, cursor: 'pointer' }} onClick={() => navigate('/enregistrer')} aria-label="Nouveau mémo vocal" title="Nouveau mémo vocal" />
        <section class="ck-card">
          <h3><Icon name="people" />Suivi des équipages</h3>
          <div class="ck-trio">
            <button onClick={() => navigate('/line-checks?f=OK')}><span class="ic" style={{ background: '#22C55E', boxShadow: '0 0 10px #22C55E' }}>✓</span><span class="lb">À jour</span><span class="nb">{st.crews.ok}</span></button>
            <button onClick={() => navigate('/line-checks?f=A_PROG')}><span class="ic" style={{ background: '#FF9A1F', boxShadow: '0 0 10px #FF9A1F' }}>↻</span><span class="lb">À programmer</span><span class="nb" style={{ color: '#FFB347' }}>{st.crews.toSchedule}</span></button>
            <button onClick={() => navigate('/line-checks?f=PP')}><span class="ic" style={{ background: '#EF4444', boxShadow: '0 0 10px #EF4444' }}>✕</span><span class="lb">À reprogrammer</span><span class="nb" style={{ color: '#FF6B6B' }}>{st.crews.toReschedule}</span></button>
          </div>
        </section>
        <section class="ck-card">
          <h3><Icon name="calendarDots" />Planning Simulateur</h3>
          <div class="ck-sim">
            <div class="img" style={{ backgroundImage: `url(${simulator})` }} role="img" aria-label="Simulateur" />
            <div class="rows">
              <button onClick={() => navigate(`/simulateur?d=${t}`)}><Icon name="calendarDots" /><span>Séances aujourd'hui</span><b>{st.simToday}</b><Icon name="chevron" /></button>
              <button onClick={() => navigate('/simulateur?v=table')}><Icon name="calendarDots" /><span>Prochaines séances</span><b>{st.simNext}</b><Icon name="chevron" /></button>
            </div>
          </div>
        </section>
      </div>

      <div class="ck-row ck-r3">
        <section class="ck-card"><h3>Activité des 7 derniers jours</h3><Week data={last7Days(t)} /></section>
        <section class="ck-card">
          <h3><Icon name="calendarDots" />{myNext ? 'Ma prochaine activité' : 'Prochaine activité'}</h3>
          {myNext ? <MyNextCard x={myNext} /> : next ? (
            <button class="ck-next" onClick={() => navigate(next.route)}>
              <Icon name={next.icon === 'plane' ? 'plane' : 'calendar'} />
              <div style={{ minWidth: 0 }}><div class="t ellipsis">{next.title}</div>{next.sub && <div class="s ellipsis">{next.sub}</div>}<div class="s"><Icon name="calendar" />{niceDay(next.day)}{next.time ? ` – ${next.time}` : ''}</div></div>
              <span class="chev"><Icon name="chevron" /></span>
            </button>
          ) : <Empty icon="plane" title="Aucune activité programmée" />}
        </section>
        <section class="ck-card">
          <h3><Icon name="alert" />Alertes &amp; Actions</h3>
          {alerts.length ? alerts.slice(0, 2).map((a) => (
            <button class="ck-alert" style={{ '--a': a.tone === 'red' || a.tone === 'orange' ? '#FF9A1F' : '#3B9CFF' } as JSX.CSSProperties} onClick={() => navigate(a.route)}>
              <Icon name={a.tone === 'red' || a.tone === 'orange' ? 'alert' : 'info'} /><span class="ellipsis">{a.text}</span><span class="ch"><Icon name="chevron" /></span>
            </button>
          )) : <span style={{ color: '#C9D6EA' }}>Rien à signaler.</span>}
          {alerts.length > 2 && <button class="ck-ops" style={{ color: '#9FB2CC' }} onClick={() => navigate('/briefing')}><span /><span>+ {alerts.length - 2} autre(s)</span><Icon name="chevron" /></button>}
        </section>
      </div>
    </main>
  )
}

/** Carte Météo : METAR en direct de l'aérodrome choisi, dessin du temps présent. */
function MeteoCard() {
  const d = useStore()
  const icao = d.settings.opsAirport
  const on = !!d.settings.metarOnline
  const { metar, fetchedAt, error, loading, refresh } = useMetar(icao, on)
  const [pick, setPick] = useState(false)
  const chip = <button class="ck-wx-code" title="Changer d'aérodrome" aria-label={`Aérodrome ${icao} : changer`} onClick={(e) => { e.stopPropagation(); setPick(true) }}>{icao} ▾</button>
  const sheet = pick && createPortal(<AirportSheet current={icao} onClose={() => setPick(false)} />, document.body)
  const enable = () => {
    if (!confirm(`Afficher le METAR en direct ?\n\nL'application se connectera à aviationweather.gov (service météo public) en envoyant uniquement le code « ${icao} ». Aucune donnée professionnelle n'est transmise. Désactivable dans Paramètres → Météo et infos Ops.`)) return
    mutate((x) => { x.settings.metarOnline = true })
  }
  if (!on) return (
    <section class="ck-card ck-wx" role="button" tabIndex={0} onClick={enable} style={{ cursor: 'pointer' }}>
      <h3 style={{ marginBottom: '4px' }}>Météo &amp; Ops {chip}</h3>
      <div class="ck-meteo"><WeatherIcon icon="partly" size={52} /><div style={{ color: '#DCE6F5' }}>Touchez pour afficher le METAR en direct</div><Icon name="chevron" /></div>
      {sheet}
    </section>
  )
  return (
    <section class="ck-card ck-wx" role="button" tabIndex={0} title="Actualiser le METAR" onClick={refresh} style={{ cursor: 'pointer' }}>
      <h3 style={{ marginBottom: '2px' }}>Météo &amp; Ops {chip}{metar?.time && <small>{metar.time}</small>}</h3>
      {metar ? (
        <>
          <div class="ck-wx-top">
            <WeatherIcon icon={metar.icon} size={54} />
            <div style={{ minWidth: 0 }}>
              <b class="ellipsis" style={{ display: 'block', fontSize: '1.05em' }}>{metar.label}</b>
              <span class="ck-wx-facts">{windText(metar)}{metar.tempC !== null && ` · ${metar.tempC}°C`}{metar.qnh && ` · Q${metar.qnh}`}{metar.visibilityM !== null && !metar.cavok && ` · ${metar.visibilityM >= 10000 ? '≥10 km' : metar.visibilityM + ' m'}`}</span>
            </div>
          </div>
          <div class="ck-wx-raw">{metar.raw}</div>
        </>
      ) : <div class="ck-meteo"><WeatherIcon icon="cloudy" size={48} /><div style={{ color: '#DCE6F5' }}>{loading ? 'Chargement du METAR…' : error ?? `Aucun METAR récent pour ${icao}`}</div><span /></div>}
      {metar && error && <div class="xs" style={{ color: '#FFB347' }}>{error} — dernier METAR reçu{fetchedAt ? ` (${new Date(fetchedAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })})` : ''}</div>}
      {sheet}
    </section>
  )
}

const AIRPORTS: [string, string][] = [['DAAG', 'Alger'], ['DAOO', 'Oran'], ['DABC', 'Constantine'], ['DABB', 'Annaba'], ['DAUH', 'Hassi Messaoud'], ['DAAT', 'Tamanrasset'], ['DAUG', 'Ghardaïa'], ['DAOF', 'Tindouf'], ['LFPG', 'Paris-CDG'], ['LFPO', 'Paris-Orly'], ['LFML', 'Marseille'], ['LFLL', 'Lyon']]

/** Choix de l'aérodrome de la carte Météo : liste rapide, récents, ou code OACI libre. */
function AirportSheet({ current, onClose }: { current: string; onClose: () => void }) {
  const d = getData()
  const [code, setCode] = useState('')
  const choose = (c: string) => {
    const v = c.trim().toUpperCase()
    if (!/^[A-Z]{4}$/.test(v)) return
    mutate((x) => { x.settings.opsAirport = v; x.settings.opsRecent = [v, ...(x.settings.opsRecent ?? []).filter((r) => r !== v)].slice(0, 6) })
    onClose()
  }
  const recent = (d.settings.opsRecent ?? []).filter((r) => !AIRPORTS.some(([c]) => c === r))
  return (
    <div>
      <Sheet title="Aérodrome de la carte Météo" onClose={onClose}>
        <form class="row" onSubmit={(e) => { e.preventDefault(); choose(code) }}>
          <div class="grow"><TextInput value={code} onInput={(v) => setCode(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} placeholder="Code OACI (4 lettres), ex. DAAG" /></div>
          <Btn kind="primary" type="submit" disabled={code.length !== 4}>Choisir</Btn>
        </form>
        {recent.length > 0 && <><div class="small muted" style={{ margin: '14px 0 6px' }}>Récents</div><div class="row wrap">{recent.map((r) => <button class={`chip ${r === current ? 'on' : ''}`} style={{ '--c': '#3B9CFF' } as JSX.CSSProperties} onClick={() => choose(r)}>{r}</button>)}</div></>}
        <div class="small muted" style={{ margin: '14px 0 6px' }}>Aérodromes</div>
        <div class="grid tight" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))' }}>
          {AIRPORTS.map(([c, n]) => <button class={`chip ${c === current ? 'on' : ''}`} style={{ '--c': '#3B9CFF', justifyContent: 'flex-start', padding: '10px 12px' } as JSX.CSSProperties} onClick={() => choose(c)}><b>{c}</b>&nbsp;{n}</button>)}
        </div>
      </Sheet>
    </div>
  )
}

/** Carte « Ma prochaine activité » (programme AIMS/eCrew) : heure de présentation en UTC et heure d'Alger. */
function MyNextCard({ x }: { x: RosterItem }) {
  const k = DUTY_KIND[x.kind]
  return (
    <button class="ck-next" style={{ '--a': k.color } as JSX.CSSProperties} onClick={() => navigate(`/programme?d=${x.day}`)}>
      <Icon name={k.icon} />
      <div style={{ minWidth: 0 }}>
        <div class="t ellipsis">{x.kind === 'FLIGHT' ? `Vol ${x.label}` : `${x.code} — ${x.label}`}</div>
        <div class="s"><Icon name="calendar" />{niceDay(x.day)}{x.allDay ? '' : ` · présentation ${x.report ?? x.start ?? '—'}Z`}</div>
        {!x.allDay && (x.report ?? x.start) && <div class="s" style={{ color: '#FFC857' }}>{algerTime(utcInstant(x.day, (x.report ?? x.start)!))} heure d'Alger</div>}
      </div>
      <span class="chev"><Icon name="chevron" /></span>
    </button>
  )
}

const ABBR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const niceDay = (d: string) => { const p = parseDay(d)!; return `${p.d} ${ABBR[p.m - 1]}` }

function Kpi({ icon, label, n, go, c }: { icon: string; label: string; n: number; go: string; c: string }) {
  return <button class="ck-kpi" style={{ '--k': c } as JSX.CSSProperties} onClick={() => navigate(go)} aria-label={`${label} : ${n}`}><Icon name={icon} /><span><span class="l">{label}</span><span class="n">{n}</span></span></button>
}

function Donut({ parts, label }: { parts: { v: number; c: string }[]; label: string }) {
  const total = parts.reduce((a, b) => a + b.v, 0)
  const R = 58, C = 2 * Math.PI * R
  let off = 0
  return (
    <svg viewBox="0 0 150 150" style={{ height: 'min(100%, 170px)', width: 'auto', maxWidth: '170px', aspectRatio: '1' }} role="img" aria-label={`Taux de réalisation ${label}`}>
      <circle cx="75" cy="75" r={R} fill="none" stroke="rgba(120,150,190,.18)" stroke-width="11" />
      {total > 0 && parts.filter((p) => p.v > 0).map((p) => { const len = (p.v / total) * C; const el = <circle cx="75" cy="75" r={R} fill="none" stroke={p.c} stroke-width="11" stroke-dasharray={`${Math.max(0, len - 2)} ${C}`} stroke-dashoffset={-off} transform="rotate(-90 75 75)" style={{ filter: `drop-shadow(0 0 5px ${p.c})` }} />; off += len; return el })}
      <g transform="translate(57 38) scale(1.5)" fill="none" stroke="#22C7F5" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style={{ filter: 'drop-shadow(0 0 4px #22C7F5)' }}><path d="M10.5 20l1.5-6-6 2-1-1.5 7-5V4.5a1.5 1.5 0 0 1 3 0V9.5l7 5-1 1.5-6-2 1.5 6-2.5 1z" /></g>
      <text x="75" y="102" text-anchor="middle" font-size="26" font-weight="700" fill="#fff">{label}</text>
    </svg>
  )
}

function Week({ data }: { data: { day: string; value: number }[] }) {
  const max = Math.max(8, ...data.map((d) => d.value))
  const step = max <= 8 ? 2 : Math.ceil(max / 4)
  const top = Math.ceil(max / step) * step
  const names = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
  return (
    <svg class="ck-week" viewBox="0 0 360 160" width="100%" preserveAspectRatio="none" role="img" aria-label={`Actions enregistrées par jour : ${data.map((d) => d.value).join(', ')}`}>
      <defs>
        <linearGradient id="wb" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#1E7BFF" /><stop offset="1" stop-color="#3DC2FF" /></linearGradient>
        <linearGradient id="wo" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FF8A00" /><stop offset="1" stop-color="#FFC14D" /></linearGradient>
      </defs>
      {Array.from({ length: top / step + 1 }, (_, k) => { const y = 135 - (k * step / top) * 125; return <g><line x1="24" x2="356" y1={y} y2={y} stroke="rgba(120,150,190,.18)" /><text x="12" y={y + 4} font-size="10" fill="#C9D6EA" text-anchor="middle">{k * step}</text></g> })}
      {data.map((d, i) => { const h = (d.value / top) * 125, x = 36 + i * 46; return <g><rect x={x} y={135 - h} width="26" height={Math.max(1, h)} fill={pal(i)} style={{ filter: `drop-shadow(0 0 5px ${pal(i)})` }} /><text x={x + 13} y="153" font-size="11" fill="#E1EAF8" text-anchor="middle">{names[new Date(d.day + 'T12:00').getDay()]}</text></g> })}
    </svg>
  )
}

/** Pages « Formation », « Planification », « Suivi & Évaluations » : accès aux modules regroupés. */
export function Hub({ kind }: { kind: 'formation' | 'planification' | 'suivi' }) {
  useStore()
  const st = dashboardStats(today())
  const H: Record<string, [string, [string, string, string, string][]]> = {
    formation: ['Formation', [['Simulateur', 'plane', '/simulateur', `${st.simUpcoming} séance(s) sur 7 jours`], ['Instruction en ligne', 'route', '/suivi/line', ''], ['Instruction PL', 'shield', '/suivi/pl', ''], ['Line Checks', 'seal', '/line-checks', `${st.lineChecks} pilote(s) suivis`], ['Qualifications', 'rosette', '/dossiers?cat=QUALIFICATIONS', ''], ['Instructeurs', 'people', '/dossiers?cat=INSTRUCTEURS', ''], ['Projets', 'hammer', '/projets', ''], ['Documentation', 'doc', '/documentation', '']]],
    planification: ['Planification', [['Mon programme (AIMS)', 'calendar', '/programme', 'Vols, simulateur, bureau, repos'], ['Nouveau mémo vocal', 'mic', '/enregistrer', 'Parlez, l’application organise'], ['Boîte de réception', 'inbox', '/boite', ''], ['Agenda', 'calendar', '/agenda', ''], ['Tâches', 'checkbox', '/taches', `${st.tasks} ouverte(s)`], ['Rappels', 'bell', '/rappels', ''], ['Relances', 'reply', '/relances', ''], ['Morning Briefing', 'briefing', '/briefing', ''], ['Notes', 'note', '/notes', ''], ['Mémos vocaux', 'wave', '/memos', ''], ['Assistant', 'sparkles', '/assistant', ''], ['Recherche', 'search', '/recherche', '']]],
    suivi: ['Suivi & Évaluations', [["Vols d'évaluation", 'checklist', '/suivi/eval', `${st.evalActive} suivi(s) en cours`], ['Line Checks', 'seal', '/line-checks', ''], ['Instruction en ligne', 'route', '/suivi/line', ''], ['Instruction PL', 'shield', '/suivi/pl', ''], ['Rapports', 'chart', '/rapports', ''], ['Archives', 'archive', '/archives', '']]]
  }
  const [title, items] = H[kind]
  return (
    <div class="page">
      <h1 style={{ margin: '10px 4px 18px', fontSize: '1.8rem' }}>{title}</h1>
      <div class="ck-hub">
        {items.map(([l, ic, r, sub], i) => <button class="ck-kpi" style={{ height: '96px', '--k': pal(i) } as JSX.CSSProperties} onClick={() => navigate(r)}><Icon name={ic} /><span><span class="l">{l}</span>{sub && <span class="xs" style={{ color: '#C9D6EA' }}>{sub}</span>}</span></button>)}
      </div>
    </div>
  )
}

export const ckToday = () => frShort(today())
export { list, getData }
