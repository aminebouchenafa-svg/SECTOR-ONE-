import { useEffect, useRef, useState } from 'preact/hooks'
import { category, Badge, Btn, Card, CategoryChip, CategorySelect, Check, Empty, Field, MemoStatusBadge, Notice, Row, Select, TextArea, TextInput, confirmAction, fmtDateTime, fmtDayNice, relTime, toast, DemoBadge, Seg } from '../kit'
import { Icon } from '../icons'
import { navigate, type Route } from '../router'
import { byId, create, getBlob, getData, list, mutate, putBlob, remove, update, useStore, deleteBlob } from '../../store/store'
import { Recorder, LiveTranscriber, speechSupported, getDraft, clearDraft } from '../../services/audio'
import { RuleBasedAnalyzer } from '../../core/analyzer'
import { contextFor, frShort } from '../../core/dates'
import { matchCases, reminderTrigger } from '../../core/rules'
import { validateAnalysis } from '../../core/validate'
import { CASE_STATUS, PRIORITY, type AnalysisItem, type AnalysisResult, type CaseStatus, type Priority } from '../../core/model'
import { applyItem, defaultDecision, markMemo, type ItemDecision } from '../../services/factory'
import type { Memo } from '../../store/types'
import type { JSX } from 'preact'
import { catIcon } from './Phone'

// --- Enregistrement ---------------------------------------------------------------------------

