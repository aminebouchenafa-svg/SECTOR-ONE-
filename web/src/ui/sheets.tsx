import { useEffect, useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Btn, CategorySelect, Check, Field, Select, Sheet, TextArea, TextInput, confirmAction, toast, today } from './kit'
import { byId, create, getData, remove, update } from '../store/store'
import { CASE_STATUS, EVENT_KIND, PRIORITY, TASK_STATUS, type CaseStatus, type EventKind, type Priority, type TaskStatus } from '../core/model'
import type { CalEvent, FollowUp, Person, Task, TrainingCase } from '../store/types'
import { disableRemindersFor, shiftRelativeReminders } from '../services/factory'
import { REMINDER_PRESETS, relativeTrigger } from '../core/rules'
import { atTime, frShort } from '../core/dates'
import { uid } from '../core/text'

// Fenêtres d'édition partagées (création et modification).

export type SheetReq =
  | { type: 'task'; id?: string; preset?: Partial<Task> }
  | { type: 'case'; id?: string; preset?: Partial<TrainingCase> }
  | { type: 'event'; id?: string; preset?: Partial<CalEvent> }
  | { type: 'followup'; id?: string; preset?: Partial<FollowUp> }
  | { type: 'person'; id?: string; preset?: Partial<Person> }
  | { type: 'reminder'; entityType: 'CASE' | 'TASK' | 'EVENT' | 'FOLLOWUP' | 'NONE'; entityId: string | null; title: string; reference: string | null; refTime?: string | null }

let current: SheetReq | null = null
const ls = new Set<() => void>()
export function openSheet(r: SheetReq) { current = r; ls.forEach((l) => l()) }
export function closeSheet() { current = null; ls.forEach((l) => l()) }

export function SheetHost() {
  const [, set] = useState(0)
  useEffect(() => { const l = () => set((n) => n + 1); ls.add(l); return () => { ls.delete(l) } }, [])
  if (!current) return null
  const r = current
  switch (r.type) {
    case 'task': return <TaskSheet key={r.id ?? 'new'} id={r.id} preset={r.preset} />
    case 'case': return <CaseSheet key={r.id ?? 'new'} id={r.id} preset={r.preset} />
    case 'event': return <EventSheet key={r.id ?? 'new'} id={r.id} preset={r.preset} />
    case 'followup': return <FollowUpSheet key={r.id ?? 'new'} id={r.id} preset={r.preset} />
    case 'person': return <PersonSheet key={r.id ?? 'new'} id={r.id} preset={r.preset} />
    case 'reminder': return <ReminderSheet req={r} />
  }
}

const pri = Object.entries(PRIORITY).map(([k, v]) => [k, v.label]) as [Priority, string][]

function Actions({ onSave, onDelete, saveLabel = 'Enregistrer', disabled }: { onSave: () => void; onDelete?: () => void; saveLabel?: string; disabled?: boolean }) {
  return (
    <div class="row between" style={{ marginTop: '18px' }}>
      {onDelete ? <Btn kind="danger" icon="trash" onClick={onDelete}>Supprimer</Btn> : <span />}
      <div class="row"><Btn onClick={closeSheet}>Annuler</Btn><Btn kind="primary" onClick={onSave} disabled={disabled}>{saveLabel}</Btn></div>
    </div>
  )
}

// --- Tâche ----------------------------------------------------------------------------------

export const emptyTask = (p: Partial<Task> = {}): Omit<Task, 'id' | 'createdAt' | 'updatedAt'> => ({
  title: '', description: '', caseId: null, category: null, priority: 'NORMAL', status: 'TODO', startDate: null, dueDate: null, dueTime: null, completedAt: null,
  recurrence: 'NONE', subtasks: [], person: null, origin: 'EXPLICIT', listName: null, order: Date.now(), archived: false, ...p })

