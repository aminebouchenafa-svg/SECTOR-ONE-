// Chiffrement local (WebCrypto, aucun service externe).
//
// Principe :
//  - une clé de données aléatoire (DEK, AES-GCM 256 bits) chiffre toutes les données ;
//  - cette clé est « emballée » deux fois : par le mot de passe et par la clé de secours ;
//  - ni le mot de passe, ni la clé de secours, ni la DEK ne sont jamais écrits en clair ;
//  - la DEK ne vit qu'en mémoire, tant que l'application est déverrouillée.

const subtle = () => globalThis.crypto.subtle
const enc = new TextEncoder()
const dec = new TextDecoder()

export const PBKDF2_ITERATIONS = 310_000

export interface WrappedKey { salt: string; iv: string; data: string; iterations: number }

export interface VaultHeader {
  format: 'sectorone-vault'
  v: 1
  createdAt: string
  password: WrappedKey
  recovery: WrappedKey
  /** Empreinte non secrète permettant de reconnaître les fichiers d'un même coffre. */
  vaultId: string
}

export interface Sealed { iv: string; data: string }

// --- base64 -------------------------------------------------------------------

export function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)))

// --- Clé de secours -------------------------------------------------------------

// Alphabet sans caractères ambigus (pas de 0/O, 1/I/L, U).
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'

/** 24 caractères (≈ 118 bits), groupés par 4 : « ABCD-EFGH-… ». */
export function generateRecoveryCode(): string {
  const chars: string[] = []
  while (chars.length < 24) {
    for (const b of random(32)) {
      if (b < ALPHABET.length * 8 && chars.length < 24) chars.push(ALPHABET[b % ALPHABET.length])
    }
  }
  return chars.join('').match(/.{4}/g)!.join('-')
}

/** Normalise une saisie de clé de secours (espaces, tirets, minuscules, O→0…). */
export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
}

export function looksLikeRecoveryCode(input: string): boolean {
  return normalizeRecoveryCode(input).length === 24
}

// --- Dérivation et emballage ------------------------------------------------------

async function deriveKEK(secret: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey'])
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function generateDEK(): Promise<CryptoKey> {
  return subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
}

async function wrapDEK(dek: CryptoKey, secret: string, iterations = PBKDF2_ITERATIONS): Promise<WrappedKey> {
  const salt = random(16), iv = random(12)
  const kek = await deriveKEK(secret, salt, iterations)
  const raw = await subtle().exportKey('raw', dek)
  const data = await subtle().encrypt({ name: 'AES-GCM', iv }, kek, raw)
  return { salt: toB64(salt), iv: toB64(iv), data: toB64(data), iterations }
}

async function unwrapDEK(w: WrappedKey, secret: string): Promise<CryptoKey> {
  const kek = await deriveKEK(secret, fromB64(w.salt), w.iterations)
  const raw = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(w.iv) }, kek, fromB64(w.data))
  return subtle().importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt'])
}

export class WrongSecretError extends Error {
  constructor() { super('Mot de passe ou clé de secours incorrect.') }
}

// --- Coffre ---------------------------------------------------------------------

export async function createVault(password: string, iterations = PBKDF2_ITERATIONS): Promise<{ header: VaultHeader; dek: CryptoKey; recoveryCode: string }> {
  const dek = await generateDEK()
  const recoveryCode = generateRecoveryCode()
  const header: VaultHeader = {
    format: 'sectorone-vault', v: 1, createdAt: new Date().toISOString(),
    password: await wrapDEK(dek, password, iterations),
    recovery: await wrapDEK(dek, normalizeRecoveryCode(recoveryCode), iterations),
    vaultId: toB64(random(9))
  }
  return { header, dek, recoveryCode }
}

/** Déverrouille avec le mot de passe OU la clé de secours. */
export async function unlockVault(header: VaultHeader, secret: string): Promise<{ dek: CryptoKey; via: 'password' | 'recovery' }> {
  try { return { dek: await unwrapDEK(header.password, secret), via: 'password' } } catch { /* essai suivant */ }
  if (looksLikeRecoveryCode(secret)) {
    try { return { dek: await unwrapDEK(header.recovery, normalizeRecoveryCode(secret)), via: 'recovery' } } catch { /* échec */ }
  }
  throw new WrongSecretError()
}

export async function changePassword(header: VaultHeader, dek: CryptoKey, newPassword: string): Promise<VaultHeader> {
  return { ...header, password: await wrapDEK(dek, newPassword, header.password.iterations) }
}

export async function regenerateRecovery(header: VaultHeader, dek: CryptoKey): Promise<{ header: VaultHeader; recoveryCode: string }> {
  const recoveryCode = generateRecoveryCode()
  return { header: { ...header, recovery: await wrapDEK(dek, normalizeRecoveryCode(recoveryCode), header.recovery.iterations) }, recoveryCode }
}

// --- Chiffrement des contenus ---------------------------------------------------------

export async function sealBytes(dek: CryptoKey, bytes: Uint8Array<ArrayBuffer> | ArrayBuffer): Promise<Sealed> {
  const iv = random(12)
  const data = await subtle().encrypt({ name: 'AES-GCM', iv }, dek, bytes)
  return { iv: toB64(iv), data: toB64(data) }
}

export async function openBytes(dek: CryptoKey, s: Sealed): Promise<ArrayBuffer> {
  return subtle().decrypt({ name: 'AES-GCM', iv: fromB64(s.iv) }, dek, fromB64(s.data))
}

export async function sealJSON(dek: CryptoKey, value: unknown): Promise<Sealed> {
  return sealBytes(dek, enc.encode(JSON.stringify(value)))
}

export async function openJSON<T>(dek: CryptoKey, s: Sealed): Promise<T> {
  return JSON.parse(dec.decode(await openBytes(dek, s))) as T
}

/** Force du mot de passe (indicative). */
export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3; label: string } {
  let s = 0
  if (pw.length >= 10) s++
  if (pw.length >= 14) s++
  if (/[a-z]/.test(pw) && /[A-Z0-9]/.test(pw) && /[^a-zA-Z]/.test(pw)) s++
  const score = Math.min(3, s) as 0 | 1 | 2 | 3
  return { score, label: ['Trop faible', 'Moyen', 'Bon', 'Très bon'][score] }
}
