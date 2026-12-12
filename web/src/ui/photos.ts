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