export function RecordScreen({ route }: { route: Route }) {
  const d = useStore()
  const rec = useRef<Recorder | null>(null)
  const stt = useRef<LiveTranscriber | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'idle' | 'recording' | 'paused' | 'saving'>('idle')
  const [secs, setSecs] = useState(0)
  const [live, setLive] = useState('')
  const [err, setErr] = useState('')
  const [mode, setMode] = useState<'voice' | 'text'>('voice')
  const [text, setText] = useState('')
  const useSpeech = d.settings.speechConsent && speechSupported()

  useEffect(() => {
    if (route.query.get('recover') === '1') void recover()
    return () => { if (rec.current && rec.current.state !== 'idle') { stt.current?.stop(); rec.current.cancel() } }
  }, [])

  useEffect(() => {
    if (state !== 'recording' && state !== 'paused') return
    let raf = 0
    const tick = () => {
      setSecs(rec.current?.seconds ?? 0)
      const a = rec.current?.analyser, c = canvas.current
      if (a && c) {
        const ctx = c.getContext('2d')!
        const buf = new Uint8Array(a.frequencyBinCount)
        a.getByteTimeDomainData(buf)
        const w = (c.width = c.clientWidth * devicePixelRatio), h = (c.height = c.clientHeight * devicePixelRatio)
        ctx.clearRect(0, 0, w, h)
        const bars = 48, step = Math.floor(buf.length / bars)
        ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent2') || '#22D3EE'
        for (let i = 0; i < bars; i++) {
          let peak = 0
          for (let j = 0; j < step; j++) peak = Math.max(peak, Math.abs(buf[i * step + j] - 128))
          const bh = Math.max(3 * devicePixelRatio, (peak / 128) * h * (state === 'paused' ? 0.1 : 1))
          const bw = (w / bars) * 0.55
          ctx.fillRect(i * (w / bars) + (w / bars - bw) / 2, (h - bh) / 2, bw, bh)
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [state])

  async function start() {
    setErr('')
    // Premier enregistrement : on demande directement l'accord pour la transcription (une seule fois).
    let speech = useSpeech
    if (!speech && speechSupported() && !getData().settings.speechConsent && !getData().settings.speechAsked) {
      const ok = confirmAction("Transcription automatique de vos mémos ?\n\nPour classer vos mémos tout seuls (simulateur, Line Check, rappels…), l'application doit transformer votre voix en texte. Pendant l'enregistrement, la voix passe par le service de dictée d'Apple (Safari). L'audio original reste chiffré sur l'appareil.\n\nOK = activer · Annuler = enregistrer sans transcription (vous pourrez dicter le texte ensuite).")
      mutate((x) => { x.settings.speechAsked = true; if (ok) x.settings.speechConsent = true })
      speech = ok
    }
    try {
      const r = new Recorder()
      await r.start()
      rec.current = r
      if (speech) {
        const s = new LiveTranscriber(d.settings.speechLang, () => setLive((s.finalText + ' ' + s.interim).trim() + (s.error ? `\n⚠ ${s.error}` : '')))
        s.start(); stt.current = s
      }
      setState('recording')
      navigator.vibrate?.(15)
    } catch (e) {
      const m = (e as Error).name === 'NotAllowedError' ? "Accès au micro refusé. Autorisez le micro pour ce site dans les réglages du navigateur. Vous pouvez aussi écrire votre mémo." : (e as Error).message
      setErr(m)
    }
  }

  async function stop() {
    if (!rec.current) return
    setState('saving')
    try {
      const transcript = stt.current?.stop() ?? ''
      const out = await rec.current.stop()
      const audioId = await putBlob(await out.blob.arrayBuffer())
      const memo = create('memos', newMemo({ source: 'VOICE', audioId, audioMime: out.mime, durationSec: out.seconds, recordedAt: rec.current.startedAt, rawTranscript: transcript,
        status: transcript ? 'TRANSCRIBED' : 'RECORDED', history: [{ at: new Date().toISOString(), text: `Enregistré (${out.seconds} s)${transcript ? ', transcription du navigateur' : ''}` }] }))
      await clearDraft()
      navigator.vibrate?.([10, 40, 10])
      toast(transcript ? 'Mémo enregistré — analyse en cours' : 'Mémo enregistré (sans texte)')
      navigate(`/memos/${memo.id}${transcript ? '?analyze=1' : '?dicter=1'}`, true)
    } catch (e) { setErr(`Erreur d'enregistrement : ${(e as Error).message}. Le brouillon audio est conservé.`); setState('idle') }
  }

  async function recover() {
    const dr = await getDraft()
    if (!dr) { toast('Aucun enregistrement à récupérer.'); return }
    const audioId = await putBlob(await dr.blob.arrayBuffer())
    const memo = create('memos', newMemo({ source: 'VOICE', audioId, audioMime: dr.meta.mime, durationSec: dr.meta.durationSec, recordedAt: dr.meta.startedAt, status: 'RECORDED',
      history: [{ at: new Date().toISOString(), text: 'Récupéré après une interruption' }] }))
    await clearDraft()
    navigate(`/memos/${memo.id}`, true)
  }

  function saveText(analyze: boolean) {
    if (!text.trim()) return
    const memo = create('memos', newMemo({ source: 'TEXT', rawTranscript: text.trim(), status: 'TRANSCRIBED', history: [{ at: new Date().toISOString(), text: 'Saisi au clavier' }] }))
    navigate(`/memos/${memo.id}${analyze ? '?analyze=1' : ''}`, true)
  }

  const mm = String(Math.floor(secs / 60)).padStart(2, '0'), ss = String(secs % 60).padStart(2, '0')
  return (
    <div class="page" style={{ maxWidth: '800px' }}>
      <div class="page-head"><h1>Nouveau mémo</h1>{state === 'idle' && <Seg value={mode} options={[['voice', 'Voix'], ['text', 'Texte']]} onChange={setMode} label="Mode de saisie" />}</div>
      {mode === 'voice' ? (
        <Card>
          <div class="recorder">
            <span class="small muted">{state === 'idle' ? 'Parlez librement : plusieurs sujets possibles, aucune catégorie à choisir.' : state === 'paused' ? 'En pause' : state === 'saving' ? 'Enregistrement…' : 'Enregistrement en cours'}</span>
            <div class="rec-time" aria-live="off">{mm}:{ss}</div>
            <canvas ref={canvas} class="wave" aria-hidden="true" />
            {state === 'idle' && <button class="rec-btn" onClick={start} aria-label="Commencer l'enregistrement"><Icon name="mic" /></button>}
            {(state === 'recording' || state === 'paused') && (
              <div class="row wrap" style={{ justifyContent: 'center' }}>
                <Btn icon="x" onClick={() => { if (confirmAction('Annuler cet enregistrement ? L’audio ne sera pas conservé.')) { stt.current?.stop(); rec.current?.cancel(); setState('idle'); setSecs(0); setLive('') } }}>Annuler</Btn>
                {state === 'recording'
                  ? <Btn icon="pause" onClick={() => { rec.current?.pause(); stt.current?.pause(); setState('paused') }}>Pause</Btn>
                  : <Btn icon="play" onClick={() => { rec.current?.resume(); stt.current?.resume(); setState('recording') }}>Reprendre</Btn>}
                <button class={`rec-btn ${state === 'recording' ? 'live' : ''}`} style={{ width: '72px', height: '72px' }} onClick={stop} aria-label="Arrêter et enregistrer"><Icon name="stop" /></button>
              </div>
            )}
            {useSpeech && state !== 'idle' && <div class="live-text" aria-live="polite">{live || <span class="muted">Transcription en direct…</span>}</div>}
            {err && <Notice tone="red" icon="alert">{err}</Notice>}
          </div>
          {!useSpeech && state === 'idle' && <SpeechConsentCard />}
        </Card>
      ) : (
        <Card>
          <Field label="Votre mémo"><TextArea value={text} onInput={setText} rows={9} placeholder="Ex. Simulateur, appeler la programmation demain à 10 heures. Ensuite, récupérer le Line Check du commandant X avant vendredi…" /></Field>
          <div class="row" style={{ marginTop: '12px', justifyContent: 'flex-end' }}>
            <Btn onClick={() => saveText(false)} disabled={!text.trim()}>Enregistrer sans analyser</Btn>
            <Btn kind="primary" icon="wand" onClick={() => saveText(true)} disabled={!text.trim()}>Enregistrer et analyser</Btn>
          </div>
        </Card>
      )}
    </div>
  )
}

export function newMemo(p: Partial<Memo>): Omit<Memo, 'id' | 'createdAt' | 'updatedAt'> {
  const now = new Date()
  return { title: `Mémo du ${now.toLocaleDateString('fr-FR')} à ${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, source: 'VOICE', audioId: null, audioMime: null,
    durationSec: 0, recordedAt: now.toISOString(), rawTranscript: '', correctedTranscript: '', summary: '', status: 'RECORDED', analysis: null, caseIds: [], error: null, history: [], ...p }
}

// --- Boîte de réception / liste des mémos --------------------------------------------------------------

export function MemoList({ inbox }: { inbox: boolean }) {
  useStore()
  const memos = list('memos').filter((m) => !inbox || !['VALIDATED', 'KEPT_WITHOUT_ANALYSIS'].includes(m.status)).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
  return (
    <div class="page">
      <div class="page-head"><h1>{inbox ? 'Boîte de réception' : 'Mémos vocaux'}</h1><Btn kind="mic" icon="mic" onClick={() => navigate('/enregistrer')}>Nouveau mémo</Btn></div>
      {inbox && <p class="small muted" style={{ marginBottom: '12px' }}>Mémos non analysés, non classés ou en attente de validation.</p>}
      <Card>
        {memos.length ? <div class="list">{memos.map((m) => (
          <Row icon={m.source === 'VOICE' ? 'mic' : 'note'} title={<>{m.title} <DemoBadge on={m.isDemo} /></>} onClick={() => navigate(`/memos/${m.id}`)}
            subtitle={<><MemoStatusBadge s={m.status} /><span>{relTime(m.recordedAt)}</span>{m.durationSec > 0 && <span>· {Math.round(m.durationSec)} s</span>}{m.caseIds.length > 0 && <span>· {m.caseIds.length} dossier(s)</span>}</>} />
        ))}</div> : <Empty icon="inbox" title={inbox ? 'Rien à traiter' : 'Aucun mémo'}>Appuyez sur le micro pour enregistrer.</Empty>}
      </Card>
    </div>
  )
}

// --- Détail d'un mémo -----------------------------------------------------------------------------------

export function MemoDetail({ id, route }: { id: string; route: Route }) {
  useStore()
  const m = byId('memos', id)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [text, setText] = useState(m ? (m.correctedTranscript || m.rawTranscript) : '')
  const [title, setTitle] = useState(m?.title ?? '')
  useEffect(() => {
    let url: string | null = null
    if (m?.audioId) void getBlob(m.audioId, m.audioMime ?? 'audio/webm').then((b) => { if (b) { url = URL.createObjectURL(b); setAudioUrl(url) } })
    if (m && route.query.get('analyze') === '1' && m.status === 'TRANSCRIBED') {
      analyze(m, m.rawTranscript)
      setTimeout(() => document.getElementById('memo-review')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350)
    }
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [id])
  if (!m) return <div class="page"><Empty title="Mémo introuvable" /></div>

  const dirty = text !== (m.correctedTranscript || m.rawTranscript) || title !== m.title
  const saveText = () => {
    update('memos', m.id, { title, correctedTranscript: text !== m.rawTranscript ? text : '', status: m.status === 'RECORDED' && text.trim() ? 'TRANSCRIBED' : m.status,
      history: [...m.history, { at: new Date().toISOString(), text: 'Texte corrigé' }] }, 'Transcription corrigée')
    toast('Texte enregistré')
  }
  return (
    <div class="page" style={{ maxWidth: '1000px' }}>
      <div class="page-head">
        <div class="row grow" style={{ minWidth: 0 }}><Btn icon="back" kind="ghost" title="Retour" onClick={() => history.back()} /><h1 class="ellipsis" style={{ fontSize: '1.3rem' }}>{m.title}</h1><DemoBadge on={m.isDemo} /></div>
        <MemoStatusBadge s={m.status} />
      </div>
      <div class="col gap4">
        <Card title="Mémo" icon={m.source === 'VOICE' ? 'mic' : 'note'}>
          <div class="col gap3">
            <Field label="Titre"><TextInput value={title} onInput={setTitle} /></Field>
            <span class="small muted">Créé : {fmtDateTime(m.recordedAt)} — les dates relatives (« demain », « vendredi ») sont calculées à partir de cette date.</span>
            {m.audioId && (audioUrl ? <audio controls src={audioUrl} style={{ width: '100%' }} /> : <span class="small muted">Chargement de l'audio…</span>)}
            {m.rawTranscript && m.correctedTranscript && <details><summary class="small">Transcription brute (originale)</summary><p class="small muted" style={{ whiteSpace: 'pre-wrap', marginTop: '6px' }}>{m.rawTranscript}</p></details>}
            <Field label={m.rawTranscript ? 'Texte (corrigeable)' : 'Texte du mémo — saisissez ou dictez avec le clavier (micro du clavier)'}>
              <textarea id="memo-text" class="input" rows={7} value={text} placeholder="Réécoutez l'audio et saisissez le contenu ici…" onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
                onBlur={(e) => { const v = (e.target as HTMLTextAreaElement).value.trim(); if (v && !m.analysis && m.status !== 'VALIDATED' && m.status !== 'KEPT_WITHOUT_ANALYSIS') { update('memos', m.id, { correctedTranscript: v !== m.rawTranscript ? v : '', status: 'TRANSCRIBED', history: [...m.history, { at: new Date().toISOString(), text: 'Texte dicté' }] }); analyze(byId('memos', m.id)!, v); setTimeout(() => document.getElementById('memo-review')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350) } }} />
            </Field>
            {!text.trim() && m.source === 'VOICE' && <div class="card flat" style={{ padding: '12px', borderLeft: '5px solid #FF9A1F' }}>
              <b>Dictez le texte de ce mémo</b>
              <p class="small muted" style={{ margin: '4px 0 10px' }}>Touchez le bouton, puis la touche 🎤 du clavier, et répétez votre mémo. Fermez le clavier : l'analyse se lance toute seule et propose dossiers, tâches et rappels.</p>
              <Btn kind="primary" icon="mic" onClick={() => { const el = document.getElementById('memo-text') as HTMLTextAreaElement | null; el?.focus(); el?.scrollIntoView({ block: 'center' }) }}>Dicter le texte</Btn>
            </div>}
            {!text.trim() && m.source === 'VOICE' && <NoTextHelp />}
            {m.error && <Notice tone="red" icon="alert">{m.error} — le mémo et son audio sont conservés ; vous pouvez corriger le texte et relancer l'analyse.</Notice>}
            <div class="row wrap">
              {dirty && <Btn icon="check" onClick={saveText}>Enregistrer le texte</Btn>}
              <Btn kind="primary" icon="wand" disabled={!text.trim()} onClick={() => { if (dirty) saveText(); analyze(byId('memos', m.id)!, text) }}>{m.analysis ? 'Relancer l’analyse' : 'Analyser'}</Btn>
              {m.status !== 'KEPT_WITHOUT_ANALYSIS' && m.status !== 'VALIDATED' && <Btn onClick={() => update('memos', m.id, { status: 'KEPT_WITHOUT_ANALYSIS' }, 'Mémo conservé sans analyse')}>Conserver sans analyse</Btn>}
              <span class="grow" />
              <Btn kind="danger" icon="trash" onClick={async () => {
                if (!confirmAction(`Supprimer définitivement ce mémo${m.audioId ? ' et son audio original' : ''} ? Les dossiers déjà créés sont conservés.`)) return
                if (m.audioId) await deleteBlob(m.audioId)
                remove('memos', m.id); navigate('/memos', true)
              }}>Supprimer</Btn>
            </div>
            <span class="xs muted">Moteur : Analyse locale (règles) — fonctionne hors connexion, sans IA ni envoi de données.</span>
          </div>
        </Card>
        {m.analysis && m.status === 'AWAITING_VALIDATION' && <div id="memo-review"><Review memo={m} result={m.analysis} /></div>}
        {m.caseIds.length > 0 && (
          <Card title="Dossiers créés ou mis à jour" icon="folder">
            <div class="list">{m.caseIds.map((cid) => { const c = byId('cases', cid); return c ? <Row icon="folder" title={c.title} subtitle={<CategoryChip code={c.category} />} onClick={() => navigate(`/dossiers/${c.id}`)} /> : null })}</div>
          </Card>
        )}
        <Card title="Historique" icon="clock">
          <div class="list">{m.history.slice().reverse().map((h) => <div class="li" style={{ cursor: 'default' }}><span class="small grow">{h.text}</span><span class="xs muted">{fmtDateTime(h.at)}</span></div>)}</div>
        </Card>
      </div>
    </div>
  )
}

function analyze(m: Memo, text: string) {
  const d = getData()
  try {
    const known = [...d.people.filter((p) => !p.deleted).map((p) => `${p.rank ? p.rank + ' ' : ''}${p.lastName}`.trim()), ...d.dictionary.filter((x) => x.kind === 'PERSON').map((x) => x.term)]
    const analyzer = new RuleBasedAnalyzer(contextFor(new Date(m.recordedAt)), { categories: d.categories, evaluationFlightsTotal: d.settings.evaluationFlightsTotal, knownPeople: known })
    const raw = analyzer.analyze(text)
    const res = validateAnalysis(raw, d.categories)
    const snapshots = list('cases').map((c) => ({ id: c.id, title: c.title, category: c.category, people: c.people, status: c.status }))
    for (const it of res.items) it.possibleExistingCaseIDs = matchCases(it, snapshots).map((x) => x.caseID)
    update('memos', m.id, { analysis: res, status: res.items.length ? 'AWAITING_VALIDATION' : 'TRANSCRIBED', error: null, summary: res.summary,
      history: [...m.history, { at: new Date().toISOString(), text: `Analyse locale : ${res.items.length} sujet(s) proposé(s)` }] }, 'Mémo analysé')
    if (!res.items.length) toast('Aucun contenu exploitable trouvé.')
  } catch (e) {
    update('memos', m.id, { status: 'ANALYSIS_FAILED', error: `Échec de l'analyse : ${(e as Error).message}` })
  }
}

// --- Validation de l'analyse ----------------------------------------------------------------------------

function Review({ memo, result }: { memo: Memo; result: AnalysisResult }) {
  const [items, setItems] = useState<AnalysisItem[]>(() => structuredClone(result.items))
  const [decs, setDecs] = useState<ItemDecision[]>(() => result.items.map((it) => ({ ...defaultDecision(it), targetCaseId: null })))
  const d = getData()
  const setItem = (i: number, p: Partial<AnalysisItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const setDec = (i: number, p: Partial<ItemDecision>) => setDecs(decs.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const [open, setOpen] = useState<number | null>(null)
  const accepted = decs.filter((x) => x.accept).length
  const validate = () => {
    const ids: string[] = []
    items.forEach((it, i) => { const id = applyItem(it, decs[i], memo); if (id) ids.push(id) })
    markMemo(memo.id, ids)
    toast(`${ids.length} dossier(s) créé(s) ou mis à jour`)
  }
  const opts = { defaultHour: d.settings.defaultReminderHour, defaultMinute: 0 }
  return (
    <div class="col gap4">
      <div class="col" style={{ alignItems: 'center', gap: '4px', textAlign: 'center' }}>
        <span style={{ color: '#FFC857', filter: 'drop-shadow(0 0 8px #FF8A00)' }}><Icon name="sparkles" size={40} /></span>
        <h2>Analyse des sujets</h2>
        <span class="small muted">{items.length} sujet(s) identifié(s) · Analyse locale (règles), sans IA</span>
      </div>
      <div>
        {items.map((it, i) => {
          const c = category(it.category)
          const sub = [it.subcategory, it.people.join(' / '), it.progress ? `${it.progress.completed}/${it.progress.total}` : null].filter(Boolean).join(' – ')
          return (
            <div class="ph-row" style={{ gridTemplateColumns: 'auto 1fr auto', opacity: decs[i].accept ? 1 : 0.55, outline: open === i ? '1.5px solid #3B82F6' : undefined }} onClick={() => setOpen(open === i ? null : i)} role="button" tabIndex={0}>
              <span class="ph-icon" style={{ '--c': c?.color } as JSX.CSSProperties}><Icon name={catIcon(it.category)} /></span>
              <span style={{ minWidth: 0 }}><b class="ellipsis" style={{ display: 'block' }}>{c?.name.split(' /')[0] ?? it.title}</b><span class="xs ellipsis" style={{ display: 'block', color: 'var(--text2)' }}>{it.title}{sub && sub !== it.title ? ` · ${sub}` : ''}</span></span>
              <button onClick={(e) => { e.stopPropagation(); setDec(i, { accept: !decs[i].accept }) }} aria-pressed={decs[i].accept} aria-label={decs[i].accept ? 'Ne pas créer ce sujet' : 'Créer ce sujet'}
                style={{ width: '30px', height: '30px', borderRadius: '50%', border: decs[i].accept ? 0 : '2px solid #64748B', background: decs[i].accept ? '#3B82F6' : 'transparent', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer', boxShadow: decs[i].accept ? '0 0 10px #3B82F6' : 'none' }}>{decs[i].accept && <Icon name="check" size={18} />}</button>
            </div>
          )
        })}
        <p class="xs muted" style={{ margin: '6px 2px 0' }}>Touchez un sujet pour vérifier ou modifier ses actions, dates et rappels. Actions dictées cochées ; suggestions décochées par défaut.</p>
      </div>
      <Btn kind="primary" block icon="check" disabled={!accepted} onClick={validate}>Valider et créer les dossiers ({accepted})</Btn>
      {items.map((it, i) => {
        if (open !== i) return null
        const dec = decs[i]
        const cands = it.possibleExistingCaseIDs.map((cid) => byId('cases', cid)).filter(Boolean)
        return (
          <Card class={dec.accept ? '' : 'flat'} style={{ opacity: dec.accept ? 1 : 0.6 }}>
            <div class="row between wrap" style={{ marginBottom: '10px' }}>
              <Check checked={dec.accept} onChange={(v) => setDec(i, { accept: v })} label={<strong>Sujet {i + 1}{it.kind === 'FOLLOW_UP' ? ' · Demande à suivre' : it.kind === 'INFORMATION' ? ' · Information' : ''}</strong>} />
              <CategoryChip code={it.category} />
            </div>
            {dec.accept && (
              <div class="col gap3">
                <div class="form">
                  <Field label="Titre" full><TextInput value={it.title} onInput={(v) => setItem(i, { title: v })} /></Field>
                  <Field label="Catégorie"><CategorySelect value={it.category} onChange={(v) => setItem(i, { category: v ?? 'INFORMATIONS' })} /></Field>
                  <Field label="Statut"><Select value={it.status} options={Object.entries(CASE_STATUS).map(([k, v]) => [k, v.label]) as [CaseStatus, string][]} onChange={(v) => setItem(i, { status: v ?? 'TODO' })} /></Field>
                  <Field label="Priorité"><Select value={it.priority} options={Object.entries(PRIORITY).map(([k, v]) => [k, v.label]) as [Priority, string][]} onChange={(v) => setItem(i, { priority: v ?? 'NORMAL' })} /></Field>
                  <Field label="Échéance"><TextInput type="date" value={it.deadline} onInput={(v) => setItem(i, { deadline: v || null })} /></Field>
                  <Field label="Personnes" full><TextInput value={it.people.join(', ')} onInput={(v) => setItem(i, { people: v.split(',').map((x) => x.trim()).filter(Boolean) })} /></Field>
                </div>
                {it.eventDates.length > 0 && <div class="small">Date(s) : <strong>{it.eventDates.map(frShort).join(' et ')}</strong>{it.eventTime ? ` à ${it.eventTime}` : ''} <Check checked={dec.createEvents} onChange={(v) => setDec(i, { createEvents: v })} label="Ajouter à l'agenda" /></div>}
                {it.progress && <div class="small">Progression déclarée : <strong>{it.progress.completed}/{it.progress.total}</strong> {it.people[0] && <Check checked={dec.createTrack} onChange={(v) => setDec(i, { createTrack: v })} label={`Mettre à jour le suivi de ${it.people[0]}`} />}</div>}
                {it.followUp && <div class="small">Demande à : <strong>{it.followUp.recipient ?? 'non précisé'}</strong>{it.followUp.followUpDate ? ` — relance le ${frShort(it.followUp.followUpDate)}` : ''}</div>}
                {it.ambiguities.length > 0 && <Notice tone="orange" icon="alert"><strong>À confirmer :</strong><ul style={{ margin: '4px 0 0', paddingLeft: '18px' }}>{it.ambiguities.map((a) => <li>{a}</li>)}</ul></Notice>}
                {it.tasks.length > 0 && (
                  <div class="col" style={{ gap: '2px' }}>
                    <span class="small" style={{ fontWeight: 600 }}>Actions</span>
                    {it.tasks.map((t, k) => (
                      <div class="row">
                        <Check checked={dec.taskIdx.has(k)} onChange={(v) => { const s = new Set(dec.taskIdx); if (v) s.add(k); else s.delete(k); setDec(i, { taskIdx: s }) }}
                          label={<>{t.title}{t.dueDate ? <span class="muted small"> · {fmtDayNice(t.dueDate)}</span> : ''}</>} />
                        <Badge tone={t.origin === 'EXPLICIT' ? 'blue' : 'violet'} icon={t.origin === 'EXPLICIT' ? '🎙' : '✦'}>{t.origin === 'EXPLICIT' ? 'Dictée' : 'Suggestion'}</Badge>
                      </div>
                    ))}
                  </div>
                )}
                {it.reminders.length > 0 && (
                  <div class="col" style={{ gap: '2px' }}>
                    <span class="small" style={{ fontWeight: 600 }}>Rappels proposés</span>
                    {it.reminders.map((r, k) => {
                      const trig = reminderTrigger(r, opts, it.eventDates[0] ?? null, it.eventTime)
                      return <Check checked={dec.reminderIdx.has(k) && !!trig} onChange={(v) => { const s = new Set(dec.reminderIdx); if (v) s.add(k); else s.delete(k); setDec(i, { reminderIdx: s }) }}
                        label={trig ? `${trig.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${r.type === 'RELATIVE' ? ` (J${(r.offsetDays ?? 0) >= 0 ? '+' : ''}${r.offsetDays ?? 0}${r.offsetHours ? ` ${r.offsetHours} h` : ''})` : ''}${r.type === 'FOLLOW_UP' ? ' — relance' : ''}` : 'Rappel sans date de référence : à préciser'} />
                    })}
                    <span class="xs muted">Heure par défaut : {d.settings.defaultReminderHour} h (modifiable dans Paramètres).</span>
                  </div>
                )}
                {cands.length > 0 && (
                  <div class="col" style={{ gap: '4px' }}>
                    <span class="small" style={{ fontWeight: 600 }}>Dossier existant possiblement concerné</span>
                    <label class="check"><input type="radio" name={`t${i}`} checked={!dec.targetCaseId} onChange={() => setDec(i, { targetCaseId: null })} />Créer un nouveau dossier</label>
                    {cands.map((c) => <label class="check"><input type="radio" name={`t${i}`} checked={dec.targetCaseId === c!.id} onChange={() => setDec(i, { targetCaseId: c!.id })} />Mettre à jour « {c!.title} » ({CASE_STATUS[c!.status].label})</label>)}
                    {dec.targetCaseId && <Check checked={dec.applyStatus} onChange={(v) => setDec(i, { applyStatus: v })} label={`Appliquer le statut « ${CASE_STATUS[it.status].label} »`} />}
                    <span class="xs muted">Aucune fusion automatique : l'historique du dossier est conservé.</span>
                  </div>
                )}
                <details><summary class="xs muted">Extrait source</summary><p class="small muted" style={{ marginTop: '4px' }}>{it.sourceExcerpt}</p></details>
              </div>
            )}
          </Card>
        )
      })}

    </div>
  )
}

/** Activation de la transcription automatique, avec explication (consentement explicite). */
export function SpeechConsentCard() {
  const d = useStore()
  if (!speechSupported()) return <Notice tone="orange" icon="alert">Ce navigateur ne propose pas la reconnaissance vocale : enregistrez le mémo, puis dictez le texte avec le <strong>micro du clavier</strong> de l'iPad (ou tapez-le). L'analyse se lance ensuite.</Notice>
  if (d.settings.speechConsent) return null
  const enable = () => {
    if (!confirmAction("Activer la transcription automatique ?\n\nPendant l'enregistrement, votre voix est envoyée au service de dictée d'Apple (Safari) ou de Google (Chrome / Edge) pour être convertie en texte. L'audio original reste aussi enregistré, chiffré, sur l'appareil.\n\nDésactivable à tout moment dans Paramètres → Confidentialité.")) return
    mutate((x) => { x.settings.speechConsent = true }, { entityType: 'settings', action: 'Consentement', detail: 'Transcription automatique activée' })
    toast('Transcription automatique activée')
  }
  return (
    <div class="card flat" style={{ padding: '14px 16px', marginTop: '12px', borderLeft: '5px solid #FF9A1F' }}>
      <div style={{ fontWeight: 700, marginBottom: '4px' }}>Pour que l'application classe vos mémos toute seule</div>
      <p class="small muted" style={{ marginBottom: '10px' }}>Activez la transcription automatique : vous parlez, le texte s'écrit pendant l'enregistrement, puis l'analyse propose aussitôt dossiers, tâches et rappels (vous validez). Votre voix passe alors par le service de dictée du navigateur (Apple sur iPad). Sans cela, l'audio reste uniquement sur l'appareil et le texte est à dicter avec le micro du clavier.</p>
      <Btn kind="primary" icon="mic" onClick={enable}>Activer la transcription automatique</Btn>
    </div>
  )
}

/** Mémo vocal sans texte : explication et solutions. */
function NoTextHelp() {
  return (
    <Notice tone="orange" icon="info">
      Ce mémo n'a <strong>pas encore de texte</strong> : l'analyse a besoin du texte pour classer. Le navigateur ne sait pas transcrire un audio déjà enregistré ; pour ce mémo, réécoutez-le et <strong>dictez-le avec le micro du clavier</strong> (touche 🎤 du clavier) dans la case ci-dessus, puis touchez « Analyser ».
      {!getData().settings.speechConsent && speechSupported() && <> Pour les prochains mémos, <a href="#/enregistrer">activez la transcription automatique</a> : le classement se fera tout seul.</>}
    </Notice>
  )
}
