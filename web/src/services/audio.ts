import { idbDelete, idbGet, idbPut } from '../store/idb'
import { currentKey } from '../store/store'
import { sealBytes, openBytes, type Sealed } from '../store/crypto'

// Enregistrement audio VOLONTAIRE (le micro ne s'active que sur geste de l'utilisateur).
// L'audio est sauvegardé (chiffré) toutes les 10 secondes pendant l'enregistrement :
// en cas d'interruption, le contenu déjà enregistré est récupérable.

export function pickMime(): string {
  const cands = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/aac', 'audio/ogg;codecs=opus']
  for (const c of cands) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(c)) return c
  return ''
}

export interface DraftMeta { startedAt: string; mime: string; durationSec: number }

export class Recorder {
  private rec: MediaRecorder | null = null
  private stream: MediaStream | null = null
  private chunks: Blob[] = []
  private ctx: AudioContext | null = null
  analyser: AnalyserNode | null = null
  mime = ''
  startedAt = ''
  private elapsedMs = 0
  private runningSince = 0
  private draftTimer: ReturnType<typeof setInterval> | null = null

  get state(): 'idle' | 'recording' | 'paused' { return (this.rec?.state as 'recording' | 'paused' | undefined) ?? 'idle' }
  get seconds(): number { return Math.floor((this.elapsedMs + (this.state === 'recording' ? Date.now() - this.runningSince : 0)) / 1000) }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("L'enregistrement audio n'est pas disponible dans ce navigateur.")
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    this.mime = pickMime()
    this.rec = new MediaRecorder(this.stream, this.mime ? { mimeType: this.mime } : undefined)
    this.mime = this.rec.mimeType || this.mime || 'audio/webm'
    this.chunks = []
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data) }
    this.rec.start(1000)
    this.startedAt = new Date().toISOString()
    this.runningSince = Date.now(); this.elapsedMs = 0
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new AC()
      const src = this.ctx.createMediaStreamSource(this.stream)
      this.analyser = this.ctx.createAnalyser()
      this.analyser.fftSize = 256
      src.connect(this.analyser)
    } catch { this.analyser = null }
    this.draftTimer = setInterval(() => void this.saveDraft(), 10_000)
  }

  pause() { if (this.rec?.state === 'recording') { this.rec.pause(); this.elapsedMs += Date.now() - this.runningSince } }
  resume() { if (this.rec?.state === 'paused') { this.rec.resume(); this.runningSince = Date.now() } }

  async stop(): Promise<{ blob: Blob; mime: string; seconds: number }> {
    const seconds = this.seconds
    const rec = this.rec
    if (!rec) throw new Error('Aucun enregistrement en cours.')
    await new Promise<void>((resolve) => { rec.onstop = () => resolve(); rec.stop() })
    this.cleanup()
    const blob = new Blob(this.chunks, { type: this.mime })
    return { blob, mime: this.mime, seconds }
  }

  cancel() {
    try { this.rec?.stop() } catch { /* déjà arrêté */ }
    this.cleanup()
    this.chunks = []
    void clearDraft()
  }

  private cleanup() {
    if (this.draftTimer) clearInterval(this.draftTimer)
    this.draftTimer = null
    this.stream?.getTracks().forEach((t) => t.stop())
    void this.ctx?.close().catch(() => undefined)
    this.ctx = null; this.analyser = null; this.stream = null; this.rec = null
  }

  private async saveDraft() {
    const key = currentKey()
    if (!key || !this.chunks.length) return
    const bytes = await new Blob(this.chunks, { type: this.mime }).arrayBuffer()
    await idbPut('blobs', 'draft-audio', await sealBytes(key, bytes))
    await idbPut('meta', 'draft', { startedAt: this.startedAt, mime: this.mime, durationSec: this.seconds } satisfies DraftMeta)
  }
}

export async function getDraft(): Promise<{ meta: DraftMeta; blob: Blob } | null> {
  const key = currentKey()
  if (!key) return null
  const meta = await idbGet<DraftMeta>('meta', 'draft')
  const sealed = await idbGet<Sealed>('blobs', 'draft-audio')
  if (!meta || !sealed) return null
  try { return { meta, blob: new Blob([await openBytes(key, sealed)], { type: meta.mime }) } } catch { return null }
}

export async function clearDraft() {
  await idbDelete('meta', 'draft').catch(() => undefined)
  await idbDelete('blobs', 'draft-audio').catch(() => undefined)
}

// --- Reconnaissance vocale du navigateur (Web Speech API) ---------------------------------
// ATTENTION : dans Safari/Chrome/Edge, l'audio est envoyé aux serveurs d'Apple/Google/Microsoft.
// Utilisée UNIQUEMENT après consentement explicite (désactivée par défaut).

type SR = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }

export function speechSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }
  return !!(w.SpeechRecognition || w.webkitSpeechRecognition)
}

export class LiveTranscriber {
  private sr: SR | null = null
  private active = false
  finalText = ''
  interim = ''
  error: string | null = null
  constructor(private lang: string, private onChange: () => void) {}

  start() {
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }
    const C = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!C) { this.error = 'Reconnaissance vocale non disponible dans ce navigateur.'; return }
    this.active = true
    const sr = new C()
    sr.lang = this.lang; sr.continuous = true; sr.interimResults = true
    sr.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) this.finalText += (this.finalText && !this.finalText.endsWith(' ') ? ' ' : '') + r[0].transcript.trim()
        else interim += r[0].transcript
      }
      this.interim = interim
      this.onChange()
    }
    sr.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      this.error = e.error === 'network' ? 'Transcription indisponible (pas de connexion). L’audio est conservé.'
        : e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Reconnaissance vocale refusée par le navigateur. L’audio est conservé.'
          : `Transcription interrompue (${e.error}). L’audio est conservé.`
      this.onChange()
    }
    // Chrome/Edge s'arrêtent après un silence : on relance tant que l'enregistrement continue.
    sr.onend = () => { if (this.active && !this.error) { try { sr.start() } catch { /* ignore */ } } }
    this.sr = sr
    try { sr.start() } catch (e) { this.error = (e as Error).message }
  }

  pause() { this.active = false; try { this.sr?.stop() } catch { /* ignore */ } }
  resume() { if (this.sr && !this.error) { this.active = true; try { this.sr.start() } catch { /* ignore */ } } }
  stop(): string {
    this.active = false
    try { this.sr?.stop() } catch { /* ignore */ }
    const t = (this.finalText + (this.interim ? ' ' + this.interim : '')).trim()
    return t
  }
}
