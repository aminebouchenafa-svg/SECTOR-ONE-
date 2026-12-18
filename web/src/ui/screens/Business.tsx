import { PersonPicker } from '../PersonPicker'
import { Counter } from './PL'
import { PL_STAGES } from '../../core/pl'
import { PlDetail, PlTracks } from './PL'
import { useEffect, useState } from 'preact/hooks'
import type { ComponentChildren, JSX } from 'preact'
import { Badge, Btn, Card, Check, Empty, Field, Notice, Progress, Row, Seg, Select, Sheet, TextArea, TextInput, confirmAction, fmtDateTime, fmtDayNice, today, toast, DemoBadge, CaseStatusBadge, category, PriorityBadge } from '../kit'
import { Icon } from '../icons'
import { navigate, type Route } from '../router'
import { byId, create, getData, list, memo, mutate, remove, update, useStore } from '../../store/store'
import { addDays, frShort, daysBetween, type ISODay } from '../../core/dates'
import { normalizeRank, guessPopulation, parsePeqLegend, dedupeLineChecks, dedupeRoster, planSimImport, simWindow, isImportedSession, splitFullName, parseRosterRows, type RosterRow, DEFAULT_SLOTS, LINE_CHECK_STATUS, QT_SOURCE, QT_STEPS, SIM_KIND_LABEL, lcExpiry, parseLineCheckRows, parseSimCode, parseSimPlanningRows, qtProgress, similarPeople, type LineCheckImportRow, type LineCheckStatus, type SimImportEntry } from '../../core/rules'
import { PRIORITY, type Priority } from '../../core/model'
import { downloadBlob } from '../../store/backup'
import { openSheet } from '../sheets'
import { uid, fold } from '../../core/text'
import cockpitImg from '../../assets/ck/cockpit.jpg'
import { readTableFile, type Sheet as TableSheet } from '../../core/xlsx'
import { pal, peqColor, RECURRENT_COLOR, sessionColor, slotColor } from '../colors'
import type { Peq, Person, CourseStatus, GroundCourse, LineCheck, Project, ProjectStatus, SimSession, SimStatus, SimSwap, Track, TrackType } from '../../store/types'

const SIM_STATUS: Record<SimStatus, { label: string; tone: 'blue' | 'yellow' | 'green' | 'grey' | 'orange' | 'red'; icon: string }> = {
  SCHEDULED: { label: 'Programmé', tone: 'blue', icon: '◷' }, SWAP_REQUESTED: { label: 'Permutation demandée', tone: 'yellow', icon: '⇄' },
  SWAP_PENDING: { label: 'Permutation en attente', tone: 'yellow', icon: '⧗' }, SWAP_CONFIRMED: { label: 'Permutation confirmée', tone: 'green', icon: '✓' },
  CANCELLED: { label: 'Annulé', tone: 'grey', icon: '✕' }, POSTPONED: { label: 'Reporté', tone: 'orange', icon: '↷' }, TO_RESCHEDULE: { label: 'À reprogrammer', tone: 'orange', icon: '⇄' },
  DONE: { label: 'Effectué', tone: 'green', icon: '✓' }
}

/** Choix d'un tableau (Excel .xlsx ou CSV) dans Fichiers : aucun filtre, pour que tous les fichiers soient sélectionnables. */
function pickTable(onSheets: (sheets: TableSheet[], fileName: string) => void) {
  const i = document.createElement('input')
  i.type = 'file'
  i.onchange = async () => {
    const f = i.files?.[0]
    if (!f) return
    try { onSheets(await readTableFile(f), f.name) } catch (e) { alert((e as Error).message) }
  }
  i.click()
}

// --- Simulateur ------------------------------------------------------------------------------------

export function Simulator({ route }: { route: Route }) {
  useStore()
  const phone = innerWidth < 700
  const [view, setView] = useState<'planning' | 'table' | 'swaps' | 'qt' | 'cards'>((route.query.get('v') as 'swaps') ?? (phone ? 'cards' : 'planning'))
  const [from, setFrom] = useState<ISODay>(route.query.get('d') ?? addDays(today(), -((new Date().getDay() + 6) % 7)))
  const [edit, setEdit] = useState<SimSession | 'new' | null>(null)
  const [swap, setSwap] = useState<SimSwap | 'new' | null>(null)
  const [imp, setImp] = useState<{ entries: SimImportEntry[]; legend: Map<number, string[]> } | null>(null)
  const [peqOpen, setPeqOpen] = useState<number | null>(null)
  const win = simWindow(today())
  // Affichage limité : du 1er jour de (mois courant − 2) à la fin du mois suivant.
  const sessions = list('simSessions').filter((s) => s.date >= win.from && s.date <= win.to)
  const clampFrom = (d: ISODay) => (d < addDays(win.from, -6) ? addDays(win.from, -((new Date(win.from + 'T12:00').getDay() + 6) % 7)) : d > win.to ? addDays(win.to, -6) : d)
  return (
    <div class="page">
      {phone && <div class="ph-hero-img" style={{ backgroundImage: `url(${cockpitImg})` }} aria-hidden="true" />}
      {phone && (
        <>
          <div class="row between" style={{ margin: '-8px 0 12px', position: 'relative' }}><h1>Simulateur</h1><span class="row" style={{ gap: '4px' }}><button class="btn ghost sm" aria-label="Importer le planning" onClick={() => pickTable((sh) => setImp({ entries: sh.flatMap((x) => parseSimPlanningRows(x.rows, today())), legend: new Map(sh.flatMap((x) => [...parsePeqLegend(x.rows, today())])) }))}><Icon name="upload" /> Importer</button><button class="btn ghost icon" aria-label="Nouvelle séance" onClick={() => setEdit('new')}><Icon name="plus" /></button></span></div>
          <div class="seg" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: '14px' }}>
            {([['cards', 'Séances'], ['swaps', 'Permutations'], ['qt', 'Suivi']] as const).map(([k, l]) => <button class={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}
          </div>
        </>
      )}
      <div class="page-head" style={phone ? { display: 'none' } : undefined}>
        <h1>Simulateur</h1>
        <div class="row wrap">
          <Seg value={view} options={[['planning', 'Planning'], ['table', 'Tableau'], ['swaps', 'Permutations'], ['qt', 'Suivi QT']]} onChange={setView} />
          <Btn icon="upload" onClick={() => pickTable((sh) => setImp({ entries: sh.flatMap((x) => parseSimPlanningRows(x.rows, today())), legend: new Map(sh.flatMap((x) => [...parsePeqLegend(x.rows, today())])) }))}>Importer</Btn>
          <Btn kind="primary" icon="plus" onClick={() => setEdit('new')}>Séance</Btn>
        </div>
      </div>
      {view === 'cards' && <SimCards sessions={sessions} onEdit={setEdit} onSwap={setSwap} />}
      {!phone && <p class="small muted" style={{ margin: '-4px 0 10px' }}>Période affichée : du {frShort(win.from)} au {frShort(win.to)} (2 mois avant le mois en cours → mois suivant). Importez chaque mois le planning à jour : il remplace les séances importées des jours concernés.</p>}
      {(view === 'planning' || view === 'table') && <SimLegend sessions={sessions} onPeq={setPeqOpen} />}
      {view === 'planning' && <SimPlanning from={clampFrom(from)} setFrom={(d) => setFrom(clampFrom(d))} win={win} sessions={sessions} onEdit={setEdit} />}
      {view === 'table' && <SimTable sessions={sessions} onEdit={setEdit} />}
      {view === 'swaps' && <Swaps onEdit={setSwap} />}
      {view === 'qt' && <QTView sessions={sessions} />}
      {edit && <SimSessionSheet s={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSwap={(s) => { setEdit(null); setSwap({ id: '', createdAt: '', updatedAt: '', sessionAId: s.id, sessionBId: null, proposedDate: null, requestDate: today(), people: s.participants, instructorOk: false, programmingOk: false, peopleOk: false, status: 'REQUESTED', notes: '', history: [] }) }} />}
      {swap && <SwapSheet s={swap === 'new' ? null : swap} onClose={() => setSwap(null)} />}
      {imp && <SimImportSheet entries={imp.entries} legend={imp.legend} onClose={() => setImp(null)} />}
      {peqOpen !== null && <PeqInfoSheet crew={peqOpen} sessions={sessions} onClose={() => setPeqOpen(null)} />}
    </div>
  )
}

function SimCards({ sessions, onEdit, onSwap }: { sessions: SimSession[]; onEdit: (s: SimSession) => void; onSwap: (s: SimSwap) => void }) {
  const t = today()
  const swaps = list('simSwaps').filter((x) => ['REQUESTED', 'PENDING', 'CONFIRMED'].includes(x.status))
  const up = sessions.filter((x) => x.date >= t).sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? ''))
  const pill = (st: SimStatus): [string, string] => st === 'DONE' || st === 'SWAP_CONFIRMED' ? ['Confirmée', '#22C55E'] : st === 'SCHEDULED' ? ['Programmée', '#3B82F6'] : st === 'CANCELLED' ? ['Annulée', '#64748B'] : ['En attente', '#FF8A00']
  const label = (id: string | null) => { const x = id ? byId('simSessions', id) : null; return x ? `${shortD(x.date)}` : '?' }
  if (!swaps.length && !up.length) return <div class="card"><Empty icon="plane" title="Aucune séance à venir">Ajoutez une séance avec + ou importez votre planning.</Empty></div>
  return (
    <div>
      {swaps.map((x) => (
        <button class="ph-sim" style={{ '--c': '#FF8A00' } as JSX.CSSProperties} onClick={() => onSwap(x)}>
          <span class="bar" /><span style={{ minWidth: 0 }}><b class="ellipsis" style={{ display: 'block' }}>Permutation – {x.people.join(' / ') || 'sans nom'}</b><span class="xs" style={{ color: '#94A3B8' }}>{label(x.sessionAId)}{x.sessionBId ? ` ↔ ${label(x.sessionBId)}` : x.proposedDate ? ` → ${shortD(x.proposedDate)}` : ''}</span></span>
          <span class="ph-pill" style={{ background: '#FF8A00' }}>En attente</span>
        </button>
      ))}
      {up.map((x) => { const [l, c] = pill(x.status); return (
        <button class="ph-sim" style={{ '--c': sessionColor(x) } as JSX.CSSProperties} onClick={() => onEdit(x)}>
          <span class="bar" /><span style={{ minWidth: 0 }}><b class="ellipsis" style={{ display: 'block' }}>{x.crewNumber !== null ? `PEQ ${x.crewNumber}` : x.kind === 'RECURRENT' ? 'Récurrent' : 'Séance'} – {crewLabel(x) || x.code}</b><span class="xs" style={{ color: '#94A3B8' }}>{shortD(x.date)}{x.start ? ` – ${x.start}` : ''} · {x.code}</span></span>
          <span class="ph-pill" style={{ background: c }}>{l}</span>
        </button>
      ) })}
    </div>
  )
}

