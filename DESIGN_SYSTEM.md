# Design system

Fichiers : `SectorOne/DesignSystem/Theme.swift`, `Components.swift`.

## Thèmes
| Jeton | Executive Light (jour) | Midnight Aviation (nuit) |
|---|---|---|
| `background` | #F4F6FA | #080F19 |
| `backgroundSecondary` | #EDF1F7 | #101C2C |
| `card` | #FFFFFF | #152338 |
| `border` | #E2E8F0 | #24364D |
| `navy` | #142B49 | #F1F5F9 |
| `accent` | #2563EB | #3B82F6 |
| `cyan` | #0891B2 | #22D3EE |
| `textPrimary` | #172033 | #F1F5F9 |
| `textSecondary` | #64748B | #94A3B8 |

Apparence : automatique (système), jour ou nuit forcé — Paramètres › Affichage.

## Couleurs fonctionnelles (toujours avec icône ou libellé)
| Sens | Jeton | Exemple d'icône |
|---|---|---|
| Urgent / retard / critique | `urgent` (rouge) | `clock.badge.exclamationmark`, `exclamationmark.3` |
| Échéance proche / à reprogrammer | `soon` (orange) | `calendar.badge.exclamationmark` |
| Attente de réponse | `waiting` (jaune) | `hourglass` |
| Programmé | `scheduled` (bleu) | `calendar` |
| Terminé | `done` (vert) | `checkmark.circle.fill` |
| Qualification / formation / en cours | `training` (violet) | `arrow.triangle.2.circlepath` |
| Annulé / archivé | `archived` (gris) | `xmark.circle`, `archivebox` |

Chaque enum métier expose `style` (libellé + icône + couleur) : `CaseStatus`, `TaskStatus`, `Priority`, `MemoProcessingStatus`.

## Catégories
Couleurs et icônes SF Symbols par défaut dans `CategoryCatalog` ; modifiables (nom, couleur, icône, ordre, sous-catégories, fusion, désactivation) dans Paramètres › Catégories.

## Espacements, rayons, typographie
- `DS.Spacing` : 4 · 8 · 12 · 16 · 24 · 32. `DS.Radius` : 8 · 12 · 18 · capsule.
- Typographie SF Pro via styles dynamiques (`.headline`, `.body`…) → compatible Dynamic Type. Chiffres : `.rounded` + `monospacedDigit`.

## Composants
`card()` · `StatusBadge` · `CategoryChip` · `OriginBadge` (Dicté / Suggestion) · `OverdueBadge` · `DemoBadge` · `SectionHeader` · `EmptyStateView` · `StatTile` · `ProgressBarView` · `MicButton` · `WaveformView` · `InfoBanner` · lignes `CaseRow`, `TaskRow`, `MemoRow`, `EventRow`, `ReminderRow`.

## Principes
Cartes sobres à bord fin, espacements généreux, hiérarchie claire, animations discrètes (respect de « Réduire les animations »), retours haptiques désactivables, cibles tactiles ≥ 44 pt, libellés VoiceOver sur toutes les icônes interactives. Inspiration : Things 3, Linear, Fantastical — sans reproduire d'interface existante.

## À faire
Icône d'application (1024 px) à fournir ; analyse des images de référence (non fournies dans cette session).
