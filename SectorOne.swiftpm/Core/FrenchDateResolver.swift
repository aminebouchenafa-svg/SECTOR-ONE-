import Foundation

/// Contexte d'interprétation des dates : date de CRÉATION du mémo (et non la
/// date du traitement), fuseau horaire de l'utilisateur.
public struct DateContext: Sendable {
    public var referenceDate: Date
    public var timeZone: TimeZone

    public init(referenceDate: Date, timeZone: TimeZone = TimeZone(identifier: "Africa/Algiers")!) {
        self.referenceDate = referenceDate
        self.timeZone = timeZone
    }

    public var today: DayDate { DayDate(date: referenceDate, timeZone: timeZone) }

    public var currentHour: Int {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = timeZone
        return cal.component(.hour, from: referenceDate)
    }
}

/// Rôle d'une date dans la phrase.
public enum DateQualifier: String, Codable, Sendable {
    case event      // « le cours du 28 décembre »
    case deadline   // « avant vendredi », « d'ici lundi », « au plus tard le 20 »
    case past       // « hier », « lundi dernier » : date de réception de l'information
}

public struct ResolvedDate: Sendable, Equatable {
    public var day: DayDate
    public var hour: Int?
    public var minute: Int?
    public var matchedText: String
    /// Position (UTF-16) dans le texte normalisé.
    public var location: Int
    public var length: Int
    public var qualifier: DateQualifier
    public var isAmbiguous: Bool
    public var note: String?

    public var hasTime: Bool { hour != nil }
}

/// Interprétation déterministe des expressions de date en français.
/// Le modèle IA ne fait jamais foi seul : toute date est recalculée ou
/// vérifiée ici (cahier des charges §9 et §28).
public struct FrenchDateResolver: Sendable {
    public let context: DateContext

    public init(context: DateContext) {
        self.context = context
    }

    // MARK: - Vocabulaire

    static let numberWords: [String: Int] = [
        "un": 1, "une": 1, "deux": 2, "trois": 3, "quatre": 4, "cinq": 5, "six": 6, "sept": 7, "huit": 8,
        "neuf": 9, "dix": 10, "onze": 11, "douze": 12, "treize": 13, "quatorze": 14, "quinze": 15,
        "seize": 16, "vingt": 20, "trente": 30, "quarante-cinq": 45
    ]

    static let numberPattern = "(\\d{1,3}|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente)"
    static let monthPattern = "(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)"
    static let weekdayPattern = "(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)"

    public static func parseNumber(_ s: String) -> Int? {
        if let n = Int(s) { return n }
        if s == "1er" || s == "premier" { return 1 }
        return numberWords[s]
    }

    // MARK: - API

