import { useState } from 'preact/hooks'
import { Btn, Card, Empty, Field, Notice, Row, Seg, Select, Sheet, TextArea, TextInput, confirmAction, fmtDateTime, today, toast, DemoBadge, Badge, CaseStatusBadge, category } from '../kit'
import { Icon } from '../icons'
import { byId, create, getBlob, getData, list, putBlob, remove, update, useStore, deleteBlob } from '../../store/store'
import { addDays, addMonths, frShort, makeDay, parseDay, MONTHS_DISPLAY, type ISODay } from '../../core/dates'
import { isOpenCase, isOpenTask, CASE_STATUS } from '../../core/model'
import { LINE_CHECK_STATUS } from '../../core/rules'
import { BarChart, ColumnChart } from './charts'
import { downloadBlob } from '../../store/backup'
import type { DocumentRef } from '../../store/types'

// --- Rapports ---------------------------------------------------------------------------------------

type Period = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom'

export function Reports() {
  useStore()
  const d = getData()
  const t = today()
  const [period, setPeriod] = useState<Period>('month')
  const [from, setFrom] = useState(addDays(t, -30)), [to, setTo] = useState(t)
  const p = parseDay(t)!
  const range: [ISODay, ISODay] = period === 'today' ? [t, t] : period === 'week' ? [addDays(t, -6), t] : period === 'month' ? [makeDay(p.y, p.m, 1)!, t]
    : period === 'quarter' ? [makeDay(p.y, Math.floor((p.m - 1) / 3) * 3 + 1, 1)!, t] : period === 'year' ? [makeDay(p.y, 1, 1)!, t] : [from, to]
  const inR = (iso: string | null | undefined) => !!iso && iso.slice(0, 10) >= range[0] && iso.slice(0, 10) <= range[1]
  const cases = list('cases'), tasks = list('tasks')
  const created = cases.filter((c) => inR(c.createdAt)), closed = cases.filter((c) => inR(c.closedAt))
  const doneTasks = tasks.filter((x) => inR(x.completedAt)), overdue = tasks.filter((x) => isOpenTask(x.status) && x.dueDate && x.dueDate < t)
  const swaps = list('simSwaps').filter((s) => inR(s.createdAt)).length + created.filter((c) => c.subcategory === 'Permutation').length
  const cancels = created.filter((c) => c.status === 'CANCELLED' || c.subcategory === 'Annulation').length + list('simSessions').filter((s) => s.status === 'CANCELLED' && inR(s.updatedAt)).length
  const resched = created.filter((c) => c.status === 'TO_RESCHEDULE' || c.subcategory === 'Reprogrammation').length + list('simSessions').filter((s) => s.status === 'TO_RESCHEDULE' && inR(s.updatedAt)).length
  const lcs = list('lineChecks'), notRec = lcs.filter((l) => l.status === 'LC_PAS').length
  const waiting = list('followUps').filter((f) => f.status === 'WAITING').length
  const projects = list('projects').filter((x) => x.status !== 'DONE').length
  const byCat = d.categories.map((c) => ({ label: c.name, value: created.filter((x) => x.category === c.code).length })).filter((x) => x.value > 0)
  const months = Array.from({ length: 6 }, (_, i) => addMonths(makeDay(p.y, p.m, 1)!, i - 5))
  const monthly = months.map((m) => ({ label: MONTHS_DISPLAY[+m.slice(5, 7) - 1].slice(0, 4), value: cases.filter((c) => c.createdAt.slice(0, 7) === m.slice(0, 7)).length }))
  const stats: [string, number, string][] = [['Dossiers créés', created.length, 'folder'], ['Dossiers clôturés', closed.length, 'check'], ['Tâches effectuées', doneTasks.length, 'checkbox'], ['Tâches en retard', overdue.length, 'clock'],
    ['Permutations', swaps, 'swap'], ['Annulations', cancels, 'x'], ['Reprogrammations', resched, 'refresh'], ['Contrôles suivis', lcs.length, 'seal'], ['Documents non reçus', notRec, 'doc'], ['Demandes en attente', waiting, 'reply'], ['Projets actifs', projects, 'hammer']]
  return (
    <div class="page">
      <div class="page-head"><h1>Rapports</h1><div class="row no-print"><Btn icon="print" onClick={() => print()}>Imprimer / PDF</Btn></div></div>
      <div class="print-only" style={{ marginBottom: '12px' }}><strong>{d.profile.headerLine || [d.profile.fullName, d.profile.jobTitle, d.profile.sector].filter(Boolean).join(' — ')}</strong><div>Rapport d'activité du {frShort(range[0])} au {frShort(range[1])}</div></div>
      <div class="row wrap no-print" style={{ marginBottom: '14px' }}>
        <Seg value={period} options={[['today', "Aujourd'hui"], ['week', '7 jours'], ['month', 'Ce mois'], ['quarter', 'Trimestre'], ['year', 'Année'], ['custom', 'Période']]} onChange={setPeriod} />
        {period === 'custom' && <><TextInput type="date" value={from} onInput={setFrom} /><TextInput type="date" value={to} onInput={setTo} /></>}
      </div>
      <div class="grid tight">{stats.map(([l, v, i]) => <div class="card stat"><span class="v">{v}</span><span class="l"><Icon name={i} />{l}</span></div>)}</div>
      <div class="grid" style={{ marginTop: '16px' }}>
        <Card title="Répartition des dossiers créés par catégorie" icon="chart">{byCat.length ? <BarChart data={byCat} unit="dossiers créés sur la période" /> : <Empty icon="chart" title="Aucun dossier créé sur la période" />}</Card>
        <Card title="Évolution mensuelle (dossiers créés)" icon="chart"><ColumnChart data={monthly} unit="dossiers créés par mois" /></Card>
        <Card title="Line Checks par statut" icon="seal">{lcs.length ? <BarChart data={Object.entries(LINE_CHECK_STATUS).map(([k, v]) => ({ label: v.label, value: lcs.filter((l) => l.status === k).length }))} unit="pilotes" /> : <Empty icon="seal" title="Aucun Line Check suivi" />}</Card>
        <Card title="Dossiers ouverts par statut" icon="folder"><BarChart data={Object.entries(CASE_STATUS).map(([k, v]) => ({ label: v.label, value: cases.filter((c) => c.status === k && isOpenCase(c.status)).length })).filter((x) => x.value)} unit="dossiers" /></Card>
      </div>
      <div class="section"><h2>Dossiers clôturés sur la période</h2>
        <Card>{closed.length ? <div class="list">{closed.map((c) => <Row icon="folder" color={category(c.category)?.color} title={c.title} subtitle={<><CaseStatusBadge s={c.status} /><span>{c.closedAt ? fmtDateTime(c.closedAt) : ''}</span></>} />)}</div> : <Empty icon="folder" title="Aucun" />}</Card>
      </div>
      <p class="xs muted" style={{ marginTop: '12px' }}>Les statistiques représentent uniquement les informations enregistrées dans l'application, et non l'intégralité de l'activité officielle de la compagnie. Pour un PDF : « Imprimer » puis « Enregistrer au format PDF ».</p>
    </div>
  )
}

