import Foundation

/// Calcul déterministe des dates de déclenchement des rappels (§16).
public struct ReminderPlanner: Sendable {
    public var timeZone: TimeZone
    /// Heure par défaut quand une date est donnée sans heure (réglable).
    public var defaultHour: Int
    public var defaultMinute: Int

    public init(timeZone: TimeZone, defaultHour: Int = 8, defaultMinute: Int = 0) {
        self.timeZone = timeZone
        self.defaultHour = defaultHour
        self.defaultMinute = defaultMinute
    }

    /// Date de déclenchement pour un rappel proposé par l'analyse.
    /// - Parameters:
    ///   - fallbackReference: date de l'événement du dossier si le rappel n'en précise pas.
    ///   - eventTime: heure de l'événement (pour « une heure avant »).
    public func triggerDate(for reminder: AnalysisReminder, fallbackReference: DayDate?, eventTime: String? = nil) -> Date? {
        let clock = parseClockTime(reminder.time)
        switch reminder.type {
        case .absolute, .followUp:
            guard let d = reminder.date else { return nil }
            return d.date(hour: clock?.hour ?? defaultHour, minute: clock?.minute ?? defaultMinute, timeZone: timeZone)
        case .relative:
            guard let ref = reminder.referenceDate ?? fallbackReference else { return nil }
            return relativeTrigger(reference: ref, referenceTime: eventTime, offsetDays: reminder.offsetDays,
                                   offsetHours: reminder.offsetHours, time: reminder.time)
        }
    }

    /// Rappel relatif : J-n à l'heure par défaut (ou indiquée), ou H-n par rapport à l'heure de l'événement.
    public func relativeTrigger(reference: DayDate, referenceTime: String?, offsetDays: Int?, offsetHours: Int?, time: String?) -> Date {
        if let hours = offsetHours {
            let eventClock = parseClockTime(referenceTime) ?? (defaultHour, defaultMinute)
            let eventDate = reference.date(hour: eventClock.hour, minute: eventClock.minute, timeZone: timeZone)
            return eventDate.addingTimeInterval(TimeInterval(hours * 3600) + TimeInterval((offsetDays ?? 0) * 86_400))
        }
        let clock = parseClockTime(time)
        let day = reference.adding(days: offsetDays ?? 0)
        return day.date(hour: clock?.hour ?? defaultHour, minute: clock?.minute ?? defaultMinute, timeZone: timeZone)
    }

    /// Recalcul d'un rappel relatif après déplacement de l'événement (proposé à l'utilisateur, jamais appliqué seul).
    public func recompute(oldTrigger: Date, oldReference: DayDate, newReference: DayDate) -> Date {
        let shift = oldReference.days(until: newReference)
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = timeZone
        return cal.date(byAdding: .day, value: shift, to: oldTrigger) ?? oldTrigger
    }

    /// Préréglages J-30 … jour même, une heure avant.
    public static let presets: [(label: String, offsetDays: Int?, offsetHours: Int?)] = [
        ("J-30", -30, nil), ("J-15", -15, nil), ("J-7", -7, nil), ("J-3", -3, nil),
        ("J-2", -2, nil), ("J-1", -1, nil), ("Jour même", 0, nil), ("Une heure avant", nil, -1)
    ]
}

/// Le retard est calculé, il ne remplace jamais le statut métier (§12).
public enum OverdueCalculator {
    public static func isOverdue(dueDate: Date?, isOpen: Bool, now: Date = Date()) -> Bool {
        guard isOpen, let due = dueDate else { return false }
        return due < now
    }

    public enum Horizon: String, CaseIterable, Sendable {
        case next24h = "24 heures"
        case next3d = "3 jours"
        case next7d = "7 jours"
        case next30d = "30 jours"

        public var interval: TimeInterval {
            switch self {
            case .next24h: return 86_400
            case .next3d: return 3 * 86_400
            case .next7d: return 7 * 86_400
            case .next30d: return 30 * 86_400
            }
        }
    }

    /// Plus petit horizon contenant la date (pour regrouper les échéances du tableau de bord).
    public static func horizon(for date: Date, now: Date = Date()) -> Horizon? {
        let delta = date.timeIntervalSince(now)
        guard delta >= 0 else { return nil }
        return Horizon.allCases.first { delta <= $0.interval }
    }
}