    /// Toutes les dates trouvées dans le texte, dans l'ordre d'apparition,
    /// avec les heures rattachées à la date la plus proche de la même phrase.
    public func findAll(in text: String) -> [ResolvedDate] {
        let folded = TextNormalizer.fold(text)
        let ns = folded as NSString
        var consumed: [NSRange] = []
        var results: [ResolvedDate] = []

        func isFree(_ r: NSRange) -> Bool {
            !consumed.contains { NSIntersectionRange($0, r).length > 0 }
        }

        func each(_ pattern: String, _ handler: (NSTextCheckingResult) -> ResolvedDate?) {
            guard let regex = try? NSRegularExpression(pattern: pattern) else { return }
            for m in regex.matches(in: folded, range: NSRange(location: 0, length: ns.length)) where isFree(m.range) {
                if var r = handler(m) {
                    r.location = m.range.location
                    r.length = m.range.length
                    r.matchedText = ns.substring(with: m.range)
                    if r.qualifier != .past { r.qualifier = qualifier(before: m.range.location, in: ns, default: r.qualifier) }
                    results.append(r)
                    consumed.append(m.range)
                }
            }
        }

        func group(_ m: NSTextCheckingResult, _ i: Int) -> String? {
            let r = m.range(at: i)
            return r.location == NSNotFound ? nil : ns.substring(with: r)
        }

        let today = context.today

        // 1. Jour + mois (« le 22 décembre », « lundi 22 décembre 2026 »)
        each("\\b(?:" + Self.weekdayPattern + "\\s+)?(1er|premier|\\d{1,2})\\s+" + Self.monthPattern + "(?:\\s+(\\d{4}))?\\b") { m in
            guard let dayNum = Self.parseNumber(group(m, 2) ?? ""),
                  let month = FrenchCalendarNames.months.firstIndex(of: group(m, 3) ?? "").map({ $0 + 1 }) else { return nil }
            var ambiguous = false
            var note: String?
            var resolved: DayDate?
            if let yearText = group(m, 4), let year = Int(yearText) {
                resolved = DayDate(year: year, month: month, day: dayNum)
            } else if let candidate = DayDate(year: today.year, month: month, day: dayNum) {
                // Une date passée de plus de 60 jours désigne l'année suivante.
                resolved = candidate.days(until: today) > 60 ? DayDate(year: today.year + 1, month: month, day: dayNum) : candidate
            }
            guard let day = resolved else { return nil }
            if let wd = group(m, 1), let idx = FrenchCalendarNames.weekdays.firstIndex(of: wd), idx + 1 != day.weekday {
                ambiguous = true
                note = "Le \(day.frenchShort) est un \(FrenchCalendarNames.weekdays[day.weekday - 1]), pas un \(wd) : date à confirmer."
            }
            return ResolvedDate(day: day, matchedText: "", location: 0, length: 0,
                                qualifier: day < today ? .past : .event, isAmbiguous: ambiguous, note: note)
        }

        // 2. Format numérique 22/12 ou 22/12/2026
        each("\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b") { m in
            guard let d = Int(group(m, 1) ?? ""), let mo = Int(group(m, 2) ?? "") else { return nil }
            var year = today.year
            if let y = group(m, 3), let yi = Int(y) { year = yi < 100 ? 2000 + yi : yi }
            guard var day = DayDate(year: year, month: mo, day: d) else { return nil }
            if group(m, 3) == nil, day.days(until: today) > 60, let next = DayDate(year: year + 1, month: mo, day: d) { day = next }
            return ResolvedDate(day: day, matchedText: "", location: 0, length: 0, qualifier: day < today ? .past : .event, isAmbiguous: false, note: nil)
        }

        // 3. « dans trois jours », « dans 2 semaines », « dans un mois », « dans une heure »
        each("\\bdans\\s+(?:les\\s+)?" + Self.numberPattern + "\\s+(jours?|semaines?|mois|heures?)\\b") { m in
            guard let n = Self.parseNumber(group(m, 1) ?? "") else { return nil }
            let unit = group(m, 2) ?? ""
            if unit.hasPrefix("heure") {
                let target = context.referenceDate.addingTimeInterval(TimeInterval(n * 3600))
                var cal = Calendar(identifier: .gregorian); cal.timeZone = context.timeZone
                let c = cal.dateComponents([.hour, .minute], from: target)
                return ResolvedDate(day: DayDate(date: target, timeZone: context.timeZone), hour: c.hour, minute: c.minute,
                                    matchedText: "", location: 0, length: 0, qualifier: .event, isAmbiguous: false, note: nil)
            }
            let day: DayDate
            if unit.hasPrefix("semaine") { day = today.adding(days: 7 * n) }
            else if unit == "mois" { day = today.adding(months: n) }
            else { day = today.adding(days: n) }
            return ResolvedDate(day: day, matchedText: "", location: 0, length: 0, qualifier: .event, isAmbiguous: false, note: nil)
        }

        // 4. Mots relatifs simples
        let simple: [(String, Int, DateQualifier)] = [
            ("\\bapres[- ]demain\\b", 2, .event),
            ("\\bavant[- ]hier\\b", -2, .past),
            ("\\bdemain\\b", 1, .event),
            ("\\bhier\\b", -1, .past),
            ("\\b(?:aujourd'hui|aujourd hui|ce matin|ce soir|cet apres-midi|cet apres midi|en fin de journee)\\b", 0, .event)
        ]
        for (pattern, offset, qual) in simple {
            each(pattern) { _ in
                ResolvedDate(day: today.adding(days: offset), matchedText: "", location: 0, length: 0, qualifier: qual, isAmbiguous: false, note: nil)
            }
        }

        // 5. « la semaine prochaine », « fin du mois »
        each("\\bla semaine prochaine\\b") { _ in
            let daysToMonday = (9 - today.weekday) % 7 == 0 ? 7 : (9 - today.weekday) % 7
            let monday = today.adding(days: daysToMonday)
            return ResolvedDate(day: monday, matchedText: "", location: 0, length: 0, qualifier: .event, isAmbiguous: true,
                                note: "« La semaine prochaine » : jour exact non précisé (lundi \(monday.frenchShort) proposé).")
        }
        each("\\b(?:a la |en |d'ici la )?fin du mois\\b") { _ in
            let nextMonthFirst = DayDate(year: today.year, month: today.month, day: 1)!.adding(months: 1)
            let last = nextMonthFirst.adding(days: -1)
            return ResolvedDate(day: last, matchedText: "", location: 0, length: 0, qualifier: .deadline, isAmbiguous: true,
                                note: "« Fin du mois » interprété comme le \(last.frenchShort) : à confirmer.")
        }

        // 6. Jours de la semaine (« vendredi », « lundi prochain », « mardi dernier »)
        each("\\b(?:ce\\s+)?" + Self.weekdayPattern + "(?:\\s+(prochain|prochaine|suivant|d'apres|dernier|passe))?\\b") { m in
            guard let name = group(m, 1), let idx = FrenchCalendarNames.weekdays.firstIndex(of: name) else { return nil }
            let target = idx + 1
            let modifier = group(m, 2)
            if modifier == "dernier" || modifier == "passe" {
                var back = (today.weekday - target + 7) % 7
                if back == 0 { back = 7 }
                return ResolvedDate(day: today.adding(days: -back), matchedText: "", location: 0, length: 0, qualifier: .past, isAmbiguous: false, note: nil)
            }
            var ahead = (target - today.weekday + 7) % 7
            var ambiguous = false
            var note: String?
            if ahead == 0 {
                ahead = 7
                ambiguous = true
                note = "« \(name) » prononcé un \(name) : aujourd'hui ou dans une semaine ? Le \(today.adding(days: 7).frenchShort) est proposé."
            }
            if modifier == "d'apres" || modifier == "suivant" { ahead += 7 }
            let day = today.adding(days: ahead)
            if modifier == "prochain" || modifier == "prochaine" {
                ambiguous = true
                note = "« \(name) prochain » peut désigner le \(day.frenchShort) ou le \(day.adding(days: 7).frenchShort) : date à confirmer."
            } else if note == nil {
                note = "« \(name.capitalized) » interprété comme le \(day.frenchShort)."
            }
            return ResolvedDate(day: day, matchedText: "", location: 0, length: 0, qualifier: .event, isAmbiguous: ambiguous, note: note)
        }

        // 7. Jour seul (« déplacée au 24 », « le 3 ») : mois implicite.
        each("\\b(?:le|du|au|pour le)\\s+(1er|\\d{1,2})\\b(?!\\s*(?:h\\b|heures?|jours?|semaines?|mois|ans?|vols?|minutes?|%|/|:|e\\b|eme))") { m in
            guard let d = Self.parseNumber(group(m, 1) ?? ""), (1...31).contains(d) else { return nil }
            var ambiguous = false
            var note: String?
            var candidate = DayDate(year: today.year, month: today.month, day: d)
            if candidate == nil || candidate! < today {
                let nextMonth = DayDate(year: today.year, month: today.month, day: 1)!.adding(months: 1)
                candidate = DayDate(year: nextMonth.year, month: nextMonth.month, day: d)
                ambiguous = true
                note = "Mois non précisé : le \(candidate.map { $0.frenchShort } ?? "?") est proposé."
            }
            guard let day = candidate else { return nil }
            return ResolvedDate(day: day, matchedText: "", location: 0, length: 0, qualifier: .event, isAmbiguous: ambiguous, note: note)
        }

        results.sort { $0.location < $1.location }
        attachTimes(in: ns, consumed: consumed, to: &results)
        return results
    }

