import { useState } from 'preact/hooks'
import { list } from '../store/store'
import { fold } from '../core/text'
import { normalizeRank } from '../core/rules'

/** Champ « pilote » avec suggestions tirées de la liste Équipages (on tape « boum », on choisit).
 *  Le texte libre reste possible. `instructors` : les instructeurs (★) d'abord, puis les autres. */
export function PersonPicker({ value, onChange, placeholder, instructors, extra = [] }: { value: string; onChange: (v: string) => void; placeholder?: string; instructors?: boolean; extra?: string[] }) {
  const [q, setQ] = useState<string | null>(null)
  const text = q ?? value
  const f = fold(text).trim()
  const people = list('people')
  const label = (p: { lastName: string; firstName: string }) => `${p.lastName} ${p.firstName}`.trim()
  const pool = [
    ...extra.map((n) => ({ key: `x:${n}`, name: n, sub: 'Évaluateur de l’année', star: true })),
    ...people.map((p) => ({ key: p.id, name: label(p), sub: [normalizeRank(p.rank), p.instructor?.join(', '), p.employeeNumber].filter(Boolean).join(' · '), star: !!p.instructor?.length }))
  ]
  const hits = f.length < 2 ? [] : pool.filter((x) => fold(`${x.name} ${x.sub}`).includes(f))
    .sort((a, b) => (instructors ? Number(b.star) - Number(a.star) : 0) || (fold(a.name).startsWith(f) ? -1 : 0) - (fold(b.name).startsWith(f) ? -1 : 0) || a.name.localeCompare(b.name))
    .filter((x, i, arr) => arr.findIndex((y) => fold(y.name) === fold(x.name)) === i).slice(0, 8)
  const open = q !== null && hits.length > 0 && !(hits.length === 1 && fold(hits[0].name) === f)
  return (
    <div class="pp">
      <input class="input" value={text} placeholder={placeholder ?? 'Tapez les premières lettres du nom…'} autocomplete="off" autocapitalize="characters"
        onInput={(e) => setQ((e.target as HTMLInputElement).value)}
        onBlur={() => setTimeout(() => { if (q !== null) { onChange(q.trim()); setQ(null) } }, 180)} />
      {open && <div class="pp-list" role="listbox">{hits.map((h) => (
        <button type="button" role="option" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(h.name); setQ(null) }}>
          <span>{h.star ? '★ ' : ''}<b>{h.name}</b></span>{h.sub && <small>{h.sub}</small>}
        </button>))}</div>}
    </div>
  )
}
