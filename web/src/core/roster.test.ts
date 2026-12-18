import { describe, it, expect } from 'vitest'
import { detectRosterPdf, parseEcrewReport, readGcalEvent, planRosterImport, gcalCoverage, type PosItem, type StoredDuty } from './roster'

// Grille eCrew FICTIVE construite comme le PDF réel : une colonne par jour, texte positionné.
const COLW = 25.9, X0 = 34
function fakeReport(cols: string[][], opts: { f?: (string | null)[]; d?: (string | null)[]; ind?: (string | null)[] } = {}): PosItem[] {
  const it: PosItem[] = []
  const add = (str: string, x: number, top: number, page = 1, w = str.length * 3.2) => it.push({ str, x, top, w, page })
  add('Personal Crew Schedule Report', 346, 22); add('01/03/2027 - 04/03/2027 (All times in UTC)', 349, 55)
  add('99999 PILOTE FICTIF ALG-CP-B738', 17, 86)
  cols.forEach((col, k) => {
    const c = X0 + k * COLW, day = `0${k + 1}/03`
    add(day, c - 9.5, 103, 1, 19); add(['Mon', 'Tue', 'Wed', 'Thu'][k], c - 6, 112.5, 1, 12)
    col.forEach((s, n) => add(s + (n === 0 ? '\u200b' : ''), c - s.length * 1.6, 122.5 + n * 8.15))
    if (opts.ind?.[k]) add(opts.ind[k]!, c - 2, 375)
    if (opts.f?.[k]) add(opts.f[k]!, c - 8, 393.7)
    if (opts.d?.[k]) add(opts.d[k]!, c - 8, 412.8)
  })
  add('F', 15, 393.7); add('D', 15, 412.8); add('Total Hours and Statistics', 18, 446)
  add('Block Hours', 18, 468); add('Landings', 755, 468); add('12:00', 18, 489); add('4', 755, 489)
  // Page 2 : échéances, instruction, descriptions
  add('Expiry Dates', 18, 100, 2); add('Code', 19, 120, 2); add('Description', 287, 120, 2); add('Expiry Date', 555, 120, 2)
  add('MED', 19, 140, 2); add('MEDICAL CHECK', 287, 140, 2); add('01/01/2028', 555, 140, 2)
  add('Training Details', 17, 200, 2); add('Date', 18, 220, 2); add('Time', 120, 220, 2); add('Duty', 221, 220, 2); add('Crew', 357, 220, 2)
  add('02/03/2027', 19, 242, 2); add('0500 - 0900', 120, 242, 2); add('SIMU NG PRESENCE 04:30', 222, 237, 2); add('UTC. ELEVE', 222, 247, 2)
  add('99999 -- PILOTE FICTIF -- Instructor', 357, 237, 2); add('11111 -- STAGIAIRE ALPHA -- Trainee', 357, 247, 2)
  add('Descriptions', 18, 300, 2); add('Duty Codes', 18, 320, 2); add('Indicators', 470, 320, 2)
  add('ING1 - SIMU NG KOUBA PRESENCE 04:30 UTC. INST', 18, 340, 2); add('E - CONTROLE LIGNE PNT (Instructor)', 470, 340, 2)
  add('XYZ - CODE INCONNU', 18, 360, 2)
  return it
}

