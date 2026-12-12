import Foundation

/// Une date civile (jour) sans heure ni fuseau, sérialisée en `yyyy-MM-dd`.
/// Utilisée partout où le modèle IA ou l'analyse locale manipule des jours,
/// pour éviter les décalages de fuseau horaire.
public struct DayDate: Hashable, Comparable, Codable, Sendable, CustomStringConvertible {
    public let year: Int
    public let month: Int
    public let day: Int

    public init?(year: Int, month: Int, day: Int) {
        guard (1...12).contains(month), (1...31).contains(day), (1900...2200).contains(year) else { return nil }
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        guard let date = cal.date(from: DateComponents(year: year, month: month, day: day)) else { return nil }
        // Rejette les dates inexistantes (ex. 31/02) que Calendar « normalise ».
        let back = cal.dateComponents([.year, .month, .day], from: date)
        guard back.year == year, back.month == month, back.day == day else { return nil }
        self.year = year
        self.month = month
        self.day = day
    }

    /// Analyse stricte d'une chaîne `yyyy-MM-dd`.
    public init?(iso: String) {
        let parts = iso.split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 3, parts[0].count == 4, parts[1].count == 2, parts[2].count == 2,
              let y = Int(parts[0]), let m = Int(parts[1]), let d = Int(parts[2]) else { return nil }
        self.init(year: y, month: m, day: d)
    }

    public init(date: Date, timeZone: TimeZone) {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = timeZone
        let c = cal.dateComponents([.year, .month, .day], from: date)
        self.year = c.year!
        self.month = c.month!
        self.day = c.day!
    }

    public var iso: String { String(format: "%04d-%02d-%02d", year, month, day) }
    public var description: String { iso }

    /// Format court lisible en français : « 22/12/2026 ».
    public var frenchShort: String { String(format: "%02d/%02d/%04d", day, month, year) }

    public func date(hour: Int = 12, minute: Int = 0, timeZone: TimeZone) -> Date {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = timeZone
        return cal.date(from: DateComponents(year: year, month: month, day: day, hour: hour, minute: minute))!
    }

    public func adding(days: Int) -> DayDate {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let base = cal.date(from: DateComponents(year: year, month: month, day: day, hour: 12))!
        let shifted = cal.date(byAdding: .day, value: days, to: base)!
        return DayDate(date: shifted, timeZone: cal.timeZone)
    }

    public func adding(months: Int) -> DayDate {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let base = cal.date(from: DateComponents(year: year, month: month, day: day, hour: 12))!
        let shifted = cal.date(byAdding: .month, value: months, to: base)!
        return DayDate(date: shifted, timeZone: cal.timeZone)
    }

    /// 1 = dimanche … 7 = samedi (convention `Calendar`).
    public var weekday: Int {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        return cal.component(.weekday, from: date(timeZone: cal.timeZone))
    }

    public func days(until other: DayDate) -> Int {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "UTC")!
        let a = date(timeZone: cal.timeZone), b = other.date(timeZone: cal.timeZone)
        return cal.dateComponents([.day], from: a, to: b).day ?? 0
    }

    public static func < (lhs: DayDate, rhs: DayDate) -> Bool {
        (lhs.year, lhs.month, lhs.day) < (rhs.year, rhs.month, rhs.day)
    }

    // Codable : une simple chaîne ISO.
    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        let s = try container.decode(String.self)
        guard let d = DayDate(iso: s) else {
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Date invalide : \(s) (attendu yyyy-MM-dd)")
        }
        self = d
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        try container.encode(iso)
    }
}

public enum FrenchCalendarNames {
    public static let weekdays = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"] // index = weekday-1
    public static let months = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout",
                                "septembre", "octobre", "novembre", "decembre"]
    public static let monthsDisplay = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
                                       "septembre", "octobre", "novembre", "décembre"]

    public static func longLabel(_ d: DayDate) -> String {
        "\(weekdays[d.weekday - 1]) \(d.day) \(monthsDisplay[d.month - 1]) \(d.year)"
    }
}
