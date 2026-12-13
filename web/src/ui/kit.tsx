import { pal } from './colors'
import type { ComponentChildren, JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from './icons'
import { CASE_STATUS, PRIORITY, TASK_STATUS, MEMO_STATUS, type Tone, type CategoryDef } from '../core/model'
import { getData } from '../store/store'
import { frShort, dayOf, frLong, parseDay, type ISODay } from '../core/dates'
import logoUrl from '../assets/logo.png'

// Composants réutilisables du design system.

export const LOGO = logoUrl

export function Card(p: { title?: ComponentChildren; icon?: string; actions?: ComponentChildren; children?: ComponentChildren; class?: string; onClick?: () => void; style?: JSX.CSSProperties }) {
  return (
    <section class={`card ${p.onClick ? 'clickable' : ''} ${p.class ?? ''}`} onClick={p.onClick} style={p.style}
      role={p.onClick ? 'button' : undefined} tabIndex={p.onClick ? 0 : undefined}
      onKeyDown={p.onClick ? (e) => { if (e.key === 'Enter') p.onClick!() } : undefined}>
      {(p.title || p.actions) && (
        <div class="card-head">
          <h3>{p.icon && <Icon name={p.icon} />}{p.title}</h3>
          {p.actions && <div class="row" onClick={(e) => e.stopPropagation()}>{p.actions}</div>}
        </div>
      )}
      {p.children}
    </section>
  )
}

export function Btn(p: { children?: ComponentChildren; icon?: string; onClick?: (e: MouseEvent) => void; kind?: 'primary' | 'danger' | 'ghost' | 'mic' | 'danger solid';
  sm?: boolean; block?: boolean; disabled?: boolean; title?: string; type?: 'button' | 'submit'; class?: string }) {
  const iconOnly = !p.children && p.icon
  return (
    <button type={p.type ?? 'button'} class={`btn ${p.kind ?? ''} ${p.sm ? 'sm' : ''} ${p.block ? 'block' : ''} ${iconOnly ? 'icon' : ''} ${p.class ?? ''}`}
      onClick={p.onClick} disabled={p.disabled} title={p.title} aria-label={p.title}>
      {p.icon && <Icon name={p.icon} />}{p.children}
    </button>
  )
}

export function Badge({ tone, icon, children }: { tone: Tone; icon?: string; children: ComponentChildren }) {
  return <span class={`badge tone-${tone}`}>{icon && <span aria-hidden="true">{icon}</span>}{children}</span>
}

export const CaseStatusBadge = ({ s }: { s: keyof typeof CASE_STATUS }) => <Badge tone={CASE_STATUS[s].tone} icon={CASE_STATUS[s].icon}>{CASE_STATUS[s].label}</Badge>
export const TaskStatusBadge = ({ s }: { s: keyof typeof TASK_STATUS }) => <Badge tone={TASK_STATUS[s].tone} icon={TASK_STATUS[s].icon}>{TASK_STATUS[s].label}</Badge>
export const MemoStatusBadge = ({ s }: { s: keyof typeof MEMO_STATUS }) => <Badge tone={MEMO_STATUS[s].tone} icon={MEMO_STATUS[s].icon}>{MEMO_STATUS[s].label}</Badge>
export const PriorityBadge = ({ p }: { p: keyof typeof PRIORITY }) => p === 'NORMAL' ? null : <Badge tone={PRIORITY[p].tone} icon={PRIORITY[p].icon}>{PRIORITY[p].label}</Badge>
export const OverdueBadge = () => <Badge tone="red" icon="⏰">En retard</Badge>
export const DemoBadge = ({ on }: { on?: boolean }) => on ? <span class="demo-badge" title="Donnée fictive de démonstration">DÉMO</span> : null

export function category(code: string | null | undefined): CategoryDef | undefined {
  if (!code) return undefined
  return getData()?.categories.find((c) => c.code === code)
}

export function CategoryChip({ code, onClick, on }: { code: string | null | undefined; onClick?: () => void; on?: boolean }) {
  const c = category(code)
  if (!c) return null
  const style = { '--c': c.color } as JSX.CSSProperties
  if (onClick) return <button class={`chip ${on ? 'on' : ''}`} style={style} onClick={onClick} aria-pressed={on}><i />{c.name}</button>
  return <span class="chip" style={style}><i />{c.name}</span>
}

export function Empty({ icon = 'inbox', title, children }: { icon?: string; title: string; children?: ComponentChildren }) {
  return <div class="empty"><Icon name={icon} /><strong>{title}</strong>{children && <div class="small">{children}</div>}</div>
}

export function Stat({ value, label, icon, tone, onClick }: { value: ComponentChildren; label: string; icon?: string; tone?: Tone; onClick?: () => void }) {
  return (
    <div class={`card stat ${onClick ? 'clickable' : ''}`} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}
      aria-label={`${label} : ${value}`}>
      <span class="v" style={tone ? { color: `var(--${tone === 'yellow' ? 'yellow' : tone})` } : undefined}>{value}</span>
      <span class="l">{icon && <Icon name={icon} />}{label}</span>
    </div>
  )
}