function TaskSheet({ id, preset }: { id?: string; preset?: Partial<Task> }) {
  const existing = id ? byId('tasks', id) : undefined
  const [t, setT] = useState(() => (existing ? { ...existing } : { ...emptyTask(preset) }) as Task)
  const [sub, setSub] = useState('')
  const set = (p: Partial<Task>) => setT({ ...t, ...p })
  const cases = getData().cases.filter((c) => !c.deleted && c.status !== 'ARCHIVED')
  const save = () => {
    if (!t.title.trim()) return
    const patch = { ...t, completedAt: t.status === 'DONE' ? t.completedAt ?? new Date().toISOString() : null }
    if (existing) update('tasks', existing.id, patch, `Tâche modifiée : ${t.title}`)
    else create('tasks', patch)
    closeSheet(); toast(existing ? 'Tâche enregistrée' : 'Tâche créée')
  }
  return (
    <Sheet title={existing ? 'Modifier la tâche' : 'Nouvelle tâche'} onClose={closeSheet}>
      <div class="form">
        <Field label="Titre" full><TextInput value={t.title} onInput={(v) => set({ title: v })} autoFocus placeholder="Ex. Appeler la programmation" /></Field>
        <Field label="Échéance"><TextInput type="date" value={t.dueDate} onInput={(v) => set({ dueDate: v || null })} /></Field>
        <Field label="Heure"><TextInput type="time" value={t.dueTime} onInput={(v) => set({ dueTime: v || null })} /></Field>
        <Field label="Début"><TextInput type="date" value={t.startDate} onInput={(v) => set({ startDate: v || null })} /></Field>
        <Field label="Priorité"><Select value={t.priority} options={pri} onChange={(v) => set({ priority: v ?? 'NORMAL' })} /></Field>
        <Field label="Statut"><Select value={t.status} options={Object.entries(TASK_STATUS).map(([k, v]) => [k, v.label]) as [TaskStatus, string][]} onChange={(v) => set({ status: v ?? 'TODO' })} /></Field>
        <Field label="Catégorie"><CategorySelect value={t.category} onChange={(v) => set({ category: v })} /></Field>
        <Field label="Dossier associé"><Select value={t.caseId} options={cases.map((c) => [c.id, c.title] as [string, string])} onChange={(v) => set({ caseId: v, category: t.category ?? (v ? byId('cases', v)?.category ?? null : null) })} allowEmpty="— Aucun —" /></Field>
        <Field label="Personne concernée"><TextInput value={t.person} onInput={(v) => set({ person: v || null })} /></Field>
        <Field label="Récurrence"><Select value={t.recurrence} options={[['NONE', 'Aucune'], ['DAILY', 'Chaque jour'], ['WEEKLY', 'Chaque semaine'], ['MONTHLY', 'Chaque mois']]} onChange={(v) => set({ recurrence: v ?? 'NONE' })} /></Field>
        <Field label="Liste personnalisée"><TextInput value={t.listName} onInput={(v) => set({ listName: v || null })} placeholder="Ex. Préparation audit" /></Field>
        <Field label="Description" full><TextArea value={t.description} onInput={(v) => set({ description: v })} rows={3} /></Field>
        <div class="full col">
          <span class="small muted" style={{ fontWeight: 600 }}>Sous-tâches</span>
          {t.subtasks.map((s, i) => (
            <div class="row">
              <Check checked={s.done} onChange={(v) => set({ subtasks: t.subtasks.map((x, j) => (j === i ? { ...x, done: v } : x)) })} label={s.title} />
              <Btn icon="x" sm kind="ghost" title="Retirer" onClick={() => set({ subtasks: t.subtasks.filter((_, j) => j !== i) })} />
            </div>
          ))}
          <form class="row" onSubmit={(e) => { e.preventDefault(); if (sub.trim()) { set({ subtasks: [...t.subtasks, { id: uid(), title: sub.trim(), done: false }] }); setSub('') } }}>
            <div class="grow"><TextInput value={sub} onInput={setSub} placeholder="Ajouter une sous-tâche" /></div><Btn icon="plus" type="submit" title="Ajouter" />
          </form>
          <ChecklistTemplatePicker onPick={(items) => set({ subtasks: [...t.subtasks, ...items.map((x) => ({ id: uid(), title: x, done: false }))] })} />
        </div>
      </div>
      <Actions onSave={save} disabled={!t.title.trim()} onDelete={existing ? () => { if (confirmAction('Supprimer cette tâche ?')) { remove('tasks', existing.id); closeSheet() } } : undefined} />
    </Sheet>
  )
}

