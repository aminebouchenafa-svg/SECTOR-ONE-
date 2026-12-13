import { useEffect, useState } from 'preact/hooks'
import { parseMetar, type Metar } from '../core/metar'

// SEULE connexion réseau de l'application en dehors des mises à jour : récupération du METAR public
// sur aviationweather.gov, activée par l'utilisateur. Seul le code OACI de l'aérodrome est envoyé.
// Le METAR est gardé en mémoire uniquement (jamais écrit sur l'appareil).

const cache = new Map<string, { at: number; m: Metar | null; error: string | null }>()
const TTL = 10 * 60 * 1000

export async function fetchMetar(icao: string): Promise<Metar | null> {
  const code = icao.trim().toUpperCase()
  if (!/^[A-Z]{4}$/.test(code)) throw new Error('Code OACI invalide')
  const res = await fetch(`https://aviationweather.gov/api/data/metar?ids=${code}&format=raw`, { cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' })
  if (!res.ok) throw new Error(`Service météo indisponible (${res.status})`)
  const line = (await res.text()).split('\n').map((l) => l.trim()).find((l) => l.includes(code))
  return line ? parseMetar(line) : null
}

/** METAR de l'aérodrome, rafraîchi toutes les 10 minutes tant que l'écran est affiché. */
export function useMetar(icao: string, enabled: boolean) {
  const key = icao.trim().toUpperCase()
  const [state, setState] = useState(() => cache.get(key) ?? null)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    const load = async (force = false) => {
      const c = cache.get(key)
      if (!force && c && Date.now() - c.at < TTL) { setState(c); return }
      setLoading(true)
      let v: { at: number; m: Metar | null; error: string | null }
      try { v = { at: Date.now(), m: await fetchMetar(key), error: null } }
      catch (e) { v = { at: Date.now(), m: c?.m ?? null, error: navigator.onLine ? (e as Error).message || 'METAR indisponible' : 'Hors connexion' } }
      cache.set(key, v)
      if (alive) { setState(v); setLoading(false) }
    }
    load()
    const id = setInterval(() => load(true), TTL)
    return () => { alive = false; clearInterval(id) }
  }, [key, enabled])
  const refresh = () => { cache.delete(key); setState(null); fetchMetar(key).then((m) => { const v = { at: Date.now(), m, error: null }; cache.set(key, v); setState(v) }).catch((e) => setState({ at: Date.now(), m: null, error: (e as Error).message })) }
  return { metar: state?.m ?? null, error: state?.error ?? null, loading: loading && !state, refresh }
}
