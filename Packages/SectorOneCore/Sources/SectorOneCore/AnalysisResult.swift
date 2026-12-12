import Foundation

// Structures du résultat d'analyse (cahier des charges §28).
// Le même format est produit par l'analyse locale par règles et par les
// moteurs IA ; il est TOUJOURS validé (`AnalysisValidator`) avant affichage,
// et rien n'est créé en base sans validation par l'utilisateur.

public struct AnalysisResult: Codable, Sendable, Equatable {
    public var memoTitle: String
    public var summary: String
    public var items: [AnalysisItem]
    /// Date à laquelle l'information a été reçue si différente de la date du mémo (« hier, on m'a demandé… »).
    public var informationDate: DayDate?

    public init(memoTitle: String, summary: String, items: [AnalysisItem], informationDate: DayDate? = nil) {
        self.memoTitle = memoTitle
        self.summary = summary
        self.items = items
        self.informationDate = informationDate
    }
}

public enum AnalysisItemKind: String, Codable, Sendable {
    case actionable = "ACTIONABLE"   // dossier avec actions
    case followUp = "FOLLOW_UP"      // demande en attente de réponse
    case information = "INFORMATION" // simple information, sans action
}

public struct AnalysisItem: Codable, Sendable, Equatable, Identifiable {
    public var id: UUID = UUID()
    public var kind: AnalysisItemKind
    public var title: String
    public var category: String           // code de catégorie (CategoryCode)
    public var subcategory: String?
    public var people: [String]
    public var eventDates: [DayDate]
    public var eventTime: String?          // "HH:mm" si dictée
    public var deadline: DayDate?
    public var priority: Priority
    public var status: CaseStatus
    public var tasks: [AnalysisTask]
    public var reminders: [AnalysisReminder]
    public var progress: AnalysisProgress?
    public var followUp: AnalysisFollowUp?
    public var possibleExistingCaseIDs: [String]
    public var requiresConfirmation: Bool
    public var ambiguities: [String]
    /// Extrait exact de la transcription dont provient l'élément (vérification anti-hallucination).
    public var sourceExcerpt: String

    enum CodingKeys: String, CodingKey {
        case kind, title, category, subcategory, people, eventDates, eventTime, deadline, priority, status,
             tasks, reminders, progress, followUp, possibleExistingCaseIDs, requiresConfirmation, ambiguities, sourceExcerpt
    }

    public init(kind: AnalysisItemKind = .actionable, title: String, category: String, subcategory: String? = nil,
                people: [String] = [], eventDates: [DayDate] = [], eventTime: String? = nil, deadline: DayDate? = nil,
                priority: Priority = .normal, status: CaseStatus = .todo, tasks: [AnalysisTask] = [],
                reminders: [AnalysisReminder] = [], progress: AnalysisProgress? = nil, followUp: AnalysisFollowUp? = nil,
                possibleExistingCaseIDs: [String] = [], requiresConfirmation: Bool = true, ambiguities: [String] = [],
                sourceExcerpt: String = "") {
        self.kind = kind
        self.title = title
        self.category = category
        self.subcategory = subcategory
        self.people = people
        self.eventDates = eventDates
        self.eventTime = eventTime
        self.deadline = deadline
        self.priority = priority
        self.status = status
        self.tasks = tasks
        self.reminders = reminders
        self.progress = progress
        self.followUp = followUp
        self.possibleExistingCaseIDs = possibleExistingCaseIDs
        self.requiresConfirmation = requiresConfirmation
        self.ambiguities = ambiguities
        self.sourceExcerpt = sourceExcerpt
    }

    public static func == (lhs: AnalysisItem, rhs: AnalysisItem) -> Bool {
        // L'identifiant local n'entre pas dans l'égalité métier.
        var l = lhs; l.id = rhs.id
        return l.title == rhs.title && l.category == rhs.category && l.subcategory == rhs.subcategory &&
            l.people == rhs.people && l.eventDates == rhs.eventDates && l.deadline == rhs.deadline &&
            l.priority == rhs.priority && l.status == rhs.status && l.tasks == rhs.tasks &&
            l.reminders == rhs.reminders && l.kind == rhs.kind && l.progress == rhs.progress &&
            l.followUp == rhs.followUp && l.ambiguities == rhs.ambiguities && l.eventTime == rhs.eventTime
    }
}

public struct AnalysisTask: Codable, Sendable, Equatable, Identifiable {
    public var id: UUID = UUID()
    public var title: String
    public var origin: ItemOrigin
    public var dueDate: DayDate?

    enum CodingKeys: String, CodingKey { case title, origin, dueDate }

    public init(title: String, origin: ItemOrigin, dueDate: DayDate? = nil) {
        self.title = title
        self.origin = origin
        self.dueDate = dueDate
    }

    public static func == (l: AnalysisTask, r: AnalysisTask) -> Bool {
        l.title == r.title && l.origin == r.origin && l.dueDate == r.dueDate
    }
}

public struct AnalysisReminder: Codable, Sendable, Equatable, Identifiable {
    public var id: UUID = UUID()
    public var type: ReminderKind
    /// Pour ABSOLUTE / FOLLOW_UP : la date du rappel.
    public var date: DayDate?
    /// "HH:mm" ; nul = heure par défaut des réglages.
    public var time: String?
    /// Pour RELATIVE : décalage en jours (négatif = avant) par rapport à `referenceDate`.
    public var offsetDays: Int?
    /// Pour RELATIVE : décalage en heures (ex. « une heure avant »).
    public var offsetHours: Int?
    public var referenceDate: DayDate?
    public var requiresConfirmation: Bool

    enum CodingKeys: String, CodingKey { case type, date, time, offsetDays, offsetHours, referenceDate, requiresConfirmation }

    public init(type: ReminderKind, date: DayDate? = nil, time: String? = nil, offsetDays: Int? = nil,
                offsetHours: Int? = nil, referenceDate: DayDate? = nil, requiresConfirmation: Bool = true) {
        self.type = type
        self.date = date
        self.time = time
        self.offsetDays = offsetDays
        self.offsetHours = offsetHours
        self.referenceDate = referenceDate
        self.requiresConfirmation = requiresConfirmation
    }

    public static func == (l: AnalysisReminder, r: AnalysisReminder) -> Bool {
        l.type == r.type && l.date == r.date && l.time == r.time && l.offsetDays == r.offsetDays &&
            l.offsetHours == r.offsetHours && l.referenceDate == r.referenceDate
    }
}

public struct AnalysisProgress: Codable, Sendable, Equatable {
    public var completed: Int
    public var total: Int
    public init(completed: Int, total: Int) {
        self.completed = completed
        self.total = total
    }
}

public struct AnalysisFollowUp: Codable, Sendable, Equatable {
    public var recipient: String?
    public var subject: String
    public var requestDate: DayDate?
    public var followUpDate: DayDate?
    public init(recipient: String?, subject: String, requestDate: DayDate?, followUpDate: DayDate?) {
        self.recipient = recipient
        self.subject = subject
        self.requestDate = requestDate
        self.followUpDate = followUpDate
    }
}

/// Heure "HH:mm" → (h, m)
public func parseClockTime(_ s: String?) -> (hour: Int, minute: Int)? {
    guard let s else { return nil }
    let parts = s.split(separator: ":")
    guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]), (0...23).contains(h), (0...59).contains(m) else { return nil }
    return (h, m)
}
