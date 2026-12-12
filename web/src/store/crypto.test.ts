import { describe, it, expect } from 'vitest'
import { createVault, unlockVault, changePassword, regenerateRecovery, sealJSON, openJSON, normalizeRecoveryCode, generateRecoveryCode, WrongSecretError } from './crypto'

// Itérations réduites pour la rapidité des tests (la production utilise PBKDF2_ITERATIONS).
const IT = 1000

describe('Coffre chiffré', () => {
  it('se déverrouille avec le mot de passe ou la clé de secours, pas autrement', async () => {
    const { header, dek, recoveryCode } = await createVault('Secret-Test-2026', IT)
    const sealed = await sealJSON(dek, { hello: 'monde' })
    expect(JSON.stringify(header)).not.toContain('Secret-Test-2026')
    expect(JSON.stringify(header)).not.toContain(recoveryCode)

    const a = await unlockVault(header, 'Secret-Test-2026')
    expect(a.via).toBe('password')
    expect(await openJSON(a.dek, sealed)).toEqual({ hello: 'monde' })

    // Clé de secours saisie en minuscules, sans tirets.
    const b = await unlockVault(header, recoveryCode.toLowerCase().replace(/-/g, ' '))
    expect(b.via).toBe('recovery')
    expect(await openJSON(b.dek, sealed)).toEqual({ hello: 'monde' })

    await expect(unlockVault(header, 'mauvais')).rejects.toBeInstanceOf(WrongSecretError)
  })

  it('mot de passe oublié : la clé de secours permet d’en définir un nouveau', async () => {
    const { header, recoveryCode } = await createVault('ancien', IT)
    const { dek } = await unlockVault(header, recoveryCode)
    const h2 = await changePassword(header, dek, 'nouveau')
    expect((await unlockVault(h2, 'nouveau')).via).toBe('password')
    await expect(unlockVault(h2, 'ancien')).rejects.toBeInstanceOf(WrongSecretError)
    expect((await unlockVault(h2, recoveryCode)).via).toBe('recovery')
  })

  it('une nouvelle clé de secours invalide l’ancienne', async () => {
    const { header, dek, recoveryCode } = await createVault('pw', IT)
    const { header: h2, recoveryCode: r2 } = await regenerateRecovery(header, dek)
    expect(r2).not.toBe(recoveryCode)
    await expect(unlockVault(h2, recoveryCode)).rejects.toBeInstanceOf(WrongSecretError)
    expect((await unlockVault(h2, r2)).via).toBe('recovery')
  })

  it('format de la clé de secours', () => {
    const c = generateRecoveryCode()
    expect(c).toMatch(/^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/)
    expect(normalizeRecoveryCode(c.toLowerCase())).toHaveLength(24)
  })
})
