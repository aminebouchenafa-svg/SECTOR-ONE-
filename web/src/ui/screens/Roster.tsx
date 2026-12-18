import { useEffect, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Badge, Btn, Check, Empty, Notice, Seg, Sheet, TextArea, today, toast } from '../kit'
import { Icon } from '../icons'
import { navigate, type Route } from '../router'
import { getData, list, mutate, update, useStore } from '../../store/store'
import { addDays, addMonths, frShort, MONTHS_DISPLAY, type ISODay } from '../../core/dates'
import { DEFAULT_ROSTER_CODES, DUTY_KIND, detectRosterPdf, gcalCoverage, parseEcrewReport, planRosterImport, readGcalEvent, type EcrewReport, type RosterChange, type RosterCode, type RosterDuty, type RosterSource } from '../../core/roster'
import { readPdfItems } from '../../core/pdftable'
import * as gcal from '../../services/gcal'
import { personFinder } from './Business'
import { uid } from '../../core/text'
import type { RosterItem } from '../../store/types'

// Mon programme (AIMS / eCrew). AIMS reste la référence : cet écran est une aide personnelle.

export const rosterCodes = (): RosterCode[] => getData().settings.rosterCodes ?? DEFAULT_ROSTER_CODES
const TZ = 'Africa/Algiers'
const NOT_WORK = new Set(['REST', 'REST_POST', 'NO_ACTIVITY'])

