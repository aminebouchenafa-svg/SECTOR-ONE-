import { render } from 'preact'
import './app.css'
import { App } from './ui/App'
import { flush } from './store/store'

render(<App />, document.getElementById('app')!)

// Sauvegarde immédiate quand l'application passe en arrière-plan.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void flush() })
addEventListener('pagehide', () => { void flush() })

// Fonctionnement hors connexion + mises à jour automatiques (service worker).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined)
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'open' && typeof e.data.hash === 'string') location.hash = e.data.hash
    })
  })
}
