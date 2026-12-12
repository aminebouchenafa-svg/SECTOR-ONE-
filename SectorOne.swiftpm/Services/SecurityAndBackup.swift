import Foundation
import SwiftData
import LocalAuthentication
import Observation
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif
import UniformTypeIdentifiers

// MARK: - Verrouillage Face ID / Touch ID (§34)

@MainActor
@Observable
final class AppLock {
    static let shared = AppLock()
    private(set) var isLocked = false
    private var backgroundedAt: Date?
    var lastError: String?

    func lockAtLaunchIfNeeded() {
        if AppSettings.shared.biometricLockEnabled { isLocked = true }
    }

    func didEnterBackground() { backgroundedAt = Date() }

    func willEnterForeground() {
        guard AppSettings.shared.biometricLockEnabled, let since = backgroundedAt else { return }
        if Date().timeIntervalSince(since) >= Double(AppSettings.shared.autoLockDelay) { isLocked = true }
        backgroundedAt = nil
    }

    var biometryLabel: String {
        let context = LAContext()
        _ = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        switch context.biometryType {
        case .faceID: return "Face ID"
        case .touchID: return "Touch ID"
        case .opticID: return "Optic ID"
        default: return "code de l'appareil"
        }
    }

    func unlock() async {
        let context = LAContext()
        context.localizedCancelTitle = "Annuler"
        var error: NSError?
        // deviceOwnerAuthentication : biométrie avec repli sur le code de l'appareil.
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else {
            lastError = error?.localizedDescription ?? "Authentification indisponible."
            return
        }
        do {
            let ok = try await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Déverrouiller SECTOR ONE")
            if ok { isLocked = false; lastError = nil }
        } catch {
            lastError = error.localizedDescription
        }
    }
}

// MARK: - Retours haptiques

enum Haptics {
    @MainActor
    static func tap() {
        #if os(iOS)
        guard AppSettings.shared.hapticsEnabled else { return }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        #endif
    }
    @MainActor
    static func success() {
        #if os(iOS)
        guard AppSettings.shared.hapticsEnabled else { return }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        #endif
    }
}

// MARK: - Sauvegarde et restauration (§38, Phase 1 : sauvegarde de base)

/// Format de sauvegarde JSON lisible et versionné. Les fichiers audio sont
/// joints dans un dossier `.sectoronebackup` (paquet) quand l'option est choisie.
struct BackupPayload: Codable {
    var formatVersion = 1
    var createdAt = Date()
    var appVersion = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
    var categories: [CategoryDTO] = []
    var cases: [CaseDTO] = []
    var tasks: [TaskDTO] = []
    var notes: [NoteDTO] = []
    var memos: [MemoDTO] = []
    var events: [EventDTO] = []
    var reminders: [ReminderDTO] = []
    var people: [PersonDTO] = []
    var dictionary: [TermDTO] = []

    struct CategoryDTO: Codable { var id: UUID; var code: String; var name: String; var colorHex: String; var icon: String; var sortOrder: Int; var isActive: Bool; var parentID: UUID? }
    struct CaseDTO: Codable { var id: UUID; var title: String; var description: String; var status: String; var priority: String; var categoryID: UUID?; var subcategory: String?; var eventDate: Date?; var dueDate: Date?; var createdAt: Date; var updatedAt: Date; var closedAt: Date?; var peopleIDs: [UUID]; var memoIDs: [UUID]; var isInformation: Bool; var progressCompleted: Int?; var progressTotal: Int?; var followUpRecipient: String?; var followUpNextDate: Date?; var tags: [String] }
    struct TaskDTO: Codable { var id: UUID; var title: String; var description: String; var status: String; var priority: String; var origin: String; var dueDate: Date?; var hasDueTime: Bool; var caseID: UUID?; var categoryID: UUID?; var sortOrder: Int; var createdAt: Date; var completedAt: Date?; var subtasks: [String] }
    struct NoteDTO: Codable { var id: UUID; var title: String; var content: String; var isPinned: Bool; var caseID: UUID?; var categoryID: UUID?; var createdAt: Date; var updatedAt: Date }
    struct MemoDTO: Codable { var id: UUID; var title: String; var sourceType: String; var audioFileName: String?; var duration: Double; var rawTranscript: String; var correctedTranscript: String; var summary: String; var status: String; var createdAt: Date }
    struct EventDTO: Codable { var id: UUID; var title: String; var kind: String; var start: Date; var end: Date?; var isAllDay: Bool; var status: String; var caseID: UUID?; var categoryID: UUID? }
    struct ReminderDTO: Codable { var id: UUID; var title: String; var body: String; var trigger: Date; var status: String; var kind: String; var linkedEntityID: UUID?; var linkedEntityType: String; var offsetDays: Int?; var offsetHours: Int?; var referenceDate: Date? }
    struct PersonDTO: Codable { var id: UUID; var rank: String; var firstName: String; var lastName: String; var role: String; var notes: String }
    struct TermDTO: Codable { var term: String; var variants: String; var kind: String }
}