/** Instant UTC d'une heure « HH:MM » le jour donné (+ décalage de jours). */
export function utcInstant(day: ISODay, hm: string, plus = 0): Date {
  const [h, m] = hm.split(':').map(Number)
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + plus); d.setUTCHours(h, m)
  return d
}
export const algerTime = (d: Date) => d.toLocaleTimeString('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const algerDay = (d: Date) => d.toLocaleDateString('fr-CA', { timeZone: TZ })

/** « 04:30Z · 05:30 Alger » (avec « +1 j » si le jour change). */
export function dualTime(day: ISODay, hm: string | null, plus = 0): string {
  if (!hm) return '—'
  const d = utcInstant(day, hm, plus)
  const shift = algerDay(d) !== day ? ` (${frShort(algerDay(d)).slice(0, 5)})` : ''
  return `${hm}Z · ${algerTime(d)} Alger${shift}`
}

/** Prochaine activité de travail (vol, simulateur, bureau, stage…) qui n'est pas terminée. */
export function nextRosterDuty(now = new Date()): RosterItem | null {
  const items = list('roster').filter((r) => !NOT_WORK.has(r.kind))
  const end = (r: RosterItem) => (r.end ? utcInstant(r.day, r.end, r.endDay) : utcInstant(r.day, '23:59'))
  return items.filter((r) => end(r) > now).sort((a, b) => (a.day + (a.report ?? a.start ?? '')).localeCompare(b.day + (b.report ?? b.start ?? '')))[0] ?? null
}

function KindChip({ d, small }: { d: RosterDuty; small?: boolean }) {
  const k = DUTY_KIND[d.kind]
  return <span class="roster-chip" style={{ '--k': k.color, fontSize: small ? '.72rem' : undefined } as JSX.CSSProperties}><i />{d.kind === 'FLIGHT' ? d.label : d.code}{d.kind === 'UNKNOWN' ? ' · À classer' : ''}{d.check ? ' · (E)' : ''}</span>
}

export function Roster({ route }: { route: Route }) {
  const d = useStore()
  const t = today()
  const [view, setView] = useState<'month' | 'day'>(route.query.get('d') ? 'day' : 'month')
  const [month, setMonth] = useState((route.query.get('d') ?? t).slice(0, 7) + '-01')
  const [day, setDay] = useState<ISODay>(route.query.get('d') ?? t)
  const [plan, setPlan] = useState<{ source: RosterSource; changes: RosterChange[]; report?: EcrewReport; notes?: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const upd = d.settings.rosterUpdated ?? {}
  const g = d.settings.gcal

  const importPdf = () => {
    const i = document.createElement('input')
    i.type = 'file'
    i.onchange = async () => {
      const f = i.files?.[0]
      if (!f) return
      setBusy(true)
      try {
        const { items, text } = await readPdfItems(f)
        const kind = detectRosterPdf(text)
        if (kind === 'MYCREW') { alert('PDF MyCrew refusé : il affiche le bureau en « OFF ».\n\nUtilisez le PDF officiel eCrew « Personal Crew Schedule Report » (app ou site eCrew).'); return }
        if (kind !== 'ECREW') { alert("Ce PDF n'est pas un « Personal Crew Schedule Report » eCrew : il n'est pas importé."); return }
        const report = parseEcrewReport(items, rosterCodes())
        if (!report.period || !report.days.length) { alert('Grille du programme illisible dans ce PDF : rien n’est importé.'); return }
        setPlan({ source: 'PDF', changes: planRosterImport(list('roster'), report.duties, 'PDF', report.period, t), report, notes: report.warnings })
      } catch (e) { alert(`Lecture du PDF impossible : ${(e as Error).message}`) } finally { setBusy(false) }
    }
    i.click()
  }

  const syncGcal = async (interactive: boolean) => {
    if (!g?.enabled || !g.calendarId) { navigate('/parametres?s=roster'); return }
    setBusy(true)
    try {
      if (!gcal.hasToken()) { if (!interactive) return; await gcal.connect(g.clientId) }
      const evs = await gcal.fetchEvents(g.calendarId)
      const reads = evs.map((e) => readGcalEvent(e, rosterCodes()))
      const duties = reads.map((r) => r.duty).filter((x): x is RosterDuty => !!x)
      const suspicious = reads.filter((r) => r.suspicious).map((r) => evs.find((e) => e.id === r.id)!).map((e) => `${(e.start.date ?? e.start.dateTime ?? '').slice(0, 10)} « ${e.summary ?? ''} » : ressemble à une activité du programme mais n'a pas la signature eCrew — ignoré, à vérifier.`)
      const cov = gcalCoverage(duties, t)
      if (!cov) { toast('Aucune activité eCrew dans cet agenda.'); mutate((x) => { x.settings.rosterUpdated = { ...(x.settings.rosterUpdated ?? {}), GCAL: new Date().toISOString() } }); return }
      const changes = planRosterImport(list('roster'), duties, 'GCAL', cov, t)
      if (changes.every((c) => c.kind === 'SAME') && !suspicious.length) {
        mutate((x) => { x.settings.rosterUpdated = { ...(x.settings.rosterUpdated ?? {}), GCAL: new Date().toISOString() } })
        if (interactive) toast('Programme à jour (Google Agenda)')
        return
      }
      setPlan({ source: 'GCAL', changes, notes: suspicious })
    } catch (e) {
      const m = (e as Error).message
      if (m !== 'RECONNECT' || interactive) alert(m === 'RECONNECT' ? 'Connexion Google expirée : touchez « Actualiser » pour vous reconnecter.' : m)
    } finally { setBusy(false) }
  }
  // Actualisation à l'ouverture si une connexion Google est encore active (sinon un toucher sur « Actualiser »).
  useEffect(() => { if (g?.enabled && gcal.hasToken()) void syncGcal(false) }, [])

  const items = list('roster')
  return (
    <div class="page">
      <div class="page-head">
        <h1>Mon programme</h1>
        <div class="row wrap">
          <Seg value={view} options={[['month', 'Mois'], ['day', 'Jour']]} onChange={setView} />
          {g?.enabled && <Btn icon="refresh" disabled={busy} onClick={() => syncGcal(true)}>{gcal.hasToken() ? 'Actualiser' : 'Actualiser (Google)'}</Btn>}
          <Btn icon="upload" disabled={busy} onClick={importPdf}>PDF eCrew</Btn>
        </div>
      </div>
      <p class="small muted" style={{ margin: '-4px 0 10px' }}>
        Mis à jour : {upd.PDF ? `PDF eCrew le ${new Date(upd.PDF).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'PDF jamais importé'} · {g?.enabled ? (upd.GCAL ? `Google Agenda le ${new Date(upd.GCAL).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Google Agenda jamais lu') : <a href="#/parametres?s=roster">Google Agenda non connecté</a>}.
        {' '}<strong>AIMS reste la référence.</strong> Heures en UTC (Z) et heure d'Alger.
      </p>
      {busy && <Notice icon="refresh">Lecture en cours…</Notice>}
      {!items.length && !busy ? <div class="card"><Empty icon="calendar" title="Aucun programme enregistré">Importez le PDF eCrew « Personal Crew Schedule Report » du mois{g?.enabled ? ' ou actualisez depuis Google Agenda' : ''}.</Empty></div>
        : view === 'month' ? <MonthView month={month} setMonth={setMonth} onDay={(x) => { setDay(x); setView('day') }} /> : <DayView day={day} setDay={setDay} />}
      {plan && <ImportPreview plan={plan} onClose={() => setPlan(null)} />}
    </div>
  )
}

function MonthView({ month, setMonth, onDay }: { month: ISODay; setMonth: (m: ISODay) => void; onDay: (d: ISODay) => void }) {
  const t = today()
  const items = list('roster')
  const first = new Date(`${month}T12:00:00Z`)
  const lead = (first.getUTCDay() + 6) % 7
  const n = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const cells: (ISODay | null)[] = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, k) => addDays(month, k))]
  // Jours couverts par un service commencé la veille.
  const cont = (d: ISODay) => items.find((r) => r.endDay > 0 && r.day < d && addDays(r.day, r.endDay) >= d)
  return (
    <>
      <div class="row between" style={{ marginBottom: '10px' }}>
        <Btn icon="back" kind="ghost" title="Mois précédent" onClick={() => setMonth(addMonths(month, -1))} />
        <strong style={{ textTransform: 'capitalize', fontSize: '1.1rem' }}>{MONTHS_DISPLAY[+month.slice(5, 7) - 1]} {month.slice(0, 4)}</strong>
        <Btn icon="chevron" kind="ghost" title="Mois suivant" onClick={() => setMonth(addMonths(month, 1))} />
      </div>
      <div class="roster-month">
        {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((x) => <div class="h">{x}</div>)}
        {cells.map((c) => {
          if (!c) return <div class="c empty" />
          const ds = items.filter((r) => r.day === c).sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''))
          const cc = !ds.length ? cont(c) : null
          return (
            <button class={`c ${c === t ? 'today' : ''}`} onClick={() => onDay(c)} aria-label={`${frShort(c)} : ${ds.map((x) => x.kind === 'FLIGHT' ? x.label : x.code).join(', ') || 'aucune activité'}`}>
              <span class="n">{+c.slice(8)}</span>
              {ds.map((x) => <span class="roster-chip" style={{ '--k': DUTY_KIND[x.kind].color } as JSX.CSSProperties}><i />{x.kind === 'FLIGHT' ? x.label : x.code}{!NOT_WORK.has(x.kind) && (x.report ?? x.start) ? <small> {algerTime(utcInstant(x.day, (x.report ?? x.start)!))}</small> : null}</span>)}
              {cc && <span class="xs muted" title={`Suite ${cc.label}`}>↳ fin {cc.end}Z</span>}
            </button>
          )
        })}
      </div>
      <div class="sim-legend" style={{ marginTop: '10px' }}>{(Object.keys(DUTY_KIND) as (keyof typeof DUTY_KIND)[]).map((k) => <span style={{ '--k': DUTY_KIND[k].color } as JSX.CSSProperties}><i />{DUTY_KIND[k].label}</span>)}</div>
      <p class="xs muted">Heure affichée dans le mois : présentation, heure d'Alger.</p>
    </>
  )
}

