# SECTOR ONE

**Intelligent Training Management** — *Your Training. Under Control.*

Application personnelle de gestion des activités de formation PNT (Boeing 737 NG & MAX) pour PC, iPad et iPhone (web-app), avec une version native Swift conservée en archive.

> Je parle. L'application comprend. Elle organise. Elle me rappelle. Je garde le contrôle.

## Version principale : web-app (`web/`)

SECTOR ONE s'ouvre **par un simple lien**, sans rien installer, sur PC (Edge/Chrome), iPad et iPhone (Safari) :

**https://aminebouchenafa-svg.github.io/SECTOR-ONE-/** (une fois GitHub Pages activé, voir plus bas)

- **Données uniquement sur l'appareil**, chiffrées (AES-256, WebCrypto) avec votre mot de passe. Le lien ne contient que l'interface : quelqu'un d'autre qui l'ouvre voit une application vide.
- **Clé de secours** (24 caractères) remise à la création : elle permet de définir un nouveau mot de passe si vous l'oubliez. Sans mot de passe ni clé de secours, les données sont irrécupérables.
- **Synchronisation par fichier** : Paramètres → Sauvegarde → Exporter crée un fichier `.sectorone` chiffré ; sur un autre appareil, « J'ai déjà une sauvegarde » ou « Fusionner ».
- **Mises à jour automatiques** à l'ouverture ; elles ne touchent jamais les données. Fonctionne ensuite hors connexion.
- Installer comme une app : iPhone/iPad → Partager → « Sur l'écran d'accueil » ; PC → icône « Installer » dans la barre d'adresse.

Développement : `cd web && npm install && npm test && npm run dev`. Publication automatique par `.github/workflows/web.yml` (tests + build + GitHub Pages).

**Activer GitHub Pages (une seule fois)** : dépôt → Settings → Pages → Source : **GitHub Actions**.

### Limites connues de la web-app
- Transcription vocale : celle du navigateur, qui envoie l'audio à Apple/Google/Microsoft → désactivée par défaut, consentement explicite dans Paramètres → Confidentialité. Sans elle, l'audio reste local et le texte se saisit (ou se dicte avec le clavier).
- Rappels : affichés quand l'application est ouverte ; pour être averti application fermée, exporter le rappel vers le calendrier de l'appareil (.ics avec alerte).
- Pas de Face ID (inaccessible à une web-app) : le mot de passe le remplace.
- Les données vivent dans le navigateur : exporter une sauvegarde régulièrement.

## Version native Swift (archive, `SectorOne.swiftpm`)

La version SwiftUI (Swift Playgrounds) est conservée ; elle nécessite Swift Playgrounds ou TestFlight, indisponibles sur un iPad géré par la compagnie.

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