@MainActor
enum BackupService {
    static func makePayload(context: ModelContext) -> BackupPayload {
        func all<T: PersistentModel>(_ type: T.Type) -> [T] { (try? context.fetch(FetchDescriptor<T>())) ?? [] }
        var p = BackupPayload()
        p.categories = all(TrainingCategory.self).map { .init(id: $0.id, code: $0.code, name: $0.name, colorHex: $0.colorHex, icon: $0.icon, sortOrder: $0.sortOrder, isActive: $0.isActive, parentID: $0.parent?.id) }
        p.cases = all(TrainingCase.self).map { .init(id: $0.id, title: $0.title, description: $0.caseDescription, status: $0.statusRaw, priority: $0.priorityRaw, categoryID: $0.category?.id, subcategory: $0.subcategoryName, eventDate: $0.eventDate, dueDate: $0.dueDate, createdAt: $0.createdAt, updatedAt: $0.updatedAt, closedAt: $0.closedAt, peopleIDs: ($0.people ?? []).map(\.id), memoIDs: ($0.memos ?? []).map(\.id), isInformation: $0.isInformation, progressCompleted: $0.progressCompleted, progressTotal: $0.progressTotal, followUpRecipient: $0.followUpRecipient, followUpNextDate: $0.followUpNextDate, tags: $0.tags) }
        p.tasks = all(TaskItem.self).map { .init(id: $0.id, title: $0.title, description: $0.taskDescription, status: $0.statusRaw, priority: $0.priorityRaw, origin: $0.originRaw, dueDate: $0.dueDate, hasDueTime: $0.hasDueTime, caseID: $0.trainingCase?.id, categoryID: $0.category?.id, sortOrder: $0.sortOrder, createdAt: $0.createdAt, completedAt: $0.completedAt, subtasks: $0.subtaskList.map(\.title)) }
        p.notes = all(NoteItem.self).map { .init(id: $0.id, title: $0.title, content: $0.content, isPinned: $0.isPinned, caseID: $0.trainingCase?.id, categoryID: $0.category?.id, createdAt: $0.createdAt, updatedAt: $0.updatedAt) }
        p.memos = all(Memo.self).map { .init(id: $0.id, title: $0.title, sourceType: $0.sourceTypeRaw, audioFileName: $0.audioFileName, duration: $0.audioDuration, rawTranscript: $0.rawTranscript, correctedTranscript: $0.correctedTranscript, summary: $0.summary, status: $0.processingStatusRaw, createdAt: $0.createdAt) }
        p.events = all(AgendaEvent.self).map { .init(id: $0.id, title: $0.title, kind: $0.kindRaw, start: $0.startDate, end: $0.endDate, isAllDay: $0.isAllDay, status: $0.statusRaw, caseID: $0.trainingCase?.id, categoryID: $0.category?.id) }
        p.reminders = all(ReminderItem.self).map { .init(id: $0.id, title: $0.title, body: $0.body, trigger: $0.triggerDate, status: $0.statusRaw, kind: $0.kindRaw, linkedEntityID: $0.linkedEntityID, linkedEntityType: $0.linkedEntityTypeRaw, offsetDays: $0.relativeOffsetDays, offsetHours: $0.relativeOffsetHours, referenceDate: $0.referenceDate) }
        p.people = all(Person.self).map { .init(id: $0.id, rank: $0.rank, firstName: $0.firstName, lastName: $0.lastName, role: $0.role, notes: $0.notes) }
        p.dictionary = all(DictionaryTerm.self).map { .init(term: $0.term, variants: $0.variants, kind: $0.kindRaw) }
        return p
    }

