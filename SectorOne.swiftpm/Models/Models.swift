import Foundation
import SwiftData

// Modèle de données SwiftData (cahier des charges §35, Phase 1).
//
// Choix de conception (voir DATA_MODEL.md) :
//  - aucune contrainte `.unique` et toutes les relations optionnelles avec
//    valeurs par défaut : condition requise pour une future synchro CloudKit ;
//  - les énumérations sont stockées en `String` brut (filtrage par prédicat,
//    migrations robustes) et exposées par des propriétés calculées typées ;
//  - règles de suppression explicites sur chaque relation.

@Model
final class UserProfile {
    var id: UUID = UUID()
    var fullName: String = "M. A. Bouchenafa"
    var jobTitle: String = "Chef de secteur formation"
    var aircraftSector: String = "Boeing 737 NG & MAX"
    var appName: String = "SECTOR ONE"
    var preferredLanguage: String = "fr-FR"
    var timezoneIdentifier: String = "Africa/Algiers"
    var themeRaw: String = "system"
    var briefingHour: Int = 7
    var briefingMinute: Int = 30
    var defaultReminderHour: Int = 8
    var defaultReminderMinute: Int = 0
    var evaluationFlightsTotal: Int = 5
    var greetingName: String = "Captain"
    var hasCompletedOnboarding: Bool = false
    var createdAt: Date = Date()

    init() {}

    var timeZone: TimeZone { TimeZone(identifier: timezoneIdentifier) ?? TimeZone(identifier: "Africa/Algiers")! }
}

@Model
final class TrainingCategory {
    var id: UUID = UUID()
    var code: String = ""
    var name: String = ""
    var colorHex: String = "#3B82F6"
    var icon: String = "folder"
    var sortOrder: Int = 0
    var isActive: Bool = true
    var isSystem: Bool = false
    @Relationship(deleteRule: .cascade, inverse: \TrainingCategory.parent) var children: [TrainingCategory]? = []
    var parent: TrainingCategory?
    @Relationship(deleteRule: .nullify, inverse: \TrainingCase.category) var cases: [TrainingCase]? = []
    @Relationship(deleteRule: .nullify, inverse: \TaskItem.category) var tasks: [TaskItem]? = []
    @Relationship(deleteRule: .nullify, inverse: \NoteItem.category) var notes: [NoteItem]? = []
    @Relationship(deleteRule: .nullify, inverse: \AgendaEvent.category) var events: [AgendaEvent]? = []

    init(code: String, name: String, colorHex: String, icon: String, sortOrder: Int, isSystem: Bool = false) {
        self.code = code
        self.name = name
        self.colorHex = colorHex
        self.icon = icon
        self.sortOrder = sortOrder
        self.isSystem = isSystem
    }

    var subcategoryList: [TrainingCategory] { (children ?? []).filter(\.isActive).sorted { $0.sortOrder < $1.sortOrder } }
    var openCases: [TrainingCase] { (cases ?? []).filter { $0.status.isOpen && !$0.isInformation } }
}

@Model
final class Memo {
    var id: UUID = UUID()
    var title: String = ""
    var sourceTypeRaw: String = MemoSourceType.voice.rawValue
    /// Nom de fichier relatif au dossier « Recordings » (jamais un chemin absolu : le conteneur change).
    var audioFileName: String?
    var audioDuration: Double = 0
    var wasInterrupted: Bool = false
    var rawTranscript: String = ""
    var correctedTranscript: String = ""
    var summary: String = ""
    var processingStatusRaw: String = MemoProcessingStatus.recorded.rawValue
    var processingError: String?
    var analysisEngine: String?
    /// Résultat d'analyse validé par schéma, en attente de validation utilisateur (JSON).
    var pendingAnalysisJSON: Data?
    var createdAt: Date = Date()
    var updatedAt: Date = Date()
    var isDemo: Bool = false
    @Relationship(deleteRule: .nullify, inverse: \TrainingCase.memos) var cases: [TrainingCase]? = []