export function Progress({ value, total, label }: { value: number; total: number; label?: string }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0
  return (
    <div class="col" style={{ gap: '4px' }}>
      <div class="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={value} aria-label={label ?? 'Progression'}>
        <div style={{ width: `${pct}%` }} />
      </div>
      <span class="xs muted">{label ?? 'Progression'} : {value}/{total}</span>
    </div>
  )
}

export function Notice({ tone = 'blue', icon = 'info', children }: { tone?: Tone; icon?: string; children: ComponentChildren }) {
  return <div class="notice" style={{ '--tone': `var(--${tone})` } as JSX.CSSProperties}><Icon name={icon} /><div>{children}</div></div>
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label?: string }) {
  return (
    <div class="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l], i) => <button role="radio" aria-checked={v === value} class={v === value ? 'on' : ''} style={{ '--c': pal(i) } as JSX.CSSProperties} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  )
}

// --- Champs de formulaire -------------------------------------------------------------

export function Field({ label, children, full }: { label: string; children: ComponentChildren; full?: boolean }) {
  return <label class={`field ${full ? 'full' : ''}`}><span>{label}</span>{children}</label>
}

export function TextInput({ value, onInput, placeholder, type = 'text', autoFocus, ...rest }: { value: string | number | null | undefined; onInput: (v: string) => void;
  placeholder?: string; type?: string; autoFocus?: boolean; min?: number; max?: number; step?: number; list?: string; autocomplete?: string; inputMode?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (autoFocus) ref.current?.focus() }, [])
  return <input ref={ref} class="input" type={type} value={value ?? ''} placeholder={placeholder} onInput={(e) => onInput((e.target as HTMLInputElement).value)} {...(rest as object)} />
}

export function TextArea({ value, onInput, placeholder, rows = 4 }: { value: string; onInput: (v: string) => void; placeholder?: string; rows?: number }) {
  return <textarea class="input" rows={rows} value={value} placeholder={placeholder} onInput={(e) => onInput((e.target as HTMLTextAreaElement).value)} />
}

export function Select<T extends string>({ value, options, onChange, allowEmpty }: { value: T | null | undefined; options: [T, string][]; onChange: (v: T | null) => void; allowEmpty?: string }) {
  return (
    <select class="input" value={value ?? ''} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; onChange(v === '' ? null : (v as T)) }}>
      {allowEmpty !== undefined && <option value="">{allowEmpty}</option>}
      {options.map(([v, l]) => <option value={v}>{l}</option>)}
    </select>
  )
}

export function CategorySelect({ value, onChange, allowEmpty = '— Aucune —' }: { value: string | null; onChange: (v: string | null) => void; allowEmpty?: string }) {
  const cats = getData().categories.filter((c) => c.active !== false)
  return <Select value={value} options={cats.map((c) => [c.code, c.name] as [string, string])} onChange={onChange} allowEmpty={allowEmpty} />
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ComponentChildren }) {
  return <label class="check"><input type="checkbox" checked={checked} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} /><span>{label}</span></label>
}

