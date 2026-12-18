import { Component, type ComponentChildren } from 'preact'
import { navigate } from './router'

// Filet de sécurité : si un écran rencontre une erreur, on l'affiche clairement au lieu d'une page figée.
// Aucun envoi : le message reste à l'écran (l'utilisateur peut en faire une capture).
export class ErrorBoundary extends Component<{ children: ComponentChildren; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }) }
  render() {
    const e = this.state.error
    if (!e) return this.props.children
    return (
      <div class="page"><div class="card" style={{ borderLeft: '5px solid #EF4444' }}>
        <h2 style={{ marginBottom: '8px' }}>Cet écran a rencontré une erreur</h2>
        <p class="small">Vos données ne sont pas touchées. Faites une capture de ce message pour la correction :</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: '.75rem', background: 'var(--bg2)', padding: '8px', borderRadius: '8px', margin: '8px 0' }}>{String(e.message || e)}{'\n'}{(e.stack ?? '').split('\n').slice(0, 4).join('\n')}{'\n'}{navigator.userAgent}</pre>
        <div class="row"><button class="btn" onClick={() => { this.setState({ error: null }); navigate('/') }}>Revenir à l'accueil</button><button class="btn" onClick={() => this.setState({ error: null })}>Réessayer</button></div>
      </div></div>
    )
  }
}