    init(sourceType: MemoSourceType, createdAt: Date = Date()) {
        self.sourceTypeRaw = sourceType.rawValue
        self.createdAt = createdAt
        self.updatedAt = createdAt
    }

    var sourceType: MemoSourceType { MemoSourceType(rawValue: sourceTypeRaw) ?? .voice }
    var processingStatus: MemoProcessingStatus {
        get { MemoProcessingStatus(rawValue: processingStatusRaw) ?? .recorded }
        set { processingStatusRaw = newValue.rawValue; updatedAt = Date() }
    }
    var bestTranscript: String { correctedTranscript.isEmpty ? rawTranscript : correctedTranscript }
    var displayTitle: String {
        if !title.isEmpty { return title }
        return "Mémo du \(createdAt.formatted(date: .abbreviated, time: .shortened))"
    }
    var pendingAnalysis: AnalysisResult? {
        get { pendingAnalysisJSON.flatMap { try? JSONDecoder().decode(AnalysisResult.self, from: $0) } }
        set { pendingAnalysisJSON = newValue.flatMap { try? JSONEncoder().encode($0) } }
    }
}

@Model
final class TrainingCase {
    var id: UUID = UUID()
    var title: String = ""
    var caseDescription: String = ""
    var summary: String = ""
    var subcategoryName: String?
    var tags: [String] = []
    var priorityRaw: String = Priority.normal.rawValue
    var statusRaw: String = CaseStatus.toProcess.rawValue
    var isInformation: Bool = false
    var eventDate: Date?
    var secondaryEventDate: Date?
    var hasEventTime: Bool = false
    var dueDate: Date?
    var progressCompleted: Int?
    var progressTotal: Int?
    var followUpRecipient: String?
    var followUpRequestDate: Date?
    var followUpNextDate: Date?
    var ambiguityNotes: [String] = []
    var createdAt: Date = Date()
    var updatedAt: Date = Date()
    var closedAt: Date?
    var isDemo: Bool = false

    var category: TrainingCategory?
    var memos: [Memo]? = []
    @Relationship(deleteRule: .nullify, inverse: \TaskItem.trainingCase) var tasks: [TaskItem]? = []
    @Relationship(deleteRule: .nullify, inverse: \NoteItem.trainingCase) var notes: [NoteItem]? = []
    @Relationship(deleteRule: .nullify, inverse: \AgendaEvent.trainingCase) var events: [AgendaEvent]? = []
    @Relationship(deleteRule: .nullify, inverse: \Person.cases) var people: [Person]? = []

    init(title: String, category: TrainingCategory?) {
        self.title = title
        self.category = category
    }

    var status: CaseStatus {
        get { CaseStatus(rawValue: statusRaw) ?? .toProcess }
        set {
            statusRaw = newValue.rawValue
            updatedAt = Date()
            closedAt = newValue.isOpen ? nil : (closedAt ?? Date())
        }
    }
    var priority: Priority {
        get { Priority(rawValue: priorityRaw) ?? .normal }
        set { priorityRaw = newValue.rawValue; updatedAt = Date() }
    }
    var taskList: [TaskItem] { (tasks ?? []).sorted { $0.sortOrder < $1.sortOrder } }
    var openTaskCount: Int { (tasks ?? []).filter { $0.status.isOpen }.count }
    var isOverdue: Bool { OverdueCalculator.isOverdue(dueDate: dueDate, isOpen: status.isOpen) }
    var peopleNames: [String] { (people ?? []).map(\.displayName) }
}

@Model
final class TaskItem {
    var id: UUID = UUID()
    var title: String = ""
    var taskDescription: String = ""
    var originRaw: String = ItemOrigin.explicit.rawValue
    var priorityRaw: String = Priority.normal.rawValue
    var statusRaw: String = TaskStatus.todo.rawValue
    var startDate: Date?
    var dueDate: Date?
    var hasDueTime: Bool = false
    var completedAt: Date?
    var recurrenceRule: String?
    var personName: String?
    var listName: String?
    var isArchived: Bool = false
    var sortOrder: Int = 0
    var createdAt: Date = Date()
    var updatedAt: Date = Date()
    var isDemo: Bool = false