    /// Première date trouvée (pratique pour un court extrait).
    public func resolveFirst(in text: String) -> ResolvedDate? { findAll(in: text).first }

    // MARK: - Heures

    struct TimeMatch { let hour: Int; let minute: Int; let location: Int; let length: Int }

    func findTimes(in ns: NSString, excluding consumed: [NSRange]) -> [TimeMatch] {
        var out: [TimeMatch] = []
        var used = consumed
        func scan(_ pattern: String, _ make: (NSTextCheckingResult) -> (Int, Int)?) {
            guard let regex = try? NSRegularExpression(pattern: pattern) else { return }
            for m in regex.matches(in: ns as String, range: NSRange(location: 0, length: ns.length)) {
                guard !used.contains(where: { NSIntersectionRange($0, m.range).length > 0 }) else { continue }
                // « trois heures avant » est un décalage, pas une heure.
                let after = ns.substring(from: m.range.location + m.range.length).prefix(16)
                if after.trimmingCharacters(in: .whitespaces).hasPrefix("avant") || after.trimmingCharacters(in: .whitespaces).hasPrefix("apres") { continue }
                guard let (h, mi) = make(m), (0...23).contains(h), (0...59).contains(mi) else { continue }
                out.append(TimeMatch(hour: h, minute: mi, location: m.range.location, length: m.range.length))
                used.append(m.range)
            }
        }
        func g(_ m: NSTextCheckingResult, _ i: Int) -> String? {
            let r = m.range(at: i); return r.location == NSNotFound ? nil : ns.substring(with: r)
        }
        scan("\\b(\\d{1,2}):(\\d{2})\\b") { m in (Int(g(m, 1)!)!, Int(g(m, 2)!)!) }
        scan("\\b(\\d{1,2})\\s?(?:h|heures?)(?:\\s?(\\d{2}))?\\b") { m in (Int(g(m, 1)!)!, Int(g(m, 2) ?? "0") ?? 0) }
        scan("\\ba\\s+" + Self.numberPattern + "\\s+heures?(?:\\s+(et demie|et quart|trente|quinze))?\\b") { m in
            guard let h = Self.parseNumber(g(m, 1) ?? "") else { return nil }
            switch g(m, 2) {
            case "et demie", "trente": return (h, 30)
            case "et quart", "quinze": return (h, 15)
            default: return (h, 0)
            }
        }
        scan("\\bmidi\\b") { _ in (12, 0) }
        scan("\\bminuit\\b") { _ in (0, 0) }
        return out.sorted { $0.location < $1.location }
    }

