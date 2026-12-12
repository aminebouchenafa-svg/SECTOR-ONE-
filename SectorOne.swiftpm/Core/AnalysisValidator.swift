import Foundation

public enum AnalysisValidationError: Error, Equatable, LocalizedError {
    case noJSONFound
    case invalidJSON(String)
    case schemaViolation(String)

    public var errorDescription: String? {
        switch self {
        case .noJSONFound: return "La réponse du moteur ne contient pas de JSON."
        case .invalidJSON(let d): return "JSON invalide : \(d)"
        case .schemaViolation(let d): return "Réponse non conforme au schéma : \(d)"
        }
    }
}

/// Valide et assainit une réponse de moteur d'analyse.
/// Règles : une réponse invalide est REJETÉE en bloc (aucun dossier créé) ;
/// une réponse valide mais douteuse est conservée avec des ambiguïtés
/// signalées et `requiresConfirmation = true`.
public struct AnalysisValidator: Sendable {
    public let context: DateContext
    public let allowedCategoryCodes: Set<String>
    public let maxItems: Int

    public init(context: DateContext, allowedCategoryCodes: Set<String>, maxItems: Int = 20) {
        self.context = context
        self.allowedCategoryCodes = allowedCategoryCodes
        self.maxItems = maxItems
    }

    /// Extrait l'objet JSON d'une réponse texte (tolère les blocs ```json).
    public static func extractJSON(from raw: String) throws -> Data {
        guard let start = raw.firstIndex(of: "{"), let end = raw.lastIndex(of: "}"), start < end else {
            throw AnalysisValidationError.noJSONFound
        }
        return Data(raw[start...end].utf8)
    }

    public func decodeAndValidate(raw: String, transcript: String) throws -> AnalysisResult {
        let data = try Self.extractJSON(from: raw)
        let decoded: AnalysisResult
        do {
            decoded = try JSONDecoder().decode(AnalysisResult.self, from: data)
        } catch let DecodingError.keyNotFound(key, ctx) {
            throw AnalysisValidationError.invalidJSON("clé manquante « \(key.stringValue) » (\(ctx.codingPath.map(\.stringValue).joined(separator: ".")))")
        } catch let DecodingError.dataCorrupted(ctx) {
            throw AnalysisValidationError.invalidJSON(ctx.debugDescription)
        } catch let DecodingError.typeMismatch(_, ctx) {
            throw AnalysisValidationError.invalidJSON("type inattendu en \(ctx.codingPath.map(\.stringValue).joined(separator: "."))")
        } catch let DecodingError.valueNotFound(_, ctx) {
            throw AnalysisValidationError.invalidJSON("valeur manquante en \(ctx.codingPath.map(\.stringValue).joined(separator: "."))")
        } catch {
            throw AnalysisValidationError.invalidJSON(error.localizedDescription)
        }
        return try validate(decoded, transcript: transcript)
    }

    public func validate(_ input: AnalysisResult, transcript: String) throws -> AnalysisResult {
        guard input.items.count <= maxItems else {
            throw AnalysisValidationError.schemaViolation("trop d'éléments (\(input.items.count))")
        }
        var result = input
        result.memoTitle = result.memoTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        if result.memoTitle.isEmpty { result.memoTitle = "Mémo du \(context.today.frenchShort)" }

        let resolver = FrenchDateResolver(context: context)
        let transcriptDates = Set(resolver.findAll(in: transcript).map(\.day))
        let foldedTranscript = TextNormalizer.fold(transcript)
        let minDay = context.today.adding(days: -400)
        let maxDay = context.today.adding(days: 3 * 365)

        func plausible(_ d: DayDate) -> Bool { d >= minDay && d <= maxDay }

        for i in result.items.indices {
            var item = result.items[i]
            item.title = item.title.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !item.title.isEmpty else { throw AnalysisValidationError.schemaViolation("élément \(i + 1) sans titre") }

            if !allowedCategoryCodes.contains(item.category) {
                item.ambiguities.append("Catégorie « \(item.category) » inconnue : classée dans Informations générales.")
                item.category = CategoryCode.general
                item.requiresConfirmation = true
            }

            for d in item.eventDates + [item.deadline].compactMap({ $0 }) where !plausible(d) {
                throw AnalysisValidationError.schemaViolation("date hors plage plausible : \(d.iso)")
            }
            if let t = item.eventTime, parseClockTime(t) == nil {
                throw AnalysisValidationError.schemaViolation("heure invalide : \(t)")
            }

            // Vérification déterministe : chaque date proposée doit être retrouvée dans le texte.
            let excerptDates = Set(resolver.findAll(in: item.sourceExcerpt.isEmpty ? transcript : item.sourceExcerpt).map(\.day))
            let known = excerptDates.union(transcriptDates)
            for d in item.eventDates + [item.deadline].compactMap({ $0 }) where !known.contains(d) {
                item.ambiguities.append("Date \(d.frenchShort) non retrouvée par l'analyse déterministe du texte : à vérifier.")
                item.requiresConfirmation = true
            }

            // Anti-hallucination : les noms doivent figurer dans la transcription.
            for person in item.people {
                let surname = person.split(separator: " ").last.map(String.init) ?? person
                if !foldedTranscript.contains(TextNormalizer.fold(surname)) {
                    item.ambiguities.append("Nom « \(person) » absent de la transcription : à vérifier.")
                    item.requiresConfirmation = true
                }
            }

            item.tasks = item.tasks.compactMap { task in
                var t = task
                t.title = t.title.trimmingCharacters(in: .whitespacesAndNewlines)
                return t.title.isEmpty ? nil : t
            }

            for r in item.reminders {
                switch r.type {
                case .relative:
                    guard (r.offsetDays != nil || r.offsetHours != nil) else {
                        throw AnalysisValidationError.schemaViolation("rappel relatif sans décalage")
                    }
                    if r.referenceDate == nil && item.eventDates.isEmpty {
                        item.ambiguities.append("Rappel relatif sans date de référence : à préciser.")
                        item.requiresConfirmation = true
                    }
                case .absolute, .followUp:
                    guard let d = r.date else { throw AnalysisValidationError.schemaViolation("rappel sans date") }
                    guard plausible(d) else { throw AnalysisValidationError.schemaViolation("date de rappel hors plage : \(d.iso)") }
                }
                if let t = r.time, parseClockTime(t) == nil {
                    throw AnalysisValidationError.schemaViolation("heure de rappel invalide : \(t)")
                }
            }

            if let p = item.progress, !(1...30).contains(p.total) || p.completed < 0 || p.completed > p.total {
                throw AnalysisValidationError.schemaViolation("progression incohérente \(p.completed)/\(p.total)")
            }

            var seen = Set<String>()
            item.ambiguities = item.ambiguities.filter { seen.insert($0).inserted }
            if !item.ambiguities.isEmpty { item.requiresConfirmation = true }
            result.items[i] = item
        }
        return result
    }
}
