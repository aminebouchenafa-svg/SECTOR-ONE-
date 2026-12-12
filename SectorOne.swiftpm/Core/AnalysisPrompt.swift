import Foundation

/// Construction du prompt et du schéma JSON transmis aux moteurs LLM.
public enum AnalysisPrompt {
    public struct Prompt: Sendable {
        public var system: String
        public var user: String
    }

    public static func build(for request: AnalysisRequest) -> Prompt {
        let ctx = request.dateContext
        let today = ctx.today
        let categories = request.categories.map { def in
            "- \(def.code) (\(def.name))" + (def.subcategories.isEmpty ? "" : " — sous-catégories : \(def.subcategories.joined(separator: ", "))")
        }.joined(separator: "\n")
        let cases = request.existingCases.prefix(40).map { "- id=\($0.id) | \($0.category) | \($0.title) | \($0.status.rawValue)" }.joined(separator: "\n")
        let terms = request.dictionaryTerms.prefix(200).joined(separator: ", ")

        let system = """
        Tu es le module d'analyse de SECTOR ONE, outil personnel d'organisation d'un chef de secteur formation PNT (Boeing 737 NG/MAX).
        Tu transformes une transcription (français, anglais aéronautique, mélange) en éléments structurés.

        Règles impératives :
        - Réponds UNIQUEMENT par un objet JSON conforme au schéma fourni, sans texte autour.
        - Sépare chaque sujet distinct en un élément (« items »). Ne perds aucun sujet.
        - N'invente JAMAIS une date, un nom, une décision ou une qualification. Valeur inconnue → null ou liste vide.
        - Dates au format yyyy-MM-dd, calculées par rapport à la DATE DU MÉMO ci-dessous (pas la date de traitement).
          Distingue la date de réception de l'information (« hier on m'a demandé ») des dates d'événement.
        - « eventDates » = dates d'événements (séance, cours, vol) ; « deadline » = échéance (« avant vendredi »).
        - Rappels : « trois jours avant la séance » → type RELATIVE, offsetDays -3, referenceDate = date de la séance, date null.
          « rappelle-moi demain » → ABSOLUTE avec date. « relance-moi … si pas de réponse » → FOLLOW_UP.
          « ne crée pas de rappel » → aucun rappel. N'ajoute aucun rappel non demandé.
        - tasks.origin = EXPLICIT pour les actions réellement dictées, SUGGESTED pour tes suggestions complémentaires (peu nombreuses).
        - « Note simplement cette information » → kind INFORMATION, aucune tâche, aucun rappel.
        - Toute ambiguïté (date relative imprécise, référence multiple, nom incertain) va dans « ambiguities » avec requiresConfirmation true.
        - possibleExistingCaseIDs : uniquement des id présents dans la liste des dossiers existants, si le sujet les concerne clairement.
        - sourceExcerpt : copie exacte du passage de la transcription correspondant à l'élément.
        - category : un des codes listés. status parmi : \(CaseStatus.allCases.map(\.rawValue).joined(separator: ", ")).
        - Ne déclare jamais un pilote apte ou qualifié. Conserve la terminologie interne (PL, AEL, LIFUS…) sans la définir.
        - Les jetons [PERSONNE_n] / [MATRICULE_n] sont des pseudonymes : recopie-les tels quels.
        """

        let user = """
        DATE DU MÉMO : \(today.iso) (\(FrenchCalendarNames.longLabel(today))), fuseau \(ctx.timeZone.identifier).
        Nombre de vols d'évaluation du programme configuré : \(request.evaluationFlightsTotal).

        CATÉGORIES :
        \(categories)

        DOSSIERS EXISTANTS OUVERTS :
        \(cases.isEmpty ? "(aucun)" : cases)

        VOCABULAIRE MÉTIER : \(terms.isEmpty ? "(aucun)" : terms)

        TRANSCRIPTION :
        \"\"\"
        \(request.transcript)
        \"\"\"
        """
        return Prompt(system: system, user: user)
    }

    /// Schéma JSON strict (aussi utilisé par les sorties structurées de l'API Claude).
    public static let jsonSchema: String = """
    {
      "type": "object",
      "additionalProperties": false,
      "required": ["memoTitle", "summary", "items", "informationDate"],
      "properties": {
        "memoTitle": {"type": "string"},
        "summary": {"type": "string"},
        "informationDate": {"type": ["string", "null"]},
        "items": {
          "type": "array",
          "items": {
            "type": "object",
            "additionalProperties": false,
            "required": ["kind", "title", "category", "subcategory", "people", "eventDates", "eventTime", "deadline", "priority",
                         "status", "tasks", "reminders", "progress", "followUp", "possibleExistingCaseIDs",
                         "requiresConfirmation", "ambiguities", "sourceExcerpt"],
            "properties": {
              "kind": {"type": "string", "enum": ["ACTIONABLE", "FOLLOW_UP", "INFORMATION"]},
              "title": {"type": "string"},
              "category": {"type": "string"},
              "subcategory": {"type": ["string", "null"]},
              "people": {"type": "array", "items": {"type": "string"}},
              "eventDates": {"type": "array", "items": {"type": "string"}},
              "eventTime": {"type": ["string", "null"]},
              "deadline": {"type": ["string", "null"]},
              "priority": {"type": "string", "enum": ["CRITICAL", "HIGH", "NORMAL", "LOW"]},
              "status": {"type": "string", "enum": [\(CaseStatus.allCases.map { "\"\($0.rawValue)\"" }.joined(separator: ", "))]},
              "tasks": {"type": "array", "items": {
                "type": "object", "additionalProperties": false,
                "required": ["title", "origin", "dueDate"],
                "properties": {
                  "title": {"type": "string"},
                  "origin": {"type": "string", "enum": ["EXPLICIT", "SUGGESTED"]},
                  "dueDate": {"type": ["string", "null"]}
                }}},
              "reminders": {"type": "array", "items": {
                "type": "object", "additionalProperties": false,
                "required": ["type", "date", "time", "offsetDays", "offsetHours", "referenceDate", "requiresConfirmation"],
                "properties": {
                  "type": {"type": "string", "enum": ["ABSOLUTE", "RELATIVE", "FOLLOW_UP"]},
                  "date": {"type": ["string", "null"]},
                  "time": {"type": ["string", "null"]},
                  "offsetDays": {"type": ["integer", "null"]},
                  "offsetHours": {"type": ["integer", "null"]},
                  "referenceDate": {"type": ["string", "null"]},
                  "requiresConfirmation": {"type": "boolean"}
                }}},
              "progress": {"anyOf": [{"type": "null"}, {
                "type": "object", "additionalProperties": false, "required": ["completed", "total"],
                "properties": {"completed": {"type": "integer"}, "total": {"type": "integer"}}}]},
              "followUp": {"anyOf": [{"type": "null"}, {
                "type": "object", "additionalProperties": false,
                "required": ["recipient", "subject", "requestDate", "followUpDate"],
                "properties": {
                  "recipient": {"type": ["string", "null"]},
                  "subject": {"type": "string"},
                  "requestDate": {"type": ["string", "null"]},
                  "followUpDate": {"type": ["string", "null"]}
                }}]},
              "possibleExistingCaseIDs": {"type": "array", "items": {"type": "string"}},
              "requiresConfirmation": {"type": "boolean"},
              "ambiguities": {"type": "array", "items": {"type": "string"}},
              "sourceExcerpt": {"type": "string"}
            }
          }
        }
      }
    }
    """
}
