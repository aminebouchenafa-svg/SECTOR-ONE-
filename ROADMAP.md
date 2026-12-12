# Feuille de route

> **Depuis la 1.0.0, la version principale est la web-app (`web/`)** : phases 1 et 2 réalisées et testées dans Chromium ; à valider sur l'iPad et l'iPhone de l'utilisateur.
> Prochaines étapes possibles : synchronisation automatique (sur accord), import Excel natif, notifications push (nécessite un serveur — sur accord).


## Phase 1 — MVP fonctionnel (code écrit, compilation et tests à effectuer)
- [x] Design system, navigation iPhone / iPad / Mac
- [x] Tableau de bord personnalisable
- [x] Enregistrement vocal, sauvegarde audio continue, récupération
- [x] Transcription Apple (sur l'appareil par défaut), correction par dictionnaire
- [x] Analyse : règles locales, Apple Foundation Models, API Claude (consentement) ; validation stricte
- [x] Écran de validation (multi-dossiers, dicté vs suggéré, ambiguïtés, mise à jour de dossier existant)
- [x] Catégories personnalisables, dossiers, notes, tâches (Kanban), rappels locaux, agenda, recherche
- [x] Paramètres, Face ID, sauvegarde / restauration, dictionnaire métier, données de démo
- [x] Compilation iOS vérifiée (GitHub Actions, macOS) et tests unitaires verts
- [ ] Plan d'acceptation manuel sur iPad / iPhone (Swift Playgrounds)
- [x] Icône d'application ; images de référence intégrées (4 skins)

## Phase 2 — Gestion métier (en cours — écrits et compilés, à tester sur appareil)
- [x] Line Checks : vos codes (OK, date, PP, « LC pas », à vérifier, à programmer), filtres, import CSV relu avant écriture, export CSV, échéance §3.4.5 calculée **seulement après validation de la règle**
- [x] Simulateur : planning S1–S5, import CSV du planning, permutations (séance initiale conservée jusqu'aux confirmations), suivi QT (chapitre 17)
- [x] Instruction en ligne, instruction PL, vols d'évaluation (vue individuelle + globale, nombre configurable)
- [x] Cours au sol avec checklist modèle personnalisable ; Projets (Kanban + chronologie)
- [x] Morning Briefing + notification quotidienne à heure réglable ; Personnel (fiches, correction des noms)
- [ ] Reste : entité Relance avec historique des échanges, détection des doublons de personnes, checklists réutilisables pour les tâches
Fiches du personnel (détection de doublons, correction de noms) · module Simulateur (séances, permutations avec séance initiale conservée jusqu'à validation) · instruction en ligne · instruction PL · vols d'évaluation (vue individuelle et globale, nombre configurable) · Line Checks (codes OK / date / PP / « LC pas », import CSV) · cours au sol (modèles de checklists) · entité `FollowUp` avec historique des échanges · Morning Briefing (à l'ouverture + notification locale) · projets (Kanban, chronologie) · modèles de checklists réutilisables · tâches avec rappels multiples.

## Phase 3 — Productivité avancée
Assistant conversationnel (réponses sourcées, liens vers les dossiers) · rapports (Swift Charts) · export PDF (PDFKit, en-tête configurable) · import CSV / Excel · widgets (Aujourd'hui, Mémo rapide, Agenda, Suivi) · App Intents / Siri / bouton Action · synchronisation Apple Calendar (EventKit, jamais sans autorisation) · iCloud (CloudKit) facultatif · sauvegarde chiffrée · recherche avancée · migration Swift 6.

## Phase 4 — Intelligence documentaire
Import et indexation de documents (MANEX D…) · recherche sémantique · réponses avec citation (document, révision, section, page) · suivi des révisions · fonctions collaboratives éventuelles.