// --- Documentation ----------------------------------------------------------------------------------

export function Documentation() {
  useStore()
  const [edit, setEdit] = useState<DocumentRef | 'new' | null>(null)
  const docs = list('documents').sort((a, b) => a.title.localeCompare(b.title))
  const open = async (x: DocumentRef) => {
    if (!x.attachmentId) return
    const b = await getBlob(x.attachmentId, x.attachmentName?.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream')
    if (!b) { toast('Pièce jointe manquante.'); return }
    const url = URL.createObjectURL(b)
    window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 120_000)
  }
  return (
    <div class="page">
      <div class="page-head"><h1>Documentation</h1><Btn kind="primary" icon="plus" onClick={() => setEdit('new')}>Document</Btn></div>
      <Notice icon="shield">Les documents importés restent chiffrés sur cet appareil. Ils sont des <strong>données de référence</strong> : ils ne modifient jamais le comportement de l'application, et aucune réponse réglementaire n'est générée sans source vérifiable.</Notice>
      <Card style={{ marginTop: '14px' }}>{docs.length ? <div class="list">{docs.map((x) => (
        <Row icon="doc" title={<>{x.title} <DemoBadge on={x.isDemo} /></>} onClick={() => setEdit(x)}
          subtitle={<>{x.type && <Badge tone="grey">{x.type}</Badge>}{x.edition && <span>Éd. {x.edition}</span>}{x.revision && <span>Rév. {x.revision}</span>}{x.date && <span>{frShort(x.date)}</span>}<Badge tone={x.status === 'IN_FORCE' ? 'green' : x.status === 'DRAFT' ? 'yellow' : 'grey'}>{x.status === 'IN_FORCE' ? 'En vigueur' : x.status === 'DRAFT' ? 'Projet' : 'Remplacé'}</Badge></>}
          right={x.attachmentId ? <Btn sm icon="eye" onClick={() => open(x)}>Ouvrir</Btn> : undefined} />
      ))}</div> : <Empty icon="doc" title="Aucun document">Ajoutez par exemple un extrait du MANEX D (PDF), avec son édition et sa révision.</Empty>}</Card>
      {edit && <DocSheet x={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function DocSheet({ x, onClose }: { x: DocumentRef | null; onClose: () => void }) {
  const [v, setV] = useState<DocumentRef>(() => x ? { ...x } : { id: '', createdAt: '', updatedAt: '', title: '', type: 'MANEX D', edition: '', revision: '', date: null, category: 'DOCUMENTATION', source: '', status: 'IN_FORCE', notes: '', attachmentId: null, attachmentName: null })
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<DocumentRef>) => setV({ ...v, ...p })
  const pick = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0]
    if (!f) return
    if (f.size > 40 * 1024 * 1024) { toast('Fichier trop volumineux (40 Mo maximum).'); return }
    setBusy(true)
    try { const id = await putBlob(await f.arrayBuffer()); if (v.attachmentId) await deleteBlob(v.attachmentId); set({ attachmentId: id, attachmentName: f.name, title: v.title || f.name.replace(/\.[^.]+$/, '') }) } finally { setBusy(false) }
  }
  const save = () => {
    if (x) update('documents', x.id, v, `Document modifié : ${v.title}`)
    else { const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = v; create('documents', rest) }
    onClose()
  }
  return (
    <Sheet title={x ? v.title : 'Nouveau document'} onClose={onClose}>
      <div class="form">
        <Field label="Titre" full><TextInput value={v.title} onInput={(t) => set({ title: t })} autoFocus /></Field>
        <Field label="Type"><Select value={v.type} options={['MANEX D', 'MANEX A', 'Syllabus', 'Programme', 'Note de service', 'Formulaire', 'Standardisation', 'Tableau de suivi', 'Autre'].map((t) => [t, t] as [string, string])} onChange={(t) => set({ type: t ?? 'Autre' })} /></Field>
        <Field label="Édition"><TextInput value={v.edition} onInput={(t) => set({ edition: t })} /></Field>
        <Field label="Révision"><TextInput value={v.revision} onInput={(t) => set({ revision: t })} /></Field>
        <Field label="Date"><TextInput type="date" value={v.date} onInput={(t) => set({ date: t || null })} /></Field>
        <Field label="Statut"><Select value={v.status} options={[['IN_FORCE', 'En vigueur'], ['DRAFT', 'Projet'], ['SUPERSEDED', 'Remplacé']]} onChange={(t) => set({ status: t ?? 'IN_FORCE' })} /></Field>
        <Field label="Source"><TextInput value={v.source} onInput={(t) => set({ source: t })} /></Field>
        <Field label="Notes" full><TextArea value={v.notes} onInput={(t) => set({ notes: t })} rows={2} /></Field>
        <div class="full"><label class="btn"><Icon name="upload" />{busy ? 'Chiffrement…' : v.attachmentName ?? 'Joindre un fichier (PDF…)'}<input type="file" class="sr-only" accept=".pdf,application/pdf,image/*,.docx,.xlsx,.csv,.txt" onChange={pick} /></label></div>
      </div>
      <div class="row between" style={{ marginTop: '16px' }}>
        {x ? <Btn kind="danger" icon="trash" onClick={async () => { if (confirmAction('Supprimer ce document et sa pièce jointe ?')) { if (x.attachmentId) await deleteBlob(x.attachmentId); remove('documents', x.id); onClose() } }}>Supprimer</Btn> : <span />}
        <div class="row"><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" onClick={save} disabled={!v.title.trim() || busy}>Enregistrer</Btn></div>
      </div>
    </Sheet>
  )
}

// Export CSV générique (tâches, dossiers).
export function exportCSV(kind: 'tasks' | 'cases') {
  const rows = kind === 'tasks'
    ? [['Titre', 'Statut', 'Priorité', 'Échéance', 'Dossier', 'Catégorie', 'Origine'], ...list('tasks').map((x) => [x.title, x.status, x.priority, x.dueDate ?? '', byId('cases', x.caseId)?.title ?? '', x.category ?? '', x.origin])]
    : [['Titre', 'Catégorie', 'Sous-catégorie', 'Statut', 'Priorité', 'Personnes', 'Événement', 'Échéance', 'Créé le'], ...list('cases').map((c) => [c.title, c.category, c.subcategory ?? '', CASE_STATUS[c.status].label, c.priority, c.people.join(', '), c.eventDate ?? '', c.dueDate ?? '', c.createdAt.slice(0, 10)])]
  const csv = '﻿' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n')
  downloadBlob(new Blob([csv], { type: 'text/csv' }), `sectorone-${kind === 'tasks' ? 'taches' : 'dossiers'}.csv`)
}

export { Row }
