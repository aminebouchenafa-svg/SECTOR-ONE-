// Épaulette de commandant de bord : 4 galons dorés (dessin vectoriel).
export function Epaulette({ size = 96, round = false }: { size?: number | string; round?: boolean }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label="Épaulette de commandant de bord, 4 galons" style={round ? { borderRadius: '50%' } : undefined}>
      <defs>
        <radialGradient id="ep-bg" cx="35%" cy="25%" r="90%"><stop offset="0" stop-color="#2B3548" /><stop offset=".55" stop-color="#111827" /><stop offset="1" stop-color="#05080F" /></radialGradient>
        <linearGradient id="ep-cloth" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1C2230" /><stop offset=".5" stop-color="#0B0F18" /><stop offset="1" stop-color="#1A2030" /></linearGradient>
        <linearGradient id="ep-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE39A" /><stop offset=".35" stop-color="#F2B53A" /><stop offset=".7" stop-color="#B8761A" /><stop offset="1" stop-color="#E9A93A" /></linearGradient>
        <pattern id="ep-weave" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" fill="none" /><path d="M0 0v3" stroke="rgba(0,0,0,.25)" stroke-width=".8" /></pattern>
        <filter id="ep-sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity=".6" /></filter>
        <clipPath id="ep-clip"><rect width="120" height="120" rx={round ? 60 : 18} /></clipPath>
      </defs>
      <g clip-path="url(#ep-clip)">
        <rect width="120" height="120" fill="url(#ep-bg)" />
        <g transform="rotate(-28 60 60)" filter="url(#ep-sh)">
          <path d="M18 34 H92 Q104 60 92 86 H18 Q10 60 18 34 Z" fill="url(#ep-cloth)" stroke="#2A3346" stroke-width="1" />
          {[0, 1, 2, 3].map((i) => (
            <g>
              <rect x={24 + i * 15} y="36" width="10" height="48" rx="1.5" fill="url(#ep-gold)" />
              <rect x={24 + i * 15} y="36" width="10" height="48" rx="1.5" fill="url(#ep-weave)" />
              <rect x={24.5 + i * 15} y="37" width="2" height="46" fill="rgba(255,255,255,.35)" />
            </g>
          ))}
          <circle cx="97" cy="60" r="5" fill="url(#ep-gold)" stroke="#7A4E10" stroke-width=".8" />
        </g>
      </g>
    </svg>
  )
}
