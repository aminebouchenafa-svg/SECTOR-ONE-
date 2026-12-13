// Décodage LOCAL et déterministe d'un METAR brut (aucune IA) : vent, visibilité, nuages, phénomènes,
// température, QNH, et choix d'une icône. Une valeur absente ou illisible reste null.

export type WxIcon = 'thunder' | 'snow' | 'rain' | 'showers' | 'drizzle' | 'fog' | 'dust' | 'wind' | 'overcast' | 'cloudy' | 'partly' | 'sun'

export interface Metar {
  raw: string
  station: string | null
  time: string | null // « 13/11:30Z »
  windDir: number | null; windVariable: boolean; windKt: number | null; gustKt: number | null
  visibilityM: number | null; cavok: boolean
  weather: string[] // libellés français des phénomènes
  clouds: { cover: 'FEW' | 'SCT' | 'BKN' | 'OVC' | 'VV'; ft: number | null; cb: boolean }[]
  tempC: number | null; dewC: number | null; qnh: number | null
  icon: WxIcon; label: string
}

const PHENO: Record<string, string> = {
  TS: 'Orage', SN: 'Neige', SG: 'Neige en grains', GR: 'Grêle', GS: 'Grésil', PL: 'Granules de glace', RA: 'Pluie', DZ: 'Bruine',
  FG: 'Brouillard', BR: 'Brume', HZ: 'Brume sèche', FU: 'Fumée', SA: 'Sable', DU: 'Poussière', DS: 'Tempête de poussière', SS: 'Tempête de sable',
  SQ: 'Grains', FC: 'Trombe', VA: 'Cendres volcaniques', PO: 'Tourbillons de poussière', UP: 'Précipitations'
}
const DESC: Record<string, string> = { SH: 'averses', FZ: 'givrant(e)', BL: 'chasse', DR: 'chasse basse', MI: 'mince', BC: 'bancs', PR: 'partiel', VC: 'au voisinage' }

export function parseMetar(input: string): Metar | null {
  const raw = input.replace(/\s+/g, ' ').trim()
  if (!raw) return null
  const toks = raw.replace(/=$/, '').split(' ')
  let i = 0
  if (toks[i] === 'METAR' || toks[i] === 'SPECI') i++
  const m: Metar = { raw, station: null, time: null, windDir: null, windVariable: false, windKt: null, gustKt: null, visibilityM: null, cavok: false,
    weather: [], clouds: [], tempC: null, dewC: null, qnh: null, icon: 'sun', label: '' }
  const codes: string[] = []
  if (/^[A-Z]{4}$/.test(toks[i] ?? '')) m.station = toks[i++]
  for (; i < toks.length; i++) {
    const t = toks[i]
    if (t === 'TEMPO' || t === 'BECMG' || t === 'RMK' || t === 'NOSIG') break // tendance : hors observation
    let x: RegExpMatchArray | null
    if ((x = t.match(/^(\d{2})(\d{2})(\d{2})Z$/))) m.time = `${x[1]}/${x[2]}:${x[3]}Z`
    else if ((x = t.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
      const k = x[4] === 'MPS' ? 1.944 : 1
      m.windVariable = x[1] === 'VRB'; m.windDir = m.windVariable ? null : +x[1]
      m.windKt = Math.round(+x[2] * k); m.gustKt = x[3] ? Math.round(+x[3] * k) : null
    } else if (/^\d{3}V\d{3}$/.test(t)) m.windVariable = true
    else if (t === 'CAVOK') { m.cavok = true; m.visibilityM = 10000 }
    else if (/^\d{4}$/.test(t) && m.visibilityM === null) m.visibilityM = +t === 9999 ? 10000 : +t
    else if ((x = t.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?$/))) m.clouds.push({ cover: x[1] as 'FEW', ft: /\d/.test(x[2]) ? +x[2] * 100 : null, cb: x[3] === 'CB' || x[3] === 'TCU' })
    else if ((x = t.match(/^(M?\d{2})\/(M?\d{2})?$/))) { m.tempC = +x[1].replace('M', '-'); m.dewC = x[2] ? +x[2].replace('M', '-') : null }
    else if ((x = t.match(/^Q(\d{4})$/))) m.qnh = +x[1]
    else if ((x = t.match(/^A(\d{4})$/))) m.qnh = Math.round(+x[1] / 100 * 33.8639)
    else if ((x = t.match(/^([+-]|VC)?((?:MI|BC|PR|DR|BL|SH|TS|FZ)?)((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)*)$/)) && (x[2] || x[3])) {
      codes.push(t)
      const parts = (x[3].match(/../g) ?? []).map((c) => PHENO[c] ?? c)
      const label = [x[2] === 'TS' ? 'Orage' : '', ...parts].filter(Boolean).join(' et ')
      const intensity = x[1] === '+' ? ' forte' : x[1] === '-' ? ' faible' : ''
      const extra = [x[2] && x[2] !== 'TS' ? DESC[x[2]] : '', x[1] === 'VC' ? DESC.VC : ''].filter(Boolean).join(', ')
      m.weather.push(`${label}${intensity}${extra ? ` (${extra})` : ''}`)
    }
  }
  const has = (re: RegExp) => codes.some((c) => re.test(c))
  const cover = m.clouds.reduce((a, c) => Math.max(a, ['FEW', 'SCT', 'BKN', 'OVC', 'VV'].indexOf(c.cover)), -1)
  const strongWind = (m.windKt ?? 0) >= 20 || (m.gustKt ?? 0) >= 25
  const icon: WxIcon = has(/TS/) ? 'thunder' : has(/SN|SG|PL|GR|GS/) ? 'snow' : has(/SHRA|^\+?-?RA|RA/) ? (has(/SH/) ? 'showers' : 'rain') : has(/DZ/) ? 'drizzle'
    : has(/FG|BR|HZ|FU/) ? 'fog' : has(/SA|DU|SS|DS|PO/) ? 'dust' : strongWind ? 'wind' : cover >= 3 ? 'overcast' : cover === 2 ? 'cloudy' : cover >= 0 ? 'partly' : 'sun'
  const LABEL: Record<WxIcon, string> = { thunder: 'Orage', snow: 'Neige', rain: 'Pluie', showers: 'Averses', drizzle: 'Bruine', fog: 'Brouillard / brume', dust: 'Sable / poussière', wind: 'Vent fort', overcast: 'Couvert', cloudy: 'Nuageux', partly: 'Peu nuageux', sun: m.cavok ? 'CAVOK – ciel clair' : 'Ciel clair' }
  m.icon = icon; m.label = m.weather[0] ?? LABEL[icon]
  if (!m.weather.length && strongWind && icon !== 'wind') m.label = `${LABEL[icon]}, vent fort`
  return m
}

/** « 270° 15 kt, rafales 25 » / « Variable 3 kt » / « Calme ». */
export function windText(m: Metar): string {
  if (m.windKt === null) return '—'
  if (m.windKt === 0) return 'Calme'
  const dir = m.windVariable || m.windDir === null ? 'Variable' : `${String(m.windDir).padStart(3, '0')}°`
  return `${dir} ${m.windKt} kt${m.gustKt ? `, rafales ${m.gustKt}` : ''}`
}
