import Foundation

/// Type de séance simulateur, d'après les codes du planning (ex. « PEQ 35 FBS 2 »).
public enum SimSessionKind: String, Codable, CaseIterable, Sendable {
    case fbs = "FBS"          // Fixed Base Simulator (transition)
    case ffs = "FFS"          // Full Flight Simulator (transition)
    case skillTest = "SKT"    // Skill Test
    case zftt = "ZFTT"
    case lvoRnav = "LVO_RNAV" // CLVO / LVO + RNAV
    case cbta = "CBTA"        // séance d'entraînement périodique (CBTA)
    case uprt = "UPRT"
    case recurrent = "RECURRENT" // équipage CDB + FO (OPC / recyclage)
    case other = "OTHER"

    public var label: String {
        switch self {
        case .fbs: return "FBS"
        case .ffs: return "FFS"
        case .skillTest: return "Skill Test"
        case .zftt: return "ZFTT"
        case .lvoRnav: return "LVO / RNAV"
        case .cbta: return "CBTA"
        case .uprt: return "UPRT"
        case .recurrent: return "Équipage (périodique)"
        case .other: return "Autre"
        }
    }
}

/// Lecture d'une cellule « séance » du planning.
public struct SimSessionCode: Equatable, Sendable {
    public var kind: SimSessionKind
    /// Numéro d'équipage de QT (« PEQ 35 »).
    public var crewNumber: Int?
    /// Numéro de leçon (FBS 2, FFS 8).
    public var lesson: Int?
    /// Noms lus dans la cellule (« CDB:X+FO:Y ») — non interprétés au-delà.
    public var participants: [String]
    public var raw: String

    public static func parse(_ raw: String) -> SimSessionCode? {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, trimmed.lowercased() != "none" else { return nil }
        let f = TextNormalizer.fold(trimmed)
        var crew: Int?
        if let r = f.range(of: "peq\\s*(\\d+)", options: .regularExpression) {
            crew = Int(f[r].filter(\.isNumber))
        }
        func number(after key: String) -> Int? {
            guard let r = f.range(of: key + "\\s*(\\d+)", options: .regularExpression) else { return nil }
            return Int(f[r].filter(\.isNumber))
        }
        var kind: SimSessionKind = .other
        var lesson: Int?
        if f.contains("skt") || f.contains("skill test") { kind = .skillTest }
        else if f.contains("zftt") { kind = .zftt }
        else if f.contains("lvo") || f.contains("rnav") { kind = .lvoRnav }
        else if f.contains("ffs") { kind = .ffs; lesson = number(after: "ffs") }
        else if f.contains("fbs") { kind = .fbs; lesson = number(after: "fbs") }
        else if f.contains("uprt") { kind = .uprt }
        else if f.contains("cbta") { kind = .cbta }
        else if f.contains("cdb") || f.contains("fo:") || f.contains("+") { kind = .recurrent }

        var participants: [String] = []
        if kind == .recurrent || kind == .cbta {
            let cleaned = trimmed.replacingOccurrences(of: "CBTA", with: "", options: .caseInsensitive)
            for part in cleaned.split(whereSeparator: { $0 == "+" }) {
                var p = String(part)
                if let colon = p.firstIndex(of: ":") { p = String(p[p.index(after: colon)...]) }
                p = p.trimmingCharacters(in: .whitespaces)
                if !p.isEmpty { participants.append(p) }
            }
        }
        return SimSessionCode(kind: kind, crewNumber: crew, lesson: lesson, participants: participants, raw: trimmed)
    }
}

/// Créneaux du planning (horaires repris de la grille).
public struct SimSlot: Codable, Equatable, Sendable, Identifiable {
    public var id: Int
    public var start: String
    public var end: String
    public init(id: Int, start: String, end: String) { self.id = id; self.start = start; self.end = end }

    public static let defaults: [SimSlot] = [
        SimSlot(id: 1, start: "05:20", end: "09:20"),
        SimSlot(id: 2, start: "09:30", end: "13:30"),
        SimSlot(id: 3, start: "13:40", end: "17:40"),
        SimSlot(id: 4, start: "20:00", end: "00:00"),
        SimSlot(id: 5, start: "00:10", end: "04:10")
    ]
}