    private func attachTimes(in ns: NSString, consumed: [NSRange], to results: inout [ResolvedDate]) {
        let times = findTimes(in: ns, excluding: consumed)
        for t in times {
            // Date la plus proche dans la même phrase, sans heure déjà fixée.
            let sentence = sentenceRange(containing: t.location, in: ns)
            let candidates = results.indices.filter {
                results[$0].hour == nil && NSLocationInRange(results[$0].location, sentence)
            }
            if let best = candidates.min(by: { abs(results[$0].location - t.location) < abs(results[$1].location - t.location) }) {
                results[best].hour = t.hour
                results[best].minute = t.minute
            } else {
                // Heure seule : aujourd'hui si l'heure n'est pas passée, sinon demain (à confirmer).
                let today = context.today
                let isLater = t.hour > context.currentHour
                let day = isLater ? today : today.adding(days: 1)
                results.append(ResolvedDate(day: day, hour: t.hour, minute: t.minute,
                                            matchedText: ns.substring(with: NSRange(location: t.location, length: t.length)),
                                            location: t.location, length: t.length,
                                            qualifier: qualifier(before: t.location, in: ns, default: .event),
                                            isAmbiguous: true,
                                            note: "Heure sans jour : le \(day.frenchShort) est proposé."))
            }
        }
        results.sort { $0.location < $1.location }
    }

    private func sentenceRange(containing location: Int, in ns: NSString) -> NSRange {
        let separators = CharacterSet(charactersIn: ".!?;\n")
        var start = location
        while start > 0, let scalar = UnicodeScalar(ns.character(at: start - 1)), !separators.contains(scalar) { start -= 1 }
        var end = location
        while end < ns.length, let scalar = UnicodeScalar(ns.character(at: end)), !separators.contains(scalar) { end += 1 }
        return NSRange(location: start, length: end - start)
    }

    private func qualifier(before location: Int, in ns: NSString, default value: DateQualifier) -> DateQualifier {
        let start = max(0, location - 24)
        let window = ns.substring(with: NSRange(location: start, length: location - start))
        let deadlineMarkers = ["avant ", "d'ici ", "d ici ", "au plus tard", "jusqu'a", "dernier delai", "echeance", "pour au plus tard"]
        if deadlineMarkers.contains(where: { window.contains($0) }) { return .deadline }
        return value
    }
}