    var category: TrainingCategory?
    var trainingCase: TrainingCase?
    @Relationship(deleteRule: .cascade, inverse: \SubtaskItem.task) var subtasks: [SubtaskItem]? = []

    init(title: String) {
        self.title = title
    }

    var status: TaskStatus {
        get { TaskStatus(rawValue: statusRaw) ?? .todo }
        set {
            statusRaw = newValue.rawValue
            updatedAt = Date()
            completedAt = newValue == .done ? (completedAt ?? Date()) : nil
        }
    }
    var priority: Priority {
        get { Priority(rawValue: priorityRaw) ?? .normal }
        set { priorityRaw = newValue.rawValue; updatedAt = Date() }
    }
    var origin: ItemOrigin { ItemOrigin(rawValue: originRaw) ?? .explicit }
    var isOverdue: Bool { OverdueCalculator.isOverdue(dueDate: dueDate, isOpen: status.isOpen) }
    var subtaskList: [SubtaskItem] { (subtasks ?? []).sorted { $0.sortOrder < $1.sortOrder } }
    var effectiveCategory: TrainingCategory? { category ?? trainingCase?.category }
}

@Model
final class SubtaskItem {
    var id: UUID = UUID()
    var title: String = ""
    var isDone: Bool = false
    var sortOrder: Int = 0
    var task: TaskItem?

    init(title: String, sortOrder: Int) {
        self.title = title
        self.sortOrder = sortOrder
    }
}

@Model
final class NoteItem {
    var id: UUID = UUID()
    var title: String = ""
    /// Contenu en Markdown léger (titres #, listes -, cases [ ] / [x], **gras**, *italique*, ---).
    var content: String = ""
    var noteTypeRaw: String = "simple"
    var isPinned: Bool = false
    var createdAt: Date = Date()
    var updatedAt: Date = Date()
    var analyzedAt: Date?
    var isDemo: Bool = false
    var category: TrainingCategory?
    var trainingCase: TrainingCase?

    init(title: String = "", content: String = "") {
        self.title = title
        self.content = content
    }

    var displayTitle: String {
        if !title.isEmpty { return title }
        let firstLine = content.split(separator: "\n").first.map(String.init) ?? ""
        return firstLine.isEmpty ? "Nouvelle note" : String(firstLine.trimmingCharacters(in: CharacterSet(charactersIn: "# ")).prefix(60))
    }
}

@Model
final class AgendaEvent {
    var id: UUID = UUID()
    var title: String = ""
    var kindRaw: String = EventKind.other.rawValue
    var startDate: Date = Date()
    var endDate: Date?
    var isAllDay: Bool = false
    var location: String = ""
    var notes: String = ""
    var statusRaw: String = "SCHEDULED" // SCHEDULED, CANCELLED, DONE
    var recurrenceRule: String?
    var externalCalendarID: String?
    var createdAt: Date = Date()
    var isDemo: Bool = false
    var category: TrainingCategory?
    var trainingCase: TrainingCase?

    init(title: String, kind: EventKind, startDate: Date, isAllDay: Bool) {
        self.title = title
        self.kindRaw = kind.rawValue
        self.startDate = startDate
        self.isAllDay = isAllDay
    }

    var kind: EventKind { EventKind(rawValue: kindRaw) ?? .other }
    var isCancelled: Bool { statusRaw == "CANCELLED" }
}

@Model
final class ReminderItem {
    var id: UUID = UUID()
    var title: String = ""
    var body: String = ""
    var linkedEntityID: UUID?
    var linkedEntityTypeRaw: String = "case" // case, task, event
    var triggerDate: Date = Date()
    var referenceDate: Date?
    var relativeOffsetDays: Int?
    var relativeOffsetHours: Int?
    var kindRaw: String = ReminderKind.absolute.rawValue
    var statusRaw: String = ReminderStatus.scheduled.rawValue
    var notificationIdentifier: String = UUID().uuidString
    var createdAt: Date = Date()

