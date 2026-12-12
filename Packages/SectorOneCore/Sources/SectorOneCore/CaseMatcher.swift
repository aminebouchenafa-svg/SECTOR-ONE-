import Foundation

/// Résumé minimal d'un dossier existant, transmis à l'analyse.
public struct CaseSnapshot: Sendable, Codable, Equatable {
    public var id: String
    public var title: String
    public var category: String
    public var people: [String]
    public var status: CaseStatus
    public init(id: String, title: String, category: String, people: [String], status: CaseStatus) {
        self.id = id
        self.title = title
        self.category = category
        self.people = people
        self.status = status
    }
}

public struct CaseMatch: Sendable, Equatable {
    public var caseID: String
    public var score: Double
    public var reasons: [String]
}

/// Recherche des dossiers existants potentiellement concernés (§12).
/// Ne fusionne JAMAIS : ne fait que proposer, l'utilisateur décide.
public enum CaseMatcher {
    public static func candidates(for item: AnalysisItem, among cases: [CaseSnapshot], threshold: Double = 0.45, limit: Int = 3) -> [CaseMatch] {
        let itemSurnames = Set(item.people.map { surname($0) })
        let itemTokens = TextNormalizer.tokens(item.title + " " + (item.subcategory ?? ""))
        var matches: [CaseMatch] = []
        for c in cases where c.status.isOpen {
            var score = 0.0
            var reasons: [String] = []
            let caseSurnames = Set(c.people.map { surname($0) })
            let shared = itemSurnames.intersection(caseSurnames)
            if !shared.isEmpty {
                score += 0.45 * Double(shared.count) / Double(max(itemSurnames.count, 1))
                reasons.append("Personne(s) en commun : \(shared.sorted().joined(separator: ", "))")
            }
            if c.category == item.category {
                score += 0.2
                reasons.append("Même catégorie")
            }
            let sim = TextNormalizer.jaccard(itemTokens, TextNormalizer.tokens(c.title))
            if sim > 0 {
                score += 0.35 * sim
                if sim >= 0.3 { reasons.append("Titre proche") }
            }
            if score >= threshold { matches.append(CaseMatch(caseID: c.id, score: score, reasons: reasons)) }
        }
        return Array(matches.sorted { $0.score > $1.score }.prefix(limit))
    }

    static func surname(_ name: String) -> String {
        TextNormalizer.fold(name.split(separator: " ").last.map(String.init) ?? name)
    }
}