    static func makeDocument(context: ModelContext, includeAudio: Bool) throws -> BackupDocument {
        let payload = makePayload(context: context)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.dateEncodingStrategy = .iso8601
        let data = try encoder.encode(payload)
        var files: [String: FileWrapper] = ["data.json": FileWrapper(regularFileWithContents: data)]
        if includeAudio {
            var audio: [String: FileWrapper] = [:]
            for memo in payload.memos {
                guard let name = memo.audioFileName, let content = try? Data(contentsOf: AppPaths.recordingURL(name)) else { continue }
                audio[name] = FileWrapper(regularFileWithContents: content)
            }
            files["Recordings"] = FileWrapper(directoryWithFileWrappers: audio)
        }
        return BackupDocument(wrapper: FileWrapper(directoryWithFileWrappers: files))
    }

    enum RestoreError: LocalizedError {
        case missingData, unsupportedVersion(Int), decoding(String)
        var errorDescription: String? {
            switch self {
            case .missingData: return "Sauvegarde endommagée : fichier data.json introuvable."
            case .unsupportedVersion(let v): return "Version de sauvegarde non prise en charge (\(v))."
            case .decoding(let s): return "Sauvegarde illisible : \(s)"
            }
        }
    }

    /// Lecture et validation AVANT toute modification de la base.
    static func readBackup(at url: URL) throws -> (BackupPayload, URL) {
        let dataURL = url.appendingPathComponent("data.json")
        guard let data = try? Data(contentsOf: dataURL) else { throw RestoreError.missingData }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        do {
            let payload = try decoder.decode(BackupPayload.self, from: data)
            guard payload.formatVersion == 1 else { throw RestoreError.unsupportedVersion(payload.formatVersion) }
            return (payload, url)
        } catch let e as RestoreError { throw e } catch { throw RestoreError.decoding(error.localizedDescription) }
    }

