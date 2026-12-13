import type { WxIcon } from '../core/metar'

// Dessins météo vectoriels (soleil, nuages, pluie, neige, orage, brouillard, vent, sable).
const SUN = '#FFC14D', CLOUD = '#DCE6F5', CLOUD2 = '#9FB2CC', RAIN = '#3DC2FF', BOLT = '#FFD23F'

const Sun = ({ x = 32, y = 32, r = 11 }: { x?: number; y?: number; r?: number }) => (
  <g style={{ filter: `drop-shadow(0 0 6px ${SUN})` }}>
    <circle cx={x} cy={y} r={r} fill={SUN} />
    {Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return <line x1={x + Math.cos(a) * (r + 4)} y1={y + Math.sin(a) * (r + 4)} x2={x + Math.cos(a) * (r + 9)} y2={y + Math.sin(a) * (r + 9)} stroke={SUN} stroke-width="3" stroke-linecap="round" /> })}
  </g>
)
const Cloud = ({ dx = 0, dy = 0, c = CLOUD }: { dx?: number; dy?: number; c?: string }) => (
  <path transform={`translate(${dx} ${dy})`} d="M18 46h30a10 10 0 0 0 0-20 14 14 0 0 0-27-3 11 11 0 0 0-3 23z" fill={c} stroke="rgba(255,255,255,.25)" stroke-width="1" />
)
const drops = (c: string, n: number, w = 2.6, len = 7) => Array.from({ length: n }, (_, i) => <line x1={20 + i * 9} y1={51} x2={17 + i * 9} y2={51 + len} stroke={c} stroke-width={w} stroke-linecap="round" />)

export function WeatherIcon({ icon, size = 64 }: { icon: WxIcon; size?: number }) {
  const body = (() => {
    switch (icon) {
      case 'sun': return <Sun />
      case 'partly': return <><Sun x={24} y={22} r={9} /><Cloud dx={4} dy={8} /></>
      case 'cloudy': return <><Cloud dx={-6} dy={-6} c={CLOUD2} /><Cloud dx={4} dy={4} /></>
      case 'overcast': return <><Cloud dx={-8} dy={-8} c={CLOUD2} /><Cloud dx={6} dy={-4} c={CLOUD2} /><Cloud dx={0} dy={4} /></>
      case 'rain': return <><Cloud dy={-6} />{drops(RAIN, 4)}</>
      case 'showers': return <><Sun x={22} y={16} r={8} /><Cloud dx={2} dy={-4} />{drops(RAIN, 3)}</>
      case 'drizzle': return <><Cloud dy={-6} />{drops(RAIN, 4, 2, 3)}</>
      case 'snow': return <><Cloud dy={-6} />{[19, 32, 45].map((x, i) => <g transform={`translate(${x} ${i % 2 ? 57 : 53})`} stroke="#FFFFFF" stroke-width="2" stroke-linecap="round">{[0, 60, 120].map((r) => <line x1="-5" y1="0" x2="5" y2="0" transform={`rotate(${r})`} />)}</g>)}</>
      case 'thunder': return <><Cloud dy={-8} c={CLOUD2} /><path d="M34 38l-8 13h7l-4 11 12-15h-7l5-9z" fill={BOLT} style={{ filter: `drop-shadow(0 0 5px ${BOLT})` }} />{drops(RAIN, 2).map((l, i) => <g transform={`translate(${i ? 22 : -4} 0)`}>{l}</g>)}</>
      case 'fog': return <><Cloud dy={-10} c={CLOUD2} />{[44, 51, 58].map((y, i) => <line x1={12 + i * 3} y1={y} x2={52 - i * 2} y2={y} stroke={CLOUD} stroke-width="3.2" stroke-linecap="round" />)}</>
      case 'wind': return <g fill="none" stroke={CLOUD} stroke-width="3.4" stroke-linecap="round"><path d="M8 24h32a7 7 0 1 0-7-7" /><path d="M8 34h44a7 7 0 1 1-7 7" /><path d="M8 44h24" /></g>
      case 'dust': return <><Sun x={44} y={18} r={7} /><g fill="none" stroke="#E2B26B" stroke-width="3.2" stroke-linecap="round"><path d="M8 34h34a6 6 0 1 0-6-6" /><path d="M8 44h40" /><path d="M14 54h28" /></g>{[16, 28, 40, 50].map((x, i) => <circle cx={x} cy={i % 2 ? 39 : 49} r="1.6" fill="#E2B26B" />)}</>
    }
  })()
  return <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-hidden="true">{body}</svg>
}
