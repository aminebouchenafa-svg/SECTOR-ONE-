import Foundation

/// Normalisation de texte utilisée par la recherche, la classification et la
/// détection des dates : minuscules, sans accents, apostrophes unifiées,
/// espaces compactés. La longueur UTF-16 est conservée autant que possible
/// pour que les plages trouvées restent exploitables.
public enum TextNormalizer {
    public static func fold(_ text: String) -> String {
        let precomposed = text.precomposedStringWithCanonicalMapping
        var s = precomposed.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "fr_FR"))
        s = s.replacingOccurrences(of: "\u{2019}", with: "'")
             .replacingOccurrences(of: "\u{2018}", with: "'")
             .replacingOccurrences(of: "\u{00A0}", with: " ")
        return s.lowercased()
    }

    /// Mots significatifs (≥ 3 lettres, hors mots vides).
    public static func tokens(_ text: String) -> [String] {
        let folded = fold(text)
        let parts = folded.split { !$0.isLetter && !$0.isNumber }
        return parts.map(String.init).filter { $0.count >= 3 && !stopWords.contains($0) }
    }

    public static let stopWords: Set<String> = [
        "les", "des", "une", "pour", "avec", "dans", "sur", "par", "que", "qui", "est", "son", "ses", "sont",
        "aux", "pas", "mais", "plus", "cette", "ces", "faut", "dois", "doit", "the", "and", "lui", "leur", "elle",
        "nous", "vous", "ils", "etre", "avoir", "fait", "faire", "tout", "tous", "aussi", "comme"
    ]

    /// Distance d'édition de Levenshtein (tolérance raisonnable aux fautes).
    public static func levenshtein(_ a: String, _ b: String) -> Int {
        let a = Array(a), b = Array(b)
        if a.isEmpty { return b.count }
        if b.isEmpty { return a.count }
        var previous = Array(0...b.count)
        var current = [Int](repeating: 0, count: b.count + 1)
        for i in 1...a.count {
            current[0] = i
            for j in 1...b.count {
                let cost = a[i - 1] == b[j - 1] ? 0 : 1
                current[j] = min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
            }
            swap(&previous, &current)
        }
        return previous[b.count]
    }

    /// Vrai si `query` correspond à `text` : inclusion après normalisation,
    /// ou chaque mot de la requête proche (distance ≤ 1 pour 4-6 lettres, ≤ 2 au-delà)
    /// d'un mot du texte.
    public static func fuzzyContains(_ text: String, query: String) -> Bool {
        let t = fold(text)
        let q = fold(query).trimmingCharacters(in: .whitespaces)
        if q.isEmpty { return true }
        if t.contains(q) { return true }
        let textWords = Set(t.split { !$0.isLetter && !$0.isNumber }.map(String.init))
        let queryWords = q.split { !$0.isLetter && !$0.isNumber }.map(String.init)
        guard !queryWords.isEmpty else { return false }
        return queryWords.allSatisfy { qw in
            if qw.count < 4 { return textWords.contains { $0.hasPrefix(qw) } }
            let tolerance = qw.count <= 6 ? 1 : 2
            return textWords.contains { w in
                w.hasPrefix(qw) || (abs(w.count - qw.count) <= tolerance && levenshtein(w, qw) <= tolerance)
            }
        }
    }

    /// Similarité de Jaccard entre deux ensembles de mots.
    public static func jaccard(_ a: [String], _ b: [String]) -> Double {
        let sa = Set(a), sb = Set(b)
        guard !sa.isEmpty || !sb.isEmpty else { return 0 }
        return Double(sa.intersection(sb).count) / Double(sa.union(sb).count)
    }
}
