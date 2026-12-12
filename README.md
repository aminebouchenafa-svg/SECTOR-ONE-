# SECTOR ONE

**Intelligent Training Management** — *Your Training. Under Control.*

Application personnelle de gestion des activités de formation PNT (Boeing 737 NG & MAX) pour iPhone, iPad et Mac (Mac Catalyst).

> Je parle. L'application comprend. Elle organise. Elle me rappelle. Je garde le contrôle.

## État actuel

- Phase 1 + moteur de 4 skins + Command Center iPad écrits en Swift / SwiftUI / SwiftData.
- Compilation vérifiée par l'intégration continue GitHub (voir l'onglet Actions) ; tests manuels sur appareil à faire.

## Ouvrir l'application sur iPad (sans Mac)

L'application est un projet **Swift Playgrounds** : le dossier `SectorOne.swiftpm`.

1. Installez l'app gratuite **Swift Playgrounds** (App Store) sur l'iPad.
2. Sur GitHub, ouvrez le dépôt → bouton **Code** → **Download ZIP** (choisissez la branche `claude/sector-one-phase1`).
3. Dans l'app **Fichiers**, touchez le ZIP pour le décompresser.
4. Touchez le dossier **`SectorOne.swiftpm`** : il s'ouvre dans Swift Playgrounds.
5. Touchez **▶︎ (Exécuter)**. L'app se lance en plein écran depuis Playgrounds ; autorisez le micro, la reconnaissance vocale et les notifications quand ils sont demandés.

Pour l'installer comme une vraie app sur l'iPad et l'iPhone : dans Swift Playgrounds, **App Settings → Envoyer à App Store Connect**, puis **TestFlight** (compte Apple Developer requis, 99 $/an).

## Compilation et tests automatiques

À chaque envoi sur GitHub, un Mac de GitHub (gratuit pour un dépôt public) compile l'application pour iOS et lance les tests du module métier (`.github/workflows/build.yml`). Résultat dans l'onglet **Actions** du dépôt.

> Le dépôt est **public** : n'y mettez jamais de données réelles (noms, matricules, documents internes).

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
