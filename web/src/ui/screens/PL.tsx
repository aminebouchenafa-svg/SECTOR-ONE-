import { PersonPicker } from '../PersonPicker'
import { useState } from 'preact/hooks'
import type { JSX } from 'preact'
import { Badge, Btn, Card, Empty, Field, Notice, Seg, Select, Sheet, TextArea, TextInput, confirmAction, today, toast, DemoBadge } from '../kit'
import { Icon } from '../icons'
import { navigate } from '../router'
import { create, getData, list, mutate, remove, update, useStore } from '../../store/store'
import { frShort } from '../../core/dates'
import { DEFAULT_PL_THRESHOLDS, PL_STAGES, newPipeline, plCanAdvance, plNextAction, plProgress, type PlEvent, type PlPipeline, type PlStage } from '../../core/pl'
import { pal } from '../colors'
import type { Track } from '../../store/types'

// Instruction PL : leçons (25 ou 100 h) → check-nav & vol local → 5 vols d'évaluation → collège → sortie du secteur.

const STAGE_COLOR: Record<PlStage, string> = { PL: '#A970FF', CHECKNAV: '#3B9CFF', EVAL: '#FF9A1F', COLLEGE: '#F472B6', SORTIE: '#22C55E' }
const EV_STATUS: [PlEvent['status'], string][] = [['TODO', 'À programmer'], ['PLANNED', 'Programmé'], ['DONE', 'Effectué'], ['CANCELLED', 'Annulé']]
const th = () => getData().settings.plThresholds ?? DEFAULT_PL_THRESHOLDS
const pipe = (t: Track): PlPipeline => t.pl ?? newPipeline(th())
/** Leçons comptées : saisie simple (nombre + heures) si renseignée, sinon le détail leçon par leçon. */
export function lessonsOf(t: Track) {
  if (t.doneCount != null || t.hoursDone != null) {
    const n = t.doneCount ?? 0, h = t.hoursDone ?? 0
    const out: { status: 'DONE' | 'TODO'; hours: number }[] = Array.from({ length: n }, (_, i) => ({ status: 'DONE', hours: i === 0 ? h : 0 }))
    if (!n && h) out.push({ status: 'DONE', hours: h }) // heures sans séance comptée : compté comme 1 leçon pour les heures
    return out
  }
  return t.steps
}

/** Compteur avec boutons − / + (saisie directe possible). */
export function Counter({ value, onChange, step = 1, min = 0, label }: { value: number; onChange: (v: number) => void; step?: number; min?: number; label: string }) {
  return (
    <div class="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`${label} : moins`} onClick={() => onChange(Math.max(min, Math.round((value - step) * 10) / 10))}>−</button>
      <input class="input" type="number" inputMode="decimal" step={step} min={min} value={value} onChange={(e) => onChange(Math.max(min, Number((e.target as HTMLInputElement).value) || 0))} />
      <button type="button" aria-label={`${label} : plus`} onClick={() => onChange(Math.round((value + step) * 10) / 10)}>+</button>
    </div>
  )
}

/** Noms proposés : évaluateurs de l'année et pilotes marqués « instructeur ». */
function InstructorList({ id, evaluators }: { id: string; evaluators?: boolean }) {
  const ev = getData().settings.plEvaluators?.names ?? []
  const instr = list('people').filter((p) => p.instructor?.length).map((p) => `${p.lastName} ${p.firstName}`.trim())
  return <datalist id={id}>{[...new Set(evaluators ? [...ev, ...instr] : [...instr, ...ev])].map((n) => <option value={n} />)}</datalist>
}

