import { describe, it, expect } from 'vitest'
import { mergeData } from './merge'
import { emptyData } from './defaults'
import type { AppData, Note } from './types'

const note = (id: string, title: string, updatedAt: string, deleted = false): Note => ({
  id, title, updatedAt, createdAt: '2026-01-01T00:00:00Z', content: '', kind: 'SIMPLE', category: null, caseId: null, person: null,
  pinned: false, attachmentIds: [], deleted })

describe('Fusion de sauvegardes', () => {
  it('ajoute, met à jour selon la date et propage les suppressions', () => {
    const a: AppData = emptyData(), b: AppData = emptyData()
    a.notes = [note('1', 'local récent', '2026-12-10T00:00:00Z'), note('2', 'local ancien', '2026-12-01T00:00:00Z'), note('3', 'à supprimer', '2026-12-01T00:00:00Z')]
    b.notes = [note('1', 'distant ancien', '2026-12-05T00:00:00Z'), note('2', 'distant récent', '2026-12-08T00:00:00Z'),
      note('3', 'à supprimer', '2026-12-09T00:00:00Z', true), note('4', 'nouvelle', '2026-12-02T00:00:00Z')]
    b.dictionary = structuredClone(a.dictionary); b.templates = structuredClone(a.templates)
    a.profile.fullName = 'Profil local'
    const { data, report } = mergeData(a, b)
    const byId = Object.fromEntries(data.notes.map((n) => [n.id, n]))
    expect(byId['1'].title).toBe('local récent')
    expect(byId['2'].title).toBe('distant récent')
    expect(byId['3'].deleted).toBe(true)
    expect(byId['4'].title).toBe('nouvelle')
    expect(report).toEqual({ added: 1, updated: 2, kept: 1 + a.dictionary.length + a.templates.length })
    expect(data.profile.fullName).toBe('Profil local')
    // Les données locales d'origine ne sont pas modifiées.
    expect(a.notes).toHaveLength(3)
  })
})
