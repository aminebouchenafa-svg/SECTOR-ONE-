import { useEffect, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { hasVault, isUnlocked, lock, useStore, getData, mutate } from '../store/store'
import { LockScreen } from './Lock'
import { Toasts, LOGO, Btn, toast } from './kit'
import { Icon } from './icons'
import { navigate, useRoute, type Route } from './router'
import { SECTIONS, sectionForPath } from './sections'
import { SheetHost, openSheet } from './sheets'
import { startReminderLoop } from '../services/reminders'
import { getDraft } from '../services/audio'
import { memosToProcess, openTasks, waitingFollowUps } from '../services/insights'
import { ContextPanel } from './screens/Dashboard'
import { Screen } from './screens'
import { CockpitShell } from './screens/Cockpit'
import { sideFor, skinDef } from './photos'

// --- Thème : appliqué sur <html>, mémorisé hors coffre (aucune donnée métier) ----------------

export function applyTheme(skin: string, appearance: string, effects: boolean) {
  // Chaque skin a son propre mode (jour ou nuit) et sa photo de fond plein écran.
  const def = skinDef(skin)
  const dark = def.mode === 'dark'
  const el = document.documentElement
  el.dataset.skin = def.id
  let bg = document.querySelector<HTMLDivElement>('.app-bg')
  if (!bg) { bg = document.createElement('div'); bg.className = 'app-bg'; bg.setAttribute('aria-hidden', 'true'); document.body.prepend(bg) }
  bg.style.backgroundImage = `url(${def.bg})`
  el.dataset.mode = dark ? 'dark' : 'light'
  el.dataset.effects = effects ? 'on' : 'off'
  try { localStorage.setItem('so-theme', JSON.stringify({ skin, appearance, effects })) } catch { /* stockage indisponible */ }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(el).getPropertyValue('--bg').trim() || '#080F19')
}

function initialTheme() {
  try { const t = JSON.parse(localStorage.getItem('so-theme') ?? 'null'); if (t) return applyTheme(t.skin, t.appearance, t.effects) } catch { /* ignore */ }
  applyTheme('neon', 'dark', true)
}
initialTheme()

export function App() {
  const [phase, setPhase] = useState<'boot' | 'locked' | 'open'>('boot')
  const [exists, setExists] = useState(false)
  useEffect(() => { void hasVault().then((e) => { setExists(e); setPhase(isUnlocked() ? 'open' : 'locked') }) }, [])
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => { const s = isUnlocked() ? getData().settings : null; if (s) applyTheme(s.skin, s.appearance, s.effects); else initialTheme() }
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  if (phase === 'boot') return <div />
  if (phase === 'locked') return <><LockScreen vaultExists={exists} onDone={() => setPhase('open')} /><Toasts /></>
  return <><Unlocked onLock={async () => { await lock(); setExists(true); setPhase('locked') }} /><Toasts /></>
}

function useWide() {
  const [w, set] = useState(() => innerWidth >= 900)
  useEffect(() => { const on = () => set(innerWidth >= 900); addEventListener('resize', on); return () => removeEventListener('resize', on) }, [])
  return w
}

function Unlocked({ onLock }: { onLock: () => void }) {
  const d = useStore()
  const route = useRoute()
  const wide = useWide()
  const s = d.settings

  useEffect(() => { applyTheme(s.skin, s.appearance, s.effects) }, [s.skin, s.appearance, s.effects])
  useEffect(() => { startReminderLoop() }, [])

  // Enregistrement interrompu ? On propose de le récupérer.
  useEffect(() => { void getDraft().then((dr) => { if (dr) toast('Un enregistrement interrompu a été retrouvé.', { label: 'Récupérer', run: () => navigate('/enregistrer?recover=1') }) }) }, [])

  // Verrouillage automatique après inactivité.
  useEffect(() => {
    let last = Date.now()
    const bump = () => { last = Date.now() }
    const evs = ['pointerdown', 'keydown', 'scroll', 'touchstart']
    evs.forEach((e) => addEventListener(e, bump, { passive: true }))
    const t = setInterval(() => { const m = getData()?.settings.autoLockMinutes ?? 10; if (m > 0 && Date.now() - last > m * 60_000) onLock() }, 15_000)
    return () => { evs.forEach((e) => removeEventListener(e, bump)); clearInterval(t) }
  }, [])

  // Raccourcis clavier (PC / iPad avec clavier).
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); navigate('/recherche') ; return }
      if (!e.altKey || typing) return
      const code = e.code
      if (code === 'KeyM') { e.preventDefault(); navigate('/enregistrer') }
      else if (code === 'KeyT') { e.preventDefault(); openSheet({ type: 'task' }) }
      else if (code === 'KeyN') { e.preventDefault(); navigate('/notes/nouvelle') }
      else if (code === 'KeyD') { e.preventDefault(); openSheet({ type: 'case' }) }
      else if (code === 'KeyA') { e.preventDefault(); navigate('/assistant') }
      else if (code === 'KeyL') { e.preventDefault(); onLock() }
      else if (/^Digit[1-9]$/.test(code)) { const sec = SECTIONS.find((x) => x.key === code.slice(5)); if (sec) { e.preventDefault(); navigate(sec.route) } }
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])

  return (
    <>
      {wide ? <CockpitShell route={route} onLock={onLock}><Screen route={route} /></CockpitShell> : <PhoneShell route={route} onLock={onLock} />}
      <SheetHost />
    </>
  )
}

