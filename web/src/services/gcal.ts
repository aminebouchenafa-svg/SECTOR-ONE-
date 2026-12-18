// Google Agenda en LECTURE SEULE, directement depuis le navigateur (Google Identity Services, modèle « jeton »).
// - Autorisé par l'utilisateur, désactivable dans Paramètres.
// - Droits minimaux : liste des agendas + lecture des événements (aucune écriture).
// - Le jeton d'accès (valable ~1 h) reste UNIQUEMENT en mémoire : jamais écrit sur l'appareil ni dans la sauvegarde.
// - L'identifiant client OAuth n'est pas un secret (il est public par nature) ; aucun secret dans le code.

import type { GcalEvent } from '../core/roster'

const SCOPES = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events.readonly'
const GIS_URL = 'https://accounts.google.com/gsi/client'

let token: { value: string; exp: number } | null = null

interface TokenClient { requestAccessToken: (o?: { prompt?: string }) => void }
interface GisWindow { google?: { accounts: { oauth2: { initTokenClient: (c: { client_id: string; scope: string; callback: (r: { access_token?: string; expires_in?: number; error?: string }) => void; error_callback?: (e: { type?: string; message?: string }) => void }) => TokenClient; revoke: (t: string, cb: () => void) => void } } } }

function loadGis(): Promise<void> {
  const w = window as unknown as GisWindow
  if (w.google?.accounts?.oauth2) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = GIS_URL; s.async = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('Connexion à Google impossible (hors connexion ?).'))
    document.head.appendChild(s)
  })
}

export const hasToken = () => !!token && token.exp > Date.now() + 60_000

/** Demande un jeton (fenêtre Google). À appeler depuis un geste de l'utilisateur (toucher un bouton). */
export async function connect(clientId: string): Promise<void> {
  if (!clientId.trim()) throw new Error("Identifiant client Google manquant (Paramètres → Mon programme).")
  await loadGis()
  const w = window as unknown as GisWindow
  await new Promise<void>((resolve, reject) => {
    const client = w.google!.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(), scope: SCOPES,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error === 'access_denied' ? 'Accès refusé.' : `Google : ${r.error ?? 'pas de jeton'}`))
        token = { value: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 }
        resolve()
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Fenêtre Google fermée.' : e.type === 'popup_failed_to_open' ? 'La fenêtre Google a été bloquée : autorisez les fenêtres pour ce site.' : e.message ?? 'Erreur Google'))
    })
    client.requestAccessToken({ prompt: '' })
  })
}

export function disconnect() {
  const w = window as unknown as GisWindow
  if (token && w.google?.accounts?.oauth2) w.google.accounts.oauth2.revoke(token.value, () => {})
  token = null
}

async function api<T>(path: string): Promise<T> {
  if (!hasToken()) throw new Error('RECONNECT')
  const r = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, { headers: { Authorization: `Bearer ${token!.value}` }, cache: 'no-store' })
  if (r.status === 401) { token = null; throw new Error('RECONNECT') }
  if (!r.ok) throw new Error(`Google Agenda : erreur ${r.status}`)
  return r.json() as Promise<T>
}

export async function listCalendars(): Promise<{ id: string; summary: string; primary?: boolean }[]> {
  const r = await api<{ items: { id: string; summary: string; primary?: boolean }[] }>('users/me/calendarList?minAccessRole=reader')
  return r.items ?? []
}

/** Événements de l'agenda choisi, d'hier à +120 jours (eCrew n'exporte jamais le passé). */
export async function fetchEvents(calendarId: string): Promise<GcalEvent[]> {
  const from = new Date(Date.now() - 36 * 3600_000).toISOString()
  const to = new Date(Date.now() + 120 * 86400_000).toISOString()
  const out: GcalEvent[] = []
  let page = ''
  for (let n = 0; n < 10; n++) {
    const q = new URLSearchParams({ timeMin: from, timeMax: to, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500', fields: 'nextPageToken,items(id,summary,location,description,start,end)' })
    if (page) q.set('pageToken', page)
    const r = await api<{ items?: GcalEvent[]; nextPageToken?: string }>(`calendars/${encodeURIComponent(calendarId)}/events?${q}`)
    out.push(...(r.items ?? []))
    if (!r.nextPageToken) break
    page = r.nextPageToken
  }
  return out
}