function ChecklistTemplatePicker({ onPick }: { onPick: (items: string[]) => void }) {
  const tpls = getData().templates.filter((x) => !x.deleted)
  if (!tpls.length) return null
  return (
    <div class="row wrap">
      <span class="xs muted">Modèle de checklist :</span>
      {tpls.map((t) => <Btn sm onClick={() => onPick(t.items)}>{t.name}</Btn>)}
    </div>
  )
}

// --- Dossier ----------------------------------------------------------------------------------

export const emptyCase = (p: Partial<TrainingCase> = {}): Omit<TrainingCase, 'id' | 'createdAt' | 'updatedAt'> => ({
  title: '', description: '', summary: '', category: 'INFORMATIONS', subcategory: null, tags: [], people: [], eventDate: null, eventTime: null, dueDate: null,
  priority: 'NORMAL', status: 'TODO', closedAt: null, memoIds: [], history: [], progress: null, ...p })

function CaseSheet({ id, preset }: { id?: string; preset?: Partial<TrainingCase> }) {
  const existing = id ? byId('cases', id) : undefined
  const [c, setC] = useState(() => (existing ? { ...existing } : { ...emptyCase(preset) }) as TrainingCase)
  const [people, setPeople] = useState(c.people.join(', '))
  const [tags, setTags] = useState(c.tags.join(', '))
  const set = (p: Partial<TrainingCase>) => setC({ ...c, ...p })
  const cat = getData().categories.find((x) => x.code === c.category)
  const save = () => {
    if (!c.title.trim()) return
    const stamp = new Date().toISOString()
    const patch: TrainingCase = { ...c, people: people.split(',').map((x) => x.trim()).filter(Boolean), tags: tags.split(',').map((x) => x.trim()).filter(Boolean) }
    if (existing) {
      const hist = [...existing.history]
      if (existing.status !== patch.status) hist.push({ at: stamp, text: `Statut : ${CASE_STATUS[existing.status].label} → ${CASE_STATUS[patch.status].label}` })
      if (existing.eventDate !== patch.eventDate) hist.push({ at: stamp, text: `Date de l'événement : ${existing.eventDate ? frShort(existing.eventDate) : '—'} → ${patch.eventDate ? frShort(patch.eventDate) : '—'}` })
      if (existing.dueDate !== patch.dueDate) hist.push({ at: stamp, text: `Échéance : ${existing.dueDate ? frShort(existing.dueDate) : '—'} → ${patch.dueDate ? frShort(patch.dueDate) : '—'}` })
      patch.history = hist
      if (['DONE', 'CANCELLED', 'ARCHIVED'].includes(patch.status) && !patch.closedAt) patch.closedAt = stamp
      if (!['DONE', 'CANCELLED', 'ARCHIVED'].includes(patch.status)) patch.closedAt = null
      update('cases', existing.id, patch, `Dossier modifié : ${patch.title}`)
      const active = getData().reminders.filter((r) => r.entityId === existing.id && r.status === 'ACTIVE')
      // Séance annulée : proposer de désactiver les rappels (jamais automatiquement).
      if (patch.status === 'CANCELLED' && existing.status !== 'CANCELLED' && active.length && confirmAction(`Dossier annulé. Désactiver ses ${active.length} rappel(s) ?`)) disableRemindersFor(existing.id)
      // Date déplacée : proposer de recalculer les rappels relatifs.
      if (existing.eventDate && patch.eventDate && existing.eventDate !== patch.eventDate && active.some((r) => r.referenceDate === existing.eventDate)
        && confirmAction(`La date a changé. Recalculer les rappels relatifs (J-x) sur le ${frShort(patch.eventDate)} ?`)) shiftRelativeReminders(existing.id, existing.eventDate, patch.eventDate)
    } else {
      patch.history = [{ at: stamp, text: 'Créé manuellement' }]
      create('cases', patch)
    }
    closeSheet(); toast(existing ? 'Dossier enregistré' : 'Dossier créé')
  }
  return (
    <Sheet title={existing ? 'Modifier le dossier' : 'Nouveau dossier'} onClose={closeSheet} wide>
      <div class="form">
        <Field label="Titre" full><TextInput value={c.title} onInput={(v) => set({ title: v })} autoFocus /></Field>
        <Field label="Catégorie"><CategorySelect value={c.category} onChange={(v) => set({ category: v ?? 'INFORMATIONS', subcategory: null })} allowEmpty={undefined as unknown as string} /></Field>
        <Field label="Sous-catégorie"><Select value={c.subcategory} options={(cat?.subcategories ?? []).map((s) => [s, s] as [string, string])} onChange={(v) => set({ subcategory: v })} allowEmpty="—" /></Field>
        <Field label="Statut"><Select value={c.status} options={Object.entries(CASE_STATUS).map(([k, v]) => [k, v.label]) as [CaseStatus, string][]} onChange={(v) => set({ status: v ?? 'TODO' })} /></Field>
        <Field label="Priorité"><Select value={c.priority} options={pri} onChange={(v) => set({ priority: v ?? 'NORMAL' })} /></Field>
        <Field label="Date de l'événement"><TextInput type="date" value={c.eventDate} onInput={(v) => set({ eventDate: v || null })} /></Field>
        <Field label="Heure"><TextInput type="time" value={c.eventTime} onInput={(v) => set({ eventTime: v || null })} /></Field>
        <Field label="Échéance"><TextInput type="date" value={c.dueDate} onInput={(v) => set({ dueDate: v || null })} /></Field>
        <Field label="Personnes (séparées par des virgules)" full><TextInput value={people} onInput={setPeople} placeholder="Cdt Benali, Cdt Amrani" /></Field>
        <Field label="Étiquettes" full><TextInput value={tags} onInput={setTags} /></Field>
        <Field label="Description" full><TextArea value={c.description} onInput={(v) => set({ description: v })} /></Field>
        <Field label="Références documentaires / résumé" full><TextArea value={c.summary} onInput={(v) => set({ summary: v })} rows={2} /></Field>
      </div>
      <Actions onSave={save} disabled={!c.title.trim()} onDelete={existing ? () => { if (confirmAction('Supprimer ce dossier ? (Les tâches associées sont conservées.)')) { remove('cases', existing.id); closeSheet(); history.back() } } : undefined} />
    </Sheet>
  )
}

