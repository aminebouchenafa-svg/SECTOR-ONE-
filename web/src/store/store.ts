import { useEffect, useState } from 'preact/hooks'
import { createVault, unlockVault, changePassword as cpw, regenerateRecovery, sealJSON, openJSON, sealBytes, openBytes, type Sealed, type VaultHeader } from './crypto'
import { idbGet, idbPut, idbDelete, idbClear, idbKeys, requestPersistence } from './idb'
import { emptyData, upgrade } from './defaults'
import type { AppData, Base, CollectionKey } from './types'
import { uid } from '../core/text'

// Magasin central. Les données déchiffrées n'existent qu'en mémoire, tant que l'application est déverrouillée.

type Listener = () => void
const listeners = new Set<Listener>()
let version = 0

let header: VaultHeader | null = null
let dek: CryptoKey | null = null
let data: AppData | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
let saving: Promise<void> = Promise.resolve()
let lastError: string | null = null

function emit() { version++; listeners.forEach((l) => l()) }
export function subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l) } }

/** Re-rend le composant à chaque modification du magasin. */
export function useStore(): AppData {
  const [, set] = useState(0)
  useEffect(() => subscribe(() => set(version)), [])
  return data!
}
export function useVersion(): number {
  const [v, set] = useState(version)
  useEffect(() => subscribe(() => set(version)), [])
  return v
}

export const getData = () => data!
export const isUnlocked = () => !!dek && !!data
export const storageError = () => lastError

// --- Cycle de vie du coffre -----------------------------------------------------

export async function hasVault(): Promise<boolean> {
  try { return !!(await idbGet<VaultHeader>('meta', 'header')) } catch { return false }
}

export async function setupVault(password: string): Promise<string> {
  const v = await createVault(password)
  header = v.header; dek = v.dek; data = emptyData()
  await idbPut('meta', 'header', header)
  await persistNow()
  void requestPersistence()
  emit()
  return v.recoveryCode
}

export async function unlock(secret: string): Promise<'password' | 'recovery'> {
  const h = await idbGet<VaultHeader>('meta', 'header')
  if (!h) throw new Error('Aucun coffre sur cet appareil.')
  const r = await unlockVault(h, secret)
  const sealed = await idbGet<Sealed>('meta', 'state')
  header = h; dek = r.dek
  data = sealed ? upgrade(await openJSON<AppData>(r.dek, sealed)) : emptyData()
  void requestPersistence()
  emit()
  return r.via
}

/** Verrouille : les données déchiffrées sont retirées de la mémoire.
 *  Pas d'émission ici : l'interface déverrouillée est démontée par l'appelant. */
export async function lock() {
  await flush()
  dek = null; data = null
}

export async function changePassword(newPassword: string) {
  if (!header || !dek) throw new Error('Coffre verrouillé.')
  header = await cpw(header, dek, newPassword)
  await idbPut('meta', 'header', header)
}

export async function newRecoveryCode(): Promise<string> {
  if (!header || !dek) throw new Error('Coffre verrouillé.')
  const r = await regenerateRecovery(header, dek)
  header = r.header
  await idbPut('meta', 'header', header)
  return r.recoveryCode
}

/** Efface TOUTES les données de cet appareil (action irréversible, confirmée dans l'interface). */
export async function wipeDevice() {
  dek = null; data = null; header = null
  await idbClear('meta'); await idbClear('blobs')
}

// --- Persistance ----------------------------------------------------------------------

async function persistNow() {
  if (!dek || !data) return
  const sealed = await sealJSON(dek, data)
  await idbPut('meta', 'state', sealed)
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => { saveTimer = null; void flush() }, 400)
}

export function flush(): Promise<void> {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
  saving = saving.then(persistNow).then(() => { lastError = null }).catch((e) => { lastError = `Échec d'enregistrement : ${(e as Error).message}` ; emit() })
  return saving
}

// --- Modifications -------------------------------------------------------------------

export function mutate(fn: (d: AppData) => void, log?: { entityType: string; entityId?: string | null; action: string; detail?: string }) {
  if (!data) return
  fn(data)
  if (log) {
    data.activity.unshift({ id: uid(), at: new Date().toISOString(), entityType: log.entityType, entityId: log.entityId ?? null, action: log.action, detail: log.detail ?? '' })
    if (data.activity.length > 800) data.activity.length = 800
  }
  scheduleSave()
  emit()
}

type ItemOf<K extends CollectionKey> = AppData[K] extends (infer U)[] ? U : never

/** Éléments visibles (hors supprimés). */
export function list<K extends CollectionKey>(key: K): ItemOf<K>[] {
  // Résultat filtré mis en cache jusqu'à la prochaine modification (copie rendue : l'appelant peut trier).
  return memo(`list:${key}`, () => ((data?.[key] ?? []) as Base[]).filter((x) => !x.deleted) as ItemOf<K>[]).slice()
}

