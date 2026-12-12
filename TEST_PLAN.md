# Plan de test

> **Statut honnête : aucun test n'a encore été exécuté.** L'environnement de développement (Linux, sans Swift ni Xcode) ne permettait ni compilation ni exécution. Les tests unitaires sont écrits ; les tests manuels sont à dérouler sur iPhone / iPad / Mac.

## Tests unitaires (`swift test` à la racine — lancés automatiquement par GitHub Actions)
| Fichier | Couvre |
|---|---|
| `FrenchDateResolverTests` | demain + heure, 22 décembre, bascule d'année, dans N jours/semaines, « avant vendredi » (échéance), « vendredi prochain » (ambigu), « hier » vs « lundi prochain », « au 24 », jour seul passé, 22/12, incohérence jour/date, « deux heures avant » non pris pour une heure, dates invalides |
| `RuleBasedAnalyzerTests` | Exemple §10 → 4 dossiers (titres, dates, statuts, tâches dictées vs suggérées, rappel J-3, progression 3/5), test 2, test 15, relance, annulation, consigne de classement, urgence, transcription vide |
| `AnalysisValidatorTests` | Réponse valide, JSON invalide / enum inconnu / date mal formée / clé manquante rejetés (test 13), date inventée et nom inventé signalés, catégorie inconnue reclassée, date hors plage rejetée |
| `MiscCoreTests` | J-3 → 19/12 08:00 (test 4), une heure avant, recalcul après déplacement, retard calculé, pseudonymisation + restauration, matching de dossier existant (test 14), dossier clos ignoré, repli local si le moteur échoue (test 13), absence de nom en clair vers un moteur externe (test 11) |

Date de référence des tests : lundi 14 décembre 2026, 10 h, Africa/Algiers. Noms fictifs.

## Tests d'acceptation manuels (§40)
| # | Scénario | Attendu | Statut |
|---|---|---|---|
| 1 | Ouvrir l'app, toucher le micro | Enregistrement immédiat, aucun formulaire, audio sauvegardé | À faire |
| 2 | « Simulateur, appeler la programmation demain à 10 heures. » | Catégorie Simulateur, tâche, rappel demain 10:00, création après validation | À faire |
| 3 | Mémo permutation + Line Check + CRM | 3 sujets distincts | À faire |
| 4 | Séance le 22/12, « rappelle-moi trois jours avant » | Rappel 19/12 à l'heure par défaut ; recalcul si déplacement | À faire |
| 5 | Mode avion, enregistrer | Audio conservé, mémo accessible, analyse différée si moteur externe | À faire |
| 6 | « J'ai demandé à la programmation… relance-moi dans deux jours » | Dossier en attente, rappel de relance, « Réponse reçue » disponible | À faire |
| 7 | Note avec plusieurs actions → « Analyser avec l'assistant » | Note sauvegardée, actions proposées, validation | À faire |
| 8 | « vendredi prochain » | Date proposée + ambiguïté | À faire |
| 9 | Rappel puis fermeture de l'app | Notification délivrée (autorisations accordées) | À faire |
| 10 | Annuler une séance | Historique conservé, statut Annulé, rappels désactivés après confirmation | À faire |
| 11 | Moteur = règles / consentement retiré | Aucune transmission, fonctions locales disponibles, indication claire | À faire |
| 12 | Fermer / relancer | Données conservées | À faire |
| 13 | Clé API invalide | Repli local signalé, audio conservé, relance possible | À faire |
| 14 | Nouveau mémo sur une permutation existante | Dossier proposé en mise à jour, historique, pas de doublon | À faire |
| 15 | « Note simplement cette information, je ne veux pas de rappel » | Information conservée, aucun rappel, aucune tâche | À faire |

## Vérifications transversales après compilation
Navigation (iPhone onglets, iPad/Mac barre latérale) · états vides · modes jour/nuit · Dynamic Type XXL · VoiceOver · interruption d'appel pendant un enregistrement · arrêt forcé pendant un enregistrement (récupération) · 70 rappels (limite 64) · sauvegarde puis restauration sur un second appareil.