// --- Événement ----------------------------------------------------------------------------------

function EventSheet({ id, preset }: { id?: string; preset?: Partial<CalEvent> }) {
  const existing = id ? byId('events', id) : undefined
  const [e, setE] = useState<CalEvent>(() => (existing ? { ...existing } : { title: '', kind: 'OTHER', category: null, date: today(), startTime: null, endTime: null, location: '', status: 'PLANNED', caseId: null, person: null, notes: '', recurrence: 'NONE', ...preset } as CalEvent))
  const set = (p: Partial<CalEvent>) => setE({ ...e, ...p })
  const conflicts = getData().events.filter((x) => !x.deleted && x.id !== e.id && x.date === e.date && x.status === 'PLANNED' && e.startTime && x.startTime
    && (x.startTime < (e.endTime ?? '23:59')) && ((x.endTime ?? x.startTime) > e.startTime))
  const save = () => {
    if (!e.title.trim()) return
    if (existing) {
      update('events', existing.id, e, `Événement modifié : ${e.title}`)
      if (e.status === 'CANCELLED' && existing.status !== 'CANCELLED') {
        const n = getData().reminders.filter((r) => r.entityId === existing.id && r.status === 'ACTIVE').length
        if (n && confirmAction(`Événement annulé. Désactiver ses ${n} rappel(s) ?`)) disableRemindersFor(existing.id)
      }
    } else create('events', e)
    closeSheet(); toast('Événement enregistré')
  }
  return (
    <Sheet title={existing ? "Modifier l'événement" : 'Nouvel événement'} onClose={closeSheet}>
      <div class="form">
        <Field label="Titre" full><TextInput value={e.title} onInput={(v) => set({ title: v })} autoFocus /></Field>
        <Field label="Type"><Select value={e.kind} options={Object.entries(EVENT_KIND) as [EventKind, string][]} onChange={(v) => set({ kind: v ?? 'OTHER' })} /></Field>
        <Field label="Catégorie"><CategorySelect value={e.category} onChange={(v) => set({ category: v })} /></Field>
        <Field label="Date"><TextInput type="date" value={e.date} onInput={(v) => set({ date: v || today() })} /></Field>
        <Field label="Début"><TextInput type="time" value={e.startTime} onInput={(v) => set({ startTime: v || null })} /></Field>
        <Field label="Fin"><TextInput type="time" value={e.endTime} onInput={(v) => set({ endTime: v || null })} /></Field>
        <Field label="Lieu"><TextInput value={e.location} onInput={(v) => set({ location: v })} /></Field>
        <Field label="Statut"><Select value={e.status} options={[['PLANNED', 'Prévu'], ['DONE', 'Effectué'], ['CANCELLED', 'Annulé']]} onChange={(v) => set({ status: v ?? 'PLANNED' })} /></Field>
        <Field label="Récurrence"><Select value={e.recurrence} options={[['NONE', 'Aucune'], ['WEEKLY', 'Chaque semaine'], ['MONTHLY', 'Chaque mois']]} onChange={(v) => set({ recurrence: v ?? 'NONE' })} /></Field>
        <Field label="Personne"><TextInput value={e.person} onInput={(v) => set({ person: v || null })} /></Field>
        <Field label="Notes" full><TextArea value={e.notes} onInput={(v) => set({ notes: v })} rows={2} /></Field>
      </div>
      {conflicts.length > 0 && <p class="small" style={{ color: 'var(--orange)', marginTop: '10px' }}>⚠ Conflit horaire connu avec : {conflicts.map((x) => `${x.title} (${x.startTime})`).join(', ')}</p>}
      <p class="xs muted" style={{ marginTop: '8px' }}>L'agenda personnel ne constitue pas une programmation officielle de la compagnie.</p>
      <Actions onSave={save} disabled={!e.title.trim()} onDelete={existing ? () => { if (confirmAction('Supprimer cet événement ?')) { remove('events', existing.id); closeSheet() } } : undefined} />
    </Sheet>
  )
}

