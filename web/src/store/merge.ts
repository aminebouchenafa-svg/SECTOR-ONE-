import type { AppData, Base } from './types'
import { upgrade } from './defaults'

export interface MergeReport { added: number; updated: number; kept: number }

/**
 * Fusion de deux jeux de données (synchronisation par fichier) :
 *  - par identifiant ; la version modifiée le plus récemment l'emporte ;
 *  - les suppressions sont des « pierres tombales » (deleted = true) et se propagent ;
 *  - rien n'est perdu : un élément absent d'un côté est conservé.
 * Le profil et les réglages de l'appareil local sont conservés.
 */
export function mergeData(local: AppData, incoming: AppData): { data: AppData; report: MergeReport } {
  const out = structuredClone(local)
  const inc = upgrade(incoming)
  const report: MergeReport = { added: 0, updated: 0, kept: 0 }
  for (const key of Object.keys(out) as (keyof AppData)[]) {
    const a = out[key], b = inc[key]
    if (!Array.isArray(a) || !Array.isArray(b) || key === 'categories' || key === 'activity') continue
    const map = new Map<string, Base>((a as Base[]).map((x) => [x.id, x]))
    for (const item of b as Base[]) {
      const cur = map.get(item.id)
      if (!cur) { map.set(item.id, item); report.added++ }
      else if ((item.updatedAt ?? '') > (cur.updatedAt ?? '')) { map.set(item.id, item); report.updated++ }
      else report.kept++
    }
    ;(out as unknown as Record<string, unknown>)[key] = [...map.values()]
  }
  // Catégories : on ajoute celles qui manquent (par code).
  for (const c of inc.categories) if (!out.categories.some((x) => x.code === c.code)) out.categories.push(c)
  // Journal d'activité : union, plafonnée.
  const acts = new Map(out.activity.map((x) => [x.id, x]))
  for (const x of inc.activity) acts.set(x.id, x)
  out.activity = [...acts.values()].sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, 800)
  if (!out.profile.fullName && inc.profile.fullName) out.profile = { ...inc.profile }
  return { data: out, report }
}
