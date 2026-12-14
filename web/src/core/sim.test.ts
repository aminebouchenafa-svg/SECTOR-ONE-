import { describe, it, expect } from 'vitest'
import { normalizeRank, guessPopulation, parsePeqLegend, DEFAULT_SLOTS, dedupeLineChecks, dedupeRoster, parseSimCode, planSimImport, simWindow, type SimImportEntry, type SimLike, type RosterRow, type LineCheckImportRow } from './rules'

// Données FICTIVES uniquement.
const E = (day: string, slot: number, raw: string): SimImportEntry => ({ day, slot, instructor: 'INSTR X', code: parseSimCode(raw)! })
const S = (id: string, date: string, slot: number, code: string, extra: Partial<SimLike> = {}): SimLike => ({ id, date, slot, code, status: 'SCHEDULED', source: 'import', history: [{ text: 'Importée' }], ...extra })

describe('Planning simulateur — fenêtre et import mensuel', () => {
  it('fenêtre : deux mois avant le mois courant jusqu’à la fin du mois suivant', () => {
    expect(simWindow('2026-12-13')).toEqual({ from: '2026-10-01', to: '2027-01-31' })
    expect(simWindow('2027-02-28')).toEqual({ from: '2026-12-01', to: '2027-03-31' })
  })
  it('remplace les séances importées des jours du nouveau fichier, garde les séances manuelles ou modifiées', () => {
    const existing = [
      S('a', '2026-12-20', 1, 'PEQ 35 FBS 2'),
      S('b', '2026-12-20', 2, 'CDB:X+FO:Y'),
      S('c', '2026-12-20', 3, 'PEQ 36 FFS 1', { source: 'manual', history: [{ text: 'Créée' }] }),
      S('d', '2026-12-20', 4, 'PEQ 37 FFS 2', { status: 'SWAP_PENDING' }),
      S('e', '2026-12-21', 1, 'PEQ 35 FBS 3'),
      S('f', '2026-12-20', 5, 'PEQ 38 FFS 3', { source: undefined, history: [{ text: 'Importée depuis un planning CSV' }] })
    ]
    const plan = planSimImport(existing, [E('2026-12-20', 1, 'PEQ 35 FBS 2'), E('2026-12-20', 2, 'PEQ 40 FBS 1'), E('2026-09-02', 1, 'PEQ 1 FBS 1')], '2026-12-13')
    expect(plan.remove.sort()).toEqual(['b', 'f'])
    expect(plan.add.map((e) => e.code.raw)).toEqual(['PEQ 40 FBS 1'])
    expect(plan.skippedOld).toBe(1)
  })
  it('ne remplace pas une séance liée à une permutation en cours', () => {
    const plan = planSimImport([S('a', '2026-12-20', 1, 'PEQ 35 FBS 2')], [E('2026-12-20', 1, 'PEQ 35 FBS 3')], '2026-12-13', new Set(['a']))
    expect(plan.remove).toEqual([])
  })
})

describe('Doublons à l’import', () => {
  const R = (lastName: string, firstName: string, employeeNumber = ''): RosterRow => ({ lastName, firstName, employeeNumber, rank: '', role: '', base: '', aircraftType: '', warnings: [] })
  it('effectif : même matricule ou même nom + prénom', () => {
    const r = dedupeRoster([R('ALPHA', 'Un', '100'), R('ALPHA', 'Un'), R('ALPHÂ', 'un'), R('BRAVO', 'Deux', '100'), R('CHARLIE', 'Trois')])
    expect(r.rows.map((x) => x.lastName)).toEqual(['ALPHA', 'CHARLIE'])
    expect(r.removed).toBe(3)
  })
  it('Line Checks : la dernière ligne du même pilote l’emporte', () => {
    const L = (name: string, status: string, population: 'CDB' | 'FO' = 'CDB') => ({ number: 1, employeeNumber: null, name, base: null, population, lastCheck: null, lastCheckUncertain: false, plannedDate: null, plannedUncertain: false, status, observation: '', warnings: [] }) as unknown as LineCheckImportRow
    const r = dedupeLineChecks([L('PILOTE A', 'PROG'), L('PILOTE B', 'OK'), L('Pilote A', 'OK'), L('PILOTE A', 'OK', 'FO')])
    expect(r.rows.map((x) => `${x.name}/${x.status}/${x.population}`)).toEqual(['PILOTE B/OK/CDB', 'Pilote A/OK/CDB', 'PILOTE A/OK/FO'])
  })
})

describe('Planning simulateur — légende PEQ et créneaux', () => {
  it('créneaux de 4 h : S1 06:00, S2 10:15, S3 14:30, S4 18:45, S5 23:00', () => {
    expect(DEFAULT_SLOTS.map((x) => `${x.start}-${x.end}`)).toEqual(['06:00-10:00', '10:15-14:15', '14:30-18:30', '18:45-22:45', '23:00-03:00'])
  })
  it('lit les noms des PEQ (même cellule, cellules voisines ou en dessous), ignore les séances', () => {
    const rows = [
      ['PLANNING SIMU B737NG (FICTIF)', '', '', ''],
      ['PEQ 34 : CDB ALPHA / OPL BRAVO', '', 'PEQ 35', 'CDB CHARLIE', 'OPL DELTA'],
      ['PEQ 36', '', 'PEQ 37 FBS 2', ''],
      ['CDB ECHO', '', '', ''],
      ['OPL FOXTROT', '', '', ''],
      ['', '', '', ''],
      ['Lundi', '14/12/2026', 'INSTR A', 'INSTR B'],
      ['', '', 'PEQ 34 FBS 1', 'PEQ 99 : CDB ZULU']
    ]
    const m = parsePeqLegend(rows, '2026-12-14')
    expect(Object.fromEntries(m)).toEqual({ 34: ['CDB ALPHA', 'OPL BRAVO'], 35: ['CDB CHARLIE', 'OPL DELTA'], 36: ['CDB ECHO', 'OPL FOXTROT'] })
  })
  it('« CDB; RIDA+FO:BOUDERMINE » → participants sans le grade', () => {
    expect(parseSimCode('CDB; RIDA+FO:BOUDERMINE')!.participants).toEqual(['RIDA', 'BOUDERMINE'])
  })
})

describe('Équipages — fonction CDB / OPL', () => {
  it('normalise les libellés', () => {
    expect(['CDB', 'Cdt', 'Commandant de bord', 'Captain', 'FO', 'F/O', 'OPL', 'Copilote', 'Pilote de ligne', 'TRI'].map(normalizeRank)).toEqual(['CDB', 'CDB', 'CDB', 'CDB', 'OPL', 'OPL', 'OPL', 'OPL', 'OPL', ''])
  })
  it('devine la population d’un classement d’après le titre ou le nom du fichier', () => {
    expect(guessPopulation('CLASSEMENT_PROFESSIONNEL_DEFINITIF_FO_ANNEE_2026.pdf', 'Page 1', [['Rang', 'Nom']])).toBe('OPL')
    expect(guessPopulation('liste.xlsx', 'Feuille 1', [['CLASSEMENT PROFESSIONNEL DEFINITIF CDB ANNEE 2026'], ['Rang', 'Nom']])).toBe('CDB')
    expect(guessPopulation('liste.xlsx', 'Feuille 1', [['Rang', 'Nom']])).toBe('')
  })
})
