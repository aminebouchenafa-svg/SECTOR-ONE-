import { render } from 'preact'
import './app.css'
import { App } from './ui/App'
import { flush } from './store/store'

render(<App />, document.getElementById('app')!)

// Sauvegarde immédiate quand l'application passe en arrière-plan.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush() })
addEventListener('pagehide', () => { void flush() })

// Fonctionnement hors connexion + mises à jour automatiques (service worker).
// À chaque ouverture ou retour au premier plan, on vérifie s'il existe une nouvelle version ;
// si oui, elle s'installe et la page se recharge une fois (les données ne sont pas touchées).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      const check = () => { void reg.update().catch(() => undefined) }
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
      setInterval(check, 30 * 60_000)
      let reloaded = false
      const hadController = !!navigator.serviceWorker.controller
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded || !hadController) return
        reloaded = true
        void flush().then(() => location.reload())
      })
    } catch { /* hors ligne : la version en cache reste utilisable */ }
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'open' && typeof e.data.hash === 'string') location.hash = e.data.hash
    })
  })
}

// L'iPad garde l'application en mémoire : à chaque retour au premier plan, on compare la version
// publiée (version.json) à celle affichée ; si elle a changé, on enregistre puis on recharge.
async function checkVersion() {
  if (!import.meta.env.PROD || !navigator.onLine) return
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return
    const { version } = (await r.json()) as { version: string }
    if (version && version !== __APP_VERSION__) { await flush(); location.reload() }
  } catch { /* hors ligne */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void checkVersion() })
addEventListener('load', () => { void checkVersion(); void precache() })

/** Demande au service worker d'enregistrer toute l'interface pour le mode hors connexion. */
async function precache() {
  if (!import.meta.env.PROD || !navigator.onLine || !('serviceWorker' in navigator)) return
  try { const reg = await navigator.serviceWorker.ready; reg.active?.postMessage({ type: 'precache' }) } catch { /* sans effet */ }
}

// Toute erreur JavaScript (bouton, chargement…) est affichée au lieu d'échouer en silence. Rien n'est envoyé.
import { toast as showToast } from './ui/kit'
const report = (m: string) => { try { showToast(`⚠ Erreur : ${m.slice(0, 180)}`) } catch { /* ignore */ } }
addEventListener('error', (e) => report(`${e.message} (${(e.filename ?? '').split('/').pop()}:${e.lineno})`))
addEventListener('unhandledrejection', (e) => report(String((e.reason as Error)?.message ?? e.reason)))
