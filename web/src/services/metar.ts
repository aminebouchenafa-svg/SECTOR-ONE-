import { useEffect, useState } from 'preact/hooks'
import { parseMetar, type Metar } from '../core/metar'
import { getData, mutate } from '../store/store'

// SEULE connexion réseau de l'application en dehors des mises à jour : récupération du METAR public
// sur aviationweather.gov, activée par l'utilisateur. Seul le code OACI de l'aérodrome est envoyé.
// Le dernier METAR reçu est conservé dans le coffre chiffré pour l'affichage hors connexion.

const TTL = 10 * 60 * 1000

export async function fetchMetar(icao: string): Promise<Metar | null> {
  const code = icao.trim().toUpperCase()
  if (!/^[A-Z]{4}$/.test(code)) throw new Error('Code OACI invalide')
  let res: Response
  try { res = await fetch(`https://aviationweather.gov/api/data/metar?ids=${code}&format=raw`, { cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' }) }
  catch { throw new Error(navigator.onLine ? 'Le service météo refuse les connexions venant d’une application web (restriction du site).' : 'Hors connexion') }
  if (!res.ok) throw new Error(`Service météo indisponible (${res.status})`)
  const line = (await res.text()).split('\n').map((l) => l.trim()).find((l) => l.includes(code))
  return line ? parseMetar(line) : null
}

function stored(icao: string): { m: Metar; at: string } | null {
  const l = getData().settings.lastMetar
  if (!l || l.icao !== icao) return null
  const m = parseMetar(l.raw)
  return m ? { m, at: l.at } : null
}

/** METAR de l'aérodrome : rafraîchi toutes les 10 minutes en ligne ; hors connexion, dernier METAR reçu. */
export function useMetar(icao: string, enabled: boolean) {
  const key = icao.trim().toUpperCase()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [, tick] = useState(0)
  const load = async (force = false) => {
    const s = getData().settings.lastMetar
    if (!force && s && s.icao === key && Date.now() - Date.parse(s.at) < TTL) return
    if (!navigator.onLine) { setError('Hors connexion'); return }
    setLoading(true)
    try {
      const m = await fetchMetar(key)
      if (m) mutate((d) => { d.settings.lastMetar = { icao: key, raw: m.raw, at: new Date().toISOString() } })
      setError(m ? null : `Aucun METAR récent pour ${key}`)
    } catch (e) { setError(navigator.onLine ? (e as Error).message || 'METAR indisponible' : 'Hors connexion') }
    setLoading(false); tick((n) => n + 1)
  }
  useEffect(() => {
    if (!enabled) return
    setError(null); void load()
    const id = setInterval(() => void load(true), TTL)
    const online = () => void load(true)
    addEventListener('online', online)
    return () => { clearInterval(id); removeEventListener('online', online) }
  }, [key, enabled])
  const last = stored(key)
  return { metar: last?.m ?? null, fetchedAt: last?.at ?? null, error, loading: loading && !last, refresh: () => void load(true) }
}