// --- Relance ------------------------------------------------------------------------------------

function FollowUpSheet({ id, preset }: { id?: string; preset?: Partial<FollowUp> }) {
  const existing = id ? byId('followUps', id) : undefined
  const [f, setF] = useState<FollowUp>(() => (existing ? { ...existing } : { subject: '', recipient: '', service: '', requestDate: today(), nextDate: null, status: 'WAITING', caseId: null, history: [], ...preset } as FollowUp))
  const set = (p: Partial<FollowUp>) => setF({ ...f, ...p })
  const save = () => {
    if (!f.subject.trim()) return
    if (existing) update('followUps', existing.id, f, `Relance modifiée : ${f.subject}`)
    else create('followUps', { ...f, history: [{ at: new Date().toISOString(), text: 'Demande enregistrée' }] })
    closeSheet(); toast('Relance enregistrée')
  }
  return (
    <Sheet title={existing ? 'Modifier la demande' : 'Nouvelle demande à suivre'} onClose={closeSheet}>
      <div class="form">
        <Field label="Objet" full><TextInput value={f.subject} onInput={(v) => set({ subject: v })} autoFocus placeholder="Ex. Confirmation de la permutation" /></Field>
        <Field label="Destinataire"><TextInput value={f.recipient} onInput={(v) => set({ recipient: v })} placeholder="Ex. Programmation" /></Field>
        <Field label="Service"><TextInput value={f.service} onInput={(v) => set({ service: v })} /></Field>
        <Field label="Date de la demande"><TextInput type="date" value={f.requestDate} onInput={(v) => set({ requestDate: v || today() })} /></Field>
        <Field label="Date de relance"><TextInput type="date" value={f.nextDate} onInput={(v) => set({ nextDate: v || null })} /></Field>
      </div>
      <p class="xs muted" style={{ marginTop: '8px' }}>Une demande envoyée n'est pas une action terminée : la réponse doit être renseignée par vous.</p>
      <Actions onSave={save} disabled={!f.subject.trim()} onDelete={existing ? () => { if (confirmAction('Supprimer cette demande ?')) { remove('followUps', existing.id); closeSheet() } } : undefined} />
    </Sheet>
  )
}