// --- iPhone ---------------------------------------------------------------------------------

function PhoneShell({ route, onLock }: { route: Route; onLock: () => void }) {
  const d = getData()
  const rail = d.settings.skin === 'hud'
  const tabs: [string, string, string][] = [['/', 'home', 'Accueil'], ['/dossiers', 'folder', 'Dossiers'], ['', 'mic', ''], ['/agenda', 'calendar', 'Agenda'], ['/taches', 'checkbox', 'Tâches']]
  const active = (p: string) => (p === '/' ? route.path === '/' : route.path.startsWith(p))
  const sec = sectionForPath(route.path)
  return (
    <div class={rail ? 'has-rail' : ''}>
      <header class="topbar">
        <img src={LOGO} class="logo-sm" alt="" />
        <span class="title grow ellipsis">{route.path === '/' ? 'SECTOR ONE' : sec?.label ?? 'SECTOR ONE'}</span>
        <Btn icon="search" kind="ghost" title="Rechercher" onClick={() => navigate('/recherche')} />
        <Btn icon="grid" kind="ghost" title="Tous les modules" onClick={() => navigate('/modules')} />
        <Btn icon="lock" kind="ghost" title="Verrouiller" onClick={onLock} />
      </header>
      <Screen route={route} />
      {rail ? (
        <>
          <nav class="siderail" aria-label="Navigation principale">
            <img src={LOGO} class="logo-sm" alt="" style={{ marginBottom: '8px' }} />
            {tabs.filter((t) => t[0]).map(([p, i, l]) => <button class={`tab ${active(p) ? 'active' : ''}`} aria-current={active(p) ? 'page' : undefined} onClick={() => navigate(p)}><Icon name={i} /><span>{l}</span></button>)}
            <button class="tab" onClick={() => navigate('/modules')}><Icon name="grid" /><span>Modules</span></button>
          </nav>
          <button class="mic-fab mic-float" aria-label="Nouveau mémo vocal" onClick={() => navigate('/enregistrer')}><Icon name="mic" /></button>
        </>
      ) : (
        <nav class="tabbar" aria-label="Navigation principale">
          {tabs.map(([p, i, l]) => p === ''
            ? <button class="mic-fab" aria-label="Nouveau mémo vocal" onClick={() => navigate('/enregistrer')}><Icon name="mic" /></button>
            : <button class={`tab ${active(p) ? 'active' : ''}`} aria-current={active(p) ? 'page' : undefined} onClick={() => navigate(p)}><Icon name={i} /><span>{l}</span></button>)}
        </nav>
      )}
    </div>
  )
}

// --- iPad / PC : Command Center --------------------------------------------------------------------

