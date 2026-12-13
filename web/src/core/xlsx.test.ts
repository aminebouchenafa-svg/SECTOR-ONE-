import { describe, it, expect } from 'vitest'
import { deflateRawSync } from 'node:zlib'
import { readXlsx, csvToRows, excelSerialToDate } from './xlsx'
import { parseLineCheckRows, parseSimPlanningRows } from './rules'

// Fabrique un .xlsx minimal (archive ZIP compressée) — données FICTIVES.
function zip(files: Record<string, string>): ArrayBuffer {
  const enc = new TextEncoder()
  const locals: Uint8Array[] = [], centrals: Uint8Array[] = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const nameB = enc.encode(name), raw = enc.encode(content), data = new Uint8Array(deflateRawSync(raw))
    const lh = new DataView(new ArrayBuffer(30))
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(8, 8, true); lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true); lh.setUint16(26, nameB.length, true)
    const local = new Uint8Array([...new Uint8Array(lh.buffer), ...nameB, ...data])
    const ch = new DataView(new ArrayBuffer(46))
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(10, 8, true); ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true); ch.setUint16(28, nameB.length, true); ch.setUint32(42, offset, true)
    centrals.push(new Uint8Array([...new Uint8Array(ch.buffer), ...nameB]))
    locals.push(local); offset += local.length
  }
  const cd = centrals.reduce((a, c) => a + c.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, centrals.length, true); end.setUint16(10, centrals.length, true); end.setUint32(12, cd, true); end.setUint32(16, offset, true)
  const all = [...locals, ...centrals, new Uint8Array(end.buffer)]
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0))
  let p = 0; for (const c of all) { out.set(c, p); p += c.length }
  return out.buffer
}

const FILES = {
  'xl/workbook.xml': '<workbook><sheets><sheet name="CDB" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml': '<sst><si><t>Nom</t></si><si><t>Dernier LC</t></si><si><t>Statut</t></si><si><t>PILOTE ALPHA</t></si><si><r><t>LC </t></r><r><t>pas</t></r></si></sst>',
  'xl/styles.xml': '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
  'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>'
    + '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" s="1"><v>46091</v></c><c r="C2" t="s"><v>4</v></c></row></sheetData></worksheet>'
}

describe('Lecture Excel et CSV', () => {
  it('lit un .xlsx compressé : chaînes partagées, texte enrichi, dates', async () => {
    const sheets = await readXlsx(zip(FILES))
    expect(sheets[0].name).toBe('CDB')
    expect(sheets[0].rows).toEqual([['Nom', 'Dernier LC', 'Statut'], ['PILOTE ALPHA', '10/03/2026', 'LC pas']])
    const lc = parseLineCheckRows(sheets[0].rows, '2026-12-14')
    expect(lc[0]).toMatchObject({ name: 'PILOTE ALPHA', lastCheck: '2026-03-10', status: 'LC_PAS' })
  })
  it('date Excel', () => expect(excelSerialToDate(46091)).toBe('10/03/2026'))
  it('CSV avec guillemets et point-virgule', () => expect(csvToRows('a;"b;c";"d ""e"""')[0]).toEqual(['a', 'b;c', 'd "e"']))
  it('planning : date en 1re colonne et nom du jour', () => {
    const e = parseSimPlanningRows([['14/12/2026', 'INSTR A', 'INSTR B'], ['', 'PEQ 35 FBS 2', 'CDB:ALPHA+FO:BRAVO']], '2026-12-14')
    expect(e.map((x) => [x.day, x.slot, x.code.kind])).toEqual([['2026-12-14', 1, 'FBS'], ['2026-12-14', 2, 'RECURRENT']])
    expect(parseSimPlanningRows([['Lundi 14.12.26', 'INSTR A'], ['', 'SKT']], '2026-12-14')[0].day).toBe('2026-12-14')
  })
})

import { parseRosterRows, splitFullName } from './rules'
describe("Effectif des pilotes", () => {
  it('colonnes reconnues, nom complet séparé, fonction CDB/OPL et TRI', () => {
    const r = parseRosterRows([['Matricule', 'Nom et prénom', 'Fonction', 'Base'], ['1001', 'ALPHA Karim', 'CDB TRI', 'ALG'], ['1002', 'BRAVO Lina', 'FO', 'ORN'], ['', '', '', '']])
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ lastName: 'ALPHA', firstName: 'Karim', employeeNumber: '1001', rank: 'CDB', role: 'TRI', base: 'ALG' })
    expect(r[1]).toMatchObject({ lastName: 'BRAVO', firstName: 'Lina', rank: 'OPL' })
    expect(splitFullName('Ben Ali CHARLIE')).toEqual({ lastName: 'CHARLIE', firstName: 'Ben Ali' })
  })
})
