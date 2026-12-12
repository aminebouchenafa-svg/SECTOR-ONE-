import Foundation

/// Pseudonymisation avant transmission à un fournisseur IA externe (§34).
/// Les noms précédés d'un grade ou présents dans la liste fournie, ainsi que
/// les matricules (suites de 4 chiffres ou plus), sont remplacés par des
/// jetons `[PERSONNE_n]` / `[MATRICULE_n]`. La correspondance reste sur
/// l'appareil et sert à restaurer la réponse.
public struct Anonymizer: Sendable {
    public struct Mapping: Sendable, Equatable {
        public var tokenToValue: [String: String] = [:]
        public init() {}
    }

    public var knownNames: [String]

    public init(knownNames: [String] = []) {
        self.knownNames = knownNames
    }

    /// Le grade est insensible à la casse ; le nom doit commencer par une majuscule.
    static let rankPattern = "\\b([Cc]ommandant|[Cc]dt|CDT|[Cc]db|CDB|[Cc]aptain|[Cc]apitaine|[Cc]opilote|OPL|[Oo]pl|[Ii]nstructeur|[Ee]xaminateur|[Mm]onsieur|[Mm]adame|Mme|M\\.)\\s+([A-ZÀ-Ý][\\p{L}'-]+(?:\\s+[A-ZÀ-Ý][\\p{L}'-]+)?)"

    public func anonymize(_ text: String) -> (text: String, mapping: Mapping) {
        var mapping = Mapping()
        var output = text
        var counter = 0
        var valueToToken: [String: String] = [:]

        func token(for value: String) -> String {
            if let t = valueToToken[value] { return t }
            counter += 1
            let t = "[PERSONNE_\(counter)]"
            valueToToken[value] = t
            mapping.tokenToValue[t] = value
            return t
        }

        // 1. Noms après un grade
        if let regex = try? NSRegularExpression(pattern: Self.rankPattern) {
            let ns = output as NSString
            let matches = regex.matches(in: output, range: NSRange(location: 0, length: ns.length)).reversed()
            var mutable = output
            for m in matches {
                let nameRange = m.range(at: 2)
                let name = ns.substring(with: nameRange)
                let t = token(for: name)
                mutable = (mutable as NSString).replacingCharacters(in: nameRange, with: t)
            }
            output = mutable
        }

        // 2. Noms connus (dictionnaire / fiches personnel)
        for name in knownNames.sorted(by: { $0.count > $1.count }) where name.count >= 3 {
            let escaped = NSRegularExpression.escapedPattern(for: name)
            guard let regex = try? NSRegularExpression(pattern: "\\b\(escaped)\\b", options: [.caseInsensitive]) else { continue }
            let ns = output as NSString
            let t = token(for: name)
            output = regex.stringByReplacingMatches(in: output, range: NSRange(location: 0, length: ns.length), withTemplate: NSRegularExpression.escapedTemplate(for: t))
        }

        // 3. Matricules
        if let regex = try? NSRegularExpression(pattern: "\\b\\d{4,}\\b") {
            var matriculeCounter = 0
            let ns = output as NSString
            var mutable = output
            for m in regex.matches(in: output, range: NSRange(location: 0, length: ns.length)).reversed() {
                let value = ns.substring(with: m.range)
                // Les années ne sont pas des matricules.
                if let n = Int(value), (1990...2100).contains(n) { continue }
                matriculeCounter += 1
                let t = "[MATRICULE_\(matriculeCounter)]"
                mapping.tokenToValue[t] = value
                mutable = (mutable as NSString).replacingCharacters(in: m.range, with: t)
            }
            output = mutable
        }
        return (output, mapping)
    }

    public func restore(_ text: String, mapping: Mapping) -> String {
        var output = text
        for (token, value) in mapping.tokenToValue {
            output = output.replacingOccurrences(of: token, with: value)
        }
        return output
    }
}
