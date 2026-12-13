// Code couleur partagé : chaque élément (menu, onglet, tuile, série de graphique, PEQ, créneau) a sa couleur.
// La couleur n'est jamais la seule information : un libellé ou une icône l'accompagne toujours.

/** Palette catégorielle vive, lisible sur fond sombre comme clair. */
export const PALETTE = ['#3B9CFF', '#22C55E', '#FF9A1F', '#A970FF', '#F472B6', '#FACC15', '#22D3EE', '#2DD4BF', '#F87171', '#A3E635']
export const pal = (i: number) => PALETTE[((i % PALETTE.length) + PALETTE.length) % PALETTE.length]

/** Séances périodiques (récurrent) : toujours vert. */
export const RECURRENT_COLOR = '#22C55E'
/** Une couleur par équipage QT (PEQ) — le vert est réservé au récurrent. */
const PEQ_PALETTE = ['#FF9A1F', '#A970FF', '#F472B6', '#22D3EE', '#FACC15', '#F87171', '#3B9CFF', '#2DD4BF', '#E879F9', '#FB7185', '#38BDF8', '#C084FC']
export const peqColor = (n: number) => PEQ_PALETTE[((n % PEQ_PALETTE.length) + PEQ_PALETTE.length) % PEQ_PALETTE.length]
/** Créneaux S1 à S5 : chacun sa teinte de colonne. */
export const SLOT_COLORS: Record<number, string> = { 1: '#3B9CFF', 2: '#22D3EE', 3: '#A970FF', 4: '#F472B6', 5: '#FACC15' }
export const slotColor = (n: number | null | undefined) => (n ? SLOT_COLORS[n] ?? '#94A3B8' : '#94A3B8')

const KIND_COLOR: Record<string, string> = { CBTA: '#2DD4BF', UPRT: '#F87171', LVO_RNAV: '#38BDF8', SKT: '#FACC15', ZFTT: '#E879F9', OTHER: '#94A3B8' }
/** Couleur d'une séance simulateur : PEQ → couleur de l'équipage ; récurrent → vert ; sinon selon le type. */
export function sessionColor(s: { kind: string; crewNumber: number | null }): string {
  if (s.crewNumber !== null && s.crewNumber !== undefined) return peqColor(s.crewNumber)
  if (s.kind === 'RECURRENT') return RECURRENT_COLOR
  return KIND_COLOR[s.kind] ?? '#94A3B8'
}

/** Couleur transparente (fond teinté) à partir d'une couleur hexadécimale. */
export function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}
