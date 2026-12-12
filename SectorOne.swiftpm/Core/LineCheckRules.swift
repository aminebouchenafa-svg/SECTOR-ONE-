import Foundation

/// Statuts de suivi des Line Checks, repris des tableaux du chef de secteur.
public enum LineCheckStatus: String, Codable, CaseIterable, Sendable {
    case done = "OK"              // Effectué – OK
    case scheduled = "PROG"       // Programmé (date prévue, sans OK)
    case toReschedule = "PP"      // À reprogrammer
    case notReceived = "LC_PAS"   // LC non reçu (« LC pas »)
    case toVerify = "VERIF"       // À vérifier (lecture incertaine, mention coupée…)
    case toSchedule = "A_PROG"    // À programmer (aucune date)

    public var label: String {
        switch self {
        case .done: return "Effectué – OK"
        case .scheduled: return "Programmé"
        case .toReschedule: return "À reprogrammer – PP"
        case .notReceived: return "LC non reçu"
        case .toVerify: return "À vérifier"
        case .toSchedule: return "À programmer"
        }
    }
}

/// Règle de validité d'un Line Check. Les valeurs par défaut reprennent l'OMD
/// (Éd. 04 Rév. 00, §3.4.5) MAIS la règle n'est appliquée qu'après validation
/// explicite par l'utilisateur (`validatedByUser`) : l'application ne décide pas
/// d'une exigence réglementaire.
public struct LineCheckRule: Codable, Equatable, Sendable {
    public var validityMonths: Int
    public var renewalWindowMonths: Int
    public var source: String
    public var validatedByUser: Bool

    public init(validityMonths: Int = 12, renewalWindowMonths: Int = 3,
                source: String = "OMD Partie D, Éd. 04 Rév. 00, §3.4.5", validatedByUser: Bool = false) {
        self.validityMonths = validityMonths
        self.renewalWindowMonths = renewalWindowMonths
        self.source = source
        self.validatedByUser = validatedByUser
    }

    /// Dernier jour du mois de `day`.
    static func endOfMonth(_ day: DayDate) -> DayDate {
        DayDate(year: day.year, month: day.month, day: 1)!.adding(months: 1).adding(days: -1)
    }

    /// Fin de validité : N mois calendaires à compter de la fin du mois du contrôle.
    public func expiry(afterCheckOn check: DayDate) -> DayDate {
        Self.endOfMonth(Self.endOfMonth(check).adding(days: 1).adding(months: validityMonths - 1))
    }

    /// Début de la fenêtre de renouvellement (les N derniers mois calendaires de validité).
    public func renewalWindowStart(expiry: DayDate) -> DayDate {
        DayDate(year: expiry.year, month: expiry.month, day: 1)!.adding(months: -(renewalWindowMonths - 1))
    }

    /// Nouvelle échéance après un contrôle : si le contrôle a lieu dans la fenêtre de
    /// renouvellement de la validité précédente, la nouvelle validité court depuis l'ancienne échéance.
    public func expiry(afterCheckOn check: DayDate, previousExpiry: DayDate?) -> DayDate {
        if let prev = previousExpiry, check <= prev, check >= renewalWindowStart(expiry: prev) {
            return Self.endOfMonth(prev.adding(days: 1).adding(months: validityMonths - 1))
        }
        return expiry(afterCheckOn: check)
    }
}

/// Une ligne du tableau de suivi des Line Checks (import CSV).
public struct LineCheckRow: Codable, Equatable, Sendable, Identifiable {
    public var id: String { "\(population.rawValue)-\(number)-\(name)" }
    public enum Population: String, Codable, Sendable { case captain = "CDB", firstOfficer = "FO" }

    public var number: Int
    public var employeeNumber: String?
    public var name: String
    public var base: String?
    public var population: Population
    public var lastCheck: DayDate?
    public var lastCheckUncertain: Bool
    public var plannedDate: DayDate?
    public var plannedUncertain: Bool
    public var status: LineCheckStatus
    public var observation: String
    /// Problèmes détectés à l'import (lecture incertaine, incohérence) : à vérifier sur l'original.
    public var importWarnings: [String]
}

/// Lecture des dates du tableau : « 03.12.26 », « 11.12 ? », « 06–07.12.26 », « — ».
public enum LineCheckDateParser {
    public static func parse(_ raw: String, reference: DayDate) -> (date: DayDate?, uncertain: Bool, note: String?) {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let uncertain = s.contains("?")
        s = s.replacingOccurrences(of: "?", with: "").trimmingCharacters(in: .whitespaces)
        if s.isEmpty || s == "—" || s == "-" || s == "·" { return (nil, false, nil) }
        var note: String?
        // Plage « 06–07.12.26 » : on retient le dernier jour, signalé.
        if let dash = s.firstIndex(where: { $0 == "–" || $0 == "-" }), s[s.startIndex..<dash].count <= 2 {
            note = "Plage de dates « \(s) » : dernier jour retenu."
            s = String(s[s.index(after: dash)...])
        }
        let parts = s.split(separator: ".").map(String.init)
        guard parts.count >= 2, let d = Int(parts[0]), let m = Int(parts[1]) else { return (nil, uncertain, "Date illisible « \(raw) ».") }
        var y = reference.year
        if parts.count >= 3, let yy = Int(parts[2]) { y = yy < 100 ? 2000 + yy : yy }
        else { note = (note ?? "") + "Année absente : \(y) supposée." }
        return (DayDate(year: y, month: m, day: d), uncertain || parts.count < 3, note)
    }
}