function CommandCenter({ route, onLock }: { route: Route; onLock: () => void }) {
  const d = getData()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('so-collapsed') === '1')
  const [panel, setPanel] = useState(() => localStorage.getItem('so-panel2') === '1')
  const [panelW, setPanelW] = useState(() => Number(localStorage.getItem('so-panel-w')) || 340)
  const [split, setSplit] = useState<string | null>(() => localStorage.getItem('so-split'))
  const [splitPct, setSplitPct] = useState(() => Number(localStorage.getItem('so-split-pct')) || 55)
  const save = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* ignore */ } }
  const hidden = new Set(d.settings.hiddenSections)
  const counts: Record<string, number> = { inbox: memosToProcess().length, tasks: openTasks().length, followups: waitingFollowUps().length }
  const groups = ['Pilotage', 'Métier', 'Analyse'] as const
  const isActive = (r: string) => {
    const [p, q] = r.split('?')
    if (q) return route.path === p && route.query.toString() === q
    return p === '/' ? route.path === '/' : route.path === p || (route.path.startsWith(p + '/') && !route.query.get('cat'))
  }
  const openSplit = (r: string) => { setSplit(r); save('so-split', r) }
  const dragPanel = (e: PointerEvent) => {
    const start = e.clientX, w0 = panelW
    const move = (ev: PointerEvent) => { const w = Math.max(260, Math.min(560, w0 - (ev.clientX - start))); setPanelW(w); save('so-panel-w', String(w)) }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up) }
    addEventListener('pointermove', move); addEventListener('pointerup', up)
  }
  const dragSplit = (e: PointerEvent) => {
    const host = (e.currentTarget as HTMLElement).parentElement!.getBoundingClientRect()
    const move = (ev: PointerEvent) => { const p = Math.max(30, Math.min(75, ((ev.clientX - host.left) / host.width) * 100)); setSplitPct(p); save('so-split-pct', String(Math.round(p))) }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up) }
    addEventListener('pointermove', move); addEventListener('pointerup', up)
  }
  const splitRoute: Route | null = split ? { path: split.split('?')[0], parts: split.split('?')[0].split('/').filter(Boolean), query: new URLSearchParams(split.split('?')[1] ?? '') } : null

  return (
    <>
      <div class={`cc ${collapsed ? 'collapsed' : ''} ${panel ? 'with-panel' : ''}`} style={{ '--panel-w': `${panelW}px` } as JSX.CSSProperties}>
        <nav class="sidebar" aria-label="Modules">
          <div class="brand">
            <img src={LOGO} alt="" />
            <div class="brand-text col" style={{ gap: 0 }}><strong style={{ letterSpacing: '.06em' }}>SECTOR ONE</strong><span class="xs muted">{d.profile.sector}</span></div>
          </div>
          {groups.map((g) => (
            <>
              <div class="navgroup">{g}</div>
              {SECTIONS.filter((s) => s.group === g && !hidden.has(s.id)).map((s) => (
                <div class="row" style={{ gap: 0 }}>
                  <button class={`navitem ${isActive(s.route) ? 'active' : ''}`} aria-current={isActive(s.route) ? 'page' : undefined} onClick={() => navigate(s.route)} title={collapsed ? s.label : undefined}>
                    <Icon name={s.icon} /><span>{s.label}</span>{counts[s.id] ? <span class="count">{counts[s.id]}</span> : null}
                  </button>
                </div>
              ))}
            </>
          ))}
          <div style={{ marginTop: 'auto', paddingTop: '12px' }} class="col">
            <button class="navitem" onClick={() => { setCollapsed(!collapsed); save('so-collapsed', collapsed ? '0' : '1') }}><Icon name="sidebar" /><span>{collapsed ? 'Déplier' : 'Replier le menu'}</span></button>
            <button class="navitem" onClick={() => { setPanel(!panel); save('so-panel2', panel ? '0' : '1') }}><Icon name="panel" /><span>{panel ? 'Masquer le panneau' : 'Afficher le panneau'}</span></button>
            <button class="navitem" onClick={onLock}><Icon name="lock" /><span>Verrouiller</span></button>
          </div>
          <div class="side-photo" style={{ backgroundImage: `url(${sideFor(document.documentElement.dataset.mode ?? 'dark')})` }} aria-hidden="true" />
        </nav>
        <main>
          {splitRoute ? (
            <div class="split" style={{ '--split': `${splitPct}%` } as JSX.CSSProperties}>
              <div class="pane"><Screen route={route} /></div>
              <div class="split-handle" onPointerDown={dragSplit} role="separator" aria-label="Redimensionner" />
              <div class="pane">
                <div class="row between no-print" style={{ padding: '10px 16px 0' }}>
                  <span class="small muted row"><Icon name="split" size={16} />{sectionForPath(splitRoute.path)?.label ?? 'Module'}</span>
                  <Btn icon="x" sm kind="ghost" title="Fermer l'écran partagé" onClick={() => { setSplit(null); save('so-split', null) }} />
                </div>
                <Screen route={splitRoute} />
              </div>
            </div>
          ) : <Screen route={route} />}
        </main>
        {panel && <aside class="panel" aria-label="Panneau contextuel"><div class="panel-resize" onPointerDown={dragPanel} /><ContextPanel route={route} onSplit={openSplit} /></aside>}
      </div>
      <div class="commandbar no-print" role="toolbar" aria-label="Barre de commande">
        <button onClick={() => navigate('/recherche')} title="Rechercher (Ctrl/⌘+K)"><Icon name="search" size={18} />Rechercher <kbd>⌘K</kbd></button>
        <button onClick={() => navigate('/notes/nouvelle')} title="Nouvelle note (Alt+N)"><Icon name="note" size={18} />Note</button>
        <button class="mic-big" onClick={() => navigate('/enregistrer')} title="Nouveau mémo vocal (Alt+M)" aria-label="Nouveau mémo vocal"><Icon name="mic" /></button>
        <button onClick={() => openSheet({ type: 'task' })} title="Nouvelle tâche (Alt+T)"><Icon name="checkbox" size={18} />Tâche</button>
        <button onClick={() => openSheet({ type: 'case' })} title="Nouveau dossier (Alt+D)"><Icon name="folder" size={18} />Dossier</button>
        <button onClick={() => navigate('/assistant')} title="Assistant (Alt+A)"><Icon name="sparkles" size={18} />Assistant</button>
      </div>
    </>
  )
}

export function markOnboarded() { mutate((d) => { d.settings.onboarded = true }) }
