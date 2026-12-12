# Service d'analyse (IA et règles)

## Moteurs
| Moteur | Où | Transmission | Disponibilité | Coût |
|---|---|---|---|---|
| **Analyse locale (règles)** — `RuleBasedAnalyzer` | Appareil | Aucune | Toujours, hors ligne | Gratuit |
| **Apple Intelligence** — `AppleFoundationModelsEngine` | Appareil | Aucune | iOS 26+, appareil compatible, Apple Intelligence activé | Gratuit |
| **API Claude** — `ClaudeAPIEngine` | Anthropic | Transcription pseudonymisée, catégories, titres de dossiers ouverts, dictionnaire | Clé API + réseau + **consentement** | Facturé à l'usage (compte Anthropic de l'utilisateur) |
| OpenAI / autre | — | — | Non implémenté : ajouter un type conforme à `LanguageModelEngine` | — |

L'analyse par règles **n'est pas une IA** : extraction déterministe (mots-clés de catégories, verbes d'action, expressions de date, motifs de relance, progression des vols). Elle est affichée comme telle.

## Contrat commun
```swift
public protocol LanguageModelEngine: Sendable {
    var identifier: String { get }
    var displayName: String { get }
    var isExternal: Bool { get }
    func availability() async -> EngineAvailability
    func complete(system: String, user: String, jsonSchema: String) async throws -> String
}
```
`AnalysisPipeline.run(_:)` : pseudonymisation (si externe) → prompt (`AnalysisPrompt`) → réponse → restauration → `AnalysisValidator` → vérifications déterministes → candidats de dossiers existants (`CaseMatcher`).

## Garanties
- **Schéma strict** (`AnalysisPrompt.jsonSchema`, décodage `AnalysisResult`) : clé manquante, enum inconnu, date mal formée, heure invalide, date hors plage (−400 j / +3 ans), progression incohérente → **rejet complet** ; aucun dossier créé ; repli sur l'analyse locale **signalé** dans le mémo.
- **Dates** : chaque date du modèle est confrontée à `FrenchDateResolver` sur l'extrait source ; date non retrouvée → ambiguïté + confirmation. Les rappels relatifs ne portent jamais de date de déclenchement issue du modèle : `ReminderPlanner` la calcule (J-3 → 19/12 à l'heure par défaut pour une séance le 22/12).
- **Noms** : un nom absent de la transcription est signalé (« à vérifier »).
- **Dossiers existants** : seuls des identifiants réels sont conservés ; la mise à jour est proposée, jamais appliquée seule.
- Dates relatives interprétées par rapport à la **date de création du mémo** ; « hier, on m'a demandé… » produit `informationDate`.
- Expressions reconnues (règles) : aujourd'hui, demain, après-demain, hier, avant-hier, dans N jours/semaines/mois/heures, jours de la semaine (+ prochain/dernier, ambiguïté signalée), « le 22 décembre », « 22/12 », « au 24 », la semaine prochaine, fin du mois, heures (10 h, 14h30, à dix heures, midi), « trois jours avant », « la veille », « une heure avant », « relance-moi … », « ne crée pas de rappel », « note simplement », « mets ça dans les simulateurs », urgent/critique.

## API Claude
- Endpoint `POST https://api.anthropic.com/v1/messages`, en-têtes `x-api-key` (Trousseau), `anthropic-version: 2026-10-21`.
- Modèle par défaut `claude-opus-5-5` (modifiable dans Paramètres), `max_tokens` 16000, `output_config.effort = "medium"`, sorties structurées `output_config.format = {type: json_schema, schema}` ; si le schéma est refusé (400), nouvel essai sans contrainte (la validation locale reste la garantie).
- Repli serveur en cas de refus du modèle : en-tête bêta `server-side-fallback-2026-07-01` + `fallbacks: "default"` ; `stop_reason == "refusal"` traité comme un échec (repli local).
- **Coût et confidentialité** : à valider par l'utilisateur avant activation (écran de consentement). Utiliser Claude Code pour développer l'app ne fournit pas d'accès à l'API dans l'app : une clé de la console Anthropic est nécessaire.

## Apple Foundation Models
`LanguageModelSession(instructions:)` + `respond(to:)`, schéma compacté (fenêtre de contexte réduite du modèle local). En cas de dépassement ou d'indisponibilité, repli local signalé. Évolution possible : génération guidée `@Generable`.

## Transcription
`SFSpeechRecognizer` fr-FR, `requiresOnDeviceRecognition = true` par défaut, `contextualStrings` = dictionnaire métier + noms connus, ponctuation automatique. Anglais aéronautique mêlé au français : partiellement reconnu, aidé par le dictionnaire. **Arabe algérien (darija) : non pris en charge par la reconnaissance Apple** — limitation documentée.

## Mise à jour intelligente
`CaseMatcher` : score = personnes en commun (0,45) + même catégorie (0,2) + proximité du titre (Jaccard × 0,35), seuil 0,45, dossiers ouverts uniquement. Proposé dans l'écran de validation (« Mettre à jour : … »), avec conservation de l'historique.
