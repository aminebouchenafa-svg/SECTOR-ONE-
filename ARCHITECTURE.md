# Architecture

## Vérification des outils (décembre 2026)
- L'utilisateur travaille sur **iPad et iPhone, sans Mac** → l'app est un projet **Swift Playgrounds** (`SectorOne.swiftpm`, `AppleProductTypes`). La compilation iOS et les tests sont faits par GitHub Actions sur macOS.
- Cibles : iOS / iPadOS 18+, Mac via **Mac Catalyst** (même code, micro, Speech et notifications disponibles). Le moteur Apple Foundation Models nécessite iOS 26+ et Xcode 26 (code protégé par `#if canImport(FoundationModels)` + `#available`).
- Swift 5 (mode de langage) pour éviter les erreurs de concurrence stricte non vérifiables ici ; migration Swift 6 prévue après première compilation.

## Décisions techniques
| Décision | Raison |
|---|---|
| Swift Playgrounds (`SectorOne.swiftpm`) | Ouvrable et exécutable sur iPad ; autorisations via `capabilities` du manifeste ; publication TestFlight possible depuis Playgrounds |
| Paquet `SectorOneCore` (Foundation seule) | Logique métier testable sans simulateur, même sous Linux ; frontière claire UI / métier |
| SwiftData + `VersionedSchema` | Persistance locale native, migrations explicites |
| `AVAudioEngine` + fichier CAF/AAC écrit en continu | Forme d'onde et transcription live depuis le même flux ; fichier exploitable même après interruption |
| `SFSpeechRecognizer` sur l'appareil | Hors ligne, confidentialité ; en ligne seulement sur autorisation explicite |
| Analyse par règles déterministe par défaut | Fonctionne sans réseau ni modèle ; jamais présentée comme une IA |
| `LanguageModelEngine` + `AnalysisPipeline` | Indépendance vis-à-vis du fournisseur IA ; validation centralisée |
| Appel HTTP direct à l'API Claude | Pas de SDK Swift officiel Anthropic |
| Notifications locales + `resync` | Respect de la limite iOS (64) sans exécution en arrière-plan supposée |
| Mac Catalyst plutôt qu'une cible macOS native | Un seul code, pas de duplication d'AVAudioSession ni de vues |

## Couches
```
SectorOne (app SwiftUI)
├── App/            Point d'entrée, état de navigation, racine (TabView iPhone / NavigationSplitView iPad-Mac)
├── DesignSystem/   Thème (Midnight Aviation / Executive Light), composants réutilisables
├── Models/         Modèles SwiftData + schéma versionné
├── Services/       Persistance, réglages, Trousseau, audio, transcription, notifications,
│   │               fabrique de dossiers (CaseFactory), sécurité, sauvegarde
│   └── AI/         Moteurs (Apple, Claude), surveillance réseau, MemoProcessor (file d'attente)
└── Features/       Écrans par domaine (Dashboard, Recording, Memos, Cases, Tasks, Notes, Agenda, Search, Settings)

SectorOne.swiftpm/Core (Foundation uniquement, testé via le Package.swift racine)
├── DomainEnums, CategoryCatalog, AviationDictionary
├── DayDate, FrenchDateResolver, ReminderPlanner (+ OverdueCalculator)
├── AnalysisResult (schéma), AnalysisValidator, AnalysisPrompt
├── RuleBasedAnalyzer, CaseMatcher, Anonymizer, TextNormalizer
└── AnalysisEngine (protocole LanguageModelEngine, AnalysisPipeline)
```

## Flux d'un mémo vocal
1. Geste utilisateur → `RecordingView` crée un `Memo` **avant** d'enregistrer (rattachement garanti de l'audio).
2. `AudioRecorderService` écrit le CAF en continu ; interruption système → pause, audio conservé.
3. Arrêt → `MemoProcessor.process` : transcription (`TranscriptionService`) → correction par dictionnaire → analyse.
4. `EngineFactory` choisit le moteur ; moteur externe hors ligne → statut « Analyse en attente » (repris au retour du réseau).
5. `AnalysisPipeline` : prompt → réponse → restauration des pseudonymes → `AnalysisValidator` (schéma strict + vérification déterministe des dates/noms) → candidats de dossiers existants. Échec → repli local signalé.
6. Résultat stocké dans `Memo.pendingAnalysisJSON` → **Boîte de réception** → `AnalysisReviewView`.
7. Validation → `CaseFactory.commit` crée/met à jour dossiers, tâches, événements, rappels, personnes, historique → `NotificationService.resync`.

## Navigation
- **iPad / Mac — SECTOR ONE Command Center** (`Features/CommandCenter`) : `NavigationSplitView` (navigation latérale permanente ou rétractable, 19 modules), tableau de bord **Bento** (`BentoLayout`, cartes de 1 à 4 colonnes, glisser-déposer, personnalisation enregistrée par appareil, restauration), **panneau contextuel** droit (`inspector`, masquable et redimensionnable : agenda du jour, échéances, relances, alertes, tâches urgentes, suggestions locales, dossier sélectionné), **barre de commande** (micro, recherche, tâche, note, dossier, assistant ; raccourcis clavier), **mode Focus** sur un dossier, **écran partagé** (second module à côté, poignée de redimensionnement, ⇧⌘W pour fermer) et **fenêtres supplémentaires** (menu contextuel « Ouvrir dans une nouvelle fenêtre », `WindowGroup(for: AppModule.self)`).
- **Clavier** : menus « Aller à » (⌘1…⌘9) et « Capture » (⇧⌘R mémo, ⌘N tâche, ⌥⌘N note, ⇧⌘D dossier, ⌘F recherche, ⇧⌘A assistant), ⌥⌘I panneau contextuel, Suppr / ⌘↩ sur la sélection de tâches, Échap pour quitter le mode Focus. **Trackpad** : effet de survol sur cartes, lignes, tuiles et poignée.
- Modules sans écran métier dédié (Simulateur, Instruction en ligne/PL, Vols d'évaluation, Line Checks, Cours au sol, Projets, Documentation) = listes de dossiers filtrées, en attendant la Phase 2. Assistant IA : écran explicite « Phase 3 ».
- iPhone : 5 onglets (Accueil, Dossiers, **Mémo** au centre — ouvre directement l'enregistrement —, Agenda, Tâches).
- iPad / Mac : barre latérale (Pilotage + catégories d'activité + Paramètres). Les sections métier avancées (Simulateur, Line Checks…) sont en Phase 1 des listes de dossiers filtrées par catégorie ; les modules spécialisés arrivent en Phase 2.
- Schéma d'URL `sectorone://record|task|note|today` pour Raccourcis et bouton Action.

## Dépendances externes
Aucune bibliothèque tierce. Service externe facultatif : API Anthropic (Claude), uniquement après consentement.

## Autorisations Apple requises
Micro (`NSMicrophoneUsageDescription`), reconnaissance vocale (`NSSpeechRecognitionUsageDescription`), Face ID (`NSFaceIDUsageDescription`), photothèque pour pièces jointes, notifications (demandées à l'usage). Mac Catalyst : bac à sable, entrée audio, réseau sortant, fichiers choisis par l'utilisateur.
