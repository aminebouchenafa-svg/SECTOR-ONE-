import Foundation

/// Requête d'analyse, indépendante du moteur.
public struct AnalysisRequest: Sendable {
    public var transcript: String
    public var memoCreatedAt: Date
    public var timeZone: TimeZone
    public var categories: [CategoryDefinition]
    public var existingCases: [CaseSnapshot]
    public var dictionaryTerms: [String]
    public var knownPeople: [String]
    public var evaluationFlightsTotal: Int

    public init(transcript: String, memoCreatedAt: Date, timeZone: TimeZone, categories: [CategoryDefinition] = CategoryCatalog.all,
                existingCases: [CaseSnapshot] = [], dictionaryTerms: [String] = [], knownPeople: [String] = [],
                evaluationFlightsTotal: Int = 5) {
        self.transcript = transcript
        self.memoCreatedAt = memoCreatedAt
        self.timeZone = timeZone
        self.categories = categories
        self.existingCases = existingCases
        self.dictionaryTerms = dictionaryTerms
        self.knownPeople = knownPeople
        self.evaluationFlightsTotal = evaluationFlightsTotal
    }

    public var dateContext: DateContext { DateContext(referenceDate: memoCreatedAt, timeZone: timeZone) }
}

public enum EngineAvailability: Equatable, Sendable {
    case available
    case unavailable(String)
}

/// Protocole commun à tous les moteurs (§28) : règles locales, Apple
/// Foundation Models, API Claude, ou tout autre fournisseur.
/// Un moteur LLM renvoie du TEXTE ; c'est `AnalysisPipeline` qui valide.
public protocol LanguageModelEngine: Sendable {
    var identifier: String { get }
    var displayName: String { get }
    /// Vrai si les données quittent l'appareil.
    var isExternal: Bool { get }
    func availability() async -> EngineAvailability
    func complete(system: String, user: String, jsonSchema: String) async throws -> String
}

/// Résultat final, avec traçabilité du moteur utilisé.
public struct AnalysisOutcome: Sendable {
    public var result: AnalysisResult
    public var engineIdentifier: String
    public var engineDisplayName: String
    public var rawResponse: String?
    public var usedFallback: Bool
    public var fallbackReason: String?
}

/// Orchestration : moteur LLM (optionnel) → validation stricte →
/// vérification déterministe des dates → recherche de dossiers existants.
/// En cas d'échec du LLM, l'analyse locale par règles prend le relais et
/// l'échec est signalé ; jamais de dossier créé à partir d'une réponse invalide.
public struct AnalysisPipeline: Sendable {
    public var engine: LanguageModelEngine?
    public var anonymizeExternal: Bool

    public init(engine: LanguageModelEngine?, anonymizeExternal: Bool = true) {
        self.engine = engine
        self.anonymizeExternal = anonymizeExternal
    }

    public func run(_ request: AnalysisRequest) async -> AnalysisOutcome {
        let ctx = request.dateContext
        let validator = AnalysisValidator(context: ctx, allowedCategoryCodes: Set(request.categories.map(\.code)))
        let rules = RuleBasedAnalyzer(context: ctx, categories: request.categories,
                                      evaluationFlightsTotal: request.evaluationFlightsTotal, knownPeople: request.knownPeople)

        func local(fallbackReason: String?) -> AnalysisOutcome {
            var result = rules.analyze(request.transcript)
            result = (try? validator.validate(result, transcript: request.transcript)) ?? result
            result = attachCandidates(result, cases: request.existingCases)
            return AnalysisOutcome(result: result, engineIdentifier: "rules", engineDisplayName: "Analyse locale (règles)",
                                   rawResponse: nil, usedFallback: fallbackReason != nil, fallbackReason: fallbackReason)
        }

        guard let engine else { return local(fallbackReason: nil) }
        if case .unavailable(let why) = await engine.availability() {
            return local(fallbackReason: "\(engine.displayName) indisponible : \(why)")
        }

        var transcript = request.transcript
        var mapping = Anonymizer.Mapping()
        let anonymizer = Anonymizer(knownNames: request.knownPeople)
        if engine.isExternal && anonymizeExternal {
            (transcript, mapping) = anonymizer.anonymize(transcript)
        }
        var req = request
        req.transcript = transcript
        if engine.isExternal && anonymizeExternal {
            req.existingCases = request.existingCases.map { c in
                var c = c
                c.title = anonymizer.anonymize(c.title).text
                c.people = []
                return c
            }
        }
        let prompt = AnalysisPrompt.build(for: req)
        do {
            var raw = try await engine.complete(system: prompt.system, user: prompt.user, jsonSchema: AnalysisPrompt.jsonSchema)
            raw = anonymizer.restore(raw, mapping: mapping)
            var result = try validator.decodeAndValidate(raw: raw, transcript: request.transcript)
            result = applyDeterministicChecks(result, request: request)
            result = attachCandidates(result, cases: request.existingCases)
            return AnalysisOutcome(result: result, engineIdentifier: engine.identifier, engineDisplayName: engine.displayName,
                                   rawResponse: raw, usedFallback: false, fallbackReason: nil)
        } catch {
            let reason = (error as? LocalizedError)?.errorDescription ?? String(describing: error)
            return local(fallbackReason: "Échec \(engine.displayName) : \(reason). Analyse locale utilisée.")
        }
    }

    /// Les références des rappels relatifs sont recalculées par le code.
    func applyDeterministicChecks(_ input: AnalysisResult, request: AnalysisRequest) -> AnalysisResult {
        var result = input
        for i in result.items.indices {
            for j in result.items[i].reminders.indices where result.items[i].reminders[j].type == .relative {
                if result.items[i].reminders[j].referenceDate == nil {
                    result.items[i].reminders[j].referenceDate = result.items[i].eventDates.first
                }
                result.items[i].reminders[j].date = nil // jamais une date de déclenchement fournie par le modèle
            }
        }
        return result
    }

    func attachCandidates(_ input: AnalysisResult, cases: [CaseSnapshot]) -> AnalysisResult {
        var result = input
        let validIDs = Set(cases.map(\.id))
        for i in result.items.indices {
            // On ne garde que des identifiants réellement existants.
            var ids = result.items[i].possibleExistingCaseIDs.filter { validIDs.contains($0) }
            for m in CaseMatcher.candidates(for: result.items[i], among: cases) where !ids.contains(m.caseID) {
                ids.append(m.caseID)
            }
            result.items[i].possibleExistingCaseIDs = ids
        }
        return result
    }
}
