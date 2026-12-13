import heroNeon from '../assets/photos/hero-neon.jpg'
import heroLight from '../assets/photos/hero-light.jpg'
import heroGold from '../assets/photos/hero-gold.jpg'
import heroTitan from '../assets/photos/hero-titan.jpg'
import heroHud from '../assets/photos/hero-hud.jpg'
import cockpit from '../assets/photos/cockpit.jpg'
import simulator from '../assets/photos/simulator.jpg'
import tower from '../assets/photos/tower.jpg'
import towerDay from '../assets/photos/tower-day.jpg'
import hangar from '../assets/photos/hangar.jpg'

// Photos d'ambiance (issues des maquettes fournies par l'utilisateur). Couche de présentation uniquement.
export const PHOTOS = { cockpit, simulator, hangar }

export function heroFor(skin: string, mode: string): string {
  if (mode === 'light') return heroLight
  return skin === 'obsidian' ? heroGold : skin === 'titanium' ? heroTitan : skin === 'hud' ? heroHud : heroNeon
}

export function sideFor(mode: string): string { return mode === 'light' ? towerDay : tower }

export const currentMode = () => document.documentElement.dataset.mode ?? 'dark'

import bgNeon from '../assets/photos/bg-neon.jpg'
import bgTitanium from '../assets/photos/bg-titanium.jpg'
import bgHud from '../assets/photos/bg-hud.jpg'
import bgObsidian from '../assets/photos/bg-obsidian.jpg'
import bgGlass from '../assets/photos/bg-glass.jpg'
import bgChampagne from '../assets/photos/bg-champagne.jpg'

export interface SkinDef { id: string; name: string; desc: string; mode: 'dark' | 'light'; bg: string }
/** Les 6 skins, chacun reprenant une maquette fournie. */
export const SKIN_DEFS: SkinDef[] = [
  { id: 'neon', name: 'Neon Aviation', desc: 'Nuit bleue, halos cyan et orange, avion au coucher du soleil.', mode: 'dark', bg: bgNeon },
  { id: 'titanium', name: 'Titanium Blue', desc: 'Acier bleuté et verre, avion au-dessus des nuages.', mode: 'dark', bg: bgTitanium },
  { id: 'hud', name: 'Holographic HUD', desc: 'Radar, instruments, typographie technique.', mode: 'dark', bg: bgHud },
  { id: 'obsidian', name: 'Obsidian Gold', desc: 'Noir profond et or, ambiance cockpit au crépuscule.', mode: 'dark', bg: bgObsidian },
  { id: 'glass', name: 'Glass Day', desc: 'Verre clair et bleu ciel, aéroport en journée.', mode: 'light', bg: bgGlass },
  { id: 'champagne', name: 'Champagne', desc: 'Crème et or rosé, lumière du matin.', mode: 'light', bg: bgChampagne }
]
export const skinDef = (id: string) => SKIN_DEFS.find((s) => s.id === id) ?? SKIN_DEFS[0]