export function PlTracks() {
  useStore()
  const [f, setF] = useState<'active' | PlStage | 'all'>('active')
  const [evOpen, setEvOpen] = useState(false)
  const items = list('tracks').filter((t) => t.type === 'PL').filter((t) => f === 'all' || (f === 'active' ? t.status === 'ACTIVE' : pipe(t).stage === f && t.status !== 'CANCELLED'))
  const ev = getData().settings.plEvaluators
  const add = () => {
    const n = th().lessons
    const x = create('tracks', { type: 'PL', person: '', program: 'Instruction PL', startDate: today(), instructor: '', total: n, steps: Array.from({ length: n }, (_, k) => ({ n: k + 1, date: null, instructor: '', status: 'TODO' as const, comment: '', hours: null })), difficulties: '', bilan: '', status: 'ACTIVE', pl: newPipeline(th()) } as Omit<Track, 'id' | 'createdAt' | 'updatedAt'>)
    navigate(`/suivi/pl/${x.id}`)
  }
  const all = list('tracks').filter((t) => t.type === 'PL' && t.status !== 'CANCELLED')
  return (
    <div class="page">
      <div class="page-head"><h1>Instruction PL</h1>
        <div class="row wrap"><Btn icon="people" onClick={() => setEvOpen(true)}>Évaluateurs {ev?.year ?? new Date().getFullYear()} ({ev?.names.length ?? 0})</Btn><Btn kind="primary" icon="plus" onClick={add}>Nouveau pilote en PL</Btn></div></div>
      <p class="small muted" style={{ marginBottom: '10px' }}>Parcours : {PL_STAGES.map((s) => s.label).join(' → ')}. Fin des leçons PL : {th().lessons} leçons ou {th().hours} heures (seuils indiqués par vous, modifiables dans Paramètres → Rappels et règles).</p>
      <div class="ck-hub" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', marginBottom: '14px' }}>
        {PL_STAGES.map((s) => { const n = all.filter((t) => pipe(t).stage === s.id && t.status === 'ACTIVE').length; return (
          <button class="ck-kpi" style={{ height: '78px', '--k': STAGE_COLOR[s.id] } as JSX.CSSProperties} onClick={() => setF(s.id)}><span><span class="l" style={{ fontSize: '.95rem' }}>{s.label}</span><span class="n" style={{ fontSize: '1.6rem' }}>{n}</span></span></button>) })}
      </div>
      <div style={{ marginBottom: '12px' }}><Seg value={f} options={[['active', 'En cours'], ...PL_STAGES.map((s) => [s.id, s.label] as [PlStage, string]), ['all', 'Tous']]} onChange={setF} /></div>
      {items.length ? <div class="grid">{items.map((t) => {
        const p = pipe(t), pr = plProgress(lessonsOf(t), th())
        return (
          <section class="card clickable" style={{ borderTop: `5px solid ${STAGE_COLOR[p.stage]}`, cursor: 'pointer' }} onClick={() => navigate(`/suivi/pl/${t.id}`)}>
            <div class="row between"><strong style={{ fontSize: '1.05rem' }}>{t.person || 'Pilote non renseigné'}</strong><DemoBadge on={t.isDemo} /></div>
            <div style={{ margin: '6px 0' }}><span class="chip on" style={{ '--c': STAGE_COLOR[p.stage] } as JSX.CSSProperties}>{PL_STAGES.find((s) => s.id === p.stage)!.label}</span>{t.status !== 'ACTIVE' && <> <Badge tone="grey">{t.status === 'FINISHED' ? 'Terminé' : t.status === 'PAUSED' ? 'En pause' : 'Annulé'}</Badge></>}</div>
            <div class="small">Leçons : <b>{pr.lessons}/{th().lessons}</b> · Heures : <b>{pr.hours}/{th().hours}</b></div>
            <Stepper stage={p.stage} small />
            <div class="xs muted" style={{ marginTop: '6px' }}>{plNextAction(p, lessonsOf(t), th())}</div>
          </section>
        )
      })}</div> : <Card><Empty icon="shield" title="Aucun pilote dans cette liste">Ajoutez un pilote en instruction PL.</Empty></Card>}
      <p class="xs muted" style={{ marginTop: '10px' }}>Suivi personnel : chaque passage d'étape est validé par vous. L'application ne déclare jamais un pilote apte ou qualifié.</p>
      {evOpen && <EvaluatorsSheet onClose={() => setEvOpen(false)} />}
    </div>
  )
}