/// Étapes du cursus de qualification de type B737-NG (OMD Partie D, chapitre 17), dans l'ordre.
/// C'est un SUIVI : l'application ne déclare jamais une étape « réussie » ni un pilote qualifié.
public enum QTSyllabus {
    public struct Step: Equatable, Sendable, Identifiable {
        public var id: String
        public var title: String
        public var kind: SimSessionKind
        public var lesson: Int?
    }

    public static let source = "OMD Partie D, Éd. 04 Rév. 00, chapitre 17"

    public static let steps: [Step] =
        (1...5).map { (n: Int) in Step(id: "FBS\(n)", title: "FBS \(n)", kind: .fbs, lesson: n) }
        + (1...10).map { (n: Int) in Step(id: "FFS\(n)", title: "FFS \(n)", kind: .ffs, lesson: n) }
        + [Step(id: "SKT", title: "Skill Test simulateur", kind: .skillTest, lesson: nil),
           Step(id: "ZFTT", title: "ZFTT", kind: .zftt, lesson: nil),
           Step(id: "LVO", title: "LVO / RNAV", kind: .lvoRnav, lesson: nil)]

    /// Étape correspondant à une séance lue dans le planning.
    public static func step(for code: SimSessionCode) -> Step? {
        steps.first { $0.kind == code.kind && ($0.lesson == nil || $0.lesson == code.lesson) }
    }

    /// Progression d'un équipage : étapes programmées (passées ou futures) dans le planning.
    public static func progress(sessions: [(day: DayDate, code: SimSessionCode)], crew: Int, today: DayDate)
        -> (planned: [String: DayDate], completedCount: Int, next: Step?) {
        var planned: [String: DayDate] = [:]
        for s in sessions where s.code.crewNumber == crew {
            if let step = step(for: s.code) { planned[step.id] = max(planned[step.id] ?? s.day, s.day) }
        }
        let past = steps.filter { planned[$0.id].map { $0 < today } ?? false }.count
        let next = steps.first { planned[$0.id].map { $0 >= today } ?? true }
        return (planned, past, next)
    }
}

/// Import CSV d'un mois de planning exporté de Numbers : pour chaque jour, une ligne
/// « instructeurs » (JOUR ; date ; S1 ; S2 …) suivie d'une ligne « séances » (; ; S1 ; S2 …).
public enum SimPlanningImporter {
    public struct Entry: Equatable, Sendable {
        public var day: DayDate
        public var slot: Int
        public var instructor: String?
        public var code: SimSessionCode
    }

    public static func parse(_ text: String, reference: DayDate) -> [Entry] {
        let lines = text.replacingOccurrences(of: "\r\n", with: "\n").split(separator: "\n", omittingEmptySubsequences: false).map(String.init)
        let sep: Character = (lines.first ?? "").contains(";") ? ";" : ","
        var out: [Entry] = []
        var i = 0
        while i < lines.count {
            let cols = LineCheckCSVImporter.splitCSV(lines[i], separator: sep)
            if cols.count >= 3, let day = parseDay(cols[1], reference: reference) {
                let sessions = i + 1 < lines.count ? LineCheckCSVImporter.splitCSV(lines[i + 1], separator: sep) : []
                for slot in 2..<max(cols.count, sessions.count) {
                    let instructor = slot < cols.count ? cols[slot].trimmingCharacters(in: .whitespaces) : ""
                    let sessionRaw = slot < sessions.count ? sessions[slot] : ""
                    guard let code = SimSessionCode.parse(sessionRaw) else { continue }
                    out.append(Entry(day: day, slot: slot - 1, instructor: instructor.isEmpty ? nil : instructor, code: code))
                }
                i += 2
            } else {
                i += 1
            }
        }
        return out
    }

    /// « 2026-11-01 », « 01/11/2026 », « 01.11.26 ».
    static func parseDay(_ raw: String, reference: DayDate) -> DayDate? {
        let s = raw.trimmingCharacters(in: .whitespaces)
        if let iso = DayDate(iso: String(s.prefix(10))) { return iso }
        let parts = s.split(whereSeparator: { $0 == "/" || $0 == "." }).map(String.init)
        guard parts.count >= 2, let d = Int(parts[0]), let m = Int(parts[1]) else { return nil }
        var y = reference.year
        if parts.count >= 3, let yy = Int(parts[2]) { y = yy < 100 ? 2000 + yy : yy }
        return DayDate(year: y, month: m, day: d)
    }
}