// --- Personne -------------------------------------------------------------------------------------

export const INSTR_QUALS = ['Instructeur', 'TRI', 'TRE', 'SFI', 'SFE', 'Instructeur PL', 'Instructeur sol']

function PersonSheet({ id, preset }: { id?: string; preset?: Partial<Person> }) {
  const existing = id ? byId('people', id) : undefined
  const [p, setP] = useState<Person>(() => (existing ? { ...existing } : { firstName: '', lastName: '', employeeNumber: '', rank: '', role: '', aircraftType: 'B737', contact: '', notes: '', tags: [], ...preset } as Person))
  const [tags, setTags] = useState(p.tags.join(', '))
  const set = (x: Partial<Person>) => setP({ ...p, ...x })
  const save = () => {
    if (!p.lastName.trim()) return
    const patch = { ...p, tags: tags.split(',').map((x) => x.trim()).filter(Boolean) }
    if (existing) update('people', existing.id, patch, `Fiche modifiée : ${p.lastName}`)
    else create('people', patch)
    closeSheet(); toast('Fiche enregistrée')
  }
  return (
    <Sheet title={existing ? 'Modifier la fiche' : 'Nouvelle fiche'} onClose={closeSheet}>
      <div class="form">
        <Field label="Nom"><TextInput value={p.lastName} onInput={(v) => set({ lastName: v })} autoFocus /></Field>
        <Field label="Prénom"><TextInput value={p.firstName} onInput={(v) => set({ firstName: v })} /></Field>
        <Field label="Grade"><Select value={p.rank === 'CDB' || p.rank === 'OPL' ? p.rank : ''} options={[['', '—'], ['CDB', 'CDB'], ['OPL', 'OPL']]} onChange={(v) => set({ rank: v ?? '' })} /></Field>
        <Field label="Fonction"><TextInput value={p.role} onInput={(v) => set({ role: v })} placeholder="Pilote, TRI, TRE…" /></Field>
        <Field label="Matricule (facultatif)"><TextInput value={p.employeeNumber} onInput={(v) => set({ employeeNumber: v })} /></Field>
        <Field label="Type avion"><TextInput value={p.aircraftType} onInput={(v) => set({ aircraftType: v })} /></Field>
        <Field label="Base"><TextInput value={p.base ?? ''} onInput={(v) => set({ base: v })} /></Field>
        <Field label="Contact professionnel (facultatif)" full><TextInput value={p.contact} onInput={(v) => set({ contact: v })} /></Field>
        <div class="full card flat" style={{ padding: '10px 12px' }}>
          <div class="small" style={{ fontWeight: 700, marginBottom: '6px' }}>Instructeur</div>
          <div class="row wrap" style={{ gap: '6px' }}>{INSTR_QUALS.map((q) => { const on = (p.instructor ?? []).includes(q); return <button type="button" class={`chip ${on ? 'on' : ''}`} style={{ '--c': '#22C55E' } as JSX.CSSProperties} aria-pressed={on} onClick={() => set({ instructor: on ? (p.instructor ?? []).filter((x) => x !== q) : [...(p.instructor ?? []), q] })}>{on ? '✓ ' : ''}{q}</button> })}</div>
          <div class="small" style={{ fontWeight: 700, margin: '10px 0 6px' }}>CBTA</div>
          <Check checked={!!p.cbta} onChange={(v) => set({ cbta: v })} label="CBTA (oui)" />
        </div>
        <Field label="Étiquettes" full><TextInput value={tags} onInput={setTags} placeholder="Candidat TRI, …" /></Field>
        <Field label="Notes" full><TextArea value={p.notes} onInput={(v) => set({ notes: v })} /></Field>
      </div>
      <p class="xs muted" style={{ marginTop: '8px' }}>N'enregistrez pas de données médicales ni d'informations personnelles inutiles.</p>
      <Actions onSave={save} disabled={!p.lastName.trim()} onDelete={existing ? () => { if (confirmAction('Supprimer cette fiche ?')) { remove('people', existing.id); closeSheet(); history.back() } } : undefined} />
    </Sheet>
  )
}

