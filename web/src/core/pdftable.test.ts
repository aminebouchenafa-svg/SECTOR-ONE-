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

  it('titres centrés et données alignées à gauche, en-tête sur deux lignes (cas réel des noms manquants)', () => {
    const items = [
      // En-tête : « N° » étroit, « Nom et prénom » centré au-dessus d'une large colonne, « Dernier / LC » sur 2 lignes.
      T('N°', 22, 712, 10), T('Nom et prénom', 95, 712, 60), T('Dernier', 215, 712, 30), T('Statut', 290, 712, 25),
      T('LC', 223, 702, 10),
      T('1', 24, 680, 5), T('PILOTE', 42, 680, 30), T('ALPHA', 76, 680, 28), T('10.03.26', 212, 680, 36), T('OK', 296, 680, 10),
      T('2', 24, 661, 5), T('ZED', 42, 661, 16), T('LC pas', 290, 661, 26),
      T('3', 24, 642, 5), T('PILOTE CHARLIE-DELTA-LONG', 42, 642, 140), T('PP', 296, 642, 10)
    ]
    const rows = itemsToRows(items)
    expect(rows).toEqual([
      ['N°', 'Nom et prénom', 'Dernier LC', 'Statut'],
      ['1', 'PILOTE ALPHA', '10.03.26', 'OK'],
      ['2', 'ZED', '', 'LC pas'],
      ['3', 'PILOTE CHARLIE-DELTA-LONG', '', 'PP']
    ])
    const lc = parseLineCheckRows(rows, '2026-12-14')
    expect(lc.map((r) => r.name)).toEqual(['PILOTE ALPHA', 'ZED', 'PILOTE CHARLIE-DELTA-LONG'])
  })
})
