import { describe, it, expect } from 'vitest'
import { parseMetar, windText } from './metar'

// METAR construits pour le test (exemples de format, pas d'observation réelle).
describe('Décodage METAR', () => {
  it('ciel clair, CAVOK', () => {
    const m = parseMetar('METAR DAAT 131130Z 27008KT CAVOK 18/04 Q1021 NOSIG=')!
    expect([m.station, m.time, m.windDir, m.windKt, m.cavok, m.tempC, m.dewC, m.qnh, m.icon]).toEqual(['DAAT', '13/11:30Z', 270, 8, true, 18, 4, 1021, 'sun'])
    expect(windText(m)).toBe('270° 8 kt')
  })
  it('orage avec cumulonimbus', () => {
    const m = parseMetar('DAAG 131200Z 24015G28KT 4000 TSRA FEW020CB BKN030 22/18 Q1008')!
    expect(m.icon).toBe('thunder'); expect(m.label).toBe('Orage et Pluie'); expect(m.gustKt).toBe(28); expect(m.clouds[0].cb).toBe(true)
  })
  it('neige, pluie, averses, bruine, brouillard, sable, vent fort, nuages', () => {
    expect(parseMetar('XXXX 131200Z 36005KT 1500 -SN OVC008 M02/M04 Q1015')!.icon).toBe('snow')
    expect(parseMetar('XXXX 131200Z 20010KT 6000 RA BKN015 12/10 Q1012')!.icon).toBe('rain')
    expect(parseMetar('XXXX 131200Z 20010KT 9999 SHRA SCT025 14/10 Q1012')!.icon).toBe('showers')
    expect(parseMetar('XXXX 131200Z 00000KT 3000 DZ OVC004 10/09 Q1018')!.icon).toBe('drizzle')
    expect(parseMetar('XXXX 130600Z 00000KT 0200 FG VV001 08/08 Q1022')!.icon).toBe('fog')
    expect(parseMetar('XXXX 131200Z 18025KT 2000 SA NSC 30/05 Q1006')!.icon).toBe('dust')
    expect(parseMetar('XXXX 131200Z 31028G40KT 9999 FEW030 15/02 Q1010')!.icon).toBe('wind')
    expect(parseMetar('XXXX 131200Z 31008KT 9999 OVC030 15/02 Q1010')!.icon).toBe('overcast')
    expect(parseMetar('XXXX 131200Z 31008KT 9999 FEW030 15/02 Q1010')!.icon).toBe('partly')
  })
  it('la tendance (TEMPO) ne change pas l’observation', () => {
    expect(parseMetar('XXXX 131200Z 31008KT 9999 FEW030 15/02 Q1010 TEMPO TSRA')!.icon).toBe('partly')
  })
  it('vent en m/s converti en nœuds', () => {
    expect(parseMetar('UUEE 131200Z 27005MPS 9999 SCT020 M05/M08 Q1015')!.windKt).toBe(10)
  })
})
