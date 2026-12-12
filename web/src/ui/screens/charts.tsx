// Graphiques SVG légers (une seule série par graphique, couleur --chart ; valeurs étiquetées).

export function BarChart({ data, unit }: { data: { label: string; value: number }[]; unit?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  const row = 28
  return (
    <figure style={{ margin: 0 }} aria-label={`Graphique : ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`}>
      <svg viewBox={`0 0 400 ${data.length * row}`} width="100%" role="img" style={{ overflow: 'visible' }}>
        {data.map((d, i) => {
          const w = (d.value / max) * 230
          return (
            <g transform={`translate(0 ${i * row})`}>
              <text x="0" y="17" font-size="11" fill="var(--text2)">{d.label.length > 22 ? d.label.slice(0, 21) + '…' : d.label}</text>
              <rect x="140" y="6" width={Math.max(2, w)} height="14" rx="4" fill="var(--chart)" />
              <text x={146 + w} y="17" font-size="11" font-weight="600" fill="var(--text)">{d.value}</text>
            </g>
          )
        })}
      </svg>
      {unit && <figcaption class="xs muted">Unité : {unit}</figcaption>}
    </figure>
  )
}

export function ColumnChart({ data, unit }: { data: { label: string; value: number }[]; unit?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  const w = 400, h = 160, bw = Math.min(36, (w - 20) / Math.max(1, data.length) - 8)
  return (
    <figure style={{ margin: 0 }} aria-label={`Graphique : ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`}>
      <svg viewBox={`0 0 ${w} ${h + 24}`} width="100%" role="img">
        <line x1="0" x2={w} y1={h} y2={h} stroke="var(--border)" />
        {data.map((d, i) => {
          const x = 10 + i * ((w - 20) / data.length) + ((w - 20) / data.length - bw) / 2
          const bh = (d.value / max) * (h - 20)
          return (
            <g>
              <rect x={x} y={h - bh} width={bw} height={bh} rx="4" fill="var(--chart)" />
              {d.value > 0 && <text x={x + bw / 2} y={h - bh - 4} text-anchor="middle" font-size="10" font-weight="600" fill="var(--text)">{d.value}</text>}
              <text x={x + bw / 2} y={h + 14} text-anchor="middle" font-size="10" fill="var(--text2)">{d.label}</text>
            </g>
          )
        })}
      </svg>
      {unit && <figcaption class="xs muted">Unité : {unit}</figcaption>}
    </figure>
  )
}