// --- Feuille modale ---------------------------------------------------------------------------

export function Sheet({ title, onClose, children, wide, actions }: { title: ComponentChildren; onClose: () => void; children: ComponentChildren; wide?: boolean; actions?: ComponentChildren }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = '' }
  }, [])
  return (
    <div class="backdrop" onClick={onClose}>
      <div class={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-head">
          <h2>{title}</h2>
          <div class="row">{actions}<Btn icon="x" kind="ghost" title="Fermer" onClick={onClose} /></div>
        </div>
        {children}
      </div>
    </div>
  )
}

// --- Notifications internes (toasts) ----------------------------------------------------------

type Toast = { id: number; text: string; action?: { label: string; run: () => void } }
let toasts: Toast[] = []
const toastListeners = new Set<() => void>()
export function toast(text: string, action?: Toast['action']) {
  const t = { id: Date.now() + Math.random(), text, action }
  toasts = [...toasts, t]
  toastListeners.forEach((l) => l())
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== t.id); toastListeners.forEach((l) => l()) }, action ? 7000 : 3500)
}
export function Toasts() {
  const [, set] = useState(0)
  useEffect(() => { const l = () => set((n) => n + 1); toastListeners.add(l); return () => { toastListeners.delete(l) } }, [])
  return (
    <div class="toast-wrap" role="status" aria-live="polite">
      {toasts.map((t) => <div class="toast" key={t.id}><span>{t.text}</span>{t.action && <button onClick={() => { t.action!.run(); toasts = toasts.filter((x) => x.id !== t.id); toastListeners.forEach((l) => l()) }}>{t.action.label}</button>}</div>)}
    </div>
  )
}

/** Confirmation explicite avant une action irréversible. */
export function confirmAction(message: string): boolean { return window.confirm(message) }

// --- Dates ------------------------------------------------------------------------------------

export const today = (): ISODay => dayOf(new Date())
export const fmtDay = (d: ISODay | null | undefined) => (d ? frShort(d) : '—')
export function fmtDayNice(d: ISODay | null | undefined): string {
  if (!d) return '—'
  const t = today()
  if (d === t) return "Aujourd'hui"
  const p = parseDay(d)!, pt = parseDay(t)!
  const diff = Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(pt.y, pt.m - 1, pt.d)) / 86_400_000)
  if (diff === 1) return 'Demain'
  if (diff === -1) return 'Hier'
  if (diff > 1 && diff < 7) return frLong(d).split(' ')[0].replace(/^./, (c) => c.toUpperCase())
  const ABBR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
  return `${p.d} ${ABBR[p.m - 1]}${p.y !== pt.y ? ' ' + p.y : ''}`
}
export const fmtDateTime = (iso: string) => {
  const d = new Date(iso)
  return `${fmtDayNice(dayOf(d))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
export function relTime(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return "à l'instant"
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`
  return fmtDateTime(iso)
}

export function useDebounced<T>(value: T, ms = 200): T {
  const [v, set] = useState(value)
  useEffect(() => { const t = setTimeout(() => set(value), ms); return () => clearTimeout(t) }, [value])
  return v
}

/** Lien de sous-section avec chevron (listes). */
export function Row({ icon, color, title, subtitle, right, onClick }: { icon?: string; color?: string; title: ComponentChildren; subtitle?: ComponentChildren; right?: ComponentChildren; onClick?: () => void }) {
  return (
    <div class="li" onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} onKeyDown={onClick ? (e) => { if (e.key === 'Enter') onClick() } : undefined}>
      {icon && <span class="icon-dot" style={color ? ({ '--c': color } as JSX.CSSProperties) : undefined}><Icon name={icon} /></span>}
      <div class="grow col" style={{ gap: '2px' }}>
        <div class="t ellipsis">{title}</div>
        {subtitle && <div class="small muted row wrap" style={{ gap: '6px' }}>{subtitle}</div>}
      </div>
      {right && <div class="row" onClick={(e) => e.stopPropagation()}>{right}</div>}
    </div>
  )
}
