# Feuille de route

## Phase 1 — MVP fonctionnel (code écrit, compilation et tests à effectuer)
- [x] Design system, navigation iPhone / iPad / Mac
- [x] Tableau de bord personnalisable
- [x] Enregistrement vocal, sauvegarde audio continue, récupération
- [x] Transcription Apple (sur l'appareil par défaut), correction par dictionnaire
- [x] Analyse : règles locales, Apple Foundation Models, API Claude (consentement) ; validation stricte
- [x] Écran de validation (multi-dossiers, dicté vs suggéré, ambiguïtés, mise à jour de dossier existant)
- [x] Catégories personnalisables, dossiers, notes, tâches (Kanban), rappels locaux, agenda, recherche
- [x] Paramètres, Face ID, sauvegarde / restauration, dictionnaire métier, données de démo
- [ ] **Première compilation dans Xcode et corrections**
- [ ] Exécution des tests unitaires et du plan d'acceptation
- [ ] Icône d'application ; analyse des images de référence

## Phase 2 — Gestion métier
Fiches du personnel (détection de doublons, correction de noms) · module Simulateur (séances, permutations avec séance initiale conservée jusqu'à validation) · instruction en ligne · instruction PL · vols d'évaluation (vue individuelle et globale, nombre configurable) · Line Checks (codes OK / date / PP / « LC pas », import CSV) · cours au sol (modèles de checklists) · entité `FollowUp` avec historique des échanges · Morning Briefing (à l'ouverture + notification locale) · projets (Kanban, chronologie) · modèles de checklists réutilisables · tâches avec rappels multiples.

## Phase 3 — Productivité avancée
Assistant conversationnel (réponses sourcées, liens vers les dossiers) · rapports (Swift Charts) · export PDF (PDFKit, en-tête configurable) · import CSV / Excel · widgets (Aujourd'hui, Mémo rapide, Agenda, Suivi) · App Intents / Siri / bouton Action · synchronisation Apple Calendar (EventKit, jamais sans autorisation) · iCloud (CloudKit) facultatif · sauvegarde chiffrée · recherche avancée · migration Swift 6.

## Phase 4 — Intelligence documentaire
Import et indexation de documents (MANEX D…) · recherche sémantique · réponses avec citation (document, révision, section, page) · suivi des révisions · fonctions collaboratives éventuelles.