    init(title: String, triggerDate: Date, linkedEntityID: UUID?, linkedEntityType: String) {
        self.title = title
        self.triggerDate = triggerDate
        self.linkedEntityID = linkedEntityID
        self.linkedEntityTypeRaw = linkedEntityType
    }

    var status: ReminderStatus {
        get { ReminderStatus(rawValue: statusRaw) ?? .scheduled }
        set { statusRaw = newValue.rawValue }
    }
    var kind: ReminderKind { ReminderKind(rawValue: kindRaw) ?? .absolute }
    var isRelative: Bool { kind == .relative }
}

@Model
final class Person {
    var id: UUID = UUID()
    var firstName: String = ""
    var lastName: String = ""
    var rank: String = ""
    var role: String = ""
    var employeeNumber: String?
    var aircraftType: String = "B737"
    var professionalContact: String?
    var notes: String = ""
    var tags: [String] = []
    var createdAt: Date = Date()
    var cases: [TrainingCase]? = []

    init(rank: String, lastName: String) {
        self.rank = rank
        self.lastName = lastName
    }

    var displayName: String {
        [rank, firstName, lastName].filter { !$0.isEmpty }.joined(separator: " ")
    }
}

@Model
final class ActivityLogEntry {
    var id: UUID = UUID()
    var entityID: UUID = UUID()
    var entityType: String = ""
    var actionType: String = ""
    var timestamp: Date = Date()
    var previousValue: String?
    var newValue: String?

    init(entityID: UUID, entityType: String, actionType: String, previousValue: String? = nil, newValue: String? = nil) {
        self.entityID = entityID
        self.entityType = entityType
        self.actionType = actionType
        self.previousValue = previousValue
        self.newValue = newValue
    }
}

@Model
final class DictionaryTerm {
    var id: UUID = UUID()
    var term: String = ""
    /// Variantes mal reconnues, séparées par « ; » (« line chèque; lign check »).
    var variants: String = ""
    var kindRaw: String = "term" // term, person, service, abbreviation, expression
    var createdAt: Date = Date()

    init(term: String, variants: String = "", kind: String = "term") {
        self.term = term
        self.variants = variants
        self.kindRaw = kind
    }

    var variantList: [String] {
        variants.split(separator: ";").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }
}

@Model
final class AttachmentItem {
    var id: UUID = UUID()
    var filename: String = ""
    var fileType: String = ""
    var storedFileName: String = ""
    var linkedEntityID: UUID?
    var createdAt: Date = Date()

    init(filename: String, fileType: String, storedFileName: String, linkedEntityID: UUID?) {
        self.filename = filename
        self.fileType = fileType
        self.storedFileName = storedFileName
        self.linkedEntityID = linkedEntityID
    }
}

// MARK: - Phase 2 : Line Checks et planning simulateur

/// Ligne du suivi des contrôles en ligne (reprend les codes du chef de secteur).
@Model
final class LineCheckRecord {
    var id: UUID = UUID()
    var name: String = ""
    var employeeNumber: String?
    var base: String?
    var populationRaw: String = "CDB"
    var lastCheck: Date?
    var lastCheckUncertain: Bool = false
    var plannedDate: Date?
    var plannedUncertain: Bool = false
    var statusRaw: String = LineCheckStatus.toSchedule.rawValue
    var observation: String = ""
    var checker: String = ""
    var documentReceived: Bool = false
    var importWarnings: [String] = []
    var createdAt: Date = Date()
    var updatedAt: Date = Date()
    var isDemo: Bool = false

    init(name: String) { self.name = name }