const memoCache = new Map<string, { v: number; d: AppData | null; value: unknown }>()
/** Calcul mis en cache tant que les données ne changent pas (performances avec un gros effectif). */
export function memo<T>(key: string, fn: () => T): T {
  const c = memoCache.get(key)
  if (c && c.v === version && c.d === data) return c.value as T
  if (memoCache.size > 4000) memoCache.clear()
  const value = fn()
  memoCache.set(key, { v: version, d: data, value })
  return value
}

export function byId<K extends CollectionKey>(key: K, id: string | null | undefined): ItemOf<K> | undefined {
  if (!id) return undefined
  return ((data?.[key] ?? []) as Base[]).find((x) => x.id === id && !x.deleted) as ItemOf<K> | undefined
}

const LABEL: Partial<Record<CollectionKey, string>> = { cases: 'Dossier', tasks: 'Tâche', notes: 'Note', memos: 'Mémo', events: 'Événement',
  reminders: 'Rappel', followUps: 'Relance', people: 'Personne', lineChecks: 'Line Check', simSessions: 'Séance simulateur', simSwaps: 'Permutation', peqs: 'Équipage QT', roster: 'Activité du programme', rosterReports: 'Import eCrew',
  tracks: 'Suivi', courses: 'Cours au sol', projects: 'Projet', documents: 'Document', dictionary: 'Terme', templates: 'Modèle' }

export function create<K extends CollectionKey>(key: K, item: Omit<ItemOf<K>, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }, opts: { log?: boolean } = {}): ItemOf<K> {
  const now = new Date().toISOString()
  const full = { ...item, id: item.id ?? uid(), createdAt: now, updatedAt: now } as unknown as ItemOf<K>
  mutate((d) => { (d[key] as unknown as Base[]).unshift(full as unknown as Base) },
    opts.log === false ? undefined : { entityType: key, entityId: (full as Base).id, action: 'Création', detail: `${LABEL[key] ?? ''} : ${titleOf(full)}` })
  return full
}

export function update<K extends CollectionKey>(key: K, id: string, patch: Partial<ItemOf<K>>, logText?: string) {
  mutate((d) => {
    const it = (d[key] as unknown as Base[]).find((x) => x.id === id)
    if (it) Object.assign(it, patch, { updatedAt: new Date().toISOString() })
  }, logText ? { entityType: key, entityId: id, action: 'Modification', detail: logText } : undefined)
}

/** Suppression « douce » : l'élément est marqué supprimé (nécessaire à la synchronisation par fichier). */
export function remove<K extends CollectionKey>(key: K, id: string) {
  const it = byId(key, id)
  mutate((d) => {
    const x = (d[key] as unknown as Base[]).find((y) => y.id === id)
    if (x) { x.deleted = true; x.updatedAt = new Date().toISOString() }
  }, { entityType: key, entityId: id, action: 'Suppression', detail: `${LABEL[key] ?? ''} : ${it ? titleOf(it) : ''}` })
}

function titleOf(x: unknown): string {
  const o = x as Record<string, unknown>
  return String(o.title ?? o.subject ?? o.name ?? o.term ?? o.person ?? o.code ?? ([o.firstName, o.lastName].filter(Boolean).join(' ') || ''))
}

// --- Fichiers chiffrés (audio, pièces jointes) -------------------------------------------

export async function putBlob(bytes: ArrayBuffer, id = uid()): Promise<string> {
  if (!dek) throw new Error('Coffre verrouillé.')
  await idbPut('blobs', id, await sealBytes(dek, bytes))
  return id
}

export async function getBlob(id: string, type: string): Promise<Blob | null> {
  if (!dek) return null
  const s = await idbGet<Sealed>('blobs', id)
  if (!s) return null
  return new Blob([await openBytes(dek, s)], { type })
}

export const deleteBlob = (id: string) => idbDelete('blobs', id)
export const blobIds = async () => (await idbKeys('blobs')).map(String)
export const sealedBlob = (id: string) => idbGet<Sealed>('blobs', id)

// --- Accès bas niveau pour la sauvegarde ------------------------------------------------------

export const currentHeader = () => header
export const currentKey = () => dek
export async function replaceAll(h: VaultHeader, key: CryptoKey, d: AppData) {
  header = h; dek = key; data = upgrade(d)
  await idbPut('meta', 'header', h)
  await persistNow()
  emit()
}
export async function replaceData(d: AppData) {
  data = upgrade(d)
  await persistNow()
  emit()
}
export async function putSealedBlob(id: string, s: Sealed) { await idbPut('blobs', id, s) }