const shortD = (d: string) => { const m = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']; return `${+d.slice(8)} ${m[+d.slice(5, 7) - 1]}` }

/** Noms de l'équipage : participants de la séance, sinon composition du PEQ saisie par l'utilisateur. */
function crewLabel(x: SimSession) {
  if (x.participants.length) return x.participants.join(' / ')
  const peq = x.crewNumber !== null ? list('peqs').find((p) => p.crew === x.crewNumber) : null
  return peq?.members.join(' / ') ?? ''
}

function SimLegend({ sessions, onPeq }: { sessions: SimSession[]; onPeq: (n: number) => void }) {
  const crews = [...new Set(sessions.map((s) => s.crewNumber).filter((x): x is number => x !== null))].sort((a, b) => a - b)
  const others = [...new Set(sessions.filter((s) => s.crewNumber === null && s.kind !== 'RECURRENT').map((s) => s.kind))]
  return (
    <div class="sim-legend" aria-label="Légende des couleurs">
      <span style={{ '--k': RECURRENT_COLOR } as JSX.CSSProperties}><i />Récurrent</span>
      {crews.map((c) => <button class="peq-chip" style={{ '--k': peqColor(c) } as JSX.CSSProperties} title="Voir l'équipage" onClick={() => onPeq(c)}><i />PEQ {c}</button>)}
      {others.map((k) => <span style={{ '--k': sessionColor({ kind: k, crewNumber: null }) } as JSX.CSSProperties}><i />{SIM_KIND_LABEL[k]}</span>)}
    </div>
  )
}

function SimChip({ s, onEdit }: { s: SimSession; onEdit: (s: SimSession) => void }) {
  const names = crewLabel(s)
  return (
    <button class={`sim-chip ${s.status === 'CANCELLED' ? 'x' : ''}`} style={{ '--k': sessionColor(s) } as JSX.CSSProperties} onClick={() => onEdit(s)}>
      <b>{s.code}</b>
      {names && <span class="m">{names}</span>}
      <span class="m">{s.instructor || '—'} <DemoBadge on={s.isDemo} /></span>
      {s.status !== 'SCHEDULED' && <Badge tone={SIM_STATUS[s.status].tone} icon={SIM_STATUS[s.status].icon}>{SIM_STATUS[s.status].label}</Badge>}
    </button>
  )
}

function SimPlanning({ from, setFrom, win, sessions, onEdit }: { from: ISODay; setFrom: (d: ISODay) => void; win: { from: ISODay; to: ISODay }; sessions: SimSession[]; onEdit: (s: SimSession) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const t = today()
  return (
    <>
      <div class="row between" style={{ marginBottom: '10px' }}>
        <Btn icon="back" kind="ghost" title="Semaine précédente" disabled={from <= win.from} onClick={() => setFrom(addDays(from, -7))} />
        <strong>Semaine du {frShort(from)}</strong>
        <Btn icon="chevron" kind="ghost" title="Semaine suivante" disabled={addDays(from, 6) >= win.to} onClick={() => setFrom(addDays(from, 7))} />
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Jour</th>{DEFAULT_SLOTS.map((sl) => <th class="sim-slot-h" style={{ '--c': slotColor(sl.id) } as JSX.CSSProperties}>S{sl.id}<br /><span class="xs">{sl.start}–{sl.end}</span></th>)}</tr></thead>
          <tbody>{days.map((d) => (
            <tr style={d === t ? { outline: '2px solid var(--accent)' } : undefined}>
              <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{fmtDayNice(d)}<br /><span class="xs muted">{frShort(d)}</span></td>
              {DEFAULT_SLOTS.map((sl) => <td class="sim-slot-c" style={{ minWidth: '140px', '--c': slotColor(sl.id) } as JSX.CSSProperties}>
                {sessions.filter((s) => s.date === d && s.slot === sl.id).map((s) => <SimChip s={s} onEdit={onEdit} />)}
              </td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p class="xs muted" style={{ marginTop: '8px' }}>Créneaux S1–S5 issus de votre planning. Couleurs : vert = récurrent, une couleur par équipage QT (PEQ). Ce planning personnel ne remplace pas la programmation officielle.</p>
    </>
  )
}

function SimTable({ sessions, onEdit }: { sessions: SimSession[]; onEdit: (s: SimSession) => void }) {
  const [f, setF] = useState<'future' | 'all'>('future')
  const t = today()
  const rows = sessions.filter((s) => f === 'all' || s.date >= t).sort((a, b) => a.date.localeCompare(b.date) || (a.slot ?? 0) - (b.slot ?? 0))
  return (
    <>
      <div style={{ marginBottom: '10px' }}><Seg value={f} options={[['future', 'À venir'], ['all', 'Toute la période']]} onChange={setF} /></div>
      {rows.length ? <div class="table-wrap"><table class="table">
        <thead><tr><th>Date</th><th>Créneau</th><th>Séance</th><th>Type</th><th>Équipage</th><th>Instructeur</th><th>Statut</th></tr></thead>
        <tbody>{rows.map((s) => <tr class="clickable colored" style={{ '--k': sessionColor(s) } as JSX.CSSProperties} onClick={() => onEdit(s)}>
          <td style={{ whiteSpace: 'nowrap' }}>{shortD(s.date)}</td><td style={{ whiteSpace: 'nowrap' }}>{s.slot ? <span class="slot-pill" style={{ '--c': slotColor(s.slot) } as JSX.CSSProperties}>S{s.slot}</span> : ''} <span class="xs muted">{s.start ?? ''}</span></td>
          <td><strong>{s.code}</strong> <DemoBadge on={s.isDemo} /></td>
          <td><span class="chip on" style={{ '--c': sessionColor(s) } as JSX.CSSProperties}>{s.crewNumber !== null ? `PEQ ${s.crewNumber}` : SIM_KIND_LABEL[s.kind]}</span></td>
          <td>{crewLabel(s)}</td><td>{s.instructor}</td><td><Badge tone={SIM_STATUS[s.status].tone} icon={SIM_STATUS[s.status].icon}>{SIM_STATUS[s.status].label}</Badge>{s.reason && <div class="xs muted">{s.reason}</div>}</td>
        </tr>)}</tbody>
      </table></div> : <Card><Empty icon="gauge" title="Aucune séance sur la période" /></Card>}
    </>
  )
}

function SimSessionSheet({ s, onClose, onSwap }: { s: SimSession | null; onClose: () => void; onSwap: (s: SimSession) => void }) {
  const [x, setX] = useState<SimSession>(() => s ? { ...s } : { id: '', createdAt: '', updatedAt: '', date: today(), slot: 1, start: DEFAULT_SLOTS[0].start, end: DEFAULT_SLOTS[0].end, instructor: '', code: '', kind: 'OTHER', crewNumber: null, lesson: null, participants: [], simulator: 'FFS B737', site: '', status: 'SCHEDULED', reason: '', history: [] })
  const set = (p: Partial<SimSession>) => setX({ ...x, ...p })
  const save = () => {
    const c = parseSimCode(x.code)
    const parsed = c ? { kind: c.kind, crewNumber: c.crewNumber, lesson: c.lesson, participants: x.participants.length ? x.participants : c.participants } : {}
    const stamp = new Date().toISOString()
    if (s) {
      const hist = [...s.history]
      if (s.status !== x.status) hist.push({ at: stamp, text: `Statut : ${SIM_STATUS[s.status].label} → ${SIM_STATUS[x.status].label}${x.reason ? ` (${x.reason})` : ''}` })
      if (s.date !== x.date || s.slot !== x.slot) hist.push({ at: stamp, text: `Déplacée : ${frShort(s.date)} S${s.slot} → ${frShort(x.date)} S${x.slot}` })
      update('simSessions', s.id, { ...x, ...parsed, history: hist }, `Séance simulateur modifiée : ${x.code}`)
    } else {
      const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = x
      create('simSessions', { ...rest, ...parsed, history: [{ at: stamp, text: 'Séance créée' }] })
    }
    onClose(); toast('Séance enregistrée')
  }
  return (
    <Sheet title={s ? 'Séance simulateur' : 'Nouvelle séance'} onClose={onClose}>
      {s && (() => { const find = personFinder(); const names = s.participants.length ? s.participants : list('peqs').find((p) => p.crew === s.crewNumber)?.members ?? []; return names.length ? (
        <div style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '12px', borderLeft: `5px solid ${sessionColor(s)}`, background: 'var(--bg2)' }}>
          <div class="xs muted" style={{ marginBottom: '4px' }}>{s.crewNumber !== null ? `Équipage PEQ ${s.crewNumber}` : 'Équipage'} — touchez un nom pour ouvrir sa fiche</div>
          <div class="peq-members" style={{ margin: 0 }}>{names.map((n) => <PersonLink name={n} find={find} />)}</div>
        </div>) : null })()}
      <div class="form">
        <Field label="Code de la séance" full><TextInput value={x.code} onInput={(v) => set({ code: v })} placeholder="Ex. PEQ 35 FBS 2, CDB:NOM+FO:NOM, SKT, ZFTT" autoFocus /></Field>
        <Field label="Date"><TextInput type="date" value={x.date} onInput={(v) => set({ date: v || today() })} /></Field>
        <Field label="Créneau"><Select value={String(x.slot ?? '')} options={DEFAULT_SLOTS.map((sl) => [String(sl.id), `S${sl.id} (${sl.start}–${sl.end})`] as [string, string])} onChange={(v) => { const sl = DEFAULT_SLOTS.find((y) => String(y.id) === v); set({ slot: sl?.id ?? null, start: sl?.start ?? null, end: sl?.end ?? null }) }} allowEmpty="—" /></Field>
        <Field label="Instructeur"><TextInput value={x.instructor} onInput={(v) => set({ instructor: v })} /></Field>
        <Field label="Pilotes (virgules)"><TextInput value={x.participants.join(', ')} onInput={(v) => set({ participants: v.split(',').map((y) => y.trim()).filter(Boolean) })} /></Field>
        <Field label="Simulateur"><TextInput value={x.simulator} onInput={(v) => set({ simulator: v })} /></Field>
        <Field label="Site"><TextInput value={x.site} onInput={(v) => set({ site: v })} /></Field>
        <Field label="Statut"><Select value={x.status} options={Object.entries(SIM_STATUS).map(([k, v]) => [k, v.label]) as [SimStatus, string][]} onChange={(v) => set({ status: v ?? 'SCHEDULED' })} /></Field>
        <Field label="Motif de modification"><TextInput value={x.reason} onInput={(v) => set({ reason: v })} /></Field>
      </div>
      {s && s.history.length > 0 && <details style={{ marginTop: '10px' }}><summary class="small">Historique ({s.history.length})</summary>{s.history.slice().reverse().map((h) => <div class="small">{fmtDateTime(h.at)} — {h.text}</div>)}</details>}
      <div class="row between wrap" style={{ marginTop: '16px' }}>
        <div class="row">{s && <Btn kind="danger" icon="trash" onClick={() => { if (confirmAction('Supprimer cette séance ?')) { remove('simSessions', s.id); onClose() } }}>Supprimer</Btn>}{s && <Btn icon="swap" onClick={() => onSwap(s)}>Permutation</Btn>}</div>
        <div class="row"><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" onClick={save} disabled={!x.code.trim()}>Enregistrer</Btn></div>
      </div>
    </Sheet>
  )
}

const SWAP_LABEL: Record<SimSwap['status'], [string, 'yellow' | 'green' | 'grey' | 'blue' | 'red']> = { REQUESTED: ['Demandée', 'yellow'], PENDING: ['En attente', 'yellow'], CONFIRMED: ['Confirmée – à appliquer', 'blue'], APPLIED: ['Appliquée', 'green'], REFUSED: ['Refusée', 'red'], CANCELLED: ['Annulée', 'grey'] }

function Swaps({ onEdit }: { onEdit: (s: SimSwap) => void }) {
  const sw = list('simSwaps').sort((a, b) => b.requestDate.localeCompare(a.requestDate))
  const label = (id: string | null) => { const s = id ? byId('simSessions', id) : null; return s ? `${frShort(s.date)} S${s.slot ?? '?'} · ${s.code}` : '—' }
  return sw.length ? (
    <div class="col gap3">{sw.map((s) => (
      <Card onClick={() => onEdit(s)}>
        <div class="row between wrap"><strong>{s.people.join(' / ') || 'Permutation'} <DemoBadge on={s.isDemo} /></strong><Badge tone={SWAP_LABEL[s.status][1]}>{SWAP_LABEL[s.status][0]}</Badge></div>
        <div class="small muted" style={{ marginTop: '4px' }}>Séance initiale : {label(s.sessionAId)}{s.sessionBId ? ` ⇄ ${label(s.sessionBId)}` : s.proposedDate ? ` → nouvelle date proposée ${frShort(s.proposedDate)}` : ''}</div>
        <div class="row wrap" style={{ marginTop: '8px' }}>
          <Badge tone={s.instructorOk ? 'green' : 'grey'} icon={s.instructorOk ? '✓' : '○'}>Instructeur</Badge>
          <Badge tone={s.programmingOk ? 'green' : 'grey'} icon={s.programmingOk ? '✓' : '○'}>Programmation</Badge>
          <Badge tone={s.peopleOk ? 'green' : 'grey'} icon={s.peopleOk ? '✓' : '○'}>Personnes concernées</Badge>
          <span class="xs muted">Demandée le {frShort(s.requestDate)}</span>
        </div>
      </Card>
    ))}</div>
  ) : <Card><Empty icon="swap" title="Aucune permutation">Ouvrez une séance puis « Permutation ».</Empty></Card>
}

function SwapSheet({ s, onClose }: { s: SimSwap | null; onClose: () => void }) {
  const [x, setX] = useState<SimSwap>(() => s ? { ...s } : { id: '', createdAt: '', updatedAt: '', sessionAId: '', sessionBId: null, proposedDate: null, requestDate: today(), people: [], instructorOk: false, programmingOk: false, peopleOk: false, status: 'REQUESTED', notes: '', history: [] })
  const set = (p: Partial<SimSwap>) => setX({ ...x, ...p })
  const sessions = list('simSessions').filter((y) => y.date >= addDays(today(), -30)).sort((a, b) => a.date.localeCompare(b.date))
  const opts = sessions.map((y) => [y.id, `${frShort(y.date)} S${y.slot ?? '?'} · ${y.code}`] as [string, string])
  const isNew = !s || !s.id
  const allOk = x.instructorOk && x.programmingOk && x.peopleOk
  const save = (patch: Partial<SimSwap> = {}, text?: string) => {
    const stamp = new Date().toISOString()
    const next = { ...x, ...patch }
    if (allOk && next.status === 'PENDING') next.status = 'CONFIRMED'
    const hist = [...next.history, ...(text ? [{ at: stamp, text }] : [])]
    if (isNew) {
      const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = next
      create('simSwaps', { ...rest, status: next.status === 'REQUESTED' ? 'PENDING' : next.status, history: [{ at: stamp, text: 'Permutation demandée' }, ...hist] })
      for (const id of [next.sessionAId, next.sessionBId]) if (id) update('simSessions', id, { status: 'SWAP_PENDING' })
    } else update('simSwaps', x.id, { ...next, history: hist }, text ?? 'Permutation modifiée')
    onClose()
  }
  // Application : la programmation initiale n'est modifiée QU'APRÈS confirmation et validation explicite.
  const apply = () => {
    if (!confirmAction('Appliquer la permutation au planning ? Les séances seront modifiées (l’historique conserve la programmation initiale).')) return
    const a = byId('simSessions', x.sessionAId), b = x.sessionBId ? byId('simSessions', x.sessionBId) : null
    const stamp = new Date().toISOString()
    if (a && b) {
      update('simSessions', a.id, { participants: b.participants, code: b.code, status: 'SWAP_CONFIRMED', history: [...a.history, { at: stamp, text: `Permutation appliquée : ${a.code} ⇄ ${b.code}` }] })
      update('simSessions', b.id, { participants: a.participants, code: a.code, status: 'SWAP_CONFIRMED', history: [...b.history, { at: stamp, text: `Permutation appliquée : ${b.code} ⇄ ${a.code}` }] })
    } else if (a && x.proposedDate) {
      update('simSessions', a.id, { date: x.proposedDate, status: 'SWAP_CONFIRMED', history: [...a.history, { at: stamp, text: `Déplacée du ${frShort(a.date)} au ${frShort(x.proposedDate)} (permutation confirmée)` }] })
    }
    save({ status: 'APPLIED' }, 'Permutation appliquée au planning')
  }
  return (
    <Sheet title={isNew ? 'Nouvelle permutation' : 'Permutation'} onClose={onClose}>
      <div class="form">
        <Field label="Séance initiale" full><Select value={x.sessionAId || null} options={opts} onChange={(v) => set({ sessionAId: v ?? '' })} allowEmpty="— Choisir —" /></Field>
        <Field label="Échanger avec la séance" full><Select value={x.sessionBId} options={opts.filter(([id]) => id !== x.sessionAId)} onChange={(v) => set({ sessionBId: v })} allowEmpty="— Aucune (nouvelle date) —" /></Field>
        {!x.sessionBId && <Field label="Nouvelle date proposée"><TextInput type="date" value={x.proposedDate} onInput={(v) => set({ proposedDate: v || null })} /></Field>}
        <Field label="Date de la demande"><TextInput type="date" value={x.requestDate} onInput={(v) => set({ requestDate: v || today() })} /></Field>
        <Field label="Personnes concernées" full><TextInput value={x.people.join(', ')} onInput={(v) => set({ people: v.split(',').map((y) => y.trim()).filter(Boolean) })} /></Field>
        <div class="full col">
          <Check checked={x.instructorOk} onChange={(v) => set({ instructorOk: v })} label="Disponibilité instructeur confirmée" />
          <Check checked={x.programmingOk} onChange={(v) => set({ programmingOk: v })} label="Confirmation de la programmation" />
          <Check checked={x.peopleOk} onChange={(v) => set({ peopleOk: v })} label="Confirmation des personnes concernées" />
        </div>
        <Field label="Notes" full><TextArea value={x.notes} onInput={(v) => set({ notes: v })} rows={2} /></Field>
      </div>
      <Notice icon="shield">La séance initiale n'est <strong>pas modifiée</strong> tant que la permutation n'est pas confirmée puis appliquée par vous.</Notice>
      {!isNew && x.history.length > 0 && <details style={{ marginTop: '8px' }}><summary class="small">Historique</summary>{x.history.slice().reverse().map((h) => <div class="small">{fmtDateTime(h.at)} — {h.text}</div>)}</details>}
      <div class="row between wrap" style={{ marginTop: '16px' }}>
        <div class="row wrap">
          {!isNew && ['PENDING', 'REQUESTED', 'CONFIRMED'].includes(x.status) && <Btn kind="danger" onClick={() => { save({ status: 'REFUSED' }, 'Permutation refusée'); for (const id of [x.sessionAId, x.sessionBId]) if (id) update('simSessions', id, { status: 'SCHEDULED' }) }}>Refusée</Btn>}
          {!isNew && ['PENDING', 'REQUESTED', 'CONFIRMED'].includes(x.status) && <Btn onClick={() => { save({ status: 'CANCELLED' }, 'Permutation annulée'); for (const id of [x.sessionAId, x.sessionBId]) if (id) update('simSessions', id, { status: 'SCHEDULED' }) }}>Annuler la demande</Btn>}
          {!isNew && allOk && x.status !== 'APPLIED' && <Btn kind="primary" icon="check" onClick={apply}>Appliquer au planning</Btn>}
        </div>
        <div class="row"><Btn onClick={onClose}>Fermer</Btn><Btn kind="primary" disabled={!x.sessionAId} onClick={() => save({}, isNew ? undefined : 'Confirmations mises à jour')}>Enregistrer</Btn></div>
      </div>
    </Sheet>
  )
}

function QTView({ sessions }: { sessions: SimSession[] }) {
  useStore()
  const t = today()
  const [edit, setEdit] = useState<number | null>(null)
  const peqs = list('peqs')
  const find = personFinder()
  const crews = [...new Set([...sessions.map((s) => s.crewNumber).filter((x): x is number => x !== null), ...peqs.map((p) => p.crew)])].sort((a, b) => a - b)
  const data = sessions.map((s) => ({ day: s.date, code: parseSimCode(s.code) })).filter((x): x is { day: string; code: NonNullable<ReturnType<typeof parseSimCode>> } => !!x.code)
  return (
    <>
      <Notice icon="doc">Étapes issues de : {QT_SOURCE}. Une étape est comptée « passée » lorsque sa séance programmée est antérieure à aujourd'hui : c'est un suivi du planning, <strong>pas une validation</strong> de la qualification.</Notice>
      {crews.length ? <div class="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', marginTop: '12px' }}>{crews.map((c) => {
        const p = qtProgress(data, c, t)
        const peq = peqs.find((x) => x.crew === c)
        const col = peqColor(c)
        return (
          <section class="card" style={{ borderTop: `5px solid ${col}`, padding: '14px 16px' }}>
            <div class="row between"><h3 style={{ color: col, fontSize: '1.2rem' }}>Équipage PEQ {c}</h3><Btn kind="ghost" icon="edit" onClick={() => setEdit(c)}>Composition</Btn></div>
            {peq?.members.length ? <div class="peq-members">{peq.members.map((m) => <PersonLink name={m} find={find} />)}</div>
              : <p class="small muted" style={{ margin: '6px 0' }}>Stagiaires non renseignés — touchez « Composition ».</p>}
            {peq?.notes && <p class="xs muted">{peq.notes}</p>}
            <Progress value={p.completedCount} total={QT_STEPS.length} label="Séances passées au planning" />
            <div class="row wrap" style={{ marginTop: '10px', gap: '4px' }}>{QT_STEPS.map((st) => <Badge tone={p.planned[st.id] ? (p.planned[st.id] < t ? 'green' : 'blue') : 'grey'} icon={p.planned[st.id] ? (p.planned[st.id] < t ? '✓' : '◷') : '○'}>{st.title}{p.planned[st.id] ? ` · ${frShort(p.planned[st.id])}` : ''}</Badge>)}</div>
            {p.next && <div class="small" style={{ marginTop: '8px' }}>Prochaine étape : <strong>{p.next.title}</strong>{p.planned[p.next.id] ? ` le ${frShort(p.planned[p.next.id])}` : ' (non programmée)'}</div>}
          </section>
        )
      })}</div> : <Card><Empty icon="gauge" title="Aucun équipage PEQ au planning">Saisissez des séances au format « PEQ 35 FBS 2 ».</Empty></Card>}
      {edit !== null && <PeqSheet crew={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

/** Fiche rapide d'un PEQ (depuis la légende) : stagiaires, progression, prochaines séances. */
function PeqInfoSheet({ crew, sessions, onClose }: { crew: number; sessions: SimSession[]; onClose: () => void }) {
  useStore()
  const [edit, setEdit] = useState(false)
  const t = today()
  const peq = list('peqs').find((p) => p.crew === crew)
  const find = personFinder()
  const data = list('simSessions').map((s) => ({ day: s.date, code: parseSimCode(s.code) })).filter((x): x is { day: string; code: NonNullable<ReturnType<typeof parseSimCode>> } => !!x.code)
  const p = qtProgress(data, crew, t)
  const next = sessions.filter((s) => s.crewNumber === crew && s.date >= t).sort((a, b) => a.date.localeCompare(b.date) || (a.slot ?? 0) - (b.slot ?? 0)).slice(0, 5)
  if (edit) return <PeqSheet crew={crew} onClose={() => setEdit(false)} />
  return (
    <Sheet title={`Équipage PEQ ${crew}`} onClose={onClose}>
      <div style={{ borderLeft: `6px solid ${peqColor(crew)}`, paddingLeft: '12px' }}>
        {peq?.members.length ? <div class="peq-members">{peq.members.map((m) => <PersonLink name={m} find={find} />)}</div>
          : <p class="small muted">Stagiaires non renseignés. Ils sont lus dans la légende du planning à l'import, ou saisis avec « Composition ».</p>}
        <Progress value={p.completedCount} total={QT_STEPS.length} label="Séances passées au planning" />
        {p.next && <div class="small" style={{ marginTop: '6px' }}>Prochaine étape : <b>{p.next.title}</b>{p.planned[p.next.id] ? ` le ${frShort(p.planned[p.next.id])}` : ' (non programmée)'}</div>}
      </div>
      {next.length > 0 && <><div class="small muted" style={{ margin: '14px 0 6px' }}>Prochaines séances</div>
        {next.map((s) => <div class="row" style={{ gap: '8px', padding: '4px 0' }}><b class="small" style={{ width: '70px' }}>{shortD(s.date)}</b><span class="slot-pill" style={{ '--c': slotColor(s.slot) } as JSX.CSSProperties}>S{s.slot}</span><span class="small">{s.code}</span><span class="xs muted">{s.instructor}</span></div>)}</>}
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: '16px' }}><Btn icon="edit" onClick={() => setEdit(true)}>Composition</Btn><Btn kind="primary" onClick={onClose}>Fermer</Btn></div>
    </Sheet>
  )
}

/** Composition d'un équipage QT : saisie libre des stagiaires (un par ligne). */
function PeqSheet({ crew, onClose }: { crew: number; onClose: () => void }) {
  const ex = list('peqs').find((p) => p.crew === crew)
  const [members, setMembers] = useState((ex?.members ?? []).join('\n'))
  const [notes, setNotes] = useState(ex?.notes ?? '')
  const save = () => {
    const m = [...new Set(members.split(/\n|;/).map((x) => x.trim()).filter(Boolean))]
    if (ex) update('peqs', ex.id, { members: m, notes }, `PEQ ${crew} : composition modifiée`)
    else create('peqs', { crew, members: m, notes } as Omit<Peq, 'id' | 'createdAt' | 'updatedAt'>)
    onClose()
  }
  return (
    <Sheet title={`Composition – PEQ ${crew}`} onClose={onClose}>
      <div class="form">
        <Field label="Stagiaires (un par ligne, ex. « CDB NOM Prénom »)" full><TextArea value={members} onInput={setMembers} rows={5} /></Field>
        <Field label="Remarques" full><TextArea value={notes} onInput={setNotes} rows={2} /></Field>
      </div>
      <p class="xs muted" style={{ marginTop: '8px' }}>Les noms sont rapprochés des fiches Équipages pour ouvrir la fiche de suivi d'un stagiaire.</p>
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: '14px' }}><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" onClick={save}>Enregistrer</Btn></div>
    </Sheet>
  )
}

/** Index des fiches pilotes, calculé une fois par affichage. */
export function personFinder() {
  const ms = memo('personFinder', () => list('people').map((p) => [p, personMatcher(p)] as const))
  return (s: string, emp?: string | null) => (emp ? ms.find(([p]) => p.employeeNumber && p.employeeNumber === emp)?.[0] : undefined) ?? ms.find(([, m]) => m(s))?.[0] ?? null
}

/** Nom de pilote cliquable : ouvre sa fiche de suivi ; s'il n'en a pas, propose de la créer. */
export function PersonLink({ name, emp, find }: { name: string; emp?: string | null; find: ReturnType<typeof personFinder> }) {
  const p = find(name, emp)
  const open = (e: Event) => {
    e.stopPropagation()
    if (p) return navigate(`/personnel/${p.id}`)
    const clean = name.replace(/^(cdb|opl|fo|cdt|commandant|tri|tre)\s*[:.]?\s*/i, '').trim()
    if (!clean || !confirmAction(`Aucune fiche pour « ${clean} ». Créer sa fiche de suivi ?`)) return
    const { lastName, firstName } = splitFullName(clean)
    const created = create('people', { lastName: lastName || clean, firstName, employeeNumber: emp ?? '', rank: /^(opl|fo)\b/i.test(name) ? 'OPL' : /^(cdb|cdt)/i.test(name) ? 'CDB' : '', role: 'Pilote', aircraftType: '', contact: '', notes: '', tags: [] } as Omit<Person, 'id' | 'createdAt' | 'updatedAt'>)
    navigate(`/personnel/${created.id}`)
  }
  return <button class="name-link" onClick={open} title={p ? 'Ouvrir la fiche de suivi' : 'Créer la fiche de suivi'}>{name}{!p && <span class="xs" style={{ marginLeft: '4px', opacity: .7 }}>＋</span>}</button>
}

function SimImportSheet({ entries, legend, onClose }: { entries: SimImportEntry[]; legend: Map<number, string[]>; onClose: () => void }) {
  const t = today()
  const locked = new Set(list('simSwaps').filter((x) => ['REQUESTED', 'PENDING', 'CONFIRMED'].includes(x.status)).flatMap((x) => [x.sessionAId, x.sessionBId]).filter((x): x is string => !!x))
  const plan = planSimImport(list('simSessions'), entries, t, locked)
  const go = () => {
    mutate((d) => {
      const now = new Date().toISOString()
      for (const s of d.simSessions) if (plan.remove.includes(s.id)) { s.deleted = true; s.updatedAt = now }
      for (const [crew, members] of legend) {
        const ex = d.peqs.find((p) => !p.deleted && p.crew === crew)
        if (ex) { if (ex.members.join('|') !== members.join('|')) { ex.members = members; ex.updatedAt = now } }
        else d.peqs.push({ id: uid(), createdAt: now, updatedAt: now, crew, members, notes: 'Depuis la légende du planning importé' })
      }
      for (const e of plan.add) {
        const sl = DEFAULT_SLOTS.find((x) => x.id === e.slot)
        d.simSessions.push({ id: uid(), createdAt: now, updatedAt: now, date: e.day, slot: e.slot, start: sl?.start ?? null, end: sl?.end ?? null, instructor: e.instructor ?? '', code: e.code.raw, kind: e.code.kind,
          crewNumber: e.code.crewNumber, lesson: e.code.lesson, participants: e.code.participants, simulator: '', site: '', status: 'SCHEDULED', reason: '', source: 'import', history: [{ at: now, text: 'Importée depuis le planning' }] })
      }
    }, { entityType: 'simSessions', action: 'Import', detail: `Planning : ${plan.add.length} ajoutée(s), ${plan.remove.length} remplacée(s)` })
    onClose(); toast(`${plan.add.length} séance(s) ajoutée(s), ${plan.remove.length} remplacée(s)`)
  }
  const shown = entries.filter((e) => plan.add.includes(e))
  return (
    <Sheet title="Import du planning simulateur" onClose={onClose} wide>
      <p class="small muted" style={{ marginBottom: '10px' }}>Fichier Numbers, Excel, CSV ou PDF. Pour chaque jour du fichier ({plan.days} jour(s)), les séances <strong>importées précédemment</strong> sont remplacées par celles du nouveau fichier. Les séances saisies à la main, modifiées ou liées à une permutation en cours sont conservées.{plan.skippedOld > 0 && ` ${plan.skippedOld} séance(s) antérieure(s) à la période affichée sont ignorées.`}</p>
      <div class="row wrap" style={{ marginBottom: '10px' }}><Badge tone="green" icon="＋">{plan.add.length} à ajouter</Badge><Badge tone="orange" icon="↻">{plan.remove.length} à remplacer</Badge>{legend.size > 0 && <Badge tone="violet" icon="👥">{legend.size} composition(s) de PEQ</Badge>}</div>
      {legend.size > 0 && <div class="card flat" style={{ padding: '10px 12px', marginBottom: '10px' }}><div class="small" style={{ fontWeight: 700, marginBottom: '6px' }}>Équipages lus dans la légende du fichier (à vérifier)</div>
        <div class="row wrap" style={{ gap: '6px' }}>{[...legend].sort((a, b) => a[0] - b[0]).map(([c, m]) => <span class="chip on" style={{ '--c': peqColor(c) } as JSX.CSSProperties}><b>PEQ {c}</b>&nbsp;{m.join(' / ')}</span>)}</div></div>}
      {shown.length ? <div class="table-wrap" style={{ maxHeight: '50dvh' }}><table class="table"><thead><tr><th>Date</th><th>Créneau</th><th>Séance</th><th>Type</th><th>Instructeur</th></tr></thead>
        <tbody>{shown.map((e) => <tr class="colored" style={{ '--k': sessionColor({ kind: e.code.kind, crewNumber: e.code.crewNumber }) } as JSX.CSSProperties}><td>{shortD(e.day)}</td><td><span class="slot-pill" style={{ '--c': slotColor(e.slot) } as JSX.CSSProperties}>S{e.slot}</span></td><td>{e.code.raw}</td><td>{e.code.crewNumber !== null ? `PEQ ${e.code.crewNumber}` : SIM_KIND_LABEL[e.code.kind]}</td><td>{e.instructor}</td></tr>)}</tbody></table></div>
        : <Empty icon="upload" title={entries.length ? 'Rien de nouveau : le planning est déjà à jour' : 'Aucune séance reconnue dans ce fichier'} />}
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: '14px' }}><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" disabled={!plan.add.length && !plan.remove.length && !legend.size} onClick={go}>Mettre à jour le planning</Btn></div>
    </Sheet>
  )
}

// --- Line Checks --------------------------------------------------------------------------------------

export function LineChecks({ route }: { route: Route }) {
  useStore()
  const d = getData()
  const t = today()
  const [f, setF] = useState<string>(route.query.get('f') ?? 'all')
  const [q, setQ] = useState(route.query.get('q') ?? '')
  const [edit, setEdit] = useState<LineCheck | 'new' | null>(null)
  const [imp, setImp] = useState<LineCheckImportRow[] | null>(null)
  const rule = d.settings.lcRule
  const rows = list('lineChecks')
  const expiry = (l: LineCheck) => (rule.validatedByUser && l.lastCheck ? lcExpiry(rule, l.lastCheck) : null)
  const soon = (l: LineCheck) => { const e = expiry(l); return !!e && daysBetween(t, e) <= 60 }
  const filters: [string, string, (l: LineCheck) => boolean][] = [['all', 'Tous', () => true], ['A_PROG', 'À programmer', (l) => l.status === 'A_PROG'], ['PROG', 'Programmés', (l) => l.status === 'PROG'],
    ['OK', 'Effectués', (l) => l.status === 'OK'], ['PP', 'À reprogrammer', (l) => l.status === 'PP'], ['LC_PAS', 'Documents non reçus', (l) => l.status === 'LC_PAS'], ['VERIF', 'À vérifier', (l) => l.status === 'VERIF'], ['soon', 'Échéances proches', soon]]
  const fn = filters.find((x) => x[0] === f)?.[2] ?? (() => true)
  const find = personFinder()
  const shown = rows.filter((l) => fn(l) && (!q || fold(l.name + ' ' + l.employeeNumber).includes(fold(q)))).sort((a, b) => a.name.localeCompare(b.name))
  const exportCSV = () => {
    const head = 'Nom;Matricule;Base;Population;Dernier LC;Date prévue;Statut;Observation;Échéance calculée'
    const lines = rows.map((l) => [l.name, l.employeeNumber, l.base, l.population, l.lastCheck ?? '', l.plannedDate ?? '', LINE_CHECK_STATUS[l.status].label, l.observation, expiry(l) ?? ''].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'))
    downloadBlob(new Blob(['﻿' + [head, ...lines].join('\n')], { type: 'text/csv' }), 'line-checks.csv')
  }
  return (
    <div class="page">
      <div class="page-head">
        <h1>Line Checks</h1>
        <div class="row wrap"><Btn icon="upload" onClick={() => pickTable((sh) => setImp(sh.flatMap((x) => parseLineCheckRows(x.rows, t, /(^|\W)(fo|opl|copilote)/i.test(x.name) ? 'FO' : 'CDB'))))}>Importer (Numbers, Excel, PDF)</Btn><Btn icon="download" kind="ghost" title="Exporter CSV" onClick={exportCSV} /><Btn kind="primary" icon="plus" onClick={() => setEdit('new')}>Pilote</Btn></div>
      </div>
      {!rule.validatedByUser ? (
        <Notice tone="orange" icon="doc">Échéance calculée <strong>désactivée</strong> : la règle « fin du mois du contrôle + {rule.validityMonths} mois ; renouvellement dans les {rule.renewalWindowMonths} derniers mois » ({rule.source}) doit être validée par vous selon le document officiel en vigueur. <a href="#/parametres?s=rules">Vérifier et valider la règle</a></Notice>
      ) : <Notice tone="green" icon="check">Échéances calculées selon la règle validée par vous ({rule.source}).</Notice>}
      <div class="grid tight" style={{ margin: '14px 0' }}>
        {(Object.keys(LINE_CHECK_STATUS) as LineCheckStatus[]).map((s) => <button class="card flat clickable stat" style={{ textAlign: 'left' }} onClick={() => setF(s)} aria-label={`${LINE_CHECK_STATUS[s].label} : ${rows.filter((l) => l.status === s).length}`}>
          <span class="v" style={{ fontSize: '1.5rem' }}>{rows.filter((l) => l.status === s).length}</span><span class="l"><Badge tone={LINE_CHECK_STATUS[s].tone} icon={LINE_CHECK_STATUS[s].icon}>{LINE_CHECK_STATUS[s].label}</Badge></span></button>)}
      </div>
      <div class="row wrap" style={{ marginBottom: '10px' }}>
        <div style={{ minWidth: '200px' }} class="grow"><TextInput value={q} onInput={setQ} placeholder="Nom ou matricule…" /></div>
        <div class="row wrap" style={{ gap: '4px' }}>{filters.map(([k, l]) => <button class={`chip ${f === k ? 'on' : ''}`} style={{ '--c': 'var(--accent)' } as JSX.CSSProperties} onClick={() => setF(k)}>{l}</button>)}</div>
      </div>
      {shown.length ? <div class="table-wrap"><table class="table">
        <thead><tr><th>Pilote</th><th>Pop.</th><th>Dernier contrôle</th><th>Prochain (calculé)</th><th>Date programmée</th><th>Contrôleur</th><th>Document</th><th>Statut</th><th>Commentaires</th></tr></thead>
        <tbody>{shown.map((l) => { const e = expiry(l); return (
          <tr class="clickable" onClick={() => setEdit(l)}>
            <td><PersonLink name={l.name} emp={l.employeeNumber} find={find} /> <DemoBadge on={l.isDemo} />{l.employeeNumber && <div class="xs muted">{l.employeeNumber}</div>}</td><td>{l.population}</td>
            <td>{l.lastCheck ? frShort(l.lastCheck) : '—'}</td>
            <td>{e ? <span style={{ color: daysBetween(t, e) < 0 ? 'var(--red)' : daysBetween(t, e) <= 60 ? 'var(--orange)' : undefined }}>{frShort(e)}{daysBetween(t, e) < 0 ? ' ⚠ dépassée' : daysBetween(t, e) <= 60 ? ' ⏳' : ''}</span> : <span class="muted">—</span>}</td>
            <td>{l.plannedDate ? frShort(l.plannedDate) : '—'}</td><td>{l.checker}</td><td>{l.documentReceived ? '✓ reçu' : '—'}</td>
            <td><Badge tone={LINE_CHECK_STATUS[l.status].tone} icon={LINE_CHECK_STATUS[l.status].icon}>{LINE_CHECK_STATUS[l.status].label}</Badge></td><td class="small">{l.observation}</td>
          </tr>) })}</tbody>
      </table></div> : <Card><Empty icon="seal" title="Aucun pilote dans cette liste">Importez votre tableau (Numbers, Excel ou PDF) ou ajoutez un pilote.</Empty></Card>}
      <p class="xs muted" style={{ marginTop: '8px' }}>Codes : OK = effectué · date seule = programmé · PP = à reprogrammer · « LC pas » = Line Check non reçu. Les échéances réglementaires doivent être validées selon les documents officiels applicables.</p>
      {edit && <LineCheckSheet l={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {imp && <LineCheckImport rows={imp} onClose={() => setImp(null)} />}
    </div>
  )
}

function LineCheckSheet({ l, onClose }: { l: LineCheck | null; onClose: () => void }) {
  const [x, setX] = useState<LineCheck>(() => l ? { ...l } : { id: '', createdAt: '', updatedAt: '', name: '', employeeNumber: '', base: '', population: 'CDB', lastCheck: null, plannedDate: null, status: 'A_PROG', observation: '', checker: '', documentReceived: false, history: [] })
  const set = (p: Partial<LineCheck>) => setX({ ...x, ...p })
  const save = () => {
    const stamp = new Date().toISOString()
    if (l) {
      const hist = [...l.history]
      if (l.status !== x.status) hist.push({ at: stamp, text: `Statut : ${LINE_CHECK_STATUS[l.status].label} → ${LINE_CHECK_STATUS[x.status].label}` })
      update('lineChecks', l.id, { ...x, history: hist }, `Line Check modifié : ${x.name}`)
    } else { const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = x; create('lineChecks', { ...rest, history: [{ at: stamp, text: 'Ajouté' }] }) }
    onClose()
  }
  return (
    <Sheet title={l ? x.name : 'Nouveau pilote'} onClose={onClose}>
      <div class="form">
        <Field label="Nom"><TextInput value={x.name} onInput={(v) => set({ name: v })} autoFocus /></Field>
        <Field label="Matricule (facultatif)"><TextInput value={x.employeeNumber} onInput={(v) => set({ employeeNumber: v })} /></Field>
        <Field label="Base"><TextInput value={x.base} onInput={(v) => set({ base: v })} /></Field>
        <Field label="Population"><Select value={x.population} options={[['CDB', 'CDB'], ['FO', 'FO']]} onChange={(v) => set({ population: v ?? 'CDB' })} /></Field>
        <Field label="Dernier contrôle effectué"><TextInput type="date" value={x.lastCheck} onInput={(v) => set({ lastCheck: v || null })} /></Field>
        <Field label="Date programmée"><TextInput type="date" value={x.plannedDate} onInput={(v) => set({ plannedDate: v || null })} /></Field>
        <Field label="Statut"><Select value={x.status} options={Object.entries(LINE_CHECK_STATUS).map(([k, v]) => [k, v.label]) as [LineCheckStatus, string][]} onChange={(v) => set({ status: v ?? 'A_PROG' })} /></Field>
        <Field label="Instructeur / contrôleur"><TextInput value={x.checker} onInput={(v) => set({ checker: v })} /></Field>
        <div class="full"><Check checked={x.documentReceived} onChange={(v) => set({ documentReceived: v, status: v && x.status === 'LC_PAS' ? 'OK' : x.status })} label="Document reçu" /></div>
        <Field label="Commentaires" full><TextArea value={x.observation} onInput={(v) => set({ observation: v })} rows={2} /></Field>
      </div>
      <div class="row between" style={{ marginTop: '16px' }}>
        {l ? <Btn kind="danger" icon="trash" onClick={() => { if (confirmAction('Supprimer ce pilote du suivi ?')) { remove('lineChecks', l.id); onClose() } }}>Supprimer</Btn> : <span />}
        <div class="row"><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" onClick={save} disabled={!x.name.trim()}>Enregistrer</Btn></div>
      </div>
    </Sheet>
  )
}

function LineCheckImport({ rows: raw, onClose }: { rows: LineCheckImportRow[]; onClose: () => void }) {
  const [mode, setMode] = useState<'merge' | 'add'>('merge')
  const { rows, removed } = dedupeLineChecks(raw)
  const go = () => {
    let added = 0, updated = 0
    mutate((d) => {
      const now = new Date().toISOString()
      for (const r of rows) {
        const ex = mode === 'merge' ? d.lineChecks.find((l) => !l.deleted && ((r.employeeNumber && l.employeeNumber === r.employeeNumber) || (fold(l.name) === fold(r.name) && l.population === r.population))) : undefined
        const fields = { name: r.name, employeeNumber: r.employeeNumber ?? '', base: r.base ?? '', population: r.population, lastCheck: r.lastCheck, plannedDate: r.plannedDate, status: r.status, observation: [r.observation, ...r.warnings].filter(Boolean).join(' · ') }
        if (ex) { Object.assign(ex, fields, { updatedAt: now, history: [...ex.history, { at: now, text: 'Mis à jour par import CSV' }] }); updated++ }
        else { d.lineChecks.push({ id: uid(), createdAt: now, updatedAt: now, ...fields, checker: '', documentReceived: r.status === 'OK', history: [{ at: now, text: 'Importé depuis CSV' }] }); added++ }
      }
    }, { entityType: 'lineChecks', action: 'Import', detail: `Import Line Checks : ${rows.length} ligne(s)` })
    onClose(); toast(`${added} ajouté(s), ${updated} mis à jour`)
  }
  return (
    <Sheet title="Import du tableau Line Checks" onClose={onClose} wide>
      {removed > 0 && <Notice tone="orange" icon="people">{removed} doublon(s) supprimé(s) dans le fichier (même pilote présent plusieurs fois : la dernière ligne est gardée).</Notice>}
      <p class="small muted">Fichier Numbers, Excel, CSV ou PDF (tableau). Les colonnes sont reconnues par leur titre (Nom, Matricule, Base, Dernier LC, Date prévue, Statut, Observation…). Une feuille nommée « FO » est importée comme copilotes. Le fichier est lu <strong>sur cet appareil</strong> uniquement.</p>
      <div class="row" style={{ margin: '10px 0' }}><Seg value={mode} options={[['merge', 'Mettre à jour les pilotes existants'], ['add', 'Tout ajouter']]} onChange={setMode} /></div>
      {rows.length ? <div class="table-wrap" style={{ maxHeight: '50dvh' }}><table class="table"><thead><tr><th>Nom</th><th>Pop.</th><th>Dernier LC</th><th>Prévu</th><th>Statut</th><th>Remarques</th></tr></thead>
        <tbody>{rows.map((r) => <tr><td>{r.name}</td><td>{r.population}</td><td>{r.lastCheck ? frShort(r.lastCheck) : '—'}</td><td>{r.plannedDate ? frShort(r.plannedDate) : '—'}</td><td><Badge tone={LINE_CHECK_STATUS[r.status].tone}>{LINE_CHECK_STATUS[r.status].label}</Badge></td><td class="xs" style={{ color: r.warnings.length ? 'var(--orange)' : undefined }}>{r.warnings.join(' ')}</td></tr>)}</tbody></table></div> : <Empty icon="upload" title="Aucune ligne reconnue" />}
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: '14px' }}><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" disabled={!rows.length} onClick={go}>Importer {rows.length} ligne(s)</Btn></div>
    </Sheet>
  )
}

// --- Suivis : instruction en ligne, instruction PL, vols d'évaluation ---------------------------------------

const TRACK_TITLE: Record<TrackType, [string, string, string]> = { LINE: ['Instruction en ligne', 'plane', 'vol'], PL: ['Instruction PL', 'shield', 'étape'], EVAL: ["Vols d'évaluation", 'checklist', 'vol'] }
const STEP_STATUS: Record<'TODO' | 'PLANNED' | 'DONE' | 'CANCELLED', [string, 'grey' | 'blue' | 'green' | 'red', string]> = { TODO: ['À programmer', 'grey', '○'], PLANNED: ['Programmé', 'blue', '◷'], DONE: ['Effectué', 'green', '✓'], CANCELLED: ['Annulé', 'red', '✕'] }

export function Tracks({ type }: { type: TrackType }) {
  useStore()
  const [st, setSt] = useState<'ACTIVE' | 'all'>('ACTIVE')
  const items = list('tracks').filter((t) => t.type === type && (st === 'all' || t.status === 'ACTIVE'))
  const [title, icon, unit] = TRACK_TITLE[type]
  if (type === 'PL') return <PlTracks />
  const add = () => {
    const total = type === 'EVAL' ? getData().settings.evaluationFlightsTotal : type === 'LINE' ? 10 : 6
    const x = create('tracks', { type, person: '', program: '', startDate: today(), instructor: '', total, steps: Array.from({ length: total }, (_, k) => ({ n: k + 1, date: null, instructor: '', status: 'TODO' as const, comment: '' })), difficulties: '', bilan: '', status: 'ACTIVE' })
    navigate(`/suivi/${type.toLowerCase()}/${x.id}`)
  }
  return (
    <div class="page">
      <div class="page-head"><h1>{title}</h1><div class="row"><Seg value={st} options={[['ACTIVE', 'En cours'], ['all', 'Tous']]} onChange={setSt} /><Btn kind="primary" icon="plus" onClick={add}>Nouveau suivi</Btn></div></div>
      
      {items.length ? <div class="grid">{items.map((t) => {
        const done = t.doneCount ?? t.steps.filter((s) => s.status === 'DONE').length
        const next = t.steps.find((s) => s.status === 'PLANNED')
        return (
          <Card onClick={() => navigate(`/suivi/${type.toLowerCase()}/${t.id}`)}>
            <div class="row between"><strong><Icon name={icon} size={16} /> {t.person || 'Pilote non renseigné'}</strong><DemoBadge on={t.isDemo} /></div>
            <div class="small muted" style={{ margin: '4px 0 10px' }}>{t.program || 'Programme non renseigné'}{t.instructor ? ` · ${t.instructor}` : ''}</div>
            <Progress value={done} total={t.total} label={`${type === 'LINE' ? 'étapes effectuées' : `${unit}s effectué${unit === 'étape' ? 'e' : ''}s`}${t.hoursDone ? ` · ${t.hoursDone} h de vol` : ''}`} />
            <div class="row" style={{ gap: '4px', marginTop: '8px' }}>{t.steps.map((s) => <span title={`${unit} ${s.n} : ${STEP_STATUS[s.status][0]}`} style={{ width: '22px', height: '22px', borderRadius: '6px', display: 'grid', placeItems: 'center', fontSize: '.7rem', background: `color-mix(in srgb, var(--${STEP_STATUS[s.status][1] === 'grey' ? 'grey' : STEP_STATUS[s.status][1]}) 20%, transparent)` }}>{STEP_STATUS[s.status][2]}</span>)}</div>
            {next && <div class="xs muted" style={{ marginTop: '6px' }}>Prochain : {unit} {next.n}{next.date ? ` le ${frShort(next.date)}` : ''}</div>}
            {t.status !== 'ACTIVE' && <Badge tone="grey">{t.status === 'FINISHED' ? 'Suivi terminé' : t.status === 'PAUSED' ? 'En pause' : 'Annulé'}</Badge>}
          </Card>
        )
      })}</div> : <Card><Empty icon={icon} title="Aucun suivi">Créez un suivi individuel ou validez un mémo qui en mentionne un.</Empty></Card>}
      <p class="xs muted" style={{ marginTop: '10px' }}>Outil de suivi personnel : l'application ne déclare jamais un pilote apte ou qualifié sur la base du nombre de {unit}s renseignés.</p>
    </div>
  )
}

export function TrackDetail({ id }: { id: string }) {
  useStore()
  const t = byId('tracks', id)
  if (!t) return <div class="page"><Empty title="Suivi introuvable" /></div>
  if (t.type === 'PL') return <PlDetail t={t} />
  const [title, icon, unit] = TRACK_TITLE[t.type]
  const set = (p: Partial<Track>) => update('tracks', t.id, p)
  const setStep = (k: number, p: Partial<Track['steps'][number]>) => set({ steps: t.steps.map((s, j) => (j === k ? { ...s, ...p } : s)) })
  const resize = (n: number) => { if (n < 1 || n > 40) return; set({ total: n, steps: n > t.steps.length ? [...t.steps, ...Array.from({ length: n - t.steps.length }, (_, k) => ({ n: t.steps.length + k + 1, date: null, instructor: '', status: 'TODO' as const, comment: '' }))] : t.steps.slice(0, n) }) }
  const done = t.steps.filter((s) => s.status === 'DONE').length
  const stepsCard = (
<Card title={`${unit[0].toUpperCase() + unit.slice(1)}s`} icon="list">
          <div class="table-wrap"><table class="table">
            <thead><tr><th>N°</th><th>Date</th><th>Instructeur / évaluateur</th><th>Statut</th><th>Commentaires</th></tr></thead>
            <tbody>{t.steps.map((s, k) => (
              <tr>
                <td><strong>{s.n}</strong></td>
                <td><input class="input" type="date" value={s.date ?? ''} onChange={(e) => setStep(k, { date: (e.target as HTMLInputElement).value || null, status: s.status === 'TODO' && (e.target as HTMLInputElement).value ? 'PLANNED' : s.status })} /></td>
                <td><input class="input" value={s.instructor} onChange={(e) => setStep(k, { instructor: (e.target as HTMLInputElement).value })} /></td>
                <td><select class="input" value={s.status} onChange={(e) => setStep(k, { status: (e.target as HTMLSelectElement).value as typeof s.status })}>{Object.entries(STEP_STATUS).map(([v, [l]]) => <option value={v}>{l}</option>)}</select></td>
                <td><input class="input" value={s.comment} onChange={(e) => setStep(k, { comment: (e.target as HTMLInputElement).value })} /></td>
              </tr>
            ))}</tbody>
          </table></div>
        </Card>
  )
  return (
    <div class="page" style={{ maxWidth: '1000px' }}>
      <div class="page-head"><div class="row"><Btn icon="back" kind="ghost" title="Retour" onClick={() => history.back()} /><h1>{t.person || 'Nouveau suivi'}</h1><DemoBadge on={t.isDemo} /></div><span class="small muted"><Icon name={icon} size={16} /> {title}</span></div>
      <div class="col gap4">
        <div class="card">
          <div class="row" style={{ gap: '14px' }}>
            <span style={{ width: '56px', height: '56px', borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '1.2rem', color: '#fff', background: 'radial-gradient(circle at 30% 30%, #2B4A7A, #0D1A2E)', boxShadow: '0 0 0 2px #22D3EE, 0 0 14px rgba(34,211,238,.5)', flex: 'none' }} aria-hidden="true">{(t.person.split(' ').pop() ?? '?').slice(0, 2).toUpperCase()}</span>
            <div class="grow"><b style={{ fontSize: '1.2rem' }}>{t.person || 'Pilote'}</b><div class="small muted">Progression</div></div>
            <b style={{ fontSize: '1.3rem' }}>{done} / {t.total}</b>
          </div>
          <div class="ph-segbar" style={{ gridTemplateColumns: `repeat(${t.total}, 1fr)` }} role="progressbar" aria-valuenow={done} aria-valuemax={t.total} aria-label="Progression">{t.steps.map((st) => <i class={st.status === 'DONE' ? 'on' : ''} />)}</div>
          <div style={{ marginTop: '10px' }}>
            {t.steps.map((st) => (
              <div class="row" style={{ padding: '9px 2px', borderBottom: '1px solid rgba(148,163,184,.12)', gap: '12px' }}>
                <span style={{ width: '24px', height: '24px', borderRadius: '50%', display: 'grid', placeItems: 'center', flex: 'none', border: `2px solid ${st.status === 'DONE' ? '#22C55E' : st.status === 'PLANNED' ? '#3B82F6' : '#64748B'}`, color: st.status === 'DONE' ? '#22C55E' : '#3B82F6', fontSize: '.8rem', fontWeight: 800 }}>{st.status === 'DONE' ? '✓' : ''}</span>
                <b style={{ width: '52px' }}>{unit === 'vol' ? 'Vol' : 'Étape'} {st.n}</b>
                <span class="small grow" style={{ color: st.status === 'DONE' ? '#CBD5E1' : st.status === 'PLANNED' ? '#7CC4FF' : '#94A3B8' }}>{st.date ? `${frShort(st.date)} – ` : ''}{STEP_STATUS[st.status][0]}</span>
              </div>
            ))}
          </div>
        </div>
        <Card>
          <div class="form">
            <Field label="Pilote concerné (choisir dans Équipages)"><PersonPicker value={t.person} onChange={(v) => set({ person: v })} /></Field>
            <Field label="Programme applicable"><TextInput value={t.program} onInput={(v) => set({ program: v })} /></Field>
            <Field label="Date de début"><TextInput type="date" value={t.startDate} onInput={(v) => set({ startDate: v || null })} /></Field>
            <Field label="Instructeur (★ d'abord)"><PersonPicker instructors value={t.instructor} onChange={(v) => set({ instructor: v })} /></Field>
            <Field label={`Nombre de ${unit}s requis (selon le programme)`}><TextInput type="number" min={1} max={40} value={t.total} onInput={(v) => resize(Number(v))} /></Field>
            <Field label="Statut du suivi"><Select value={t.status} options={[['ACTIVE', 'En cours'], ['PAUSED', 'En pause'], ['FINISHED', 'Suivi terminé'], ['CANCELLED', 'Annulé']]} onChange={(v) => set({ status: v ?? 'ACTIVE' })} /></Field>
          </div>
          <div style={{ marginTop: '14px' }}><Progress value={done} total={t.total} label="Progression déclarée" /></div>
        </Card>
        {t.type === 'LINE' && (
          <Card title="Instruction en ligne" icon="route">
            <div class="simple-bars">
              <div><span class="small">Étapes</span><div class="tr"><div style={{ width: `${Math.min(100, ((t.doneCount ?? done) / Math.max(1, t.total)) * 100)}%`, background: '#3B9CFF' }} /></div><b>{t.doneCount ?? done} / {t.total}</b></div>
              <div><span class="small">Heures de vol</span><div class="tr"><div style={{ width: `${Math.min(100, ((t.hoursDone ?? 0) / Math.max(1, (t.total || 1) * 2)) * 100)}%`, background: '#22D3EE' }} /></div><b>{t.hoursDone ?? 0} h</b></div>
            </div>
            <div class="form" style={{ marginTop: '10px' }}>
              <Field label="Étapes effectuées"><Counter label="Étapes" value={t.doneCount ?? done} onChange={(v) => set({ doneCount: v })} /></Field>
              <Field label="Heures de vol"><Counter label="Heures" step={0.5} value={t.hoursDone ?? 0} onChange={(v) => set({ hoursDone: v })} /></Field>
            </div>
          </Card>
        )}
        {t.type === 'LINE' ? <details><summary class="small muted">Détail vol par vol (facultatif)</summary>{stepsCard}</details> : stepsCard}
        <div class="grid">
          <Card title="Difficultés signalées" icon="alert"><TextArea value={t.difficulties} onInput={(v) => set({ difficulties: v })} rows={4} /></Card>
          <Card title="Bilan" icon="note"><TextArea value={t.bilan} onInput={(v) => set({ bilan: v })} rows={4} /></Card>
        </div>
        <div class="row between">
          <Btn kind="danger" icon="trash" onClick={() => { if (confirmAction('Supprimer ce suivi ?')) { remove('tracks', t.id); history.back() } }}>Supprimer</Btn>
          <Btn icon="plus" onClick={() => openSheet({ type: 'task', preset: { title: `Programmer le prochain ${unit} – ${t.person}`, person: t.person } })}>Action à suivre</Btn>
        </div>
        <Notice icon="shield">Suivi personnel. Aucune aptitude ni qualification n'est déduite automatiquement de cette progression.</Notice>
      </div>
    </div>
  )
}

// --- Cours au sol -------------------------------------------------------------------------------------------------

const COURSE_STATUS: Record<CourseStatus, [string, 'grey' | 'blue' | 'violet' | 'green' | 'red' | 'orange']> = { TO_SCHEDULE: ['À programmer', 'grey'], SCHEDULED: ['Programmé', 'blue'], PREPARING: ['En préparation', 'violet'], CONFIRMED: ['Confirmé', 'green'], DONE: ['Effectué', 'green'], CANCELLED: ['Annulé', 'grey'], POSTPONED: ['Reporté', 'orange'] }

export function Courses() {
  useStore()
  const d = getData()
  const [edit, setEdit] = useState<GroundCourse | 'new' | null>(null)
  const items = list('courses').sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
  return (
    <div class="page">
      <div class="page-head"><h1>Cours au sol</h1><Btn kind="primary" icon="plus" onClick={() => setEdit('new')}>Nouveau cours</Btn></div>
      {items.length ? <div class="grid">{items.map((c) => {
        const done = c.checklist.filter((x) => x.done).length
        return (
          <Card onClick={() => setEdit(c)}>
            <div class="row between"><strong>{c.title} <DemoBadge on={c.isDemo} /></strong><Badge tone={COURSE_STATUS[c.status][1]}>{COURSE_STATUS[c.status][0]}</Badge></div>
            <div class="small muted" style={{ margin: '4px 0 8px' }}>{c.type}{c.date ? ` · ${fmtDayNice(c.date)}` : ''}{c.time ? ` · ${c.time}` : ''}{c.location ? ` · ${c.location}` : ''}</div>
            {c.checklist.length > 0 && <Progress value={done} total={c.checklist.length} label="Organisation" />}
            {c.instructor ? <div class="xs muted" style={{ marginTop: '6px' }}>Instructeur : {c.instructor}</div> : <div class="xs" style={{ marginTop: '6px', color: 'var(--orange)' }}>Instructeur non confirmé</div>}
          </Card>
        )
      })}</div> : <Card><Empty icon="cap" title="Aucun cours au sol" /></Card>}
      <p class="xs muted" style={{ marginTop: '10px' }}>Les checklists sont des aides à l'organisation, pas des exigences réglementaires. Modèle modifiable dans Paramètres. ({d.settings.groundChecklistTemplate.length} éléments)</p>
      {edit && <CourseSheet c={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function CourseSheet({ c, onClose }: { c: GroundCourse | null; onClose: () => void }) {
  const tpl = getData().settings.groundChecklistTemplate
  const [x, setX] = useState<GroundCourse>(() => c ? { ...c } : { id: '', createdAt: '', updatedAt: '', title: '', type: 'CRM', date: null, time: null, durationH: null, instructor: '', participants: '', location: '', status: 'TO_SCHEDULE', checklist: tpl.map((t) => ({ id: uid(), title: t, done: false })), notes: '' })
  const [item, setItem] = useState('')
  const set = (p: Partial<GroundCourse>) => setX({ ...x, ...p })
  const save = () => {
    if (c) update('courses', c.id, x, `Cours modifié : ${x.title}`)
    else { const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = x; create('courses', rest); if (x.date) create('events', { title: x.title, kind: 'GROUND_COURSE', category: 'COURS_SOL', date: x.date, startTime: x.time, endTime: null, location: x.location, status: 'PLANNED', caseId: null, person: null, notes: '', recurrence: 'NONE' }) }
    onClose()
  }
  const types = getData().categories.find((y) => y.code === 'COURS_SOL')?.subcategories ?? []
  return (
    <Sheet title={c ? x.title : 'Nouveau cours au sol'} onClose={onClose} wide>
      <div class="form">
        <Field label="Intitulé"><TextInput value={x.title} onInput={(v) => set({ title: v })} autoFocus /></Field>
        <Field label="Type de formation"><Select value={x.type} options={types.map((t) => [t, t] as [string, string])} onChange={(v) => set({ type: v ?? '' })} /></Field>
        <Field label="Date"><TextInput type="date" value={x.date} onInput={(v) => set({ date: v || null })} /></Field>
        <Field label="Heure"><TextInput type="time" value={x.time} onInput={(v) => set({ time: v || null })} /></Field>
        <Field label="Durée (h)"><TextInput type="number" value={x.durationH} onInput={(v) => set({ durationH: v ? Number(v) : null })} /></Field>
        <Field label="Instructeur"><TextInput value={x.instructor} onInput={(v) => set({ instructor: v })} /></Field>
        <Field label="Lieu"><TextInput value={x.location} onInput={(v) => set({ location: v })} /></Field>
        <Field label="Statut"><Select value={x.status} options={Object.entries(COURSE_STATUS).map(([k, v]) => [k, v[0]]) as [CourseStatus, string][]} onChange={(v) => set({ status: v ?? 'TO_SCHEDULE' })} /></Field>
        <Field label="Participants" full><TextArea value={x.participants} onInput={(v) => set({ participants: v })} rows={2} /></Field>
        <div class="full col">
          <span class="small" style={{ fontWeight: 600 }}>Checklist d'organisation</span>
          {x.checklist.map((it, k) => <div class="row"><Check checked={it.done} onChange={(v) => set({ checklist: x.checklist.map((y, j) => (j === k ? { ...y, done: v } : y)) })} label={it.title} /><Btn sm kind="ghost" icon="x" title="Retirer" onClick={() => set({ checklist: x.checklist.filter((_, j) => j !== k) })} /></div>)}
          <form class="row" onSubmit={(e) => { e.preventDefault(); if (item.trim()) { set({ checklist: [...x.checklist, { id: uid(), title: item.trim(), done: false }] }); setItem('') } }}><div class="grow"><TextInput value={item} onInput={setItem} placeholder="Ajouter un élément" /></div><Btn icon="plus" type="submit" title="Ajouter" /></form>
        </div>
        <Field label="Notes / documents" full><TextArea value={x.notes} onInput={(v) => set({ notes: v })} rows={2} /></Field>
      </div>
      <div class="row between" style={{ marginTop: '16px' }}>
        {c ? <Btn kind="danger" icon="trash" onClick={() => { if (confirmAction('Supprimer ce cours ?')) { remove('courses', c.id); onClose() } }}>Supprimer</Btn> : <span />}
        <div class="row"><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" onClick={save} disabled={!x.title.trim()}>Enregistrer</Btn></div>
      </div>
    </Sheet>
  )
}

// --- Personnel -----------------------------------------------------------------------------------------------------

export function People() {
  useStore()
  const [q, setQ] = useState('')
  const [imp, setImp] = useState<{ rows: RosterRow[]; guess: 'CDB' | 'OPL' | '' } | null>(null)
  const [pop, setPop] = useState<'all' | 'CDB' | 'OPL'>('all')
  const [flag, setFlag] = useState<'' | 'instr' | 'cbta'>('')
  const [shown, setShown] = useState(100)
  const all = list('people')
  const rk = (p: Person) => normalizeRank(p.rank) || normalizeRank(p.role) || normalizeRank(p.tags.join(' '))
  const count = (r: string) => all.filter((p) => rk(p) === r).length
  const people = all.filter((p) => (pop === 'all' || rk(p) === pop) && (!flag || (flag === 'instr' ? !!p.instructor?.length : !!p.cbta)) && (!q || fold(`${p.firstName} ${p.lastName} ${p.employeeNumber} ${p.tags.join(' ')} ${p.base ?? ''}`).includes(fold(q)))).sort((a, b) => a.lastName.localeCompare(b.lastName))
  const dups = memo('similarPeople', () => similarPeople(list('people')))
  const t = today()
  return (
    <div class="page">
      <div class="page-head"><h1>Équipages</h1>
        <div class="row wrap"><Btn icon="upload" onClick={() => pickTable((sh, name) => setImp({ rows: sh.flatMap((x) => parseRosterRows(x.rows).map((r) => r.rank ? r : { ...r, rank: guessPopulation('', x.name, []) })), guess: guessPopulation(name, sh[0]?.name ?? '', sh[0]?.rows ?? []) }))}>Importer l'effectif</Btn><Btn kind="primary" icon="plus" onClick={() => openSheet({ type: 'person' })}>Pilote</Btn></div>
      </div>
      {dups.length > 0 && <Notice tone="orange" icon="people">Doublons possibles (à vérifier, jamais fusionnés automatiquement) : {dups.slice(0, 6).map(([a, b]) => `${a.lastName} ${a.firstName} / ${b.lastName} ${b.firstName}`).join(' · ')}{dups.length > 6 ? ` … (+${dups.length - 6})` : ''}</Notice>}
      <div class="row wrap" style={{ margin: '12px 0' }}>
        <div class="grow" style={{ minWidth: '220px' }}><TextInput value={q} onInput={setQ} placeholder="Nom, prénom, matricule, base…" /></div>
        <Seg value={pop} options={[['all', `Tous (${all.length})`], ['CDB', `CDB (${count('CDB')})`], ['OPL', `OPL (${count('OPL')})`]]} onChange={setPop} />
        <div class="row wrap" style={{ gap: '6px' }}>
          <button class={`chip ${flag === 'instr' ? 'on' : ''}`} style={{ '--c': '#22C55E' } as JSX.CSSProperties} onClick={() => setFlag(flag === 'instr' ? '' : 'instr')}>Instructeurs ({all.filter((p) => p.instructor?.length).length})</button>
          <button class={`chip ${flag === 'cbta' ? 'on' : ''}`} style={{ '--c': '#22D3EE' } as JSX.CSSProperties} onClick={() => setFlag(flag === 'cbta' ? '' : 'cbta')}>CBTA ({all.filter((p) => p.cbta).length})</button>
        </div>
      </div>
      <Card>{people.length ? <div class="list">{people.slice(0, shown).map((p) => {
        const st = pilotStatus(p, t)
        return <Row icon="person" onClick={() => navigate(`/personnel/${p.id}`)} title={<>{p.lastName} {p.firstName} <DemoBadge on={p.isDemo} /></>}
          subtitle={<><button class={`star-btn ${p.instructor?.length ? 'on' : ''}`} aria-pressed={!!p.instructor?.length} title={p.instructor?.length ? 'Instructeur (toucher pour retirer)' : 'Toucher pour marquer comme instructeur'} aria-label={p.instructor?.length ? `${p.lastName} : instructeur, toucher pour retirer` : `${p.lastName} : marquer comme instructeur`}
              onClick={(e) => { e.stopPropagation(); update('people', p.id, { instructor: p.instructor?.length ? [] : ['Instructeur'] }, `${p.lastName} : ${p.instructor?.length ? 'n’est plus instructeur' : 'instructeur ★'}`) }}>{p.instructor?.length ? '★' : '☆'}</button><button class="rank-toggle" style={{ '--c': rk(p) === 'CDB' ? '#FF9A1F' : rk(p) === 'OPL' ? '#3B9CFF' : '#94A3B8' } as JSX.CSSProperties} title="Toucher pour passer CDB ↔ OPL" aria-label={`Fonction ${rk(p) || 'non renseignée'} : toucher pour changer`} onClick={(e) => { e.stopPropagation(); const to = rk(p) === 'CDB' ? 'OPL' : 'CDB'; update('people', p.id, { rank: to }, `${p.lastName} : ${rk(p) || '—'} → ${to}`) }}>{rk(p) || 'CDB / OPL ?'} ⇄</button>{p.employeeNumber && <span>{p.employeeNumber}</span>}{p.base && <span>{p.base}</span>}
            {p.instructor?.some((x) => x !== 'Instructeur') ? <Badge tone="green">{p.instructor.filter((x) => x !== 'Instructeur').join(', ')}</Badge> : null}
            {p.cbta && <Badge tone="violet">CBTA</Badge>}
            {st.lc && <Badge tone={LINE_CHECK_STATUS[st.lc.status].tone} icon={LINE_CHECK_STATUS[st.lc.status].icon}>LC : {LINE_CHECK_STATUS[st.lc.status].label}</Badge>}
            {st.nextSim && <Badge tone="blue" icon="◷">Simu {shortD(st.nextSim.date)}</Badge>}
            {st.overdue > 0 && <Badge tone="red" icon="⏰">{st.overdue} en retard</Badge>}
            {p.tags.map((x) => <Badge tone="violet">{x}</Badge>)}</>} />
      })}</div> : <Empty icon="person" title="Aucun pilote">Importez la liste de l'effectif (Numbers, Excel, CSV ou PDF) : nom, prénom, matricule, fonction, base.</Empty>}</Card>
      {people.length > shown && <div style={{ marginTop: '10px', textAlign: 'center' }}><Btn onClick={() => setShown(shown + 100)}>Afficher 100 de plus ({people.length - shown} restants)</Btn></div>}
      {imp && <RosterImport rows={imp.rows} guess={imp.guess} onClose={() => setImp(null)} />}
    </div>
  )
}

function RosterImport({ rows: raw, guess, onClose }: { rows: RosterRow[]; guess: 'CDB' | 'OPL' | ''; onClose: () => void }) {
  // Aucune valeur par défaut silencieuse : sans indice dans le fichier, l'utilisateur choisit CDB ou OPL avant d'importer.
  const [fallback, setFallback] = useState<'CDB' | 'OPL' | ''>(guess)
  const existing = list('people')
  const match = (r: RosterRow) => existing.find((p) => (r.employeeNumber && p.employeeNumber === r.employeeNumber) || (fold(p.lastName) === fold(r.lastName) && fold(p.firstName) === fold(r.firstName) && !!r.firstName))
  const dd = dedupeRoster(raw)
  const removed = dd.removed
  const missing = dd.rows.filter((r) => !r.rank).length
  const rows = dd.rows.map((r) => (r.rank || !fallback ? r : { ...r, rank: fallback, warnings: r.warnings.filter((w) => !w.startsWith('Fonction')) }))
  const changes = rows.filter((r) => { const p = match(r); return p && r.rank && normalizeRank(p.rank) && normalizeRank(p.rank) !== r.rank }).length
  const go = () => {
    let added = 0, updated = 0
    mutate((d) => {
      const now = new Date().toISOString()
      for (const r of rows) {
        const ex = match(r) ? d.people.find((p) => p.id === match(r)!.id) : undefined
        const fields = { lastName: r.lastName, firstName: r.firstName, employeeNumber: r.employeeNumber, rank: r.rank, base: r.base, aircraftType: r.aircraftType }
        if (ex) { Object.assign(ex, Object.fromEntries(Object.entries(fields).filter(([, v]) => v)), { role: r.role || ex.role, updatedAt: now }); updated++ }
        else { d.people.push({ id: uid(), createdAt: now, updatedAt: now, ...fields, role: r.role || 'Pilote', contact: '', notes: '', tags: [] }); added++ }
      }
    }, { entityType: 'people', action: 'Import', detail: `Import de l'effectif : ${rows.length} pilote(s)` })
    onClose(); toast(`${added} ajouté(s), ${updated} mis à jour`)
  }
  return (
    <Sheet title="Import de l'effectif" onClose={onClose} wide>
      {removed > 0 && <Notice tone="orange" icon="people">{removed} doublon(s) supprimé(s) dans le fichier (même matricule, ou même nom et prénom).</Notice>}
      {missing > 0 && <div class="card flat" style={{ padding: '10px 12px', margin: '8px 0' }}>
        <div class="small" style={{ fontWeight: 700, marginBottom: '6px' }}>{guess ? `D'après le titre du fichier : liste des ${guess}. Vérifiez :` : '⚠ Ce fichier ne dit pas s’il s’agit de CDB ou d’OPL. Choisissez :'}</div>
        <Seg value={fallback || ('' as 'CDB')} options={[['CDB', 'Liste des CDB'], ['OPL', 'Liste des OPL']]} onChange={setFallback} />
      </div>}
      {changes > 0 && <Notice tone="orange" icon="people">{changes} pilote(s) déjà enregistré(s) changeront de liste (ex. CDB → {fallback || 'OPL'}) : c'est le moyen de corriger un import précédent.</Notice>}
      <p class="small muted">Colonnes reconnues par leur titre : Nom (ou « Nom et prénom »), Prénom, Matricule, Fonction / Grade (CDB, OPL, TRI…), Base, Type avion. Lu sur cet appareil uniquement. Un pilote déjà présent (même matricule, ou même nom et prénom) est mis à jour ; aucun autre rapprochement automatique.</p>
      {rows.length ? <div class="table-wrap" style={{ maxHeight: '52dvh', marginTop: '10px' }}><table class="table"><thead><tr><th>Nom</th><th>Prénom</th><th>Matricule</th><th>Fonction</th><th>Base</th><th></th></tr></thead>
        <tbody>{rows.map((r) => <tr><td>{r.lastName}</td><td>{r.firstName}</td><td>{r.employeeNumber}</td><td>{(() => { const p = match(r); const before = p ? normalizeRank(p.rank) : ''; return before && r.rank && before !== r.rank ? <b style={{ color: '#FFB347' }}>{before} → {r.rank}</b> : r.rank || <span style={{ color: '#FFB347' }}>à choisir</span> })()} {r.role}</td><td>{r.base}</td><td class="xs" style={{ color: match(r) ? '#22D3EE' : r.warnings.length ? 'var(--orange)' : undefined }}>{match(r) ? 'Mise à jour' : r.warnings.join(' ')}</td></tr>)}</tbody></table></div>
        : <Empty icon="upload" title="Aucun pilote reconnu dans ce fichier">Vérifiez qu'une colonne s'intitule « Nom ».</Empty>}
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: '14px' }}><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" disabled={!rows.length || (missing > 0 && !fallback)} onClick={go}>{missing > 0 && !fallback ? 'Choisissez CDB ou OPL' : `Importer ${rows.length} pilote(s)`}</Btn></div>
    </Sheet>
  )
}

/** Rapproche un texte d'un pilote : nom de famille, et prénom (ou initiale) s'il existe des homonymes. */
const lastNameCounts = () => memo('lastNameCounts', () => { const m = new Map<string, number>(); for (const x of list('people')) { const k = fold(x.lastName).trim(); m.set(k, (m.get(k) ?? 0) + 1) } return m })
export function personMatcher(p: Person) {
  return memo(`pm:${p.id}:${p.lastName}:${p.firstName}`, () => makeMatcher(p))
}
function makeMatcher(p: Person) {
  const last = fold(p.lastName).trim(), first = fold(p.firstName).trim()
  const homonyms = (lastNameCounts().get(last) ?? 0) > 1
  const re = new RegExp(`(?<![a-z])${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z])`)
  return (s: string | null | undefined) => {
    if (!s || !last) return false
    const f = fold(s)
    if (!re.test(f)) return false
    if (!homonyms || !first) return true
    return f.includes(first) || new RegExp(`(?<![a-z])${first[0]}\\.?(?![a-z])`).test(f)
  }
}

/** État de formation d'un pilote, calculé à partir des données enregistrées. */
export function pilotStatus(p: Person, t: ISODay) {
  return memo(`ps:${p.id}:${t}`, () => computePilotStatus(p, t))
}
function computePilotStatus(p: Person, t: ISODay) {
  const m = personMatcher(p)
  const lc = list('lineChecks').find((l) => (p.employeeNumber && l.employeeNumber === p.employeeNumber) || m(l.name)) ?? null
  const sims = list('simSessions').filter((s) => s.participants.some(m) || m(s.code)).sort((a, b) => a.date.localeCompare(b.date))
  const nextSim = sims.find((s) => s.date >= t && s.status !== 'CANCELLED') ?? null
  const lastSim = [...sims].reverse().find((s) => s.date < t && s.status !== 'CANCELLED') ?? null
  const swaps = list('simSwaps').filter((x) => ['REQUESTED', 'PENDING', 'CONFIRMED'].includes(x.status) && x.people.some(m))
  const tracks = list('tracks').filter((x) => m(x.person))
  const cases = list('cases').filter((c) => c.people.some(m) || m(c.title))
  const tasks = list('tasks').filter((x) => m(x.person) || m(x.title) || (x.caseId && cases.some((c) => c.id === x.caseId)))
  const openTasks = tasks.filter((x) => x.status !== 'DONE' && x.status !== 'CANCELLED')
  const overdue = openTasks.filter((x) => x.dueDate && x.dueDate < t).length
  const follow = list('followUps').filter((f) => m(f.subject) || (f.caseId && cases.some((c) => c.id === f.caseId)))
  return { m, lc, sims, nextSim, lastSim, swaps, tracks, cases, tasks, openTasks, overdue, follow }
}

export function PersonDetail({ id }: { id: string }) {
  useStore()
  const p = byId('people', id)
  const [fix, setFix] = useState('')
  if (!p) return <div class="page"><Empty title="Fiche introuvable" /></div>
  const t = today()
  const rule = getData().settings.lcRule
  const st = pilotStatus(p, t)
  const { m, lc, nextSim, lastSim, swaps, tracks, cases, openTasks, follow } = st
  const myPeqs = list('peqs').filter((x) => x.members.some(m))
  const qtData = list('simSessions').map((s) => ({ day: s.date, code: parseSimCode(s.code) })).filter((x): x is { day: string; code: NonNullable<ReturnType<typeof parseSimCode>> } => !!x.code)
  const notes = list('notes').filter((n) => m(n.person) || m(n.content))
  const memos = list('memos').filter((x) => m(x.rawTranscript + ' ' + x.correctedTranscript))
  const expiry = lc && rule.validatedByUser && lc.lastCheck ? lcExpiry(rule, lc.lastCheck) : null
  const deadlines = [
    ...openTasks.filter((x) => x.dueDate).map((x) => ({ d: x.dueDate!, l: x.title, r: x.caseId ? `/dossiers/${x.caseId}` : '/taches' })),
    ...cases.filter((c) => c.dueDate && !['DONE', 'CANCELLED', 'ARCHIVED'].includes(c.status)).map((c) => ({ d: c.dueDate!, l: `Échéance : ${c.title}`, r: `/dossiers/${c.id}` })),
    ...(lc?.plannedDate && lc.plannedDate >= t ? [{ d: lc.plannedDate, l: 'Line Check programmé', r: `/line-checks?q=${encodeURIComponent(lc.name)}` }] : []),
    ...(expiry ? [{ d: expiry, l: 'Fin de validité Line Check (calculée)', r: `/line-checks?q=${encodeURIComponent(lc!.name)}` }] : []),
    ...st.sims.filter((s) => s.date >= t && s.status !== 'CANCELLED').map((s) => ({ d: s.date, l: `Simulateur – ${s.code}`, r: `/simulateur?d=${s.date}` }))
  ].sort((a, b) => a.d.localeCompare(b.d))
  const rename = () => {
    const to = fix.trim()
    if (!to || !confirmAction(`Remplacer « ${p.lastName} » par « ${to} » dans les dossiers, tâches et suivis liés ? (Les transcriptions originales ne sont pas modifiées.)`)) return
    const re = new RegExp(p.lastName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
    mutate((d) => {
      for (const c of d.cases) if (cases.some((x) => x.id === c.id)) { c.people = c.people.map((x) => x.replace(re, to)); c.title = c.title.replace(re, to) }
      for (const tk of d.tasks) if (st.tasks.some((x) => x.id === tk.id)) { tk.title = tk.title.replace(re, to); if (tk.person) tk.person = tk.person.replace(re, to) }
      for (const tr of d.tracks) if (tracks.some((x) => x.id === tr.id)) tr.person = tr.person.replace(re, to)
      const me = d.people.find((x) => x.id === p.id); if (me) me.lastName = to
    }, { entityType: 'people', entityId: p.id, action: 'Correction', detail: `Nom corrigé : ${p.lastName} → ${to}` })
    setFix('')
  }
  const Box = ({ title, icon, children, onClick }: { title: string; icon: string; children: ComponentChildren; onClick?: () => void }) => (
    <Card title={title} icon={icon} onClick={onClick}>{children}</Card>
  )
  return (
    <div class="page" style={{ maxWidth: '1100px' }}>
      <div class="page-head">
        <div class="row" style={{ minWidth: 0 }}><Btn icon="back" kind="ghost" title="Retour" onClick={() => history.back()} />
          <span style={{ width: '52px', height: '52px', borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 800, color: '#fff', background: 'radial-gradient(circle at 30% 30%, #2B4A7A, #0D1A2E)', boxShadow: '0 0 0 2px #22D3EE', flex: 'none' }}>{(p.lastName[0] ?? '') + (p.firstName[0] ?? '')}</span>
          <div class="col" style={{ gap: 0, minWidth: 0 }}><h1 class="ellipsis">{p.lastName} {p.firstName}</h1><span class="small muted">{[p.rank, p.role, p.employeeNumber && `Matricule ${p.employeeNumber}`, p.base, p.aircraftType].filter(Boolean).join(' · ')}</span></div>
          <DemoBadge on={p.isDemo} /></div>
        <div class="row wrap">
          <button class={`chip ${p.instructor?.length ? 'on' : ''}`} style={{ '--c': '#22C55E' } as JSX.CSSProperties} title="Qualifications d'instructeur : modifier" onClick={() => openSheet({ type: 'person', id: p.id })}>{p.instructor?.length ? `★ ${p.instructor.join(', ')}` : 'Non instructeur'}</button>
          <button class={`chip ${p.cbta ? 'on' : ''}`} style={{ '--c': '#22D3EE' } as JSX.CSSProperties} aria-pressed={!!p.cbta} title="CBTA : oui / non" onClick={() => update('people', p.id, { cbta: !p.cbta }, `CBTA : ${!p.cbta ? 'oui' : 'non'} — ${p.lastName}`)}>{p.cbta ? '✓ CBTA' : 'CBTA : non'}</button>
          <Btn icon="edit" onClick={() => openSheet({ type: 'person', id: p.id })}>Modifier</Btn>
        </div>
      </div>
      <div class="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', marginBottom: '16px' }}>
        <Box title="Line Check" icon="seal" onClick={lc ? () => navigate(`/line-checks?q=${encodeURIComponent(lc.name)}`) : undefined}>
          {lc ? <div class="col" style={{ gap: '6px' }}>
            <Badge tone={LINE_CHECK_STATUS[lc.status].tone} icon={LINE_CHECK_STATUS[lc.status].icon}>{LINE_CHECK_STATUS[lc.status].label}</Badge>
            <span class="small">Dernier : <b>{lc.lastCheck ? frShort(lc.lastCheck) : '—'}</b></span>
            <span class="small">Programmé : <b>{lc.plannedDate ? frShort(lc.plannedDate) : '—'}</b></span>
            <span class="small">Fin de validité : <b style={{ color: expiry && expiry < t ? 'var(--red)' : expiry && daysBetween(t, expiry) <= 60 ? 'var(--orange)' : undefined }}>{expiry ? frShort(expiry) : rule.validatedByUser ? '—' : 'règle à valider'}</b></span>
            {lc.observation && <span class="xs muted">{lc.observation}</span>}
          </div> : <span class="small muted">Aucun Line Check enregistré pour ce pilote.</span>}
        </Box>
        <Box title="Simulateur" icon="gauge" onClick={() => navigate(nextSim ? `/simulateur?d=${nextSim.date}` : '/simulateur')}>
          <div class="col" style={{ gap: '6px' }}>
            <span class="small">Prochaine séance : <b>{nextSim ? `${frShort(nextSim.date)}${nextSim.start ? ' ' + nextSim.start : ''} · ${nextSim.code}` : '—'}</b></span>
            <span class="small">Dernière séance : <b>{lastSim ? `${frShort(lastSim.date)} · ${lastSim.code}` : '—'}</b></span>
            {swaps.length > 0 && <Badge tone="orange" icon="⇄">{swaps.length} permutation(s) en cours</Badge>}
          </div>
        </Box>
        {myPeqs.map((pq) => { const pr = qtProgress(qtData, pq.crew, t); return (
          <Box title={`Qualification de type – PEQ ${pq.crew}`} icon="plane" onClick={() => navigate('/simulateur?v=qt')}>
            <div style={{ borderLeft: `5px solid ${peqColor(pq.crew)}`, paddingLeft: '10px' }}>
              <Progress value={pr.completedCount} total={QT_STEPS.length} label="Séances passées au planning" />
              <span class="small" style={{ display: 'block', marginTop: '6px' }}>Prochaine étape : <b>{pr.next ? `${pr.next.title}${pr.planned[pr.next.id] ? ' · ' + frShort(pr.planned[pr.next.id]) : ' (non programmée)'}` : '—'}</b></span>
              <span class="xs muted">Équipage : {pq.members.join(' / ')}</span>
            </div>
          </Box>) })}
        <Box title="Formation en cours" icon="route">
          {tracks.length ? tracks.map((x) => { const done = x.steps.filter((s) => s.status === 'DONE').length; return (
            <button class="ph-row" style={{ gridTemplateColumns: '1fr auto 14px', marginBottom: '6px' }} onClick={() => navigate(`/suivi/${x.type.toLowerCase()}/${x.id}`)}>
              <span class="small ellipsis">{x.type === 'EVAL' ? "Vols d'évaluation" : x.type === 'PL' ? `Instruction PL${x.pl ? ' — ' + (PL_STAGES.find((s) => s.id === x.pl!.stage)?.label ?? '') : ''}` : 'Instruction en ligne'}</span><b>{done}/{x.total}</b><Icon name="chevron" size={14} /></button>) })
            : <span class="small muted">Aucun suivi d'instruction ou d'évaluation.</span>}
        </Box>
        <Box title="Échéances à venir" icon="calendar">
          {deadlines.length ? deadlines.slice(0, 6).map((x) => <div class="row" style={{ gap: '8px', padding: '3px 0', cursor: 'pointer' }} onClick={() => navigate(x.r)}><b class="small" style={{ width: '82px', flex: 'none', color: x.d < t ? 'var(--red)' : undefined }}>{frShort(x.d)}</b><span class="small ellipsis">{x.l}</span></div>)
            : <span class="small muted">Aucune échéance enregistrée.</span>}
          {st.overdue > 0 && <div style={{ marginTop: '6px' }}><Badge tone="red" icon="⏰">{st.overdue} tâche(s) en retard</Badge></div>}
        </Box>
      </div>
      <div class="col gap4">
        {cases.length > 0 && <Card title={`Dossiers (${cases.length})`} icon="folder"><div class="list">{cases.map((c) => <Row icon="folder" color={category(c.category)?.color} title={c.title} subtitle={<CaseStatusBadge s={c.status} />} onClick={() => navigate(`/dossiers/${c.id}`)} />)}</div></Card>}
        {openTasks.length > 0 && <Card title={`Tâches ouvertes (${openTasks.length})`} icon="checkbox"><div class="list">{openTasks.map((x) => <Row icon="checkbox" title={x.title} subtitle={<><PriorityBadge p={x.priority} />{x.dueDate && <span>{frShort(x.dueDate)}</span>}</>} onClick={() => openSheet({ type: 'task', id: x.id })} />)}</div></Card>}
        {follow.length > 0 && <Card title={`Relances (${follow.length})`} icon="reply"><div class="list">{follow.map((f) => <Row icon="reply" title={f.subject} subtitle={f.status === 'WAITING' ? 'En attente de réponse' : f.status} onClick={() => navigate('/relances')} />)}</div></Card>}
        {(notes.length > 0 || memos.length > 0) && <Card title="Notes et mémos" icon="note"><div class="list">{notes.map((n) => <Row icon="note" title={n.title || 'Note'} onClick={() => navigate(`/notes/${n.id}`)} />)}{memos.map((x) => <Row icon="mic" title={x.title} onClick={() => navigate(`/memos/${x.id}`)} />)}</div></Card>}
        <Card title="Informations" icon="info">
          {p.contact && <p class="small">{p.contact}</p>}
          {p.notes && <p class="small muted" style={{ whiteSpace: 'pre-wrap' }}>{p.notes}</p>}
          <div class="row wrap">{p.tags.map((x) => <Badge tone="violet">{x}</Badge>)}</div>
          <form class="row" style={{ marginTop: '10px' }} onSubmit={(e) => { e.preventDefault(); rename() }}><div class="grow"><TextInput value={fix} onInput={setFix} placeholder="Nom mal reconnu ? Saisir la bonne orthographe…" /></div><Btn type="submit" disabled={!fix.trim()}>Corriger</Btn></form>
        </Card>
        <p class="xs muted">État calculé à partir des informations enregistrées dans l'application (Line Checks, planning simulateur, suivis, dossiers). Il ne constitue pas une attestation de qualification ou d'aptitude.</p>
      </div>
    </div>
  )
}

// --- Projets ---------------------------------------------------------------------------------------------------------

const PROJECT_STATUS: Record<ProjectStatus, string> = { IDEA: 'Idée', TODO: 'À lancer', IN_PROGRESS: 'En cours', WAITING: 'En attente de validation', DONE: 'Terminé' }

export function Projects() {
  useStore()
  const [view, setView] = useState<'kanban' | 'timeline'>('kanban')
  const [edit, setEdit] = useState<Project | 'new' | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const ps = list('projects')
  const pct = (p: Project) => (p.milestones.length ? Math.round((p.milestones.filter((m) => m.done).length / p.milestones.length) * 100) : p.status === 'DONE' ? 100 : 0)
  return (
    <div class="page">
      <div class="page-head"><h1>Projets</h1><div class="row"><Seg value={view} options={[['kanban', 'Kanban'], ['timeline', 'Chronologie']]} onChange={setView} /><Btn kind="primary" icon="plus" onClick={() => setEdit('new')}>Projet</Btn></div></div>
      {view === 'kanban' ? (
        <div class="kanban">{(Object.keys(PROJECT_STATUS) as ProjectStatus[]).map((s) => (
          <div class={`kcol ${over === s ? 'drop' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(s) }} onDragLeave={() => setOver(null)} onDrop={(e) => { setOver(null); const id = e.dataTransfer?.getData('text/plain'); if (id) update('projects', id, { status: s }, `Projet → ${PROJECT_STATUS[s]}`) }}>
            <strong>{PROJECT_STATUS[s]} <span class="muted small">{ps.filter((p) => p.status === s).length}</span></strong>
            {ps.filter((p) => p.status === s).map((p) => (
              <div class="kcard" draggable onDragStart={(e) => e.dataTransfer?.setData('text/plain', p.id)} onClick={() => setEdit(p)}>
                <div style={{ fontWeight: 600 }}>{p.title} <DemoBadge on={p.isDemo} /></div>
                <div class="xs muted">{p.dueDate ? `Échéance ${frShort(p.dueDate)}` : 'Sans échéance'}</div>
                <div class="progress" style={{ marginTop: '6px' }}><div style={{ width: `${pct(p)}%` }} /></div>
                <span class="xs muted">{pct(p)} %</span>
              </div>
            ))}
          </div>
        ))}</div>
      ) : (
        <Card>{ps.length ? <div class="col gap3">{ps.slice().sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')).map((p) => (
          <div onClick={() => setEdit(p)} style={{ cursor: 'pointer' }}>
            <div class="row between"><strong>{p.title}</strong><span class="small muted">{p.startDate ? frShort(p.startDate) : '?'} → {p.dueDate ? frShort(p.dueDate) : '?'}</span></div>
            <div class="row" style={{ gap: '4px', marginTop: '6px', flexWrap: 'wrap' }}>{p.milestones.map((m) => <Badge tone={m.done ? 'green' : 'grey'} icon={m.done ? '✓' : '○'}>{m.title}{m.date ? ` · ${frShort(m.date)}` : ''}</Badge>)}</div>
          </div>
        ))}</div> : <Empty icon="hammer" title="Aucun projet" />}</Card>
      )}
      {edit && <ProjectSheet p={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function ProjectSheet({ p, onClose }: { p: Project | null; onClose: () => void }) {
  const [x, setX] = useState<Project>(() => p ? { ...p } : { id: '', createdAt: '', updatedAt: '', title: '', objective: '', description: '', startDate: today(), dueDate: null, priority: 'NORMAL', status: 'TODO', milestones: [], people: '', validations: '', history: [] })
  const [ms, setMs] = useState('')
  const set = (y: Partial<Project>) => setX({ ...x, ...y })
  const save = () => {
    if (p) update('projects', p.id, { ...x, history: [...x.history, { at: new Date().toISOString(), text: 'Projet modifié' }] }, `Projet modifié : ${x.title}`)
    else { const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = x; create('projects', { ...rest, history: [{ at: new Date().toISOString(), text: 'Projet créé' }] }) }
    onClose()
  }
  return (
    <Sheet title={p ? x.title : 'Nouveau projet'} onClose={onClose} wide>
      <div class="form">
        <Field label="Titre" full><TextInput value={x.title} onInput={(v) => set({ title: v })} autoFocus /></Field>
        <Field label="Objectif" full><TextInput value={x.objective} onInput={(v) => set({ objective: v })} /></Field>
        <Field label="Début"><TextInput type="date" value={x.startDate} onInput={(v) => set({ startDate: v || null })} /></Field>
        <Field label="Échéance"><TextInput type="date" value={x.dueDate} onInput={(v) => set({ dueDate: v || null })} /></Field>
        <Field label="Priorité"><Select value={x.priority} options={Object.entries(PRIORITY).map(([k, v]) => [k, v.label]) as [Priority, string][]} onChange={(v) => set({ priority: v ?? 'NORMAL' })} /></Field>
        <Field label="Statut"><Select value={x.status} options={Object.entries(PROJECT_STATUS) as [ProjectStatus, string][]} onChange={(v) => set({ status: v ?? 'TODO' })} /></Field>
        <Field label="Personnes concernées"><TextInput value={x.people} onInput={(v) => set({ people: v })} /></Field>
        <Field label="Validations attendues"><TextInput value={x.validations} onInput={(v) => set({ validations: v })} /></Field>
        <Field label="Description" full><TextArea value={x.description} onInput={(v) => set({ description: v })} rows={3} /></Field>
        <div class="full col">
          <span class="small" style={{ fontWeight: 600 }}>Étapes</span>
          {x.milestones.map((m, k) => (
            <div class="row">
              <Check checked={m.done} onChange={(v) => set({ milestones: x.milestones.map((y, j) => (j === k ? { ...y, done: v } : y)) })} label={m.title} />
              <input class="input" type="date" style={{ width: '160px' }} value={m.date ?? ''} onChange={(e) => set({ milestones: x.milestones.map((y, j) => (j === k ? { ...y, date: (e.target as HTMLInputElement).value || null } : y)) })} aria-label="Date de l'étape" />
              <Btn sm kind="ghost" icon="x" title="Retirer" onClick={() => set({ milestones: x.milestones.filter((_, j) => j !== k) })} />
            </div>
          ))}
          <form class="row" onSubmit={(e) => { e.preventDefault(); if (ms.trim()) { set({ milestones: [...x.milestones, { id: uid(), title: ms.trim(), date: null, done: false }] }); setMs('') } }}><div class="grow"><TextInput value={ms} onInput={setMs} placeholder="Ajouter une étape" /></div><Btn icon="plus" type="submit" title="Ajouter" /></form>
        </div>
      </div>
      {p && p.history.length > 0 && <details style={{ marginTop: '8px' }}><summary class="small">Historique</summary>{p.history.slice().reverse().map((h) => <div class="small">{fmtDateTime(h.at)} — {h.text}</div>)}</details>}
      <div class="row between" style={{ marginTop: '16px' }}>
        <div class="row">{p && <Btn kind="danger" icon="trash" onClick={() => { if (confirmAction('Supprimer ce projet ?')) { remove('projects', p.id); onClose() } }}>Supprimer</Btn>}{p && <Btn icon="plus" onClick={() => { onClose(); openSheet({ type: 'task', preset: { title: '', listName: `Projet : ${p.title}` } }) }}>Tâche</Btn>}</div>
        <div class="row"><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" onClick={save} disabled={!x.title.trim()}>Enregistrer</Btn></div>
      </div>
    </Sheet>
  )
}

export { useEffect }
