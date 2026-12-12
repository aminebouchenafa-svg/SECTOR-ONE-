import { getData, isUnlocked, list, mutate, update } from '../store/store'
import type { CalEvent, Reminder } from '../store/types'
import { toast } from '../ui/kit'
import { navigate } from '../ui/router'

// Rappels : vérifiés tant que l'application est ouverte (Safari/Edge ne permettent pas à une web-app
// de programmer seule une notification à l'avance). Pour être averti application FERMÉE, on exporte
// le rappel dans le calendrier de l'appareil (fichier .ics avec alarme) — aucun envoi réseau.

let timer: ReturnType<typeof setInterval> | null = null

export function startReminderLoop() {
  if (timer) return
  check()
  timer = setInterval(check, 30_000)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
}

function check() {
  if (!isUnlocked()) return
  const now = Date.now()
  const due = list('reminders').filter((r) => r.status === 'ACTIVE' && new Date(r.trigger).getTime() <= now)
  if (!due.length) return
  mutate((d) => { for (const r of d.reminders) if (due.some((x) => x.id === r.id)) { r.status = 'FIRED'; r.updatedAt = new Date().toISOString() } })
  for (const r of due.slice(0, 5)) {
    void notify(r)
    toast(`🔔 ${r.title}`, { label: 'Ouvrir', run: () => openTarget(r) })
  }
}

export function openTarget(r: Reminder) {
  if (r.entityType === 'CASE' && r.entityId) navigate(`/dossiers/${r.entityId}`)
  else if (r.entityType === 'TASK') navigate('/taches')
  else if (r.entityType === 'FOLLOWUP') navigate('/relances')
  else navigate('/rappels')
}

async function notify(r: Reminder) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  const body = 'Rappel SECTOR ONE'
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(r.title, { body, tag: r.id, icon: 'icon-192.png', data: { hash: r.entityType === 'CASE' ? `#/dossiers/${r.entityId}` : '#/rappels' } })
    else new Notification(r.title, { body, tag: r.id })
  } catch { /* notification non disponible : le toast suffit */ }
}

export async function askNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported'
  return Notification.requestPermission()
}

export function snooze(r: Reminder, mode: '1h' | 'tomorrow') {
  const t = new Date()
  if (mode === '1h') t.setHours(t.getHours() + 1)
  else { t.setDate(t.getDate() + 1); t.setHours(getData().settings.defaultReminderHour, 0, 0, 0) }
  update('reminders', r.id, { trigger: t.toISOString(), status: 'ACTIVE' }, mode === '1h' ? 'Rappel reporté d’une heure' : 'Rappel reporté à demain')
}

// --- Export calendrier (.ics) ---------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, '0')
const icsDate = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')

export function remindersToICS(rs: Reminder[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SECTOR ONE//FR', 'CALSCALE:GREGORIAN']
  for (const r of rs) {
    const start = new Date(r.trigger)
    const end = new Date(start.getTime() + 15 * 60_000)
    lines.push('BEGIN:VEVENT', `UID:${r.id}@sectorone`, `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`,
      `SUMMARY:${esc('🔔 ' + r.title)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(r.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

export function eventsToICS(es: CalEvent[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SECTOR ONE//FR', 'CALSCALE:GREGORIAN']
  for (const e of es) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@sectorone`, `DTSTAMP:${icsDate(new Date())}`)
    const ymd = e.date.replace(/-/g, '')
    if (e.startTime) {
      const [h, m] = e.startTime.split(':').map(Number)
      const s = new Date(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, +e.date.slice(8, 10), h, m)
      const [eh, em] = (e.endTime ?? '').split(':').map(Number)
      const en = e.endTime ? new Date(s.getFullYear(), s.getMonth(), s.getDate(), eh, em) : new Date(s.getTime() + 3_600_000)
      lines.push(`DTSTART:${icsDate(s)}`, `DTEND:${icsDate(en > s ? en : new Date(s.getTime() + 3_600_000))}`)
    } else {
      const next = new Date(Date.UTC(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, +e.date.slice(8, 10) + 1))
      lines.push(`DTSTART;VALUE=DATE:${ymd}`, `DTEND;VALUE=DATE:${next.getUTCFullYear()}${pad(next.getUTCMonth() + 1)}${pad(next.getUTCDate())}`)
    }
    lines.push(`SUMMARY:${esc(e.title)}`)
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`)
    if (e.status === 'CANCELLED') lines.push('STATUS:CANCELLED')
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}