    /// Restauration en FUSION : les éléments déjà présents (même identifiant) sont conservés tels quels.
    /// Aucune suppression des données existantes.
    static func restore(_ payload: BackupPayload, from packageURL: URL, context: ModelContext) -> Int {
        func existingIDs<T: PersistentModel>(_ type: T.Type, _ id: KeyPath<T, UUID>) -> Set<UUID> {
            Set(((try? context.fetch(FetchDescriptor<T>())) ?? []).map { $0[keyPath: id] })
        }
        var restored = 0
        let categoryByCode = Dictionary(((try? context.fetch(FetchDescriptor<TrainingCategory>())) ?? []).map { ($0.code, $0) }, uniquingKeysWith: { a, _ in a })
        let categoryCodeByID = Dictionary(payload.categories.map { ($0.id, $0.code) }, uniquingKeysWith: { a, _ in a })
        func category(_ id: UUID?) -> TrainingCategory? { id.flatMap { categoryCodeByID[$0] }.flatMap { categoryByCode[$0] } }

        let personIDs = existingIDs(Person.self, \.id)
        var people: [UUID: Person] = [:]
        for dto in payload.people where !personIDs.contains(dto.id) {
            let p = Person(rank: dto.rank, lastName: dto.lastName)
            p.id = dto.id; p.firstName = dto.firstName; p.role = dto.role; p.notes = dto.notes
            context.insert(p); people[dto.id] = p; restored += 1
        }
        let memoIDs = existingIDs(Memo.self, \.id)
        var memos: [UUID: Memo] = [:]
        for dto in payload.memos where !memoIDs.contains(dto.id) {
            let m = Memo(sourceType: MemoSourceType(rawValue: dto.sourceType) ?? .voice, createdAt: dto.createdAt)
            m.id = dto.id; m.title = dto.title; m.audioDuration = dto.duration
            m.rawTranscript = dto.rawTranscript; m.correctedTranscript = dto.correctedTranscript; m.summary = dto.summary
            m.processingStatusRaw = dto.status
            if let name = dto.audioFileName {
                let source = packageURL.appendingPathComponent("Recordings").appendingPathComponent(name)
                let dest = AppPaths.recordingURL(name)
                if FileManager.default.fileExists(atPath: source.path), !FileManager.default.fileExists(atPath: dest.path) {
                    try? FileManager.default.copyItem(at: source, to: dest)
                }
                m.audioFileName = FileManager.default.fileExists(atPath: dest.path) ? name : nil
            }
            context.insert(m); memos[dto.id] = m; restored += 1
        }
        let caseIDs = existingIDs(TrainingCase.self, \.id)
        var cases: [UUID: TrainingCase] = [:]
        for dto in payload.cases where !caseIDs.contains(dto.id) {
            let c = TrainingCase(title: dto.title, category: category(dto.categoryID))
            c.id = dto.id; c.caseDescription = dto.description; c.statusRaw = dto.status; c.priorityRaw = dto.priority
            c.subcategoryName = dto.subcategory; c.eventDate = dto.eventDate; c.dueDate = dto.dueDate
            c.createdAt = dto.createdAt; c.updatedAt = dto.updatedAt; c.closedAt = dto.closedAt; c.isInformation = dto.isInformation
            c.progressCompleted = dto.progressCompleted; c.progressTotal = dto.progressTotal
            c.followUpRecipient = dto.followUpRecipient; c.followUpNextDate = dto.followUpNextDate; c.tags = dto.tags
            c.people = dto.peopleIDs.compactMap { people[$0] }
            c.memos = dto.memoIDs.compactMap { memos[$0] }
            context.insert(c); cases[dto.id] = c; restored += 1
        }
        let taskIDs = existingIDs(TaskItem.self, \.id)
        for dto in payload.tasks where !taskIDs.contains(dto.id) {
            let t = TaskItem(title: dto.title)
            t.id = dto.id; t.taskDescription = dto.description; t.statusRaw = dto.status; t.priorityRaw = dto.priority
            t.originRaw = dto.origin; t.dueDate = dto.dueDate; t.hasDueTime = dto.hasDueTime; t.sortOrder = dto.sortOrder
            t.createdAt = dto.createdAt; t.completedAt = dto.completedAt
            t.trainingCase = dto.caseID.flatMap { cases[$0] }; t.category = category(dto.categoryID)
            context.insert(t)
            for (i, s) in dto.subtasks.enumerated() { let sub = SubtaskItem(title: s, sortOrder: i); sub.task = t; context.insert(sub) }
            restored += 1
        }
        let noteIDs = existingIDs(NoteItem.self, \.id)
        for dto in payload.notes where !noteIDs.contains(dto.id) {
            let n = NoteItem(title: dto.title, content: dto.content)
            n.id = dto.id; n.isPinned = dto.isPinned; n.createdAt = dto.createdAt; n.updatedAt = dto.updatedAt
            n.trainingCase = dto.caseID.flatMap { cases[$0] }; n.category = category(dto.categoryID)
            context.insert(n); restored += 1
        }
        let eventIDs = existingIDs(AgendaEvent.self, \.id)
        for dto in payload.events where !eventIDs.contains(dto.id) {
            let e = AgendaEvent(title: dto.title, kind: EventKind(rawValue: dto.kind) ?? .other, startDate: dto.start, isAllDay: dto.isAllDay)
            e.id = dto.id; e.endDate = dto.end; e.statusRaw = dto.status
            e.trainingCase = dto.caseID.flatMap { cases[$0] }; e.category = category(dto.categoryID)
            context.insert(e); restored += 1
        }
        let reminderIDs = existingIDs(ReminderItem.self, \.id)
        for dto in payload.reminders where !reminderIDs.contains(dto.id) {
            let r = ReminderItem(title: dto.title, triggerDate: dto.trigger, linkedEntityID: dto.linkedEntityID, linkedEntityType: dto.linkedEntityType)
            r.id = dto.id; r.body = dto.body; r.statusRaw = dto.status; r.kindRaw = dto.kind
            r.relativeOffsetDays = dto.offsetDays; r.relativeOffsetHours = dto.offsetHours; r.referenceDate = dto.referenceDate
            context.insert(r); restored += 1
        }
        let terms = Set(((try? context.fetch(FetchDescriptor<DictionaryTerm>())) ?? []).map(\.term))
        for dto in payload.dictionary where !terms.contains(dto.term) {
            context.insert(DictionaryTerm(term: dto.term, variants: dto.variants, kind: dto.kind)); restored += 1
        }
        try? context.save()
        Task { await NotificationService.shared.resync() }
        return restored
    }
}

extension UTType {
    // Sauvegarde = dossier (pas de type déclaré : compatible Swift Playgrounds).
    static let sectorOneBackup = UTType.folder
}

struct BackupDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.sectorOneBackup, .folder] }
    var wrapper: FileWrapper

    init(wrapper: FileWrapper) { self.wrapper = wrapper }
    init(configuration: ReadConfiguration) throws { wrapper = configuration.file }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { wrapper }
}
