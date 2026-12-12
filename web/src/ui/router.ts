import { useEffect, useState } from 'preact/hooks'

// Routage par ancre (#/dossiers/123) : fonctionne hors ligne et sur GitHub Pages.

export interface Route { path: string; parts: string[]; query: URLSearchParams }

function parse(): Route {
  const raw = location.hash.replace(/^#/, '') || '/'
  const [path, q] = raw.split('?')
  return { path, parts: path.split('/').filter(Boolean), query: new URLSearchParams(q ?? '') }
}

export function navigate(path: string, replace = false) {
  const target = '#' + (path.startsWith('/') ? path : '/' + path)
  if (replace) history.replaceState(null, '', target)
  else location.hash = target
  if (replace) window.dispatchEvent(new HashChangeEvent('hashchange'))
}

export function back(fallback = '/') {
  if (history.length > 1) history.back()
  else navigate(fallback)
}

export function useRoute(): Route {
  const [r, set] = useState(parse)
  useEffect(() => {
    const on = () => { set(parse()); }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return r
}