/// Import CSV (séparateur « ; » ou « , ») d'un tableau de suivi exporté depuis Numbers/Excel.
/// Colonnes attendues (en-tête libre, ordre fixe) :
/// N° ; Matricule ; Nom et prénom ; Base ; Dernier LC ; Date LC / prévue ; Statut ; Observation [; Population]
/// Rien n'est créé sans validation : l'import produit des lignes à relire.
public enum LineCheckCSVImporter {
    public static func parse(_ text: String, defaultPopulation: LineCheckRow.Population = .captain, reference: DayDate) -> [LineCheckRow] {
        let lines = text.replacingOccurrences(of: "\r\n", with: "\n").split(separator: "\n", omittingEmptySubsequences: true).map(String.init)
        guard !lines.isEmpty else { return [] }
        let sep: Character = lines[0].filter { $0 == ";" }.count >= lines[0].filter { $0 == "," }.count ? ";" : ","
        var rows: [LineCheckRow] = []
        for (index, line) in lines.enumerated() {
            let cols = splitCSV(line, separator: sep)
            if index == 0 && TextNormalizer.fold(line).contains("nom") { continue } // en-tête
            guard cols.count >= 3 else { continue }
            func col(_ i: Int) -> String { i < cols.count ? cols[i].trimmingCharacters(in: .whitespaces) : "" }
            let name = col(2)
            guard !name.isEmpty else { continue }
            var warnings: [String] = []
            let last = LineCheckDateParser.parse(col(4), reference: reference)
            let planned = LineCheckDateParser.parse(col(5), reference: reference)
            if let n = last.note { warnings.append("Dernier LC : \(n)") }
            if let n = planned.note { warnings.append("Date prévue : \(n)") }
            if last.uncertain { warnings.append("Dernier LC : lecture incertaine.") }
            if planned.uncertain { warnings.append("Date prévue : lecture incertaine.") }
            let status = parseStatus(col(6), observation: col(7), planned: planned.date)
            if status == .done, let p = planned.date, p > reference {
                warnings.append("« OK » indiqué pour une date future : à vérifier.")
            }
            let popRaw = TextNormalizer.fold(col(8))
            let population: LineCheckRow.Population = popRaw.hasPrefix("fo") || popRaw.contains("copilote") || popRaw.hasPrefix("opl") ? .firstOfficer
                : popRaw.hasPrefix("cdb") || popRaw.contains("commandant") ? .captain : defaultPopulation
            rows.append(LineCheckRow(number: Int(col(0)) ?? (rows.count + 1),
                                     employeeNumber: col(1).isEmpty || col(1) == "·" ? nil : col(1),
                                     name: name, base: col(3).isEmpty || col(3) == "·" ? nil : col(3),
                                     population: population, lastCheck: last.date, lastCheckUncertain: last.uncertain,
                                     plannedDate: planned.date, plannedUncertain: planned.uncertain,
                                     status: status, observation: col(7), importWarnings: warnings))
        }
        return rows
    }

    /// Codes du chef de secteur : OK, cellule vide avec date (programmé), PP, « LC pas ».
    public static func parseStatus(_ raw: String, observation: String, planned: DayDate?) -> LineCheckStatus {
        let f = TextNormalizer.fold(raw + " " + observation)
        if f.contains("lc pas") || f.contains("non recu") || f.contains("pas recu") { return .notReceived }
        if f.contains("verifier") { return .toVerify }
        if f.contains("reprogrammer") || f.range(of: "(?<![a-z])pp(?![a-z])", options: .regularExpression) != nil { return .toReschedule }
        if f.contains("a programmer") { return .toSchedule }
        if f.range(of: "(?<![a-z])ok(?![a-z])", options: .regularExpression) != nil || f.contains("effectue") { return .done }
        if f.contains("programme") { return .scheduled }
        // Cellule vide : programmé si une date est prévue, sinon à programmer.
        return planned != nil ? .scheduled : .toSchedule
    }

    static func splitCSV(_ line: String, separator: Character) -> [String] {
        var out: [String] = []
        var current = ""
        var quoted = false
        for ch in line {
            if ch == "\"" { quoted.toggle(); continue }
            if ch == separator && !quoted { out.append(current); current = ""; continue }
            current.append(ch)
        }
        out.append(current)
        return out
    }
}

/// Synthèse du tableau (bandeau du suivi).
public struct LineCheckSummary: Equatable, Sendable {
    public var counts: [LineCheckStatus: Int]
    public var total: Int
    public init(rows: [LineCheckRow]) {
        var c: [LineCheckStatus: Int] = [:]
        for r in rows { c[r.status, default: 0] += 1 }
        counts = c
        total = rows.count
    }
    public func count(_ s: LineCheckStatus) -> Int { counts[s] ?? 0 }
}