function Stepper({ stage, small }: { stage: PlStage; small?: boolean }) {
  const idx = PL_STAGES.findIndex((s) => s.id === stage)
  return (
    <div class="pl-stepper" style={small ? { margin: '8px 0 0' } : undefined} aria-label={`Étape : ${PL_STAGES[idx].label}`}>
      {PL_STAGES.map((s, i) => <div class={`st ${i < idx ? 'done' : i === idx ? 'on' : ''}`} style={{ '--c': STAGE_COLOR[s.id] } as JSX.CSSProperties}><i>{i < idx ? '✓' : i + 1}</i>{!small && <span>{s.label}</span>}</div>)}
    </div>
  )
}

function EvaluatorsSheet({ onClose }: { onClose: () => void }) {
  const cur = getData().settings.plEvaluators
  const [year, setYear] = useState(String(cur?.year ?? new Date().getFullYear()))
  const [names, setNames] = useState((cur?.names ?? []).join('\n'))
  const save = () => {
    const n = [...new Set(names.split('\n').map((x) => x.trim()).filter(Boolean))]
    mutate((d) => { d.settings.plEvaluators = { year: Number(year) || new Date().getFullYear(), names: n } }, { entityType: 'settings', action: 'Évaluateurs PL', detail: `${n.length} évaluateur(s) pour ${year}` })
    onClose(); toast('Liste des évaluateurs enregistrée')
  }
  const instr = list('people').filter((p) => p.instructor?.length)
  return (
    <Sheet title="Instructeurs évaluateurs de l'année" onClose={onClose}>
      <div class="form">
        <Field label="Année"><TextInput type="number" value={year} onInput={setYear} /></Field>
        <Field label="Évaluateurs (un par ligne — 10 désignés chaque année)" full><TextArea value={names} onInput={setNames} rows={10} /></Field>
      </div>
      {instr.length > 0 && <><div class="small muted" style={{ margin: '10px 0 6px' }}>Ajouter un instructeur de la liste Équipages :</div>
        <div class="row wrap" style={{ gap: '6px' }}>{instr.map((p, i) => { const n = `${p.lastName} ${p.firstName}`.trim(); return <button class="chip" style={{ '--c': pal(i) } as JSX.CSSProperties} onClick={() => setNames((x) => (x.split('\n').includes(n) ? x : `${x.trim()}\n${n}`.trim()))}>{n}</button> })}</div></>}
      <div class="row" style={{ justifyContent: 'flex-end', marginTop: '14px' }}><Btn onClick={onClose}>Annuler</Btn><Btn kind="primary" onClick={save}>Enregistrer</Btn></div>
    </Sheet>
  )
}

function EventRow({ label, e, onChange, listId }: { label: string; e: PlEvent; onChange: (p: Partial<PlEvent>) => void; listId: string }) {
  return (
    <tr>
      <td><b>{label}</b></td>
      <td><input class="input" type="date" value={e.date ?? ''} onChange={(x) => { const v = (x.target as HTMLInputElement).value || null; onChange({ date: v, status: e.status === 'TODO' && v ? 'PLANNED' : e.status }) }} /></td>
      <td style={{ minWidth: '180px' }}><PersonPicker instructors value={e.instructor} onChange={(v) => onChange({ instructor: v })} extra={listId === 'pl-eval' ? getData().settings.plEvaluators?.names ?? [] : []} /></td>
      <td><select class="input" value={e.status} onChange={(x) => onChange({ status: (x.target as HTMLSelectElement).value as PlEvent['status'] })}>{EV_STATUS.map(([v, l]) => <option value={v}>{l}</option>)}</select></td>
      <td><input class="input" value={e.comment} onChange={(x) => onChange({ comment: (x.target as HTMLInputElement).value })} /></td>
    </tr>
  )
}

