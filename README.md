# SECTOR ONE

**Intelligent Training Management** — *Your Training. Under Control.*

Application personnelle de gestion des activités de formation PNT (Boeing 737 NG & MAX) pour iPhone, iPad et Mac (Mac Catalyst).

> Je parle. L'application comprend. Elle organise. Elle me rappelle. Je garde le contrôle.

## État actuel : Phase 1 (MVP) — code écrit, **non compilé**

- La Phase 1 est entièrement écrite en Swift / SwiftUI / SwiftData.
- **Le projet n'a pas été compilé** : il a été développé dans un environnement Linux sans Xcode ni chaîne Swift (le téléchargement de la chaîne d'outils Swift était bloqué par le réseau). Attendez-vous à quelques erreurs de compilation mineures à corriger lors de la première ouverture dans Xcode.
- Aucun test n'a été exécuté. Les tests unitaires du module métier sont écrits (`Packages/SectorOneCore/Tests`) et prêts à lancer.

## Démarrage sur Mac

Prérequis : macOS récent, Xcode 16 ou plus (Xcode 26 pour le moteur Apple Intelligence), [XcodeGen](https://github.com/yonaskolb/XcodeGen).

```bash
brew install xcodegen
./scripts/bootstrap.sh          # génère SectorOne.xcodeproj, lance les tests du module métier, ouvre Xcode
```

Puis dans Xcode : choisir votre équipe dans *Signing & Capabilities*, sélectionner un iPhone ou « My Mac (Mac Catalyst) », lancer.

Tests du module métier seuls (sans Xcode, sur Mac ou Linux avec Swift 5.10+) :

```bash
swift test --package-path Packages/SectorOneCore
```

## Ce qui fonctionne en Phase 1

| Domaine | Contenu |
|---|---|
| Capture | Enregistrement vocal volontaire (bouton micro central, aucun formulaire), pause/reprise, forme d'onde, transcription en direct si disponible, écriture continue sur disque, récupération des enregistrements interrompus |
| Transcription | Framework Speech d'Apple, **sur l'appareil par défaut**, vocabulaire métier contextuel, correction déterministe par dictionnaire, file d'attente si indisponible, saisie manuelle possible |
| Analyse | 3 moteurs interchangeables : analyse locale par règles (hors ligne, défaut), Apple Foundation Models (iOS 26+, sur l'appareil), API Claude (externe, consentement explicite, pseudonymisation). Schéma JSON strict, dates recalculées par du code déterministe, repli local en cas d'échec |
| Validation | Écran de validation : plusieurs dossiers par mémo, actions dictées vs suggestions, rappels proposés, ambiguïtés signalées, rattachement à un dossier existant proposé (jamais de fusion automatique) |
| Organisation | Dossiers (statuts métier + retard calculé), tâches (vues intelligentes, Kanban glisser-déposer, sous-tâches, récurrence, sélection multiple), notes (Markdown léger, cases à cocher, pièces jointes, « Analyser avec l'assistant »), agenda (jour/semaine/mois/liste, conflits), catégories personnalisables |
| Rappels | Notifications locales avec actions (terminé, +1 h, demain, ouvrir), gestion de la limite iOS de 64, recalcul des rappels relatifs quand un événement est déplacé, désactivation à l'annulation (après confirmation) |
| Divers | Tableau de bord personnalisable, recherche globale tolérante (accents/fautes), Face ID, sauvegarde/restauration JSON (+ audio), données de démonstration clairement identifiées |

Voir [ROADMAP.md](ROADMAP.md) pour les phases 2 à 4 et [CHANGELOG.md](CHANGELOG.md).

## Documentation

- [CLAUDE.md](CLAUDE.md) — règles permanentes pour les futures sessions de développement
- [ARCHITECTURE.md](ARCHITECTURE.md) · [DATA_MODEL.md](DATA_MODEL.md) · [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)
- [AI_SERVICE.md](AI_SERVICE.md) · [SECURITY.md](SECURITY.md) · [TEST_PLAN.md](TEST_PLAN.md)

## Avertissement

Outil personnel d'organisation et d'aide à la gestion. Il ne remplace pas les systèmes officiels de programmation, de qualification, de contrôle ou de conformité réglementaire de la compagnie. Il ne déclare jamais un pilote apte ou qualifié.