describe('PDF eCrew (données fictives)', () => {
  const items = fakeReport([
    ['DEB', '08:00', '15:00'],
    ['ING1', '05:00', '09:00'],
    ['22:30', '9160', 'A23:10', 'ALG', '→'],
    ['↓', 'ZZA', 'A00:45', '[B738]', '9161', 'A01:20', 'ZZA', 'ALG', 'A03:00', '[B738]', '03:20']
  ], { f: [null, '04:00', '00:50', '02:25'], d: ['07:00', '04:00', '01:30', '03:20'] })
  const r = parseEcrewReport(items)
  it('période, bureau, simulateur (présence lue dans Descriptions)', () => {
    expect(r.period).toEqual({ from: '2027-03-01', to: '2027-03-04' })
    expect(r.days).toHaveLength(4)
    expect(r.duties[0]).toMatchObject({ day: '2027-03-01', code: 'DEB', kind: 'OFFICE', start: '08:00', end: '15:00', dutyTime: '07:00' })
    expect(r.duties[1]).toMatchObject({ code: 'ING1', kind: 'SIM_INSTR', report: '04:30', start: '05:00', end: '09:00' })
  })
  it('service qui passe minuit : étapes, fin le lendemain, F et D additionnés', () => {
    const v = r.duties[2]
    expect(v).toMatchObject({ day: '2027-03-03', kind: 'FLIGHT', code: '9160-9161', report: '22:30', end: '03:20', endDay: 1, flightTime: '03:15', dutyTime: '04:50', label: 'ALG-ZZA-ALG' })
    expect(v.legs[0]).toMatchObject({ from: 'ALG', to: 'ZZA', dep: '23:10', arr: '00:45', depActual: true, arrDay: 1, aircraft: 'B738' })
    expect(v.legs[1]).toMatchObject({ from: 'ZZA', to: 'ALG', dep: '01:20', depDay: 1, arrDay: 1 })
    expect(r.days[3].duties).toHaveLength(0)
  })
  it('mise en place (*), contrôle (E), retard, type avion', () => {
    const r2 = parseEcrewReport(fakeReport([
      ['05:05', '9170', 'A05:30', '*ALG', 'ZZC', 'A06:50', '9150', 'A07:25', 'ZZC', 'ZZD', 'A08:52', '[B738]', 'Delay', '00:20', '09:10'],
      ['06:45', '9336', '08:00', 'ALG', 'ZZB', 'A10:00', '(E)', '[B736]', '13:15'],
      ['/RH'], ['QQQ']
    ], { ind: [null, 'E', null, null] }))
    const [a, b, c, d] = r2.duties
    expect(a.legs.map((l) => [l.flight, l.deadhead, l.aircraft, l.delay])).toEqual([['9170', true, null, null], ['9150', false, 'B738', '00:20']])
    expect(b).toMatchObject({ check: true, code: '9336' }); expect(b.legs[0]).toMatchObject({ check: true, depActual: false, dep: '08:00' })
    expect(c).toMatchObject({ code: '/RH', kind: 'REST', allDay: true })
    expect(d).toMatchObject({ code: 'QQQ', kind: 'UNKNOWN', label: 'À classer' })
  })
  it('échéances, instruction (sans Other Crew), descriptions, totaux', () => {
    expect(r.expiries).toEqual([{ code: 'MED', description: 'MEDICAL CHECK', date: '2028-01-01' }])
    expect(r.training).toEqual([{ day: '2027-03-02', start: '05:00', end: '09:00', duty: 'SIMU NG PRESENCE 04:30 UTC. ELEVE', crew: [{ id: '99999', name: 'PILOTE FICTIF', role: 'Instructor' }, { id: '11111', name: 'STAGIAIRE ALPHA', role: 'Trainee' }] }])
    expect(r.descriptions.map((d) => [d.code, d.report])).toEqual([['ING1', '04:30'], ['XYZ', null]])
    expect(r.totals).toEqual({ 'Heures bloc': '12:00', Atterrissages: '4' })
  })
  it('reconnaît le PDF MyCrew (refusé) et le PDF eCrew', () => {
    expect(detectRosterPdf('Personal Crew Schedule Report. Period: 01/12/2026 START to 31/12/2026 END\nNAME : X\nQUALIFICATIONS : B738')).toBe('MYCREW')
    expect(detectRosterPdf('Personal Crew Schedule Report\n01/12/2026 - 31/12/2026 (All times in UTC)')).toBe('ECREW')
    expect(detectRosterPdf('Autre document')).toBe('UNKNOWN')
  })
})

