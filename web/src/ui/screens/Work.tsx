import { useEffect, useMemo, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Badge, Btn, Card, CaseStatusBadge, CategoryChip, Check, Empty, Field, Notice, OverdueBadge, PriorityBadge, Row, Seg, TaskStatusBadge, TextArea, TextInput, category, confirmAction, fmtDateTime, fmtDayNice, today, toast, DemoBadge, Select, CategorySelect, useDebounced } from '../kit'
import { Icon } from '../icons'
import { navigate, type Route } from '../router'
import { byId, create, getData, list, remove, update, useStore, mutate } from '../../store/store'
import { CASE_STATUS, PRIORITY, TASK_STATUS, isOpenCase, isOpenTask, type CaseStatus, type TaskStatus, EVENT_KIND } from '../../core/model'
import { addDays, addMonths, frLong, frShort, makeDay, parseDay, weekday, MONTHS_DISPLAY, type ISODay } from '../../core/dates'
import { openSheet } from '../sheets'
import { searchAll } from '../../services/insights'
import { ask, SAMPLE_QUESTIONS, type Answer } from '../../services/assistant'
import { snooze, remindersToICS, eventsToICS, askNotificationPermission, openTarget } from '../../services/reminders'
import { downloadBlob } from '../../store/backup'
import { newMemo } from './Capture'
import { pilotStatus } from './Business'
import { LINE_CHECK_STATUS } from '../../core/rules'
import type { Task, TrainingCase } from '../../store/types'

// --- Dossiers -------------------------------------------------------------------------------------

const MODULE_OF: Record<string, [string, string]> = {
  SIMULATEUR: ['Ouvrir le module Simulateur (planning, import)', '/simulateur'], LINE_CHECKS: ['Ouvrir le module Line Checks (tableau, import)', '/line-checks'],
  INSTRUCTION_PL: ['Ouvrir le suivi Instruction PL', '/suivi/pl'], INSTRUCTION_LIGNE: ['Ouvrir le suivi Instruction en ligne', '/suivi/line'],
  VOLS_EVALUATION: ["Ouvrir le suivi Vols d'évaluation", '/suivi/eval'], COURS_SOL: ['Ouvrir le module Cours au sol', '/cours-sol']
}

export function CaseList({ route }: { route: Route }) {
  useStore()
  const cat = route.query.get('cat')
  const [q, setQ] = useState('')
  const [st, setSt] = useState<'open' | 'waiting' | 'closed' | 'all'>(route.query.get('s') === 'BLOCKED' ? 'open' : 'open')
  const sFilter = route.query.get('s')
  const dq = useDebounced(q)
  const t = today()
  const def = cat ? category(cat) : null
  const items = list('cases').filter((c) => (!cat || c.category === cat) && (!sFilter || c.status === sFilter)
    && (st === 'all' || (st === 'open' && isOpenCase(c.status)) || (st === 'waiting' && ['WAITING_RESPONSE', 'WAITING_CONFIRMATION', 'WAITING_VALIDATION', 'TO_FOLLOW_UP'].includes(c.status)) || (st === 'closed' && !isOpenCase(c.status) && c.status !== 'ARCHIVED'))
    && (!dq || `${c.title} ${c.people.join(' ')} ${c.description}`.toLowerCase().includes(dq.toLowerCase())))
    .sort((a, b) => PRIORITY[a.priority].rank - PRIORITY[b.priority].rank || (a.dueDate ?? a.eventDate ?? '9999').localeCompare(b.dueDate ?? b.eventDate ?? '9999'))
  return (
    <div class="page">
      <div class="page-head">
        <div class="col" style={{ gap: '2px' }}><h1>{def ? def.name : 'Dossiers'}</h1>{sFilter && <span class="small muted">Filtre : {CASE_STATUS[sFilter as CaseStatus]?.label}</span>}</div>
        <Btn kind="primary" icon="plus" onClick={() => openSheet({ type: 'case', preset: cat ? { category: cat } : {} })}>Nouveau dossier</Btn>
      </div>
      <div class="row wrap" style={{ marginBottom: '12px' }}>
        <div class="grow" style={{ minWidth: '200px' }}><TextInput value={q} onInput={setQ} placeholder="Filtrer…" /></div>
        <Seg value={st} options={[['open', 'Actifs'], ['waiting', 'En attente'], ['closed', 'Clôturés'], ['all', 'Tous']]} onChange={setSt} />
      </div>
      {!cat && <div class="row wrap" style={{ marginBottom: '12px' }}>{getData().categories.filter((c) => c.active !== false).map((c) => <CategoryChip code={c.code} onClick={() => navigate(`/dossiers?cat=${c.code}`)} />)}</div>}
      {cat && <div style={{ marginBottom: '12px' }}><Btn sm kind="ghost" icon="back" onClick={() => navigate('/dossiers')}>Toutes les catégories</Btn></div>}
      {cat && MODULE_OF[cat] && <button class="card clickable" style={{ width: '100%', boxSizing: 'border-box', marginBottom: '12px', display: 'grid', gridTemplateColumns: '24px 1fr 18px', gap: '12px', alignItems: 'center', textAlign: 'left', borderLeft: `5px solid ${def?.color ?? 'var(--accent)'}` }} onClick={() => navigate(MODULE_OF[cat][1])}>
        <Icon name="upload" size={22} /><span style={{ minWidth: 0 }}><b>{MODULE_OF[cat][0]}</b><div class="small muted">Ici : vos dossiers. Le module contient le planning, les tableaux et le bouton « Importer ».</div></span><Icon name="chevron" size={18} /></button>}
      <Card>
        {items.length ? <div class="list">{items.map((c) => (
          <Row icon="folder" color={category(c.category)?.color} onClick={() => navigate(`/dossiers/${c.id}`)} title={<>{c.title} <DemoBadge on={c.isDemo} /></>}
            subtitle={<><CaseStatusBadge s={c.status} /><PriorityBadge p={c.priority} />{c.dueDate && isOpenCase(c.status) && c.dueDate < t && <OverdueBadge />}{!cat && <CategoryChip code={c.category} />}
              {c.eventDate && <span>📅 {fmtDayNice(c.eventDate)}</span>}{c.dueDate && <span>⏳ {fmtDayNice(c.dueDate)}</span>}{c.people.length > 0 && <span>{c.people.join(', ')}</span>}</>} />
        ))}</div> : <Empty icon="folder" title="Aucun dossier">Les dossiers se créent depuis un mémo validé ou avec « Nouveau dossier ».</Empty>}
      </Card>
    </div>
  )
}

