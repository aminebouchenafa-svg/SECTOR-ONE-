# Design system

## Moteur de thèmes (Multi-Skin Design Engine)
Fichiers : `SectorOne/DesignSystem/ThemeEngine/`.

| Élément | Rôle |
|---|---|
| `AppTheme` | Définition complète d'un skin : `ThemePalette` (jour + nuit), `ThemeTypography`, `ThemeEffects`, `ThemeAssets`, `ThemeLayout` |
| `SkinCatalog` | Les 4 skins ; **ajouter un skin = ajouter une `AppTheme` ici** (+ ses ressources) |
| `ThemeManager` | Skin actif (iPhone et iPad/Mac distincts), mode jour/nuit/auto, intensité lumineuse, transparence, animations, fonds cinématiques, aperçu temporaire, restauration. Préférences dans UserDefaults (`theme.*`) uniquement |
| `ThemeProvider` | Modificateur racine (`.themeProvider()`) : schéma de couleurs, teinte, environnement |
| `ThemedComponents` | Rendus qui changent de *forme* selon le skin : `card()`, `AppBackground`, `MicButton`, `ThemedIcon`, `SectorOneLogo`, `SidebarSelectionBackground` |
| `ThemePreview` | Miniature autonome d'un skin (Studio d'apparence) |
| `AdaptiveLayoutManager` | Classe de disposition (iPhone, iPad portrait, paysage, large) → colonnes Bento, panneau contextuel |

Toutes les vues lisent `DS.Palette` / `DS.Typography`, qui lisent `ThemeManager.shared` : grâce à l'observation SwiftUI, tous les écrans se redessinent au changement de skin **sans recharger les données ni réinitialiser la navigation**. Les skins ne touchent jamais SwiftData.

| Skin | Cartes | Fond cinématique | Icônes | Micro (halo) | En-tête iPhone | Typo |
|---|---|---|---|---|---|---|
| Neon Aviation | liseré lumineux bleu→orange | piste au crépuscule, feux scintillants | contour + halo | anneau néon | piste + logo | arrondie (chiffres) |
| Obsidian Gold | noir, liseré or métallique | halos ambrés + trait de lumière | pleines dorées « 3D » | anneau or | épaulette · logo · cloche | serif (titres) |
| Holographic HUD | fines, coins en équerre, lignes de balayage | grille technique + radar balayé | encadrées HUD | graduations | logo dans un radar | monospace |
| Titanium Glass | verre dépoli, reflet haut | calques flous en mouvement lent | hiérarchiques sur verre | anneau de verre | cloche · logo · profil + bannière | standard |

Compléments par skin :

| Skin | Texture (ressource séparée, mosaïque) | Navigation iPhone | Disposition Bento initiale |
|---|---|---|---|
| Neon Aviation | `TextureGrain` (grain fin, superposition) | barre inférieure + micro central | « piste » : priorités et dossiers en vis-à-vis |
| Obsidian Gold | `TextureBrushedGold` (or brossé) | barre inférieure + micro central | « cinéma » : grandes cartes, priorités hautes en vedette |
| Holographic HUD | `TextureHUDGrid` (trame technique) | **rail vertical à gauche** + micro flottant | « cockpit » : petits instruments nombreux |
| Titanium Glass | `TextureTitanium` (titane brossé) | barre inférieure + micro central | « galerie » : graphiques et priorités hautes |

La disposition personnalisée est enregistrée **par skin** : revenir à un skin retrouve sa disposition.

Invariants : **logo identique** (image fournie, sans inscription ; seul son halo change) ; **micro à cœur orange** dans tous les skins ; **couleurs de statut communes** (rouge, orange, jaune, bleu, vert, violet, gris + icône/libellé) ; séries de graphiques validées par skin (bleu, jamais l'orange de marque).

Accessibilité / énergie : animations via `TimelineView` à 6–15 im/s, mises en pause si « Animations » est désactivé ou si « Réduire les animations » est actif ; « Réduire la transparence » → cartes opaques ; intensité 0 % → aucun halo.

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

## Direction visuelle issue des images de référence (déc. 2026)
Retenu :
- **Logo « S »** en ruban bleu → argent → orange, onde vocale au centre, avion en sortie de virage (`SectorOneLogo`, vectoriel SwiftUI, jour/nuit). Utilisé dans la barre latérale (avec le mot-symbole SECTOR ONE), l'accueil iPhone, l'onboarding, le verrouillage et l'enregistrement.
- **Bleu cockpit + orange balisage** : `brandOrange` / `brandGold` réservés à la marque, au micro, à la sélection et aux tuiles KPI « Priorités ». Les séries de graphiques restent en `chartSeries` (bleu) — l'ambre a échoué la bande de luminosité du validateur en mode nuit.
- **Cartes vitrées** (`card()`) : matériau translucide, liseré dégradé, ombre douce, halo coloré optionnel (`glow:`). Repli opaque avec « Réduire la transparence ».
- **Fond ciel** (`AppBackground`) : dégradé nuit/jour + halo d'horizon très léger.
- **Bandeau piste balisée** (`RunwayHorizon`) dessiné, compact (90–150 pt), décoratif et masqué à VoiceOver.
- **Tuiles KPI** (`KPITile`) Priorités / Tâches / Simulateur / Dossiers ; **grille de modules** iPhone (`ModuleTile`, 3 × 3, pastille de compteur).
- **Épaulette 4 galons** (`Epaulette`) dans l'en-tête « Bonjour Captain ».
- **Barre d'onglets iPhone sur mesure** (`SectorTabBar`) : 4 onglets + micro orange central surélevé. **Barre d'actions iPad/Mac** (`QuickActionBar`) : note, recherche, micro, tâche, dossier.
- **Tableau de bord iPad en 3 colonnes** : activité par domaine, activité 7 jours | priorités, en attente, mémos | agenda du jour, échéances 30 jours, alertes et actions.

Non retenu (et pourquoi) :
- Météo, NOTAM / sNOTAM, « Médical CL1 », disponibilité simulateur en %, « Suivi des compétences », pourcentages « conforme » : aucune source de données fiable dans l'app, données médicales exclues (§18). Ne pas afficher de chiffres inventés.
- Photos d'avions, tour de contrôle, cockpit : aucune image autorisée fournie ; remplacées par des éléments dessinés sobres pour ne pas réduire l'espace de travail (§5).
- Anneaux (donuts) : remplacés par des barres horizontales classées et des jauges (lecture plus exacte).

## Graphiques
- Une seule série → une seule teinte (`chartSeries`), pas de légende ; barres à extrémités arrondies 4 pt ; libellés directs sobres ; sélection au toucher avec info-bulle (7 jours).
- Couleurs validées avec `validate_palette.js` : #2563EB/#EA580C sur #FFFFFF (jour) et #3B82F6 sur #152338 (nuit) passent ; ambre #F59E0B en nuit échoue → non utilisé pour les données.

## À faire
Icône d'application 1024 px à partir du logo ; vérification visuelle sur appareil (modes jour/nuit, Dynamic Type, Réduire la transparence).
