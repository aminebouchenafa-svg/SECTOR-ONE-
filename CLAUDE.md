# CLAUDE.md — Instructions permanentes du projet SECTOR ONE

Application personnelle de gestion de la formation PNT (B737 NG/MAX) pour un chef de secteur formation. Langue de l'interface et de la documentation : **français**.

## Règles métier non négociables
1. **Capture volontaire uniquement** : le micro ne s'active que sur geste de l'utilisateur. Jamais d'écoute continue, jamais de lien avec les appels téléphoniques, jamais d'accès à l'historique d'appels.
2. **Aucune donnée perdue** : l'audio original n'est jamais supprimé automatiquement ; une erreur (transcription, IA, JSON) ne bloque jamais l'accès au mémo ; tout traitement est relançable.
3. **L'utilisateur garde le contrôle** : rien n'est créé (dossier, tâche, rappel, événement) sans validation. Pas de fusion automatique de dossiers ni de personnes.
4. **Ne jamais inventer** une date, un nom, une décision, une qualification. Valeur inconnue → `nil`. Les dates relatives sont calculées par `FrenchDateResolver` / `ReminderPlanner` (code déterministe), jamais par le seul modèle.
5. Distinguer **actions dictées (EXPLICIT)** et **suggestions (SUGGESTED)** partout ; suggestions décochées par défaut.
6. Le retard est **calculé** (`OverdueCalculator`), il ne remplace jamais le statut métier.
7. Ne jamais déclarer un pilote apte/qualifié ; ne pas inventer de critère réglementaire ; conserver la terminologie interne (PL, AEL…) sans la définir.
8. Ne jamais simuler une IA : l'analyse par règles est présentée comme « Analyse locale (règles) ».
9. Données fictives : toujours `isDemo = true` + badge DÉMO. Jamais de données réelles de pilotes dans le code, les tests ou les exemples.

## Confidentialité (demander confirmation à l'utilisateur avant tout changement)
- Envoi externe (API IA, reconnaissance vocale en ligne, iCloud) : **désactivé par défaut**, consentement explicite, pseudonymisation par défaut (`Anonymizer`).
- Clés API : Trousseau uniquement (`KeychainStore`). Jamais dans le code, UserDefaults ou les journaux.
- Pas de contenu professionnel dans `print`/`os_log`.
- Demander confirmation pour : confidentialité, envoi de données vers un service externe, coût financier, changement majeur d'architecture, exigence réglementaire, action irréversible.

## Web-app (version principale, `web/`)
- Preact + TypeScript + Vite, publiée sur GitHub Pages par `.github/workflows/web.yml`. L'utilisateur l'ouvre par un lien sur PC, iPad (géré par la compagnie, sans App Store) et iPhone.
- Logique métier pure dans `web/src/core` (portage de `SectorOne.swiftpm/Core`), testée par Vitest (`npm test`). Toute règle métier nouvelle y va, avec tests.
- Données : coffre chiffré local (`web/src/store`) — clé de données AES-GCM emballée par le mot de passe ET par la clé de secours ; rien n'est stocké en clair ; aucune donnée ne quitte l'appareil hors exports volontaires. Ne jamais ajouter de serveur, d'analytics ni d'appel réseau sans confirmation.
- Synchronisation uniquement par fichier de sauvegarde chiffré (`.sectorone`), fusion par identifiant + `updatedAt`, suppressions en « pierres tombales ».
- Vérifier chaque changement : `npm test`, `npm run build`, et un parcours Playwright (Chromium préinstallé).

## Architecture native (archive, voir ARCHITECTURE.md)
- `SectorOne.swiftpm/Core` : logique métier **pure Foundation** (pas de SwiftUI/SwiftData), testée par le `Package.swift` racine (`swift test`). Toute logique non-UI testable va ici, avec tests dans `Tests/`.
- `SectorOne/` : app SwiftUI (MVVM léger via `@Observable`), SwiftData, services Apple.
- Moteurs IA derrière `LanguageModelEngine` ; orchestration et validation dans `AnalysisPipeline`. Ajouter un fournisseur = un nouveau type conforme + une entrée dans `EngineFactory`.
- SwiftData : pas d'attribut `.unique`, relations optionnelles avec valeurs par défaut (compatibilité CloudKit future), enums stockés en `String` brut. Toute évolution de schéma → nouvelle `VersionedSchema` + étape dans `SectorOneMigrationPlan`.
- L'app est un projet **Swift Playgrounds** (`SectorOne.swiftpm`, un seul module `AppModule`) : l'utilisateur n'a **pas de Mac**, il ouvre le projet sur iPad. Ne rien ajouter qui exige Xcode (extensions, entitlements, Info.plist manuel). La compilation est vérifiée par GitHub Actions (`.github/workflows/build.yml`) à chaque envoi — lire les annotations du check-run après chaque push.
- Le dépôt est **public** : jamais de données réelles.

## Design system (voir DESIGN_SYSTEM.md)
- Utiliser `DS.Palette`, `DS.Spacing`, `DS.Radius`, `DS.Typography` et les composants de `Components.swift` (`card()`, `StatusBadge`, `CategoryChip`, `EmptyStateView`, `StatTile`…). Pas de couleurs codées en dur dans les écrans.
- Un statut n'est jamais communiqué par la seule couleur : icône + libellé (`style` des enums).
- Dynamic Type, modes jour/nuit, VoiceOver (`accessibilityLabel`) sur tout nouveau composant.

## Skins (moteur de thèmes)
- Les skins sont une couche de présentation : jamais d'accès aux données métier dans `ThemeEngine`.
- Pas de couleur ni d'effet codé en dur dans un écran : passer par `DS.Palette`, `card()`, `ThemedIcon`, `MicButton`, `AppBackground`.
- Logo : toujours `SectorOneLogo` (image `BrandLogo`), sans inscription ajoutée.
- Nouveau skin : une `AppTheme` dans `SkinCatalog` + valider sa `chartSeries` avec le validateur de palette.

## Méthode de travail
- Développer par phases (ROADMAP.md). Après chaque phase : compiler, vérifier que GitHub Actions est vert (compilation iOS + `swift test`), vérifier navigation, persistance, notifications, états vides, modes jour/nuit, accessibilité ; mettre à jour CHANGELOG.md et ROADMAP.md.
- Ne jamais prétendre avoir compilé ou testé ce qui ne l'a pas été.
