import { unlockVault, openJSON, openBytes, sealBytes, sealJSON, type Sealed, type VaultHeader } from './crypto'
import { blobIds, currentHeader, currentKey, getData, putSealedBlob, replaceAll, replaceData, sealedBlob, mutate, flush } from './store'
import { mergeData, type MergeReport } from './merge'
import { upgrade } from './defaults'
import type { AppData } from './types'

// Fichier de sauvegarde / synchronisation : TOUT est chiffré ; il s'ouvre avec le même mot de passe
// ou la même clé de secours que le coffre qui l'a produit. Aucun envoi réseau.

export interface BackupFile {
  format: 'sectorone-backup'
  v: 1
  createdAt: string
  appVersion: string
  header: VaultHeader
  state: Sealed
  blobs: Record<string, Sealed>
}

export async function buildBackup(includeAudio: boolean): Promise<Blob> {
  const h = currentHeader(), k = currentKey()
  if (!h || !k) throw new Error('Coffre verrouillé.')
  await flush()
  const blobs: Record<string, Sealed> = {}
  if (includeAudio) for (const id of await blobIds()) { const s = await sealedBlob(id); if (s) blobs[id] = s }
  const file: BackupFile = { format: 'sectorone-backup', v: 1, createdAt: new Date().toISOString(), appVersion: __APP_VERSION__, header: h,
    state: await sealJSON(k, getData()), blobs }
  mutate((d) => { d.settings.lastBackupAt = file.createdAt })
  return new Blob([JSON.stringify(file)], { type: 'application/octet-stream' })
}

export function backupFileName(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `SectorOne-sauvegarde-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.sectorone`
}

export function parseBackup(text: string): BackupFile {
  let f: BackupFile
  try { f = JSON.parse(text) } catch { throw new Error("Ce fichier n'est pas une sauvegarde SECTOR ONE.") }
  if (f?.format !== 'sectorone-backup' || !f.header || !f.state) throw new Error("Ce fichier n'est pas une sauvegarde SECTOR ONE.")
  return f
}

export interface OpenedBackup { file: BackupFile; key: CryptoKey; data: AppData; counts: Record<string, number> }

export async function openBackup(file: BackupFile, secret: string): Promise<OpenedBackup> {
  const { dek } = await unlockVault(file.header, secret)
  const data = upgrade(await openJSON<AppData>(dek, file.state))
  const counts: Record<string, number> = {}
  for (const [k, v] of Object.entries(data)) if (Array.isArray(v) && k !== 'activity' && k !== 'categories' && k !== 'dictionary') counts[k] = v.filter((x: { deleted?: boolean }) => !x.deleted).length
  return { file, key: dek, data, counts }
}

/** Nouvel appareil : on adopte le coffre du fichier (même mot de passe, même clé de secours). */
export async function adoptBackup(o: OpenedBackup) {
  for (const [id, s] of Object.entries(o.file.blobs ?? {})) await putSealedBlob(id, s)
  await replaceAll(o.file.header, o.key, o.data)
}

/** Appareil déjà configuré : fusion, les fichiers sont rechiffrés avec la clé locale. */
export async function mergeBackup(o: OpenedBackup): Promise<MergeReport> {
  const local = currentKey()
  if (!local) throw new Error('Coffre verrouillé.')
  const existing = new Set(await blobIds())
  for (const [id, s] of Object.entries(o.file.blobs ?? {})) {
    if (existing.has(id)) continue
    await putSealedBlob(id, await sealBytes(local, await openBytes(o.key, s)))
  }
  const { data, report } = mergeData(getData(), o.data)
  await replaceData(data)
  return report
}

/** Remplacement complet des données locales par celles du fichier (confirmé dans l'interface). */
export async function replaceWithBackup(o: OpenedBackup) {
  const local = currentKey()
  if (!local) throw new Error('Coffre verrouillé.')
  for (const [id, s] of Object.entries(o.file.blobs ?? {})) await putSealedBlob(id, await sealBytes(local, await openBytes(o.key, s)))
  const keep = getData()
  await replaceData({ ...o.data, settings: keep.settings })
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** Partage natif (iPhone/iPad : « Enregistrer dans Fichiers », AirDrop, OneDrive…) si disponible. */
export async function shareOrDownload(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' })
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title: name }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
  }
  downloadBlob(blob, name)
}