export function PlDetail({ t }: { t: Track }) {
  useStore()
  const T = th()
  const p = pipe(t)
  const pr = plProgress(lessonsOf(t), T)
  const set = (x: Partial<Track>) => update('tracks', t.id, x)
  const setP = (x: Partial<PlPipeline>) => set({ pl: { ...p, ...x } })
  const setStep = (k: number, x: Partial<Track['steps'][number]>) => set({ steps: t.steps.map((s, j) => (j === k ? { ...s, ...x } : s)) })
  const idx = PL_STAGES.findIndex((s) => s.id === p.stage)
  const advance = () => {
    const next = PL_STAGES[idx + 1]
    if (!next || !confirmAction(`Passer ${t.person || 'ce pilote'} à l'étape « ${next.label} » ?${plCanAdvance(p, lessonsOf(t), T) ? '' : '\n\nAttention : l’étape en cours ne semble pas terminée d’après les informations saisies.'}`)) return
    set({ pl: { ...p, stage: next.id } })
    toast(`Étape : ${next.label}`)
  }
  const back = () => { const prev = PL_STAGES[idx - 1]; if (prev && confirmAction(`Revenir à l'étape « ${prev.label} » ?`)) setP({ stage: prev.id }) }
  const addLesson = () => set({ total: t.steps.length + 1, steps: [...t.steps, { n: t.steps.length + 1, date: null, instructor: '', status: 'TODO', comment: '', hours: null }] })
  const exitDone = (kind: 'QT_ATR' | 'DE_NG') => {
    if (!confirmAction(`Enregistrer la sortie du secteur de ${t.person || 'ce pilote'} : ${kind === 'QT_ATR' ? 'QT ATR' : 'Direct Entry NG'} ? Le suivi sera marqué « terminé ».`)) return
    set({ status: 'FINISHED', pl: { ...p, stage: 'SORTIE', exit: { ...p.exit, kind, date: p.exit.date ?? today() } } })
  }
  return (
    <div class="page" style={{ maxWidth: '1100px' }}>
      <div class="page-head"><div class="row"><Btn icon="back" kind="ghost" title="Retour" onClick={() => history.back()} /><h1>{t.person || 'Nouveau pilote en PL'}</h1><DemoBadge on={t.isDemo} /></div><span class="small muted"><Icon name="shield" size={16} /> Instruction PL</span></div>
      <InstructorList id="pl-instr" /><InstructorList id="pl-eval" evaluators />
      <div class="col gap4">
        <section class="card">
          <Stepper stage={p.stage} />
          <Notice tone={plCanAdvance(p, lessonsOf(t), T) ? 'green' : 'blue'} icon={plCanAdvance(p, lessonsOf(t), T) ? 'check' : 'info'}>{plNextAction(p, lessonsOf(t), T)}</Notice>
          <div class="row wrap" style={{ marginTop: '10px' }}>
            {idx > 0 && <Btn kind="ghost" icon="back" onClick={back}>Étape précédente</Btn>}
            <span class="grow" />
            {idx < PL_STAGES.length - 1 && <Btn kind={plCanAdvance(p, lessonsOf(t), T) ? 'primary' : undefined} icon="chevron" onClick={advance}>Passer à : {PL_STAGES[idx + 1].label}</Btn>}
          </div>
        </section>
        <Card>
          <div class="form">
            <Field label="Pilote (choisir dans Équipages)"><PersonPicker value={t.person} onChange={(v) => set({ person: v })} /></Field>
            <Field label="Date de début du PL"><TextInput type="date" value={t.startDate} onInput={(v) => set({ startDate: v || null })} /></Field>
            <Field label="Instructeur PL (★ d'abord)"><PersonPicker instructors value={t.instructor} onChange={(v) => set({ instructor: v })} /></Field>
            <Field label="Statut du suivi"><Select value={t.status} options={[['ACTIVE', 'En cours'], ['PAUSED', 'En pause'], ['FINISHED', 'Terminé'], ['CANCELLED', 'Annulé']]} onChange={(v) => set({ status: v ?? 'ACTIVE' })} /></Field>
          </div>
        </Card>

        <Card title="1 · Leçons PL" icon="list">
          <div class="simple-bars">
            <div><span class="small">Séances</span><div class="tr"><div style={{ width: `${Math.min(100, (pr.lessons / T.lessons) * 100)}%`, background: STAGE_COLOR.PL }} /></div><b>{pr.lessons} / {T.lessons}</b></div>
            <div><span class="small">Heures de vol</span><div class="tr"><div style={{ width: `${Math.min(100, (pr.hours / T.hours) * 100)}%`, background: '#22D3EE' }} /></div><b>{pr.hours} / {T.hours} h</b></div>
          </div>
          <div class="form" style={{ marginTop: '10px' }}>
            <Field label="Séances PL effectuées"><Counter label="Séances" value={t.doneCount ?? t.steps.filter((x) => x.status === 'DONE').length} onChange={(v) => set({ doneCount: v, hoursDone: t.hoursDone ?? pr.hours })} /></Field>
            <Field label="Heures de vol PL"><Counter label="Heures" step={0.5} value={t.hoursDone ?? pr.hours} onChange={(v) => set({ hoursDone: v, doneCount: t.doneCount ?? pr.lessons })} /></Field>
          </div>
          {pr.reached && <Notice tone="green" icon="check">Seuil atteint ({pr.reason}) d'après les chiffres saisis.</Notice>}
          <details style={{ marginTop: '10px' }}><summary class="small muted">Détail leçon par leçon (facultatif)</summary>
          <div class="table-wrap" style={{ marginTop: '10px', maxHeight: '420px' }}><table class="table">
            <thead><tr><th>N°</th><th>Date</th><th>Instructeur</th><th>Heures</th><th>Statut</th><th>Commentaire</th></tr></thead>
            <tbody>{t.steps.map((s, k) => (
              <tr>
                <td><b>{s.n}</b></td>
                <td><input class="input" type="date" value={s.date ?? ''} onChange={(e) => { const v = (e.target as HTMLInputElement).value || null; setStep(k, { date: v, status: s.status === 'TODO' && v ? 'PLANNED' : s.status }) }} /></td>
                <td><input class="input" value={s.instructor} onChange={(e) => setStep(k, { instructor: (e.target as HTMLInputElement).value })} /></td>
                <td><input class="input" type="number" step="0.1" min="0" style={{ width: '80px' }} value={s.hours ?? ''} onChange={(e) => setStep(k, { hours: (e.target as HTMLInputElement).value === '' ? null : Number((e.target as HTMLInputElement).value) })} /></td>
                <td><select class="input" value={s.status} onChange={(e) => setStep(k, { status: (e.target as HTMLSelectElement).value as typeof s.status })}>{EV_STATUS.map(([v, l]) => <option value={v}>{l}</option>)}</select></td>
                <td><input class="input" value={s.comment} onChange={(e) => setStep(k, { comment: (e.target as HTMLInputElement).value })} /></td>
              </tr>
            ))}</tbody>
          </table></div>
          <p class="xs muted">Si vous renseignez les compteurs ci-dessus, ce sont eux qui comptent.</p>
          <Btn icon="plus" kind="ghost" onClick={addLesson}>Ajouter une leçon</Btn></details>
        </Card>

        <Card title="2 · Check-nav & vol local" icon="route">
          <Field label="Instructeur désigné par la NAC (★ d'abord)"><PersonPicker instructors value={p.nacInstructor} onChange={(v) => setP({ nacInstructor: v })} /></Field>
          <div class="table-wrap" style={{ marginTop: '10px' }}><table class="table">
            <thead><tr><th></th><th>Date</th><th>Instructeur</th><th>Statut</th><th>Commentaire</th></tr></thead>
            <tbody>
              <EventRow label="Check-nav" e={p.checkNav} listId="pl-instr" onChange={(x) => setP({ checkNav: { ...p.checkNav, instructor: p.checkNav.instructor || p.nacInstructor, ...x } })} />
              <EventRow label="Vol local" e={p.volLocal} listId="pl-instr" onChange={(x) => setP({ volLocal: { ...p.volLocal, instructor: p.volLocal.instructor || p.nacInstructor, ...x } })} />
            </tbody>
          </table></div>
        </Card>

        <Card title={`3 · Vols d'évaluation — ${p.evals.filter((e) => e.status === 'DONE').length}/${p.evals.length}`} icon="checklist">
          {!(getData().settings.plEvaluators?.names.length) && <Notice tone="orange" icon="people">Liste des évaluateurs de l'année non renseignée : ouvrez « Instruction PL » → « Évaluateurs ».</Notice>}
          <div class="table-wrap" style={{ marginTop: '8px' }}><table class="table">
            <thead><tr><th>Vol</th><th>Date</th><th>Instructeur évaluateur</th><th>Statut</th><th>Commentaire</th></tr></thead>
            <tbody>{p.evals.map((e, k) => <EventRow label={`Vol ${e.n}`} e={e} listId="pl-eval" onChange={(x) => setP({ evals: p.evals.map((y, j) => (j === k ? { ...y, ...x } : y)) })} />)}</tbody>
          </table></div>
        </Card>

        <Card title="4 · Collège" icon="people">
          <div class="form">
            <Field label="Date du collège"><TextInput type="date" value={p.college.date} onInput={(v) => setP({ college: { ...p.college, date: v || null, result: p.college.result ?? (v ? 'PENDING' : null) } })} /></Field>
            <Field label="Avis du collège (saisi par vous)"><Select value={p.college.result ?? ''} options={[['', '—'], ['PENDING', 'En attente'], ['FAVORABLE', 'Favorable'], ['DEFAVORABLE', 'Défavorable']]} onChange={(v) => setP({ college: { ...p.college, result: (v || null) as PlPipeline['college']['result'] } })} /></Field>
            <Field label="Commentaire" full><TextInput value={p.college.comment} onInput={(v) => setP({ college: { ...p.college, comment: v } })} /></Field>
          </div>
        </Card>

        <Card title="5 · Sortie du secteur" icon="plane">
          <div class="form">
            <Field label="Orientation"><Select value={p.exit.kind ?? ''} options={[['', '—'], ['QT_ATR', 'QT ATR'], ['DE_NG', 'Direct Entry NG']]} onChange={(v) => setP({ exit: { ...p.exit, kind: (v || null) as PlPipeline['exit']['kind'] } })} /></Field>
            <Field label="Date de sortie"><TextInput type="date" value={p.exit.date} onInput={(v) => setP({ exit: { ...p.exit, date: v || null } })} /></Field>
          </div>
          {t.status !== 'FINISHED' && p.stage === 'SORTIE' && <div class="row wrap" style={{ marginTop: '10px' }}><Btn kind="primary" onClick={() => exitDone('QT_ATR')}>Sortie : QT ATR</Btn><Btn kind="primary" onClick={() => exitDone('DE_NG')}>Sortie : Direct Entry NG</Btn></div>}
          {t.status === 'FINISHED' && p.exit.kind && <Notice tone="green" icon="check">Sorti du secteur : {p.exit.kind === 'QT_ATR' ? 'QT ATR' : 'Direct Entry NG'}{p.exit.date ? ` le ${frShort(p.exit.date)}` : ''}.</Notice>}
        </Card>

        <div class="grid">
          <Card title="Difficultés signalées" icon="alert"><TextArea value={t.difficulties} onInput={(v) => set({ difficulties: v })} rows={3} /></Card>
          <Card title="Bilan" icon="note"><TextArea value={t.bilan} onInput={(v) => set({ bilan: v })} rows={3} /></Card>
        </div>
        <div class="row between"><Btn kind="danger" icon="trash" onClick={() => { if (confirmAction('Supprimer ce suivi PL ?')) { remove('tracks', t.id); history.back() } }}>Supprimer</Btn></div>
        <Notice icon="shield">Suivi personnel. Les seuils, étapes et avis sont saisis par vous ; aucune aptitude ni qualification n'est déduite automatiquement.</Notice>
      </div>
    </div>
  )
}