function DayView({ day, setDay }: { day: ISODay; setDay: (d: ISODay) => void }) {
  useStore()
  const ds = list('roster').filter((r) => r.day === day).sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''))
  const prev = list('roster').find((r) => r.endDay > 0 && r.day < day && addDays(r.day, r.endDay) >= day)
  return (
    <>
      <div class="row between" style={{ marginBottom: '10px' }}>
        <Btn icon="back" kind="ghost" title="Jour précédent" onClick={() => setDay(addDays(day, -1))} />
        <strong style={{ fontSize: '1.1rem' }}>{new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</strong>
        <Btn icon="chevron" kind="ghost" title="Jour suivant" onClick={() => setDay(addDays(day, 1))} />
      </div>
      {prev && <Notice icon="info">Suite du service du {frShort(prev.day)} ({prev.label}) : fin {dualTime(prev.day, prev.end, prev.endDay)}.</Notice>}
      {!ds.length && !prev && <div class="card"><Empty icon="calendar" title="Aucune activité au programme ce jour" /></div>}
      <div class="col gap3">{ds.map((x) => <DutyCard x={x} />)}</div>
    </>
  )
}

export function DutyCard({ x, compact }: { x: RosterItem; compact?: boolean }) {
  const k = DUTY_KIND[x.kind]
  const [notes, setNotes] = useState(x.notes)
  const find = personFinder()
  const training = list('rosterReports').flatMap((r) => r.training).filter((tr) => tr.day === x.day && (x.start == null || tr.start === x.start || x.kind === 'FLIGHT'))
  return (
    <section class="card" style={{ borderLeft: `6px solid ${k.color}` }}>
      <div class="row between wrap">
        <div class="row" style={{ gap: '10px', minWidth: 0 }}><Icon name={k.icon} size={22} /><b style={{ fontSize: '1.1rem' }}>{x.kind === 'FLIGHT' ? `Vol ${x.label}` : `${x.code} — ${x.label}`}</b></div>
        <div class="row wrap" style={{ gap: '6px' }}>
          <Badge tone={x.kind === 'UNKNOWN' ? 'orange' : 'blue'}>{k.label}</Badge>
          {x.check && <Badge tone="violet">Contrôle en ligne (instructeur)</Badge>}
          {x.sources.map((s) => <Badge tone="grey">{s === 'PDF' ? 'PDF eCrew' : 'Google Agenda'}</Badge>)}
        </div>
      </div>
      {x.kind === 'UNKNOWN' && <Notice tone="orange" icon="alert">Code non reconnu : « {x.raw} ». Ajoutez-le à la table des codes (Paramètres → Mon programme) ; rien n'est deviné.</Notice>}
      {!x.allDay && (
        <div class="roster-times">
          <div><span>Présentation</span><b>{dualTime(x.day, x.report)}</b></div>
          <div><span>Début</span><b>{dualTime(x.day, x.start)}</b></div>
          <div><span>Fin</span><b>{dualTime(x.day, x.end, x.endDay)}</b></div>
          {(x.flightTime || x.dutyTime) && <div><span>Temps vol / service</span><b>{x.flightTime ?? '—'} / {x.dutyTime ?? '—'}</b></div>}
        </div>
      )}
      {x.legs.length > 0 && (
        <div class="table-wrap" style={{ marginTop: '10px' }}><table class="table">
          <thead><tr><th>Vol</th><th>Trajet</th><th>Départ (Z / Alger)</th><th>Arrivée (Z / Alger)</th><th>Avion</th><th></th></tr></thead>
          <tbody>{x.legs.map((l) => (
            <tr>
              <td><b>{l.flight}</b></td>
              <td>{l.from} → {l.to}{l.deadhead && <div class="xs" style={{ color: '#FFB347' }}>Mise en place (passager)</div>}</td>
              <td>{l.dep ? `${l.dep}Z${l.depActual ? ' (réel)' : ''} · ${algerTime(utcInstant(x.day, l.dep, l.depDay))}` : '—'}</td>
              <td>{l.arr ? `${l.arr}Z${l.arrActual ? ' (réel)' : ''} · ${algerTime(utcInstant(x.day, l.arr, l.arrDay))}` : '—'}{l.arrDay > 0 ? ' (+1 j)' : ''}</td>
              <td>{l.aircraft ?? '—'}</td>
              <td>{l.check && <Badge tone="violet">(E) contrôle</Badge>}{l.delay && <span class="xs muted"> retard {l.delay}</span>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {training.length > 0 && !compact && (
        <div style={{ marginTop: '10px' }}><div class="small" style={{ fontWeight: 700, marginBottom: '4px' }}>Instruction / contrôle (Training Details)</div>
          {training.map((tr) => <div class="small">{tr.start}–{tr.end}Z · {tr.duty} — {tr.crew.filter((c) => c.role !== 'Instructor').map((c) => { const p = tr.links?.[c.id] ? list('people').find((y) => y.id === tr.links![c.id]) : find(c.name, c.id); return p ? <a href={`#/personnel/${p.id}`}>{c.name}</a> : <span>{c.name}</span> }) .reduce<JSX.Element[]>((a, e, i) => (i ? [...a, <span>, </span>, e] : [e]), []) }{tr.crew.every((c) => c.role === 'Instructor') ? 'stagiaire non indiqué' : ''}</div>)}
        </div>
      )}
      {!compact && (
        <div style={{ marginTop: '10px' }}>
          <TextArea value={notes} onInput={setNotes} rows={2} placeholder="Mes notes (conservées à chaque import)…" />
          {notes !== x.notes && <div style={{ marginTop: '6px' }}><Btn icon="check" onClick={() => update('roster', x.id, { notes }, `Note : ${x.code} du ${x.day}`)}>Enregistrer la note</Btn></div>}
        </div>
      )}
    </section>
  )
}

const KIND_LABEL: Record<RosterChange['kind'], [string, 'green' | 'orange' | 'red' | 'grey']> = { ADD: ['Ajout', 'green'], CHANGE: ['Changement', 'orange'], REMOVE: ['Suppression', 'red'], SAME: ['Inchangé', 'grey'] }
const short = (d: RosterDuty | null) => !d ? '—' : `${d.kind === 'FLIGHT' ? d.label : d.code}${d.start ? ` ${d.start}–${d.end}Z${d.endDay ? ' (+1)' : ''}` : ''}${d.legs.length ? ` · ${d.legs.map((l) => l.flight).join('/')}` : ''}`

function ImportPreview({ plan, onClose }: { plan: { source: RosterSource; changes: RosterChange[]; report?: EcrewReport; notes?: string[] }; onClose: () => void }) {
  const active = plan.changes.filter((c) => c.kind !== 'SAME')
  // Par défaut : ajouts et changements cochés ; suppressions cochées sauf si l'activité porte des notes.
  const [sel, setSel] = useState<Set<number>>(() => new Set(plan.changes.map((c, i) => (c.kind === 'SAME' || (c.kind === 'REMOVE' && (c.existing?.notes || c.existing?.docs?.length || (c.existing as unknown as RosterItem | null)?.docIds?.length)) ? -1 : i)).filter((i) => i >= 0)))
  const find = personFinder()
  const trainees = (plan.report?.training ?? []).flatMap((tr, k) => tr.crew.filter((c) => c.role !== 'Instructor').map((c) => ({ k, c, p: find(c.name, c.id) })))
  const [links, setLinks] = useState<Set<string>>(() => new Set(trainees.filter((x) => x.p && x.p.employeeNumber === x.c.id).map((x) => `${x.k}:${x.c.id}`)))
  const toggle = (i: number) => { const s = new Set(sel); if (s.has(i)) s.delete(i); else s.add(i); setSel(s) }
  const go = () => {
    const now = new Date().toISOString()
    mutate((d) => {
      plan.changes.forEach((c, i) => {
        const ex = c.existing ? d.roster.find((r) => r.id === c.existing!.id) : undefined
        if (c.kind === 'SAME' && ex && c.incoming) { if (!ex.sources.includes(plan.source)) { ex.sources = [...ex.sources, plan.source]; ex.updatedAt = now } if (plan.source === 'PDF') Object.assign(ex, pdfDetails(c.incoming)) ; return }
        if (!sel.has(i)) return
        if (c.kind === 'ADD' && c.incoming) d.roster.push({ ...c.incoming, id: uid(), createdAt: now, updatedAt: now, sources: [plan.source], notes: '', docIds: [] })
        if (c.kind === 'CHANGE' && ex && c.incoming) Object.assign(ex, c.incoming, { id: ex.id, notes: ex.notes, docIds: ex.docIds, sources: [...new Set([...ex.sources, plan.source])], updatedAt: now })
        if (c.kind === 'REMOVE' && ex) { ex.deleted = true; ex.updatedAt = now }
      })
      d.settings.rosterUpdated = { ...(d.settings.rosterUpdated ?? {}), [plan.source]: now }
      if (plan.report?.period) {
        const r = plan.report
        const old = d.rosterReports.find((x) => !x.deleted && x.period.from === r.period!.from && x.period.to === r.period!.to)
        const training = r.training.map((tr, k) => ({ ...tr, links: Object.fromEntries(tr.crew.filter((c) => links.has(`${k}:${c.id}`)).map((c) => [c.id, trainees.find((x) => x.k === k && x.c.id === c.id)!.p!.id])) }))
        const rec = { period: r.period!, importedAt: now, expiries: r.expiries, totals: r.totals, training }
        if (old) Object.assign(old, rec, { updatedAt: now }); else d.rosterReports.push({ id: uid(), createdAt: now, updatedAt: now, ...rec })
      }
    }, { entityType: 'roster', action: 'Import', detail: `${plan.source === 'PDF' ? 'PDF eCrew' : 'Google Agenda'} : ${sel.size} modification(s) validée(s)` })
    onClose(); toast('Programme mis à jour')
  }
  const unknown = plan.changes.filter((c) => c.incoming?.kind === 'UNKNOWN').length
  return (
    <Sheet title={plan.source === 'PDF' ? `Import du PDF eCrew${plan.report?.period ? ` — du ${frShort(plan.report.period.from)} au ${frShort(plan.report.period.to)}` : ''}` : 'Actualisation depuis Google Agenda'} onClose={onClose} wide>
      <p class="small muted">Vérifiez avant d'appliquer. Rien n'est modifié sans votre validation ; vos notes sont conservées.{plan.source === 'GCAL' ? ' L’agenda n’exporte jamais les jours passés : ils ne sont jamais supprimés.' : ''}</p>
      <div class="row wrap" style={{ margin: '8px 0' }}>{(['ADD', 'CHANGE', 'REMOVE', 'SAME'] as const).map((k) => <Badge tone={KIND_LABEL[k][1]}>{KIND_LABEL[k][0]} : {plan.changes.filter((c) => c.kind === k).length}</Badge>)}{unknown > 0 && <Badge tone="orange">À classer : {unknown}</Badge>}</div>
      {(plan.notes ?? []).map((n) => <Notice tone="orange" icon="alert">{n}</Notice>)}
      {active.length && innerWidth < 700 ? <div class="col" style={{ maxHeight: '46dvh', overflowY: 'auto', gap: '6px' }}>{plan.changes.map((c, i) => c.kind === 'SAME' ? null : (
        <label class="card flat row" style={{ padding: '8px 10px', gap: '10px', alignItems: 'flex-start' }}>
          <input type="checkbox" checked={sel.has(i)} onChange={() => toggle(i)} style={{ marginTop: '4px' }} />
          <span style={{ minWidth: 0 }}><b class="small">{frShort((c.incoming ?? c.existing)!.day)}</b> <Badge tone={KIND_LABEL[c.kind][1]}>{KIND_LABEL[c.kind][0]}</Badge>{c.incoming?.kind === 'UNKNOWN' && <> <Badge tone="orange">À classer</Badge></>}
            {c.existing && <div class="xs muted">Enregistré : {short(c.existing)}</div>}{c.incoming && <div class="small">{c.kind === 'CHANGE' ? 'Nouveau : ' : ''}{short(c.incoming)}</div>}{c.diff.length > 0 && <div class="xs muted">{c.diff.join(', ')}</div>}</span>
        </label>))}</div>
      : active.length ? <div class="table-wrap" style={{ maxHeight: '46dvh' }}><table class="table">
        <thead><tr><th></th><th>Jour</th><th>Modification</th><th>Enregistré</th><th>Nouveau ({plan.source === 'PDF' ? 'PDF' : 'agenda'})</th></tr></thead>
        <tbody>{plan.changes.map((c, i) => c.kind === 'SAME' ? null : (
          <tr><td><input type="checkbox" checked={sel.has(i)} onChange={() => toggle(i)} aria-label="Appliquer" /></td>
            <td style={{ whiteSpace: 'nowrap' }}>{frShort((c.incoming ?? c.existing)!.day)}</td>
            <td><Badge tone={KIND_LABEL[c.kind][1]}>{KIND_LABEL[c.kind][0]}</Badge>{c.diff.length > 0 && <div class="xs muted">{c.diff.join(', ')}</div>}{c.incoming?.kind === 'UNKNOWN' && <div class="xs" style={{ color: '#FFB347' }}>À classer</div>}{c.kind === 'REMOVE' && (c.existing as RosterItem | null)?.notes && <div class="xs" style={{ color: '#FFB347' }}>porte vos notes</div>}</td>
            <td class="small">{short(c.existing)}</td><td class="small">{short(c.incoming)}</td></tr>
        ))}</tbody>
      </table></div> : <Empty icon="check" title="Aucune différence : programme déjà à jour" />}
      {plan.report && (
        <details style={{ marginTop: '10px' }} open={trainees.length > 0}>
          <summary class="small" style={{ fontWeight: 700 }}>Aussi lus dans le PDF : {plan.report.expiries.length} échéance(s), {Object.keys(plan.report.totals).length} total(aux), {plan.report.training.length} ligne(s) d'instruction (« Other Crew » n'est pas importé)</summary>
          {trainees.length > 0 && <div style={{ marginTop: '6px' }}><div class="small muted">Relier les stagiaires et contrôles aux fiches pilotes (cochez pour valider) :</div>
            {trainees.map((x) => { const key = `${x.k}:${x.c.id}`, tr = plan.report!.training[x.k]; return (
              <div class="row" style={{ gap: '8px', padding: '3px 0' }}>{x.p ? <Check checked={links.has(key)} onChange={(v) => { const s = new Set(links); if (v) s.add(key); else s.delete(key); setLinks(s) }} label="" /> : <span style={{ width: '22px' }} />}
                <span class="small">{frShort(tr.day)} {tr.start}–{tr.end}Z · {tr.duty.slice(0, 40)} — <b>{x.c.name}</b> {x.p ? `→ fiche ${x.p.lastName} ${x.p.firstName}${x.p.employeeNumber === x.c.id ? ' (même matricule)' : ' (même nom)'}` : '— aucune fiche correspondante'}</span></div>) })}
          </div>}
        </details>
      )}
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: '14px' }}><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" onClick={go}>Appliquer ({sel.size})</Btn></div>
    </Sheet>
  )
}

/** Détails que seul le PDF fournit (étapes réelles, temps F/D) : complètent une activité déjà connue par l'agenda. */
function pdfDetails(inc: RosterDuty): Partial<RosterDuty> {
  const out: Partial<RosterDuty> = {}
  if (inc.legs.length) out.legs = inc.legs
  if (inc.flightTime) out.flightTime = inc.flightTime
  if (inc.dutyTime) out.dutyTime = inc.dutyTime
  if (inc.check) out.check = true
  return out
}

