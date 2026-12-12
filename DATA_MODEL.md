# Modèle de données (SwiftData, schéma V1)

Fichier : `SectorOne/Models/Models.swift`. Règles : identifiant `UUID` sur chaque entité, pas de `.unique`, relations optionnelles (compatibilité CloudKit future), enums stockés en `String` (`…Raw`) avec accesseurs typés.

| Entité | Rôle | Relations (règle de suppression) |
|---|---|---|
| `UserProfile` | Nom, fonction, secteur, fuseau (Africa/Algiers), heure de rappel par défaut, vols d'évaluation requis, onboarding | — |
| `TrainingCategory` | Catégorie ou sous-catégorie (`parent`), code, couleur, icône, ordre, active | enfants (cascade) ; dossiers/tâches/notes/événements (nullify) |
| `Memo` | Audio (nom de fichier relatif), durée, transcription brute **et** corrigée, résumé, statut de traitement, erreur, moteur, proposition d'analyse en attente (JSON) | dossiers (nullify, n-n) |
| `TrainingCase` (dossier) | Titre, description, statut, priorité, sous-catégorie, dates événement/échéance, progression, relance (destinataire, dates), ambiguïtés, clôture | catégorie ; mémos (n-n) ; tâches, notes, événements (nullify) ; personnes (n-n) |
| `TaskItem` | Titre, description, origine (dictée/suggérée), statut, priorité, début, échéance (+ heure), récurrence, personne, liste, archivage, ordre | catégorie ; dossier ; sous-tâches (cascade) |
| `SubtaskItem` | Sous-tâche cochable | tâche |
| `NoteItem` | Titre, contenu Markdown léger, type, épinglée, date d'analyse | catégorie ; dossier |
| `AgendaEvent` | Titre, type, début/fin, journée entière, lieu, statut (programmé/annulé), récurrence, identifiant calendrier externe (futur) | catégorie ; dossier |
| `ReminderItem` | Déclenchement, référence + décalage (jours/heures) pour les relatifs, type (absolu/relatif/relance), statut, identifiant de notification | lien faible `linkedEntityID` + type (dossier/tâche) |
| `Person` | Grade, prénom, nom, fonction, matricule facultatif, notes, étiquettes | dossiers (n-n) |
| `ActivityLogEntry` | Historique : entité, action, ancienne → nouvelle valeur, horodatage | lien faible `entityID` |
| `DictionaryTerm` | Terme métier + variantes mal reconnues + type | — |
| `AttachmentItem` | Pièce jointe stockée dans le dossier protégé | lien faible `linkedEntityID` |

Le retard n'est pas stocké : `isOverdue` est calculé (échéance passée ET statut ouvert).

## Correspondance avec le cahier des charges §35
`Task` → `TaskItem`, `Note` → `NoteItem`, `CalendarEvent` → `AgendaEvent`, `Category` → `TrainingCategory` (évite les conflits de noms avec Swift/Objective-C). `FollowUp` est porté en Phase 1 par les champs de relance de `TrainingCase` (+ rappel de type `FOLLOW_UP`) ; une entité dédiée avec historique des échanges arrive en Phase 2.

Modèles spécialisés prévus en Phase 2 : `SimulatorSession`, `SimulatorSwap`, `EvaluationFlight`, `LineCheck`, `GroundCourse`, `LineTraining`, `PLTraining`, `TrainingProgram`, `Project`, `ProjectMilestone`, `DocumentReference` → nouvelle `SectorOneSchemaV2` + étape de migration.

## Fichiers
`Application Support/SectorOne/` : `SectorOne.store` (base), `Recordings/` (audio CAF), `Attachments/`. Dossiers exclus de la sauvegarde iCloud système, protection « jusqu'au premier déverrouillage » (permet de finir un enregistrement écran verrouillé).

## Sauvegarde
`BackupPayload` (JSON versionné, `formatVersion = 1`) + dossier `Recordings/` facultatif dans un paquet `.sectoronebackup`. Restauration en fusion (aucune suppression), validée avant écriture.