describe('Google Agenda (événements eCrew fictifs)', () => {
  const sig = 'Reporting time : 0500\nING1 - ALG (0500) - ALG (0900)\nDebriefing time : 0900\n* All times in UTC\nCreated by the AIMS eCrew app'
  it('activité, repos sur la journée, événement personnel ignoré', () => {
    const a = readGcalEvent({ id: '1', summary: 'ING1   ALG-ALG', location: '(0500Z-0900Z)  ALG', description: sig, start: { dateTime: '2027-03-02T06:00:00+01:00' }, end: { dateTime: '2027-03-02T10:00:00+01:00' } })
    expect(a.duty).toMatchObject({ day: '2027-03-02', code: 'ING1', kind: 'SIM_INSTR', start: '05:00', end: '09:00', report: '04:30' })
    const b = readGcalEvent({ id: '2', summary: '/RH  Repos Hebdomadaire', description: 'Created by the AIMS eCrew app', start: { date: '2027-03-03' }, end: { date: '2027-03-04' } })
    expect(b.duty).toMatchObject({ day: '2027-03-03', code: '/RH', kind: 'REST', allDay: true })
    expect(readGcalEvent({ id: '3', summary: 'Dîner', start: { date: '2027-03-03' }, end: { date: '2027-03-04' } })).toMatchObject({ duty: null, ignored: 'PERSONAL', suspicious: false })
    expect(readGcalEvent({ id: '4', summary: 'DEB ALG-ALG', location: '(0800Z-1500Z) ALG', start: { date: '2027-03-03' }, end: { date: '2027-03-04' } })).toMatchObject({ duty: null, suspicious: true })
  })
  it('vol au format inconnu : « À classer », jamais deviné', () => {
    const v = readGcalEvent({ id: '5', summary: 'AH1000 ALG-CDG', location: '(0930Z-1210Z) ALG', description: 'Created by the AIMS eCrew app', start: { dateTime: '2027-03-04T10:30:00+01:00' }, end: { dateTime: '2027-03-04T13:10:00+01:00' } })
    expect(v.duty).toMatchObject({ kind: 'UNKNOWN', label: 'À classer', start: '09:30', end: '12:10' })
  })
})

describe('Rapprochement (jamais de suppression du passé par l’agenda)', () => {
  const D = (id: string, day: string, code: string, start: string | null, end: string | null, extra: Partial<StoredDuty> = {}): StoredDuty =>
    ({ id, day, code, kind: 'OFFICE', label: '', report: start, start, end, endDay: 0, allDay: !start, legs: [], flightTime: null, dutyTime: null, check: false, raw: '', sources: ['PDF'], ...extra })
  const existing = [D('a', '2027-03-01', 'DEB', '08:00', '15:00'), D('b', '2027-03-05', 'DEB', '08:00', '15:00'), D('c', '2027-03-06', 'ING1', '05:00', '09:00'), D('d', '2027-03-07', 'DEB', '08:00', '15:00')]
  it('agenda : ajouts, changements, suppressions seulement à partir d’aujourd’hui', () => {
    const inc = [D('', '2027-03-05', 'DEB', '08:00', '15:00'), D('', '2027-03-06', 'ING1', '05:00', '09:30'), D('', '2027-03-08', '/RH', null, null)]
    const cov = gcalCoverage(inc, '2027-03-04')!
    const plan = planRosterImport(existing, inc, 'GCAL', cov, '2027-03-04')
    expect(plan.map((c) => [c.kind, (c.incoming ?? c.existing)!.day])).toEqual([['SAME', '2027-03-05'], ['CHANGE', '2027-03-06'], ['REMOVE', '2027-03-07'], ['ADD', '2027-03-08']])
    expect(plan.find((c) => c.kind === 'CHANGE')!.diff).toEqual(['horaires'])
    expect(plan.some((c) => c.existing?.id === 'a' && c.kind === 'REMOVE')).toBe(false) // 01/03 passé : jamais supprimé
  })
  it('PDF : couvre tout le mois, passé compris', () => {
    const plan = planRosterImport(existing, [D('', '2027-03-05', 'DEB', '08:00', '15:00')], 'PDF', { from: '2027-03-01', to: '2027-03-31' }, '2027-03-04')
    expect(plan.filter((c) => c.kind === 'REMOVE').map((c) => c.existing!.id)).toEqual(['a', 'c', 'd'])
  })
})