// --- Rappel ---------------------------------------------------------------------------------------

function ReminderSheet({ req }: { req: Extract<SheetReq, { type: 'reminder' }> }) {
  const d = getData()
  const [date, setDate] = useState(req.reference ?? today())
  const [time, setTime] = useState(`${String(d.settings.defaultReminderHour).padStart(2, '0')}:00`)
  const add = (trigger: Date, offsetDays: number | null, offsetHours: number | null, ref: string | null) => {
    create('reminders', { title: req.title, entityType: req.entityType, entityId: req.entityId, trigger: trigger.toISOString(), referenceDate: ref, offsetDays, offsetHours, status: 'ACTIVE' })
    toast(`Rappel programmé le ${trigger.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}`)
  }
  const opts = { defaultHour: d.settings.defaultReminderHour, defaultMinute: 0 }
  return (
    <Sheet title="Ajouter un rappel" onClose={closeSheet}>
      <div class="col gap3">
        <span class="small muted">{req.title}</span>
        {req.reference && (
          <div class="col">
            <span class="small" style={{ fontWeight: 600 }}>Par rapport au {frShort(req.reference)}</span>
            <div class="row wrap">{REMINDER_PRESETS.map((p) => <Btn sm onClick={() => add(relativeTrigger(req.reference!, req.refTime ?? null, p.offsetDays, p.offsetHours, null, opts), p.offsetDays, p.offsetHours, req.reference)}>{p.label}</Btn>)}</div>
          </div>
        )}
        <div class="row wrap">
          <Btn sm onClick={() => add(new Date(Date.now() + 3_600_000), null, null, null)}>Dans une heure</Btn>
          <Btn sm onClick={() => { const x = new Date(); x.setDate(x.getDate() + 1); x.setHours(opts.defaultHour, 0, 0, 0); add(x, null, null, null) }}>Demain</Btn>
          <Btn sm onClick={() => { const x = new Date(); x.setDate(x.getDate() + 3); x.setHours(opts.defaultHour, 0, 0, 0); add(x, null, null, null) }}>Dans 3 jours</Btn>
        </div>
        <div class="form">
          <Field label="Date précise"><TextInput type="date" value={date} onInput={setDate} /></Field>
          <Field label="Heure"><TextInput type="time" value={time} onInput={setTime} /></Field>
        </div>
        <Btn kind="primary" onClick={() => { const [h, m] = time.split(':').map(Number); add(atTime(date, h || 0, m || 0), null, null, null); closeSheet() }}>Programmer ce rappel</Btn>
      </div>
    </Sheet>
  )
}