    var status: LineCheckStatus {
        get { LineCheckStatus(rawValue: statusRaw) ?? .toSchedule }
        set { statusRaw = newValue.rawValue; updatedAt = Date() }
    }
    var population: LineCheckRow.Population { LineCheckRow.Population(rawValue: populationRaw) ?? .captain }
}

/// Séance du planning simulateur. Une permutation ne remplace JAMAIS la séance initiale
/// avant confirmation : la proposition est conservée à part (`swapWithID`, confirmations).
@Model
final class SimSessionRecord {
    var id: UUID = UUID()
    var day: Date = Date()
    var slot: Int = 1
    var instructor: String = ""
    var codeRaw: String = ""
    var kindRaw: String = SimSessionKind.other.rawValue
    var crewNumber: Int?
    var lesson: Int?
    var participants: [String] = []
    var statusRaw: String = SimSessionStatus.scheduled.rawValue
    var changeReason: String = ""
    var notes: String = ""
    // Permutation
    var swapWithID: UUID?
    var swapRequestedAt: Date?
    var swapInstructorAvailable: Bool = false
    var swapProgrammingConfirmed: Bool = false
    var swapCrewConfirmed: Bool = false
    var linkedCaseID: UUID?
    var createdAt: Date = Date()
    var isDemo: Bool = false

    init(day: Date, slot: Int, code: SimSessionCode, instructor: String?) {
        self.day = day
        self.slot = slot
        self.codeRaw = code.raw
        self.kindRaw = code.kind.rawValue
        self.crewNumber = code.crewNumber
        self.lesson = code.lesson
        self.participants = code.participants
        self.instructor = instructor ?? ""
    }

    var kind: SimSessionKind { SimSessionKind(rawValue: kindRaw) ?? .other }
    var status: SimSessionStatus {
        get { SimSessionStatus(rawValue: statusRaw) ?? .scheduled }
        set { statusRaw = newValue.rawValue }
    }
}

enum SimSessionStatus: String, CaseIterable, Codable {
    case scheduled = "SCHEDULED", swapRequested = "SWAP_REQUESTED", swapPending = "SWAP_PENDING", swapConfirmed = "SWAP_CONFIRMED",
         cancelled = "CANCELLED", postponed = "POSTPONED", toReschedule = "TO_RESCHEDULE", done = "DONE"

    var label: String {
        switch self {
        case .scheduled: return "Programmé"
        case .swapRequested: return "Permutation demandée"
        case .swapPending: return "Permutation en attente"
        case .swapConfirmed: return "Permutation confirmée"
        case .cancelled: return "Annulé"
        case .postponed: return "Reporté"
        case .toReschedule: return "À reprogrammer"
        case .done: return "Effectué"
        }
    }
}

// MARK: - Schéma versionné

enum SectorOneSchemaV1: VersionedSchema {
    static let versionIdentifier = Schema.Version(1, 0, 0)
    static var models: [any PersistentModel.Type] {
        [UserProfile.self, TrainingCategory.self, Memo.self, TrainingCase.self, TaskItem.self, SubtaskItem.self,
         NoteItem.self, AgendaEvent.self, ReminderItem.self, Person.self, ActivityLogEntry.self,
         DictionaryTerm.self, AttachmentItem.self]
    }
}

/// V2 (Phase 2) : ajout du suivi Line Checks et du planning simulateur. Aucune donnée existante modifiée.
enum SectorOneSchemaV2: VersionedSchema {
    static let versionIdentifier = Schema.Version(2, 0, 0)
    static var models: [any PersistentModel.Type] {
        SectorOneSchemaV1.models + [LineCheckRecord.self, SimSessionRecord.self]
    }
}

enum SectorOneMigrationPlan: SchemaMigrationPlan {
    static var schemas: [any VersionedSchema.Type] { [SectorOneSchemaV1.self, SectorOneSchemaV2.self] }
    static var stages: [MigrationStage] {
        [.lightweight(fromVersion: SectorOneSchemaV1.self, toVersion: SectorOneSchemaV2.self)]
    }
}