export function CaseDetail({ id, route }: { id: string; route: Route }) {
  useStore()
  const c = byId('cases', id)
  const [note, setNote] = useState('')
  if (!c) return <div class="page"><Empty title="Dossier introuvable" /></div>
  const focus = route.query.get('focus') === '1'
  const t = today()
  const tasks = list('tasks').filter((x) => x.caseId === c.id)
  const reminders = list('reminders').filter((r) => r.entityId === c.id)
  const events = list('events').filter((e) => e.caseId === c.id)
  const followUps = list('followUps').filter((f) => f.caseId === c.id)
  const notes = list('notes').filter((n) => n.caseId === c.id)
  const memos = c.memoIds.map((m) => byId('memos', m)).filter(Boolean)
  const setStatus = (s: CaseStatus) => {
    const stamp = new Date().toISOString()
    update('cases', c.id, { status: s, closedAt: ['DONE', 'CANCELLED', 'ARCHIVED'].includes(s) ? stamp : null, history: [...c.history, { at: stamp, text: `Statut : ${CASE_STATUS[c.status].label} → ${CASE_STATUS[s].label}` }] }, `Statut du dossier : ${CASE_STATUS[s].label}`)
    const active = reminders.filter((r) => r.status === 'ACTIVE').length
    if (s === 'CANCELLED' && active && confirmAction(`Dossier annulé. Désactiver ses ${active} rappel(s) ?`)) mutate((d) => { for (const r of d.reminders) if (r.entityId === c.id && r.status === 'ACTIVE') r.status = 'DISABLED' })
    if (s === 'DONE' && active && confirmAction(`Dossier terminé. Désactiver ses ${active} rappel(s) devenus inutiles ?`)) mutate((d) => { for (const r of d.reminders) if (r.entityId === c.id && r.status === 'ACTIVE') r.status = 'DONE' })
  }
  const addNote = () => { if (!note.trim()) return; update('cases', c.id, { history: [...c.history, { at: new Date().toISOString(), text: note.trim() }] }, 'Note ajoutée au dossier'); setNote('') }
  return (
    <div class="page" style={{ maxWidth: focus ? '860px' : undefined }}>
      <div class="page-head">
        <div class="row grow" style={{ minWidth: 0 }}><Btn icon="back" kind="ghost" title="Retour" onClick={() => history.back()} /><h1 class="ellipsis">{c.title}</h1><DemoBadge on={c.isDemo} /></div>
        <div class="row wrap no-print">
          <Btn icon={focus ? 'x' : 'focus'} kind="ghost" title={focus ? 'Quitter le mode Focus' : 'Mode Focus'} onClick={() => navigate(`/dossiers/${c.id}${focus ? '' : '?focus=1'}`, true)} />
          <Btn icon="print" kind="ghost" title="Imprimer / PDF" onClick={() => print()} />
          <Btn icon="edit" onClick={() => openSheet({ type: 'case', id: c.id })}>Modifier</Btn>
        </div>
      </div>
      <div class="row wrap" style={{ marginBottom: '14px' }}><CategoryChip code={c.category} />{c.subcategory && <Badge tone="grey">{c.subcategory}</Badge>}<CaseStatusBadge s={c.status} /><PriorityBadge p={c.priority} />{c.dueDate && isOpenCase(c.status) && c.dueDate < t && <OverdueBadge />}{c.tags.map((x) => <Badge tone="grey">#{x}</Badge>)}</div>
      <div class={focus ? 'col gap4' : 'grid'} style={focus ? undefined : { gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', alignItems: 'start' }}>
        <div class="col gap4">
          <Card title="Informations" icon="info">
            <div class="col" style={{ gap: '6px' }}>
              {c.people.length > 0 && <div class="small"><strong>Personnes :</strong> {c.people.join(', ')}</div>}
              {c.eventDate && <div class="small"><strong>Événement :</strong> {frLong(c.eventDate)}{c.eventTime ? ` à ${c.eventTime}` : ''}</div>}
              {c.dueDate && <div class="small"><strong>Échéance :</strong> {frLong(c.dueDate)}</div>}
              {c.progress && <div class="small"><strong>Progression déclarée :</strong> {c.progress.completed}/{c.progress.total}</div>}
              {c.description && <p class="small" style={{ whiteSpace: 'pre-wrap', marginTop: '6px' }}>{c.description}</p>}
              {c.summary && <p class="small muted" style={{ whiteSpace: 'pre-wrap' }}>{c.summary}</p>}
              <div class="xs muted" style={{ marginTop: '6px' }}>Créé {fmtDateTime(c.createdAt)} · modifié {fmtDateTime(c.updatedAt)}{c.closedAt ? ` · clôturé ${fmtDateTime(c.closedAt)}` : ''}</div>
            </div>
            <div class="row wrap no-print" style={{ marginTop: '12px' }}>
              {isOpenCase(c.status) ? <>
                <Btn sm icon="check" onClick={() => setStatus('DONE')}>Terminer</Btn>
                <Btn sm onClick={() => setStatus('WAITING_RESPONSE')}>En attente</Btn>
                <Btn sm onClick={() => setStatus('BLOCKED')}>Bloqué</Btn>
                <Btn sm kind="danger" onClick={() => setStatus('CANCELLED')}>Annuler</Btn>
              </> : <Btn sm icon="refresh" onClick={() => setStatus('TODO')}>Rouvrir</Btn>}
              {c.status !== 'ARCHIVED' && !isOpenCase(c.status) && <Btn sm icon="archive" onClick={() => setStatus('ARCHIVED')}>Archiver</Btn>}
            </div>
          </Card>
          <Card title={`Tâches (${tasks.filter((x) => isOpenTask(x.status)).length} ouvertes)`} icon="checkbox" actions={<Btn sm icon="plus" onClick={() => openSheet({ type: 'task', preset: { caseId: c.id, category: c.category } })}>Tâche</Btn>}>
            {tasks.length ? <TaskRows tasks={tasks} /> : <span class="small muted">Aucune tâche.</span>}
          </Card>
          <Card title="Rappels" icon="bell" actions={<Btn sm icon="plus" onClick={() => openSheet({ type: 'reminder', entityType: 'CASE', entityId: c.id, title: c.title, reference: c.eventDate, refTime: c.eventTime })}>Rappel</Btn>}>
            {reminders.length ? <div class="list">{reminders.sort((a, b) => a.trigger.localeCompare(b.trigger)).map((r) => <ReminderRow r={r} />)}</div> : <span class="small muted">Aucun rappel.</span>}
          </Card>
        </div>
        <div class="col gap4">
          <Card title="Agenda et relances" icon="calendar" actions={<><Btn sm icon="plus" onClick={() => openSheet({ type: 'event', preset: { caseId: c.id, title: c.title, category: c.category, date: c.eventDate ?? today() } })}>Événement</Btn><Btn sm icon="reply" onClick={() => openSheet({ type: 'followup', preset: { caseId: c.id, subject: c.title } })}>Demande</Btn></>}>
            {events.map((e) => <Row icon="calendar" title={e.title} subtitle={<>{fmtDayNice(e.date)}{e.startTime ? ` · ${e.startTime}` : ''}{e.status === 'CANCELLED' && <Badge tone="grey" icon="✕">Annulé</Badge>}</>} onClick={() => openSheet({ type: 'event', id: e.id })} />)}
            {followUps.map((f) => <Row icon="reply" title={f.subject} subtitle={<>{f.recipient}{f.nextDate && ` · relance ${fmtDayNice(f.nextDate)}`}</>} onClick={() => navigate('/relances')} />)}
            {!events.length && !followUps.length && <span class="small muted">Aucun événement ni demande.</span>}
          </Card>
          <Card title="Mémos et notes" icon="mic" actions={<Btn sm icon="plus" onClick={() => { const n = create('notes', { title: `Note – ${c.title}`, content: '', kind: 'SIMPLE', category: c.category, caseId: c.id, person: null, pinned: false, attachmentIds: [] }); navigate(`/notes/${n.id}`) }}>Note</Btn>}>
            {memos.map((m) => <Row icon="mic" title={m!.title} subtitle={fmtDateTime(m!.recordedAt)} onClick={() => navigate(`/memos/${m!.id}`)} />)}
            {notes.map((n) => <Row icon="note" title={n.title || 'Note'} subtitle={fmtDateTime(n.updatedAt)} onClick={() => navigate(`/notes/${n.id}`)} />)}
            {!memos.length && !notes.length && <span class="small muted">Aucun mémo ni note.</span>}
          </Card>
          <Card title="Historique" icon="clock">
            <form class="row no-print" onSubmit={(e) => { e.preventDefault(); addNote() }} style={{ marginBottom: '8px' }}><div class="grow"><TextInput value={note} onInput={setNote} placeholder="Ajouter une information…" /></div><Btn icon="plus" type="submit" title="Ajouter" /></form>
            <div class="list">{c.history.slice().reverse().map((h) => <div class="li" style={{ cursor: 'default' }}><span class="small grow" style={{ whiteSpace: 'pre-wrap' }}>{h.text}</span><span class="xs muted">{fmtDateTime(h.at)}</span></div>)}</div>
          </Card>
        </div>
      </div>
    </div>
  )
}

export function ReminderRow({ r }: { r: ReturnType<typeof list<'reminders'>>[number] }) {
  const tone = r.status === 'ACTIVE' ? 'blue' : r.status === 'FIRED' ? 'orange' : 'grey'
  const label = { PROPOSED: 'Proposé', ACTIVE: 'Programmé', FIRED: 'Délivré', DONE: 'Terminé', DISABLED: 'Désactivé' }[r.status]
  return (
    <div class="li" style={{ cursor: 'default' }}>
      <Icon name="bell" size={18} />
      <div class="grow col" style={{ gap: '2px' }}>
        <span class="small" style={{ fontWeight: 560 }}>{new Date(r.trigger).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
        <span class="xs muted">{r.title}{r.offsetDays != null ? ` · J${r.offsetDays >= 0 ? '+' : ''}${r.offsetDays}` : ''}{r.offsetHours != null ? ` · ${r.offsetHours} h` : ''}</span>
      </div>
      <Badge tone={tone} icon={r.status === 'ACTIVE' ? '◷' : r.status === 'FIRED' ? '🔔' : '–'}>{label}</Badge>
      <div class="row no-print" style={{ gap: '2px' }}>
        {(r.status === 'FIRED' || r.status === 'ACTIVE') && <Btn sm kind="ghost" title="Reporter d'une heure" onClick={() => snooze(r, '1h')}>+1 h</Btn>}
        {(r.status === 'FIRED' || r.status === 'ACTIVE') && <Btn sm kind="ghost" title="Reporter à demain" onClick={() => snooze(r, 'tomorrow')}>Demain</Btn>}
        {r.status !== 'DONE' && <Btn sm kind="ghost" icon="check" title="Terminé" onClick={() => update('reminders', r.id, { status: 'DONE' })} />}
        <Btn sm kind="ghost" icon="calendar" title="Ajouter au calendrier de l'appareil (.ics)" onClick={() => downloadBlob(new Blob([remindersToICS([r])], { type: 'text/calendar' }), 'rappel-sectorone.ics')} />
        <Btn sm kind="ghost" icon="trash" title="Supprimer" onClick={() => { if (confirmAction('Supprimer ce rappel ?')) remove('reminders', r.id) }} />
      </div>
    </div>
  )
}

// --- Tâches -------------------------------------------------------------------------------------------

type TaskView = 'today' | 'tomorrow' | 'week' | 'month' | 'overdue' | 'nodate' | 'waiting' | 'done' | 'all' | 'kanban' | string

function completeTask(t: Task) {
  const done = t.status !== 'DONE'
  update('tasks', t.id, { status: done ? 'DONE' : 'TODO', completedAt: done ? new Date().toISOString() : null }, done ? `Tâche terminée : ${t.title}` : `Tâche rouverte : ${t.title}`)
  // Récurrence : la tâche suivante est créée à la clôture.
  if (done && t.recurrence !== 'NONE' && t.dueDate) {
    const next = t.recurrence === 'DAILY' ? addDays(t.dueDate, 1) : t.recurrence === 'WEEKLY' ? addDays(t.dueDate, 7) : addMonths(t.dueDate, 1)
    const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = t
    create('tasks', { ...rest, status: 'TODO', completedAt: null, dueDate: next, subtasks: t.subtasks.map((s) => ({ ...s, done: false })) })
  }
  if (done) toast('Tâche terminée', { label: 'Annuler', run: () => update('tasks', t.id, { status: t.status, completedAt: null }) })
}

export function TaskRows({ tasks, selectable, selected, onSelect }: { tasks: Task[]; selectable?: boolean; selected?: Set<string>; onSelect?: (id: string, v: boolean) => void }) {
  const t = today()
  return (
    <div class="list">
      {tasks.map((x) => (
        <div class="li" onClick={() => openSheet({ type: 'task', id: x.id })}>
          {selectable && <input type="checkbox" aria-label="Sélectionner" checked={selected?.has(x.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => onSelect?.(x.id, (e.target as HTMLInputElement).checked)} style={{ width: '18px', height: '18px' }} />}
          <button class="btn icon sm ghost" aria-label={x.status === 'DONE' ? 'Rouvrir' : 'Marquer comme terminée'} onClick={(e) => { e.stopPropagation(); completeTask(x) }}
            style={{ borderRadius: '50%', border: '2px solid var(--border)', minWidth: '28px', minHeight: '28px', padding: 0, color: x.status === 'DONE' ? 'var(--green)' : 'transparent' }}><Icon name="check" size={16} /></button>
          <div class="grow col" style={{ gap: '2px' }}>
            <span class="t" style={{ textDecoration: x.status === 'DONE' ? 'line-through' : undefined, opacity: x.status === 'DONE' ? 0.6 : 1 }}>{x.title} <DemoBadge on={x.isDemo} /></span>
            <span class="small muted row wrap" style={{ gap: '6px' }}>
              {x.status !== 'TODO' && x.status !== 'DONE' && <TaskStatusBadge s={x.status} />}<PriorityBadge p={x.priority} />
              {x.dueDate && isOpenTask(x.status) && x.dueDate < t && <OverdueBadge />}
              {x.dueDate && <span>{fmtDayNice(x.dueDate)}{x.dueTime ? ` · ${x.dueTime}` : ''}</span>}
              {x.origin === 'SUGGESTED' && <Badge tone="violet" icon="✦">Suggestion</Badge>}
              {x.subtasks.length > 0 && <span>☑ {x.subtasks.filter((s) => s.done).length}/{x.subtasks.length}</span>}
              {x.caseId && <span>📁 {byId('cases', x.caseId)?.title ?? ''}</span>}
              {x.recurrence !== 'NONE' && <span>↻</span>}
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}

export function Tasks({ route }: { route: Route }) {
  useStore()
  const t = today()
  const phone = innerWidth < 700
  const [view, setView] = useState<TaskView>(route.query.get('v') ?? (phone ? 'st:TODO' : 'today'))
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [quick, setQuick] = useState('')
  useEffect(() => { const v = route.query.get('v'); if (v) setView(v) }, [route.query.toString()])
  const all = list('tasks').filter((x) => !x.archived)
  const open = all.filter((x) => isOpenTask(x.status))
  const weekEnd = addDays(t, 7 - ((weekday(t) + 5) % 7) - 1)
  const lists = [...new Set(all.map((x) => x.listName).filter(Boolean))] as string[]
  const views: [TaskView, string, Task[]][] = [
    ['today', "Aujourd'hui", open.filter((x) => x.dueDate === t)], ['tomorrow', 'Demain', open.filter((x) => x.dueDate === addDays(t, 1))],
    ['week', 'Cette semaine', open.filter((x) => x.dueDate && x.dueDate >= t && x.dueDate <= weekEnd)],
    ['month', 'Ce mois-ci', open.filter((x) => x.dueDate && x.dueDate.slice(0, 7) === t.slice(0, 7))],
    ['overdue', 'En retard', open.filter((x) => x.dueDate && x.dueDate < t)], ['nodate', 'Sans échéance', open.filter((x) => !x.dueDate)],
    ['waiting', 'En attente', open.filter((x) => x.status === 'WAITING')], ['done', 'Terminées', all.filter((x) => x.status === 'DONE')],
    ['all', 'Toutes', open], ['st:TODO', 'À faire', open.filter((x) => x.status === 'TODO' || x.status === 'WAITING')], ['st:IN_PROGRESS', 'En cours', open.filter((x) => x.status === 'IN_PROGRESS')], ...lists.map((l) => [`list:${l}`, `📋 ${l}`, all.filter((x) => x.listName === l && isOpenTask(x.status))] as [TaskView, string, Task[]])
  ]
  const current = views.find((v) => v[0] === view)
  const shown = (current?.[2] ?? []).sort((a, b) => a.order - b.order || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
  const bulk = (fn: (x: Task) => Partial<Task>, label: string) => { for (const id of sel) { const x = byId('tasks', id); if (x) update('tasks', id, fn(x)) } toast(`${sel.size} tâche(s) : ${label}`); setSel(new Set()) }
  return (
    <div class="page">
      <div class="page-head"><h1>Tâches</h1><Btn kind="primary" icon="plus" onClick={() => openSheet({ type: 'task', preset: view.startsWith('list:') ? { listName: view.slice(5) } : view === 'today' ? { dueDate: t } : {} })}>Nouvelle tâche</Btn></div>
      {phone && (
        <div class="seg" style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr 1fr', marginBottom: '10px' }}>
          {(['st:TODO', 'st:IN_PROGRESS', 'done'] as const).map((k) => { const v = views.find((x) => x[0] === k)!; return <button class={view === k ? 'on' : ''} onClick={() => setView(k)}>{v[1].replace('Terminées', 'Terminées')}{k !== 'done' ? ` (${v[2].length})` : ''}</button> })}
        </div>
      )}
      <details style={phone ? { marginBottom: '10px' } : { display: 'contents' }} open={!phone}><summary class="small muted" style={phone ? undefined : { display: 'none' }}>Autres vues (aujourd'hui, retard, Kanban…)</summary>
      <div class="row wrap" style={{ marginBottom: '12px', gap: '6px' }}>
        {views.filter(([v]) => !String(v).startsWith('st:')).map(([v, l, items]) => <button class={`chip ${view === v ? 'on' : ''}`} style={{ '--c': 'var(--accent)' } as JSX.CSSProperties} onClick={() => setView(v)}>{l} <strong>{items.length}</strong></button>)}
        <button class={`chip ${view === 'kanban' ? 'on' : ''}`} style={{ '--c': 'var(--accent)' } as JSX.CSSProperties} onClick={() => setView('kanban')}><Icon name="kanban" size={14} /> Kanban</button>
      </div>
      </details>
      {view === 'kanban' ? <Kanban tasks={open.concat(all.filter((x) => x.status === 'DONE').slice(0, 20))} /> : (
        <Card>
          <form class="row no-print" style={{ marginBottom: '8px' }} onSubmit={(e) => { e.preventDefault(); if (!quick.trim()) return; create('tasks', { title: quick.trim(), description: '', caseId: null, category: null, priority: 'NORMAL', status: 'TODO', startDate: null, dueDate: view === 'today' ? t : view === 'tomorrow' ? addDays(t, 1) : null, dueTime: null, completedAt: null, recurrence: 'NONE', subtasks: [], person: null, origin: 'EXPLICIT', listName: view.startsWith('list:') ? view.slice(5) : null, order: Date.now(), archived: false }); setQuick('') }}>
            <div class="grow"><TextInput value={quick} onInput={setQuick} placeholder="Ajout rapide d'une tâche…" /></div><Btn icon="plus" type="submit" title="Ajouter" />
          </form>
          {sel.size > 0 && (
            <div class="row wrap" style={{ padding: '8px', background: 'var(--bg2)', borderRadius: '10px', marginBottom: '8px' }}>
              <strong class="small">{sel.size} sélectionnée(s)</strong>
              <Btn sm icon="check" onClick={() => bulk(() => ({ status: 'DONE', completedAt: new Date().toISOString() }), 'terminées')}>Terminer</Btn>
              <Btn sm onClick={() => bulk((x) => ({ dueDate: x.dueDate ? addDays(x.dueDate, 1) : addDays(t, 1) }), 'reportées d’un jour')}>Reporter +1 j</Btn>
              <Btn sm onClick={() => { for (const id of sel) { const x = byId('tasks', id); if (x) { const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = x; create('tasks', { ...rest, title: `${x.title} (copie)` }) } } setSel(new Set()) }}>Dupliquer</Btn>
              <Btn sm icon="archive" onClick={() => bulk(() => ({ archived: true }), 'archivées')}>Archiver</Btn>
              <Btn sm kind="ghost" onClick={() => setSel(new Set())}>Annuler</Btn>
            </div>
          )}
          {shown.length ? <ReorderableTasks tasks={shown} sel={sel} setSel={setSel} /> : <Empty icon="checkbox" title="Aucune tâche ici" />}
        </Card>
      )}
    </div>
  )
}

function ReorderableTasks({ tasks, sel, setSel }: { tasks: Task[]; sel: Set<string>; setSel: (s: Set<string>) => void }) {
  const [drag, setDrag] = useState<string | null>(null)
  return (
    <div onDragOver={(e) => e.preventDefault()}>
      {tasks.map((x) => (
        <div draggable onDragStart={() => setDrag(x.id)} onDrop={() => {
          if (!drag || drag === x.id) return
          const ids = tasks.map((y) => y.id).filter((y) => y !== drag)
          ids.splice(ids.indexOf(x.id), 0, drag)
          mutate((d) => { ids.forEach((id, i) => { const tk = d.tasks.find((y) => y.id === id); if (tk) tk.order = i }) })
          setDrag(null)
        }}>
          <TaskRows tasks={[x]} selectable={innerWidth >= 700} selected={sel} onSelect={(id, v) => { const s = new Set(sel); if (v) s.add(id); else s.delete(id); setSel(s) }} />
        </div>
      ))}
    </div>
  )
}

function Kanban({ tasks }: { tasks: Task[] }) {
  const [over, setOver] = useState<string | null>(null)
  const cols: [TaskStatus, string][] = [['TODO', 'À faire'], ['IN_PROGRESS', 'En cours'], ['WAITING', 'En attente'], ['DONE', 'Terminé']]
  const drop = (s: TaskStatus, e: DragEvent) => { const id = e.dataTransfer?.getData('text/plain'); setOver(null); if (id) { const x = byId('tasks', id); if (x && x.status !== s) update('tasks', id, { status: s, completedAt: s === 'DONE' ? new Date().toISOString() : null }, `Tâche → ${TASK_STATUS[s].label}`) } }
  return (
    <div class="kanban">
      {cols.map(([s, l]) => (
        <div class={`kcol ${over === s ? 'drop' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(s) }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(s, e)} aria-label={l}>
          <div class="row between"><strong>{TASK_STATUS[s].icon} {l}</strong><span class="small muted">{tasks.filter((x) => x.status === s).length}</span></div>
          {tasks.filter((x) => x.status === s).map((x) => (
            <div class="kcard" draggable onDragStart={(e) => e.dataTransfer?.setData('text/plain', x.id)} onClick={() => openSheet({ type: 'task', id: x.id })}>
              <div>{x.title}</div>
              <div class="row wrap xs muted" style={{ marginTop: '4px' }}><PriorityBadge p={x.priority} />{x.dueDate && <span>{fmtDayNice(x.dueDate)}</span>}<CategoryChip code={x.category} /></div>
              <div class="row" style={{ marginTop: '6px', gap: '4px' }} onClick={(e) => e.stopPropagation()}>
                {cols.filter(([c]) => c !== s).map(([c, cl]) => <button class="btn sm ghost" style={{ minHeight: '24px', padding: '0 6px', fontSize: '.7rem' }} onClick={() => update('tasks', x.id, { status: c, completedAt: c === 'DONE' ? new Date().toISOString() : null })} aria-label={`Déplacer vers ${cl}`}>→ {cl}</button>)}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

// --- Notes ----------------------------------------------------------------------------------------------

export function NotesList() {
  useStore()
  const [q, setQ] = useState('')
  const notes = list('notes').filter((n) => !q || `${n.title} ${n.content}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt))
  return (
    <div class="page">
      <div class="page-head"><h1>Notes</h1><Btn kind="primary" icon="plus" onClick={() => navigate('/notes/nouvelle')}>Nouvelle note</Btn></div>
      <div style={{ marginBottom: '12px' }}><TextInput value={q} onInput={setQ} placeholder="Rechercher dans les notes…" /></div>
      {notes.length ? <div class="grid">{notes.map((n) => (
        <Card onClick={() => navigate(`/notes/${n.id}`)}>
          <div class="row between"><strong class="ellipsis">{n.pinned && '📌 '}{n.title || 'Sans titre'}</strong><DemoBadge on={n.isDemo} /></div>
          <p class="small muted" style={{ marginTop: '6px', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'pre-wrap' } as JSX.CSSProperties}>{n.content.replace(/[#*_>]/g, '')}</p>
          <div class="row wrap xs muted" style={{ marginTop: '8px' }}><CategoryChip code={n.category} /><span>{fmtDateTime(n.updatedAt)}</span></div>
        </Card>
      ))}</div> : <Card><Empty icon="note" title="Aucune note" /></Card>}
    </div>
  )
}

const NOTE_KINDS: [string, string][] = [['SIMPLE', 'Note simple'], ['CHECKLIST', 'Checklist'], ['MEETING', 'Note de réunion'], ['REPORT', 'Compte rendu'], ['IDEAS', "Liste d'idées"]]

export function NoteEditor({ id }: { id: string }) {
  useStore()
  const [noteId, setNoteId] = useState<string | null>(id === 'nouvelle' ? null : id)
  const n = noteId ? byId('notes', noteId) : undefined
  const [title, setTitle] = useState(n?.title ?? '')
  const [content, setContent] = useState(n?.content ?? '')
  const [preview, setPreview] = useState(false)
  const dTitle = useDebounced(title, 600), dContent = useDebounced(content, 600)
  // Sauvegarde automatique.
  useEffect(() => {
    if (!dTitle && !dContent) return
    if (!noteId) { const x = create('notes', { title: dTitle, content: dContent, kind: 'SIMPLE', category: null, caseId: null, person: null, pinned: false, attachmentIds: [] }); setNoteId(x.id); history.replaceState(null, '', `#/notes/${x.id}`) }
    else if (n && (n.title !== dTitle || n.content !== dContent)) update('notes', noteId, { title: dTitle, content: dContent })
  }, [dTitle, dContent])
  const ta = () => document.getElementById('note-body') as HTMLTextAreaElement
  const wrap = (before: string, after = before, linePrefix = false) => {
    const el = ta(); if (!el) return
    const s = el.selectionStart, e = el.selectionEnd
    let next: string
    if (linePrefix) { const ls = content.lastIndexOf('\n', s - 1) + 1; next = content.slice(0, ls) + before + content.slice(ls) }
    else next = content.slice(0, s) + before + content.slice(s, e) + after + content.slice(e)
    setContent(next); setTimeout(() => { el.focus(); el.selectionStart = el.selectionEnd = e + before.length }, 0)
  }
  const analyze = () => {
    if (!content.trim()) return
    const m = create('memos', newMemo({ title: `Note : ${title || 'sans titre'}`, source: 'NOTE', rawTranscript: `${title ? title + '. ' : ''}${content}`.replace(/^[#\-*>\s[\]x]+/gm, ''), status: 'TRANSCRIBED', history: [{ at: new Date().toISOString(), text: 'Créé depuis une note écrite' }] }))
    navigate(`/memos/${m.id}?analyze=1`)
  }
  return (
    <div class="page" style={{ maxWidth: '900px' }}>
      <div class="page-head">
        <div class="row"><Btn icon="back" kind="ghost" title="Retour" onClick={() => navigate('/notes')} /><span class="small muted">{n ? `Enregistrée ${fmtDateTime(n.updatedAt)}` : 'Sauvegarde automatique'}</span></div>
        <div class="row wrap">
          {n && <Btn icon="pin" kind={n.pinned ? 'primary' : 'ghost'} title={n.pinned ? 'Désépingler' : 'Épingler'} onClick={() => update('notes', n.id, { pinned: !n.pinned })} />}
          <Btn icon={preview ? 'edit' : 'eye'} kind="ghost" title={preview ? 'Modifier' : 'Aperçu'} onClick={() => setPreview(!preview)} />
          <Btn icon="wand" onClick={analyze} disabled={!content.trim()}>Analyser avec l'assistant</Btn>
          {n && <Btn icon="trash" kind="danger" title="Supprimer" onClick={() => { if (confirmAction('Supprimer cette note ?')) { remove('notes', n.id); navigate('/notes', true) } }} />}
        </div>
      </div>
      <Card>
        <input class="input" style={{ fontSize: '1.4rem', fontWeight: 700, border: 0, background: 'none', padding: '4px 0' }} value={title} placeholder="Titre" onInput={(e) => setTitle((e.target as HTMLInputElement).value)} aria-label="Titre de la note" />
        {n && (
          <div class="row wrap" style={{ margin: '8px 0' }}>
            <div style={{ width: '170px' }}><Select value={n.kind} options={NOTE_KINDS as [typeof n.kind, string][]} onChange={(v) => update('notes', n.id, { kind: v ?? 'SIMPLE' })} /></div>
            <div style={{ width: '200px' }}><CategorySelect value={n.category} onChange={(v) => update('notes', n.id, { category: v })} /></div>
            <div style={{ width: '220px' }}><Select value={n.caseId} options={list('cases').map((c) => [c.id, c.title] as [string, string])} onChange={(v) => update('notes', n.id, { caseId: v })} allowEmpty="— Dossier —" /></div>
            <div style={{ width: '180px' }}><TextInput value={n.person} onInput={(v) => update('notes', n.id, { person: v || null })} placeholder="Pilote concerné" /></div>
          </div>
        )}
        {!preview && (
          <div class="row wrap no-print" style={{ gap: '4px', margin: '6px 0' }} role="toolbar" aria-label="Mise en forme">
            <Btn sm kind="ghost" onClick={() => wrap('# ', '', true)} title="Titre">H1</Btn>
            <Btn sm kind="ghost" onClick={() => wrap('## ', '', true)} title="Sous-titre">H2</Btn>
            <Btn sm kind="ghost" onClick={() => wrap('**')} title="Gras"><strong>G</strong></Btn>
            <Btn sm kind="ghost" onClick={() => wrap('_')} title="Italique"><em>I</em></Btn>
            <Btn sm kind="ghost" onClick={() => wrap('- ', '', true)} title="Liste">• Liste</Btn>
            <Btn sm kind="ghost" onClick={() => wrap('- [ ] ', '', true)} title="Case à cocher">☐</Btn>
            <Btn sm kind="ghost" onClick={() => wrap('\n---\n', '')} title="Séparateur">—</Btn>
            <Btn sm kind="ghost" onClick={() => wrap('[', '](https://)')} title="Lien">🔗</Btn>
          </div>
        )}
        {preview ? <Markdown text={content} onToggle={(line) => { const ls = content.split('\n'); ls[line] = ls[line].includes('[ ]') ? ls[line].replace('[ ]', '[x]') : ls[line].replace(/\[x\]/i, '[ ]'); setContent(ls.join('\n')) }} />
          : <textarea id="note-body" class="input" style={{ minHeight: '50dvh', border: 0, background: 'none', padding: '4px 0', fontSize: '1rem' }} value={content} placeholder="Écrivez ici… (# titre, **gras**, - [ ] case à cocher)" onInput={(e) => setContent((e.target as HTMLTextAreaElement).value)} aria-label="Contenu de la note" />}
      </Card>
      <p class="xs muted" style={{ marginTop: '8px' }}>« Analyser avec l'assistant » propose des dossiers, tâches et rappels que vous validez. La note elle-même n'est jamais modifiée.</p>
    </div>
  )
}

function inline(s: string): JSX.Element {
  const parts: (string | JSX.Element)[] = []
  const re = /(\*\*[^*]+\*\*|_[^_]+_|\[[^\]]+\]\([^)]+\))/g
  let last = 0, m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    parts.push(s.slice(last, m.index))
    const tok = m[0]
    if (tok.startsWith('**')) parts.push(<strong>{tok.slice(2, -2)}</strong>)
    else if (tok.startsWith('_')) parts.push(<em>{tok.slice(1, -1)}</em>)
    else { const mm = /\[([^\]]+)\]\(([^)]+)\)/.exec(tok)!; const safe = /^https?:\/\//.test(mm[2]) ? mm[2] : '#'; parts.push(<a href={safe} target="_blank" rel="noopener noreferrer">{mm[1]}</a>) }
    last = m.index + tok.length
  }
  parts.push(s.slice(last))
  return <>{parts}</>
}

export function Markdown({ text, onToggle }: { text: string; onToggle?: (line: number) => void }) {
  return (
    <div class="col" style={{ gap: '6px' }}>
      {text.split('\n').map((l, i) => {
        if (/^# /.test(l)) return <h2>{inline(l.slice(2))}</h2>
        if (/^## /.test(l)) return <h3>{inline(l.slice(3))}</h3>
        if (/^---\s*$/.test(l)) return <hr style={{ border: 0, borderTop: '1px solid var(--border)', width: '100%' }} />
        const cb = /^\s*- \[( |x|X)\] (.*)$/.exec(l)
        if (cb) return <label class="check"><input type="checkbox" checked={cb[1] !== ' '} onChange={() => onToggle?.(i)} /><span style={{ textDecoration: cb[1] !== ' ' ? 'line-through' : undefined }}>{inline(cb[2])}</span></label>
        if (/^\s*[-*] /.test(l)) return <div style={{ paddingLeft: '14px' }}>• {inline(l.replace(/^\s*[-*] /, ''))}</div>
        if (!l.trim()) return <div style={{ height: '4px' }} />
        return <p>{inline(l)}</p>
      })}
    </div>
  )
}

// --- Agenda -----------------------------------------------------------------------------------------------

export function Agenda({ route }: { route: Route }) {
  useStore()
  const [view, setView] = useState<'day' | 'week' | 'month' | 'list'>(() => (innerWidth < 600 ? 'list' : 'month'))
  const [cur, setCur] = useState<ISODay>(route.query.get('d') ?? today())
  useEffect(() => { const dq = route.query.get('d'); if (dq) { setCur(dq); setView('day') } }, [route.query.get('d')])
  const t = today()
  const evs = list('events')
  const expand = (from: ISODay, to: ISODay) => {
    const out: (typeof evs[number] & { occ: ISODay })[] = []
    for (const e of evs) {
      if (e.recurrence === 'NONE') { if (e.date >= from && e.date <= to) out.push({ ...e, occ: e.date }); continue }
      let d = e.date
      for (let k = 0; k < 400 && d <= to; k++) { if (d >= from) out.push({ ...e, occ: d }); d = e.recurrence === 'WEEKLY' ? addDays(d, 7) : addMonths(e.date, k + 1) }
    }
    const tasks = list('tasks').filter((x) => isOpenTask(x.status) && x.dueDate && x.dueDate >= from && x.dueDate <= to)
    return { events: out.sort((a, b) => a.occ.localeCompare(b.occ) || (a.startTime ?? '').localeCompare(b.startTime ?? '')), tasks }
  }
  const p = parseDay(cur)!
  const shift = (n: number) => setCur(view === 'month' ? addMonths(makeDay(p.y, p.m, 1)!, n) : addDays(cur, view === 'week' ? 7 * n : n))
  const weekStart = addDays(cur, -((weekday(cur) + 5) % 7))
  const headLabel = view === 'month' ? `${MONTHS_DISPLAY[p.m - 1]} ${p.y}` : view === 'week' ? `Semaine du ${frShort(weekStart)}` : view === 'day' ? frLong(cur) : 'Liste chronologique'
  const DayList = ({ from, to }: { from: ISODay; to: ISODay }) => {
    const { events, tasks } = expand(from, to)
    const days = [...new Set([...events.map((e) => e.occ), ...tasks.map((x) => x.dueDate!)])].sort()
    if (!days.length) return <Empty icon="calendar" title="Rien de prévu sur cette période" />
    return <div class="col gap3">{days.map((d) => (
      <div>
        <div class="small" style={{ fontWeight: 700, textTransform: 'capitalize', color: d === t ? 'var(--accent)' : undefined }}>{frLong(d)}</div>
        <div class="list">
          {events.filter((e) => e.occ === d).map((e) => <Row icon="calendar" color={category(e.category)?.color} onClick={() => openSheet({ type: 'event', id: e.id })}
            title={<span style={{ textDecoration: e.status === 'CANCELLED' ? 'line-through' : undefined }}>{e.title}</span>}
            subtitle={<>{e.startTime ? `${e.startTime}${e.endTime ? '–' + e.endTime : ''}` : 'Journée'}<span>· {EVENT_KIND[e.kind]}</span>{e.location && <span>· {e.location}</span>}{e.status === 'CANCELLED' && <Badge tone="grey" icon="✕">Annulé</Badge>}{e.recurrence !== 'NONE' && <span>↻</span>}</>} />)}
          {tasks.filter((x) => x.dueDate === d).map((x) => <Row icon="checkbox" color={category(x.category)?.color} title={x.title} subtitle={<>Échéance de tâche{x.dueTime ? ` · ${x.dueTime}` : ''}</>} onClick={() => openSheet({ type: 'task', id: x.id })} />)}
        </div>
      </div>
    ))}</div>
  }
  return (
    <div class="page">
      <div class="page-head">
        <h1>Agenda</h1>
        <div class="row wrap">
          <Seg value={view} options={[['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois'], ['list', 'Liste']]} onChange={setView} />
          <Btn icon="download" kind="ghost" title="Exporter vers le calendrier (.ics)" onClick={() => downloadBlob(new Blob([eventsToICS(evs)], { type: 'text/calendar' }), 'agenda-sectorone.ics')} />
          <Btn kind="primary" icon="plus" onClick={() => openSheet({ type: 'event', preset: { date: view === 'day' ? cur : t } })}>Événement</Btn>
        </div>
      </div>
      {view !== 'list' && (
        <div class="row between" style={{ marginBottom: '12px' }}>
          <Btn icon="back" kind="ghost" title="Précédent" onClick={() => shift(-1)} />
          <div class="row"><strong style={{ textTransform: 'capitalize' }}>{headLabel}</strong><Btn sm kind="ghost" onClick={() => setCur(t)}>Aujourd'hui</Btn></div>
          <Btn icon="chevron" kind="ghost" title="Suivant" onClick={() => shift(1)} />
        </div>
      )}
      <Card>
        {view === 'month' && <MonthGrid cur={cur} expand={expand} onPick={(d) => { setCur(d); setView('day') }} />}
        {view === 'week' && <DayList from={weekStart} to={addDays(weekStart, 6)} />}
        {view === 'day' && <DayList from={cur} to={cur} />}
        {view === 'list' && <DayList from={t} to={addDays(t, 90)} />}
      </Card>
      <p class="xs muted" style={{ marginTop: '10px' }}>Fuseau horaire : celui de l'appareil. L'agenda personnel ne constitue pas une programmation officielle de la compagnie. L'export .ics permet d'ajouter les événements au calendrier de l'iPhone, de l'iPad ou d'Outlook, sans synchronisation automatique.</p>
    </div>
  )
}

function MonthGrid({ cur, expand, onPick }: { cur: ISODay; expand: (a: ISODay, b: ISODay) => { events: { id: string; title: string; occ: ISODay; category: string | null; status: string }[]; tasks: Task[] }; onPick: (d: ISODay) => void }) {
  const p = parseDay(cur)!
  const first = makeDay(p.y, p.m, 1)!
  const start = addDays(first, -((weekday(first) + 5) % 7))
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i))
  const { events, tasks } = expand(days[0], days[41])
  const t = today()
  return (
    <div>
      <div class="cal-grid" style={{ marginBottom: '4px' }}>{['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d) => <div class="cal-dow">{d}</div>)}</div>
      <div class="cal-grid">
        {days.map((d) => {
          const ev = events.filter((e) => e.occ === d), tk = tasks.filter((x) => x.dueDate === d)
          return (
            <div class={`cal-cell ${d.slice(5, 7) !== cur.slice(5, 7) ? 'other' : ''} ${d === t ? 'today' : ''}`} onClick={() => onPick(d)} role="button" tabIndex={0} aria-label={`${frLong(d)} : ${ev.length} événement(s), ${tk.length} échéance(s)`}>
              <div class="d">{+d.slice(8)}</div>
              {ev.slice(0, 3).map((e) => <div class={`cal-ev ${e.status === 'CANCELLED' ? 'cancelled' : ''}`} style={{ '--c': category(e.category)?.color } as JSX.CSSProperties}>{e.title}</div>)}
              {tk.length > 0 && <div class="cal-ev" style={{ '--c': 'var(--orange)' } as JSX.CSSProperties}>☐ {tk.length} tâche(s)</div>}
              {ev.length > 3 && <div class="xs muted">+{ev.length - 3}</div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// --- Rappels ------------------------------------------------------------------------------------------------

export function Reminders() {
  useStore()
  const rs = list('reminders').sort((a, b) => a.trigger.localeCompare(b.trigger))
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  const active = rs.filter((r) => r.status === 'ACTIVE')
  return (
    <div class="page">
      <div class="page-head"><h1>Rappels</h1><Btn icon="plus" kind="primary" onClick={() => openSheet({ type: 'reminder', entityType: 'NONE', entityId: null, title: 'Rappel', reference: null })}>Rappel libre</Btn></div>
      <Notice icon="bell">
        Les rappels s'affichent quand SECTOR ONE est ouvert. Pour être averti <strong>même application fermée</strong>, ajoutez-les au calendrier de l'appareil (bouton 📅, fichier .ics avec alerte). Rien n'est envoyé sur internet.
        {perm !== 'granted' && perm !== 'unsupported' && <div style={{ marginTop: '8px' }}><Btn sm icon="bell" onClick={async () => setPerm(await askNotificationPermission() as NotificationPermission)}>Autoriser les notifications</Btn></div>}
        {active.length > 0 && <div style={{ marginTop: '8px' }}><Btn sm icon="calendar" onClick={() => downloadBlob(new Blob([remindersToICS(active)], { type: 'text/calendar' }), 'rappels-sectorone.ics')}>Ajouter les {active.length} rappels actifs au calendrier</Btn></div>}
      </Notice>
      {(['FIRED', 'ACTIVE', 'DONE', 'DISABLED'] as const).map((s) => {
        const items = rs.filter((r) => r.status === s)
        if (!items.length) return null
        return <div class="section"><h2>{{ FIRED: 'Délivrés – à traiter', ACTIVE: 'Programmés', DONE: 'Terminés', DISABLED: 'Désactivés' }[s]} ({items.length})</h2>
          <Card><div class="list">{items.map((r) => <div onClick={() => openTarget(r)}><ReminderRow r={r} /></div>)}</div></Card></div>
      })}
      {!rs.length && <Card><Empty icon="bell" title="Aucun rappel" /></Card>}
    </div>
  )
}

// --- Relances -----------------------------------------------------------------------------------------------

export function FollowUps() {
  useStore()
  const t = today()
  const [st, setSt] = useState<'WAITING' | 'ANSWERED' | 'CLOSED' | 'CANCELLED'>('WAITING')
  const fs = list('followUps').filter((f) => f.status === st).sort((a, b) => (a.nextDate ?? '9999').localeCompare(b.nextDate ?? '9999'))
  const log = (id: string, text: string, patch: Partial<ReturnType<typeof list<'followUps'>>[number]> = {}) => {
    const f = byId('followUps', id)!
    update('followUps', id, { ...patch, history: [...f.history, { at: new Date().toISOString(), text }] }, `Relance : ${text}`)
  }
  return (
    <div class="page">
      <div class="page-head"><h1>Relances</h1><Btn kind="primary" icon="plus" onClick={() => openSheet({ type: 'followup' })}>Nouvelle demande</Btn></div>
      <div style={{ marginBottom: '12px' }}><Seg value={st} options={[['WAITING', 'En attente'], ['ANSWERED', 'Réponse reçue'], ['CLOSED', 'Clôturées'], ['CANCELLED', 'Annulées']]} onChange={setSt} /></div>
      {fs.length ? <div class="col gap3">{fs.map((f) => (
        <Card>
          <div class="row between wrap">
            <div class="col" style={{ gap: '2px' }}><strong>{f.subject} <DemoBadge on={f.isDemo} /></strong><span class="small muted">{f.recipient || 'Destinataire non précisé'}{f.service ? ` · ${f.service}` : ''} · demandé le {frShort(f.requestDate)}</span></div>
            <div class="row wrap">{f.nextDate && f.status === 'WAITING' && <Badge tone={f.nextDate <= t ? 'orange' : 'yellow'} icon="↻">Relance {fmtDayNice(f.nextDate)}</Badge>}{f.caseId && <Btn sm kind="ghost" icon="folder" onClick={() => navigate(`/dossiers/${f.caseId}`)}>Dossier</Btn>}<Btn sm kind="ghost" icon="edit" title="Modifier" onClick={() => openSheet({ type: 'followup', id: f.id })} /></div>
          </div>
          {f.status === 'WAITING' && (
            <div class="row wrap" style={{ marginTop: '10px' }}>
              <Btn sm icon="check" onClick={() => { const txt = prompt('Réponse reçue (résumé facultatif) :') ?? ''; log(f.id, `Réponse reçue${txt ? ' : ' + txt : ''}`, { status: 'ANSWERED', nextDate: null }) }}>Réponse reçue</Btn>
              <Btn sm icon="reply" onClick={() => { const nd = addDays(t, 2); log(f.id, `Relance effectuée ; prochaine relance le ${frShort(nd)}`, { nextDate: nd }) }}>Relance effectuée (+2 j)</Btn>
              <Btn sm onClick={() => { const v = prompt('Nouvelle date de relance (AAAA-MM-JJ) :', f.nextDate ?? addDays(t, 3)); if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) log(f.id, `Nouvelle date de relance : ${frShort(v)}`, { nextDate: v }) }}>Nouvelle date</Btn>
              <Btn sm icon="bell" onClick={() => openSheet({ type: 'reminder', entityType: 'FOLLOWUP', entityId: f.id, title: `Relance : ${f.subject}`, reference: f.nextDate })}>Rappel</Btn>
              <Btn sm onClick={() => log(f.id, 'Demande clôturée', { status: 'CLOSED' })}>Clôturer</Btn>
              <Btn sm kind="danger" onClick={() => log(f.id, 'Demande annulée', { status: 'CANCELLED' })}>Annuler</Btn>
            </div>
          )}
          {f.status === 'ANSWERED' && <div class="row" style={{ marginTop: '10px' }}><Btn sm onClick={() => log(f.id, 'Demande clôturée', { status: 'CLOSED' })}>Clôturer</Btn><Btn sm onClick={() => log(f.id, 'Remise en attente', { status: 'WAITING' })}>Remettre en attente</Btn></div>}
          <details style={{ marginTop: '8px' }}><summary class="small muted">Historique des échanges ({f.history.length})</summary>
            <div class="list">{f.history.slice().reverse().map((h) => <div class="li" style={{ cursor: 'default' }}><span class="small grow">{h.text}</span><span class="xs muted">{fmtDateTime(h.at)}</span></div>)}</div>
          </details>
        </Card>
      ))}</div> : <Card><Empty icon="reply" title="Aucune demande dans cette liste" /></Card>}
      <p class="xs muted" style={{ marginTop: '10px' }}>Sans intégration de messagerie, l'application ne suppose jamais qu'une réponse a été reçue : c'est vous qui le renseignez.</p>
    </div>
  )
}

// --- Recherche --------------------------------------------------------------------------------------------------

export function Search() {
  useStore()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<string | null>(null)
  const dq = useDebounced(q, 150)
  const [hist, setHist] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('so-search') ?? '[]') } catch { return [] } })
  const hits = useMemo(() => searchAll(dq), [dq])
  const types = [...new Set(hits.map((h) => h.type))]
  const remember = (s: string) => { const h = [s, ...hist.filter((x) => x !== s)].slice(0, 8); setHist(h); try { localStorage.setItem('so-search', JSON.stringify(h)) } catch { /* ignore */ } }
  const shown = hits.filter((h) => !filter || h.type === filter)
  return (
    <div class="page" style={{ maxWidth: '900px' }}>
      <h1 style={{ marginBottom: '12px' }}>Recherche</h1>
      <TextInput value={q} onInput={setQ} placeholder="Nom de pilote, dossier, mot-clé… (accents et petites fautes tolérés)" autoFocus />
      {!q && hist.length > 0 && <div class="row wrap" style={{ marginTop: '10px' }}><span class="xs muted">Récent :</span>{hist.map((h) => <button class="chip" style={{ '--c': 'var(--accent)' } as JSX.CSSProperties} onClick={() => setQ(h)}>{h}</button>)}</div>}
      {types.length > 1 && <div class="row wrap" style={{ marginTop: '10px' }}><button class={`chip ${!filter ? 'on' : ''}`} style={{ '--c': 'var(--accent)' } as JSX.CSSProperties} onClick={() => setFilter(null)}>Tout ({hits.length})</button>{types.map((t) => <button class={`chip ${filter === t ? 'on' : ''}`} style={{ '--c': 'var(--accent)' } as JSX.CSSProperties} onClick={() => setFilter(t)}>{t} ({hits.filter((h) => h.type === t).length})</button>)}</div>}
      <div style={{ marginTop: '14px' }}>
        {dq.length >= 2 && shown.some((h) => h.type === 'Équipages') && (
          <div class="col" style={{ marginBottom: '12px' }}>
            {shown.filter((h) => h.type === 'Équipages').slice(0, 3).map((h) => { const p = byId('people', h.id); if (!p) return null; const st = pilotStatus(p, today()); return (
              <Card onClick={() => { remember(dq); navigate(h.route) }}>
                <div class="row between wrap"><strong style={{ fontSize: '1.1rem' }}><Icon name="person" size={18} /> {p.lastName} {p.firstName}</strong><span class="small muted">{[p.rank, p.employeeNumber, p.base].filter(Boolean).join(' · ')}</span></div>
                <div class="row wrap" style={{ marginTop: '8px' }}>
                  {st.lc ? <Badge tone={LINE_CHECK_STATUS[st.lc.status].tone} icon={LINE_CHECK_STATUS[st.lc.status].icon}>LC : {LINE_CHECK_STATUS[st.lc.status].label}{st.lc.lastCheck ? ` (dernier ${frShort(st.lc.lastCheck)})` : ''}</Badge> : <Badge tone="grey">LC : non suivi</Badge>}
                  <Badge tone={st.nextSim ? 'blue' : 'grey'} icon="◷">Simu : {st.nextSim ? `${frShort(st.nextSim.date)} · ${st.nextSim.code}` : 'aucune séance prévue'}</Badge>
                  {st.tracks.map((x) => <Badge tone="violet">{x.type === 'EVAL' ? 'Vols éval.' : x.type === 'PL' ? 'PL' : 'Instruction ligne'} {x.steps.filter((s) => s.status === 'DONE').length}/{x.total}</Badge>)}
                  {st.overdue > 0 && <Badge tone="red" icon="⏰">{st.overdue} en retard</Badge>}
                  {st.cases.length > 0 && <Badge tone="grey">{st.cases.length} dossier(s)</Badge>}
                </div>
              </Card>
            ) })}
          </div>
        )}
        {dq.length >= 2 ? (shown.length ? <Card><div class="list">{shown.map((h) => <Row icon={h.icon} title={h.title} subtitle={<><Badge tone="grey">{h.type}</Badge>{h.date && <span>{fmtDayNice(h.date)}</span>}<span class="ellipsis">{h.snippet}</span></>} onClick={() => { remember(dq); navigate(h.route) }} />)}</div></Card>
          : <Card><Empty icon="search" title="Aucun résultat" /></Card>) : <p class="small muted">Tapez au moins 2 caractères. La recherche couvre dossiers, tâches, notes, transcriptions, personnel, agenda, relances, Line Checks, simulateur, suivis, cours, projets et documents.</p>}
      </div>
    </div>
  )
}

// --- Assistant (local, par règles) ----------------------------------------------------------------------------------

export function Assistant() {
  const [q, setQ] = useState('')
  const [log, setLog] = useState<{ q: string; a: Answer }[]>([])
  const send = (text: string) => { if (!text.trim()) return; setLog([...log, { q: text, a: ask(text, today()) }]); setQ('') }
  return (
    <div class="page" style={{ maxWidth: '860px' }}>
      <div class="page-head"><h1>Assistant</h1><Badge tone="grey" icon="⚙">Assistant local (règles) — sans IA</Badge></div>
      <Notice icon="info">L'assistant répond <strong>uniquement</strong> à partir des données enregistrées dans l'application, avec des liens vers les sources. Il n'invente rien et n'exécute aucune action.</Notice>
      <div class="col gap3" style={{ marginTop: '14px' }}>
        {log.map((x) => (
          <>
            <div class="card flat" style={{ alignSelf: 'flex-end', maxWidth: '80%', background: 'color-mix(in srgb, var(--accent) 14%, var(--card))' }}>{x.q}</div>
            <Card><p>{x.a.text}</p>{x.a.links.length > 0 && <div class="list" style={{ marginTop: '8px' }}>{x.a.links.map((l) => <Row icon="link" title={l.label} onClick={() => navigate(l.route)} />)}</div>}</Card>
          </>
        ))}
        {!log.length && <div class="row wrap">{SAMPLE_QUESTIONS.map((s) => <button class="chip" style={{ '--c': 'var(--accent)' } as JSX.CSSProperties} onClick={() => send(s)}>{s}</button>)}</div>}
      </div>
      <form class="row" style={{ marginTop: '16px', position: 'sticky', bottom: '90px' }} onSubmit={(e) => { e.preventDefault(); send(q) }}>
        <div class="grow"><TextInput value={q} onInput={setQ} placeholder="Posez une question sur vos données…" /></div><Btn kind="primary" type="submit" icon="chevron" title="Envoyer" />
      </form>
    </div>
  )
}

// --- Archives ---------------------------------------------------------------------------------------------------------

export function Archives() {
  useStore()
  const cases = list('cases').filter((c) => !isOpenCase(c.status)).sort((a, b) => (b.closedAt ?? b.updatedAt).localeCompare(a.closedAt ?? a.updatedAt))
  const tasks = list('tasks').filter((t) => t.archived)
  return (
    <div class="page">
      <h1 style={{ marginBottom: '14px' }}>Archives</h1>
      <div class="section"><h2>Dossiers clôturés, annulés ou archivés ({cases.length})</h2>
        <Card>{cases.length ? <div class="list">{cases.map((c) => <Row icon="archive" color={category(c.category)?.color} title={c.title} subtitle={<><CaseStatusBadge s={c.status} /><span>{c.closedAt ? fmtDateTime(c.closedAt) : ''}</span></>} onClick={() => navigate(`/dossiers/${c.id}`)} />)}</div> : <Empty icon="archive" title="Aucun dossier archivé" />}</Card>
      </div>
      <div class="section"><h2>Tâches archivées ({tasks.length})</h2>
        <Card>{tasks.length ? <div class="list">{tasks.map((x) => <Row icon="checkbox" title={x.title} right={<Btn sm onClick={() => update('tasks', x.id, { archived: false })}>Restaurer</Btn>} />)}</div> : <Empty icon="checkbox" title="Aucune tâche archivée" />}</Card>
      </div>
    </div>
  )
}

export { Check, Field, TextArea, PRIORITY }
