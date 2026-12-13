import { describe, it, expect } from 'vitest'
import { itemsToRows } from './pdftable'
import { parseLineCheckRows } from './rules'

// Positions de texte simulées (données FICTIVES), comme pdf.js les fournit.
const T = (str: string, x: number, y: number, w = str.length * 5) => ({ str, x, y, w })

describe('Lecture de tableau PDF', () => {
  it('reconstruit lignes et colonnes, y compris cellules vides et mots coupés', () => {
    const items = [
      T('N°', 20, 700), T('Nom', 50, 700), T('Dernier LC', 200, 700), T('Statut', 300, 700),
      T('1', 20, 680), T('PILOTE', 50, 680, 30), T(' ALPHA', 80.5, 680, 30), T('10.03.26', 200, 680), T('OK', 300, 680),
      T('2', 20, 661), T('PILOTE BRAVO', 50, 661), T('LC pas', 300, 661)
    ]
    const rows = itemsToRows(items)
    expect(rows).toEqual([['N°', 'Nom', 'Dernier LC', 'Statut'], ['1', 'PILOTE ALPHA', '10.03.26', 'OK'], ['2', 'PILOTE BRAVO', '', 'LC pas']])
    const lc = parseLineCheckRows(rows, '2026-12-14')
    expect(lc.map((r) => [r.name, r.status])).toEqual([['PILOTE ALPHA', 'OK'], ['PILOTE BRAVO', 'LC_PAS']])
  })
})
